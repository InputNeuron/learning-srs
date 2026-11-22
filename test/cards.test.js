import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanCards } from "../src/cards.js";

test("scanCards parses a valid learning card", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "learning-srs-"));
  await writeFile(
    path.join(root, "note.md"),
    `# Note\n\n\`\`\`learning-card\nschema: 1\nid: test-card\ntype: basic\ntags: [test]\nprompt: Why?\nreference_answer: Because.\n\`\`\`\n`,
  );
  const result = await scanCards(root);
  assert.deepEqual(result.errors, []);
  assert.equal(result.cards[0].id, "test-card");
});

test("scanCards rejects duplicate ids", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "learning-srs-"));
  const block = `\`\`\`learning-card\nschema: 1\nid: duplicate-card\ntype: basic\ntags: [test]\nprompt: PLACEHOLDER\nreference_answer: Answer.\n\`\`\``;
  await writeFile(
    path.join(root, "one.md"),
    block.replace("PLACEHOLDER", "One?"),
  );
  await writeFile(
    path.join(root, "two.md"),
    block.replace("PLACEHOLDER", "Two?"),
  );
  const result = await scanCards(root);
  assert.match(result.errors.join("\n"), /duplicate card id/);
});
