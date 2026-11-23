import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));

function run(cwd, args, stdin = "") {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], {
      cwd,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve(stdout) : reject(new Error(stderr)),
    );
    child.stdin.end(stdin);
  });
}

test("CLI records a review and rebuilds the projection from events", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "learning-srs-"));
  try {
    await mkdir(path.join(root, ".git"));
    await writeFile(
      path.join(root, "topic.md"),
      `\`\`\`learning-card
schema: 1
id: test.atomic-card
type: basic
tags: [test]
prompt: What is the answer?
reference_answer: Forty-two.
rubric: [Says forty-two]
source: [topic.md]
\`\`\`\n`,
    );

    await run(root, ["init", "--json"]);
    assert.equal(
      await readFile(
        path.join(root, ".agents/skills/study-topic/SKILL.md"),
        "utf8",
      ).then(Boolean),
      true,
    );
    const scan = JSON.parse(await run(root, ["cards", "scan", "--json"]));
    assert.equal(scan.changes[0].type, "card_registered");
    const deck = JSON.parse(
      await run(root, ["deck", "--limit", "10", "--json"]),
    );
    assert.equal(deck.cards.length, 1);
    assert.equal(deck.cards[0].front, "What is the answer?");
    assert.equal(deck.cards[0].back, "Forty-two.");
    assert.equal(deck.cards[0].revision, 1);
    const next = JSON.parse(await run(root, ["next", "--json"]));
    assert.equal(next.card.id, "test.atomic-card");
    const review = JSON.parse(
      await run(
        root,
        ["review", "--stdin", "--json"],
        JSON.stringify({
          cardId: next.card.id,
          rating: "good",
          expectedRevision: next.revision,
          response: "Forty-two.",
          assessment: "Correct and complete.",
        }),
      ),
    );
    assert.equal(review.revision, 2);
    const rebuilt = JSON.parse(
      await run(root, ["rebuild", "--check", "--json"]),
    );
    assert.deepEqual(rebuilt.drift, []);
    const state = JSON.parse(
      await readFile(
        path.join(root, "Learning/.srs/cards/test.atomic-card.json"),
        "utf8",
      ),
    );
    assert.equal(state.revision, 2);
    const history = JSON.parse(
      await run(root, ["history", "test.atomic-card", "--json"]),
    );
    assert.equal(history[1].response, "Forty-two.");
    assert.equal(history[1].assessment, "Correct and complete.");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
