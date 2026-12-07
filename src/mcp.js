// Minimal MCP server over stdio (newline-delimited JSON-RPC 2.0).
// It is a local process started by the MCP client; nothing is hosted and no
// port is opened. Every tool delegates to the same engine as the CLI.
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import * as engine from "./engine.js";

const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);
const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
// The installed plugin (or package) folder. Clients such as Codex start the
// server inside it, so it must never be mistaken for the learner's vault.
const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const ROOTS_TIMEOUT_MS = 3000;

const vaultProperty = {
  vault: {
    type: "string",
    description:
      "Absolute path inside the vault. Defaults to LEARNING_SRS_VAULT, then the client's workspace roots, then CLAUDE_PROJECT_DIR, then the server's working directory.",
  },
};
const objectSchema = (properties = {}, required = []) => ({
  type: "object",
  properties: { ...properties, ...vaultProperty },
  required,
  additionalProperties: false,
});

export const TOOLS = [
  {
    name: "status",
    description:
      "Count registered and due learning cards and give the next due time.",
    inputSchema: objectSchema(),
    readOnly: true,
    run: (ctx) => engine.status(ctx),
  },
  {
    name: "next_cards",
    description:
      "Return up to `limit` due cards with front, back, rubric, source, and the revision to pass back to submit_review. Show the learner only the front until they answer.",
    inputSchema: objectSchema({
      limit: { type: "integer", minimum: 0, default: 10 },
    }),
    readOnly: true,
    run: (ctx, input) => engine.deck(ctx, { limit: input.limit ?? 10 }),
  },
  {
    name: "submit_review",
    description:
      "Record one graded review as an immutable event and reschedule the card. Call once per answer, immediately; a revision conflict means fetch next_cards again.",
    inputSchema: objectSchema(
      {
        cardId: { type: "string" },
        rating: { type: "string", enum: ["again", "hard", "good", "easy"] },
        expectedRevision: {
          type: "integer",
          description: "The revision returned by next_cards for this card.",
        },
        response: {
          type: "string",
          description: "The learner's exact unaided answer.",
        },
        assessment: {
          type: "string",
          description: "Concise assessment against the rubric.",
        },
        occurredAt: { type: "string", description: "ISO time; default now." },
      },
      ["cardId", "rating", "expectedRevision"],
    ),
    run: (ctx, input) => {
      const { vault: _vault, ...review } = input;
      return engine.review(ctx, review, { requireRevision: true });
    },
  },
  {
    name: "scan_cards",
    description:
      "Register new or changed learning-card blocks. Run after authoring or editing cards and before a study session.",
    inputSchema: objectSchema(),
    run: (ctx) => engine.scan(ctx),
  },
  {
    name: "validate_cards",
    description: "Validate every learning-card block in the vault.",
    inputSchema: objectSchema(),
    readOnly: true,
    run: (ctx) => engine.validate(ctx),
  },
  {
    name: "list_cards",
    description: "List authored cards without answers or rubrics.",
    inputSchema: objectSchema(),
    readOnly: true,
    run: (ctx) => engine.list(ctx),
  },
  {
    name: "history",
    description: "Return the event history for one card.",
    inputSchema: objectSchema({ cardId: { type: "string" } }, ["cardId"]),
    readOnly: true,
    run: (ctx, input) => engine.history(ctx, input.cardId),
  },
  {
    name: "check",
    description:
      "Replay the event log and verify the committed projections match it (detects Git forks and drift).",
    inputSchema: objectSchema(),
    readOnly: true,
    run: (ctx) => engine.doctor(ctx),
  },
  {
    name: "init_vault",
    description:
      "Create Learning/.srs/config.json in a vault. Set installSkills to also copy skills into .agents/skills for agents that do not load plugins.",
    inputSchema: objectSchema({
      installSkills: { type: "boolean", default: false },
    }),
    create: true,
    run: (ctx, input) =>
      engine.init(ctx, { skills: input.installSkills === true }),
  },
];

function insidePackage(candidate) {
  const relative = path.relative(PACKAGE_ROOT, path.resolve(candidate));
  return !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Pick the folder to search for a vault, most explicit source first. */
export async function vaultStart(input, session) {
  if (input.vault) return input.vault;
  if (process.env.LEARNING_SRS_VAULT) return process.env.LEARNING_SRS_VAULT;
  const candidates = [
    ...((await session?.roots()) ?? []),
    process.env.CLAUDE_PROJECT_DIR,
    process.cwd(),
  ].filter(Boolean);
  const start = candidates.find((candidate) => !insidePackage(candidate));
  if (!start)
    throw new Error(
      "Could not tell which vault to use: pass `vault`, or set LEARNING_SRS_VAULT.",
    );
  return start;
}

export async function callTool(name, input = {}, session) {
  const tool = TOOLS.find((candidate) => candidate.name === name);
  if (!tool)
    throw Object.assign(new Error(`Unknown tool ${name}`), { code: -32602 });
  const ctx = await engine.openVault(await vaultStart(input, session), {
    allowCreate: tool.create === true,
  });
  return tool.run(ctx, input);
}

function toolListing() {
  return TOOLS.map(({ name, description, inputSchema, readOnly }) => ({
    name,
    description,
    inputSchema,
    annotations: { readOnlyHint: readOnly === true },
  }));
}

export async function handle(message, session) {
  const { id, method, params = {} } = message;
  if (method === "initialize") {
    session?.setClientCapabilities(params.capabilities ?? {});
    const requested = params.protocolVersion;
    return {
      protocolVersion: SUPPORTED_PROTOCOLS.includes(requested)
        ? requested
        : SUPPORTED_PROTOCOLS[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "learning-srs", version: pkg.version },
      instructions:
        "Spaced-repetition store for a Markdown/Obsidian vault. Use next_cards to fetch due cards, quiz the learner without revealing the back, then submit_review once per answer with the card's revision. Never edit Learning/.srs files by hand.",
    };
  }
  if (method === "ping") return {};
  if (method === "notifications/roots/list_changed") {
    session?.forgetRoots();
    return undefined;
  }
  if (method === "tools/list") return { tools: toolListing() };
  if (method === "tools/call") {
    try {
      const result = await callTool(
        params.name,
        params.arguments ?? {},
        session,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        structuredContent: Array.isArray(result) ? { items: result } : result,
      };
    } catch (error) {
      if (error.code === -32602) throw error;
      return {
        content: [{ type: "text", text: `Error: ${error.message}` }],
        isError: true,
      };
    }
  }
  if (id === undefined) return undefined; // notification we do not handle
  throw Object.assign(new Error(`Method not found: ${method}`), {
    code: -32601,
  });
}

/**
 * Per-connection state: the client's capabilities and, when it supports MCP
 * roots, its workspace folders (fetched lazily and cached until the client
 * says they changed).
 */
function createSession(write) {
  let capabilities = {};
  let cachedRoots = null;
  let nextId = 1;
  const pending = new Map();
  return {
    setClientCapabilities(value) {
      capabilities = value;
    },
    forgetRoots() {
      cachedRoots = null;
    },
    async roots() {
      if (!capabilities.roots) return [];
      if (!cachedRoots)
        cachedRoots = this.request("roots/list")
          .then((result) =>
            (result?.roots ?? [])
              .map((root) => root.uri)
              .filter(
                (uri) => typeof uri === "string" && uri.startsWith("file:"),
              )
              .map((uri) => fileURLToPath(uri)),
          )
          .catch(() => []);
      return cachedRoots;
    },
    request(method, params) {
      const id = `learning-srs-${nextId++}`;
      write({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`${method} timed out`));
        }, ROOTS_TIMEOUT_MS);
        pending.set(id, { resolve, reject, timer });
      });
    },
    // Returns true when the message answered one of our requests.
    settle(message) {
      const waiter = pending.get(message.id);
      if (!waiter || message.method !== undefined) return false;
      pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
      return true;
    },
  };
}

export function serve(input = process.stdin, output = process.stdout) {
  const write = (payload) => output.write(`${JSON.stringify(payload)}\n`);
  const session = createSession(write);
  // Tool calls share one lock-protected store; run them one at a time so a
  // burst of calls never contends for the write lock. Replies to our own
  // requests (roots/list) bypass the queue, or a waiting tool call would
  // block the reply it is waiting for.
  let queue = Promise.resolve();
  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on("line", (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      write({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      return;
    }
    if (session.settle(message)) return;
    queue = queue.then(async () => {
      const isRequest = message.id !== undefined && message.id !== null;
      try {
        const result = await handle(message, session);
        if (isRequest) write({ jsonrpc: "2.0", id: message.id, result });
      } catch (error) {
        if (isRequest)
          write({
            jsonrpc: "2.0",
            id: message.id,
            error: { code: error.code ?? -32603, message: error.message },
          });
      }
    });
  });
  return new Promise((resolve) => lines.on("close", () => queue.then(resolve)));
}
