import assert from "node:assert/strict";
import test from "node:test";
import {
  access,
  mkdtemp,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { handle } from "../src/mcp.js";

const repo = fileURLToPath(new URL("..", import.meta.url));
const cli = path.join(repo, "src", "cli.js");

async function obsidianVault() {
  const root = await mkdtemp(path.join(os.tmpdir(), "learning-srs-mcp-"));
  await mkdir(path.join(root, ".obsidian"));
  await writeFile(
    path.join(root, "Topic.md"),
    `# Topic\n\n~~~learning-card
schema: 1
id: test.mcp-card
type: free-recall
tags: [test]
prompt: What is the answer?
reference_answer: Forty-two.
rubric: [Says forty-two]
source: ["[[Topic]]"]
~~~\n`,
  );
  return root;
}

async function call(name, args) {
  const result = await handle({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  });
  return result;
}

test("MCP tools run a full review cycle in a non-Git Obsidian vault", async () => {
  const vault = await obsidianVault();
  try {
    const init = await call("init_vault", { vault });
    assert.equal(init.isError, undefined);
    assert.deepEqual(init.structuredContent.installedSkills, []);

    const scan = await call("scan_cards", { vault });
    assert.equal(scan.structuredContent.changes[0].type, "card_registered");

    const deck = (await call("next_cards", { vault, limit: 5 }))
      .structuredContent;
    assert.equal(deck.cards.length, 1);
    const [card] = deck.cards;
    assert.equal(card.back, "Forty-two.");

    const missingRevision = await call("submit_review", {
      vault,
      cardId: card.id,
      rating: "good",
    });
    assert.equal(missingRevision.isError, true);
    assert.match(missingRevision.content[0].text, /expectedRevision/);

    const reviewed = await call("submit_review", {
      vault,
      cardId: card.id,
      rating: "good",
      expectedRevision: card.revision,
      response: "42",
      assessment: "Correct.",
    });
    assert.equal(reviewed.isError, undefined);
    assert.equal(reviewed.structuredContent.revision, 2);

    const stale = await call("submit_review", {
      vault,
      cardId: card.id,
      rating: "good",
      expectedRevision: card.revision,
    });
    assert.equal(stale.isError, true);
    assert.match(stale.content[0].text, /Revision conflict/);

    const check = await call("check", { vault });
    assert.equal(check.structuredContent.healthy, true);
    assert.equal(check.structuredContent.events, 2);

    const history = await call("history", { vault, cardId: card.id });
    assert.equal(history.structuredContent.items[1].response, "42");
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("MCP tools report a missing vault as a tool error", async () => {
  const empty = await mkdtemp(path.join(os.tmpdir(), "learning-srs-none-"));
  try {
    const result = await call("status", { vault: empty });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /No vault found/);
  } finally {
    await rm(empty, { recursive: true, force: true });
  }
});

test("MCP server speaks JSON-RPC over stdio", async () => {
  const vault = await obsidianVault();
  try {
    const messages = [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "test", version: "0" },
        },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "init_vault", arguments: {} },
      },
      { jsonrpc: "2.0", id: 4, method: "nope" },
    ];
    const output = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [cli, "mcp"], {
        cwd: vault,
        env: { ...process.env, LEARNING_SRS_VAULT: "", CLAUDE_PROJECT_DIR: "" },
        stdio: ["pipe", "pipe", "pipe"],
      });
      let stdout = "";
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.on("error", reject);
      child.on("close", () => resolve(stdout));
      child.stdin.end(messages.map((m) => JSON.stringify(m)).join("\n") + "\n");
    });
    const replies = output
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(
      replies.map((r) => r.id),
      [1, 2, 3, 4],
    );
    assert.equal(replies[0].result.serverInfo.name, "learning-srs");
    assert.ok(
      replies[1].result.tools.some((tool) => tool.name === "submit_review"),
    );
    assert.equal(replies[2].result.isError, undefined);
    await access(path.join(vault, "Learning", ".srs", "config.json"));
    assert.equal(replies[3].error.code, -32601);
  } finally {
    await rm(vault, { recursive: true, force: true });
  }
});

test("plugin manifests point at files that exist", async () => {
  const plugin = JSON.parse(
    await readFile(path.join(repo, ".claude-plugin", "plugin.json"), "utf8"),
  );
  const pkg = JSON.parse(
    await readFile(path.join(repo, "package.json"), "utf8"),
  );
  assert.equal(plugin.name, "learning-srs");
  assert.equal(plugin.version, pkg.version);
  const marketplace = JSON.parse(
    await readFile(
      path.join(repo, ".claude-plugin", "marketplace.json"),
      "utf8",
    ),
  );
  assert.equal(marketplace.plugins[0].name, plugin.name);
  const mcp = JSON.parse(await readFile(path.join(repo, ".mcp.json"), "utf8"));
  const args = mcp.mcpServers["learning-srs"].args.map((arg) =>
    arg.replace("${CLAUDE_PLUGIN_ROOT}", repo),
  );
  await access(args[0]);
  for (const skill of ["study-topic", "author-learning-cards", "setup-vault"])
    await access(path.join(repo, "skills", skill, "SKILL.md"));
});

const bundle = path.join(repo, "dist", "learning-srs.mjs");

// Start the bundled server the way Codex does: inside the plugin folder, with
// no vault in its environment. Returns helpers to exchange messages.
function startBundledServer() {
  const child = spawn(process.execPath, [bundle, "mcp"], {
    cwd: repo,
    env: { ...process.env, LEARNING_SRS_VAULT: "", CLAUDE_PROJECT_DIR: "" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buffer = "";
  const waiting = [];
  const received = [];
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf("\n")) !== -1) {
      const message = JSON.parse(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
      const index = waiting.findIndex((w) => w.match(message));
      if (index === -1) received.push(message);
      else waiting.splice(index, 1)[0].resolve(message);
    }
  });
  return {
    send: (message) => child.stdin.write(`${JSON.stringify(message)}\n`),
    next(match) {
      const index = received.findIndex(match);
      if (index !== -1) return Promise.resolve(received.splice(index, 1)[0]);
      return new Promise((resolve) => waiting.push({ match, resolve }));
    },
    close: () =>
      new Promise((resolve) => {
        child.on("close", resolve);
        child.stdin.end();
      }),
  };
}

const initialize = (capabilities) => ({
  jsonrpc: "2.0",
  id: "init",
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities,
    clientInfo: { name: "test", version: "0" },
  },
});

test("bundled server finds the vault through MCP roots when started in the plugin folder", async () => {
  const vault = await obsidianVault();
  const server = startBundledServer();
  try {
    server.send(initialize({ roots: { listChanged: true } }));
    await server.next((m) => m.id === "init");
    server.send({ jsonrpc: "2.0", method: "notifications/initialized" });
    server.send({
      jsonrpc: "2.0",
      id: "scan",
      method: "tools/call",
      params: { name: "scan_cards", arguments: {} },
    });
    const rootsRequest = await server.next((m) => m.method === "roots/list");
    server.send({
      jsonrpc: "2.0",
      id: rootsRequest.id,
      result: { roots: [{ uri: pathToFileURL(vault).href, name: "vault" }] },
    });
    const scan = await server.next((m) => m.id === "scan");
    assert.equal(scan.result.isError, undefined, scan.result.content[0].text);
    assert.equal(scan.result.structuredContent.scanned, 1);
  } finally {
    await server.close();
    await rm(vault, { recursive: true, force: true });
  }
});

test("bundled server refuses to treat its own plugin folder as the vault", async () => {
  const server = startBundledServer();
  try {
    server.send(initialize({}));
    await server.next((m) => m.id === "init");
    server.send({
      jsonrpc: "2.0",
      id: "status",
      method: "tools/call",
      params: { name: "status", arguments: {} },
    });
    const status = await server.next((m) => m.id === "status");
    assert.equal(status.result.isError, true);
    assert.match(status.result.content[0].text, /pass `vault`/);
  } finally {
    await server.close();
  }
});

test("Codex plugin manifests point at files that exist", async () => {
  const pkg = JSON.parse(
    await readFile(path.join(repo, "package.json"), "utf8"),
  );
  const plugin = JSON.parse(
    await readFile(path.join(repo, ".codex-plugin", "plugin.json"), "utf8"),
  );
  assert.equal(plugin.name, "learning-srs");
  assert.equal(plugin.version, pkg.version);
  await access(path.join(repo, plugin.skills, "study-topic", "SKILL.md"));
  const mcp = JSON.parse(
    await readFile(path.join(repo, plugin.mcpServers), "utf8"),
  );
  await access(path.join(repo, mcp.mcpServers["learning-srs"].args[0]));
  const marketplace = JSON.parse(
    await readFile(
      path.join(repo, ".agents", "plugins", "marketplace.json"),
      "utf8",
    ),
  );
  assert.equal(marketplace.plugins[0].name, plugin.name);
  assert.equal(marketplace.plugins[0].source.path, "./");
});
