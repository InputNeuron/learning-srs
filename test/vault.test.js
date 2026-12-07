import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { findVaultRoot } from "../src/paths.js";
import { scanCards } from "../src/cards.js";
import { openVault } from "../src/engine.js";

async function tempDir() {
  return mkdtemp(path.join(os.tmpdir(), "learning-srs-vault-"));
}

const card = (id, prompt, fence = "```", indent = "") =>
  [
    `${indent}${fence}learning-card`,
    `${indent}schema: 1`,
    `${indent}id: ${id}`,
    `${indent}type: basic`,
    `${indent}tags: [test]`,
    `${indent}prompt: ${prompt}`,
    `${indent}reference_answer: Answer.`,
    `${indent}${fence}`,
    "",
  ].join("\n");

test("an Obsidian vault without Git is a vault root", async () => {
  const root = await tempDir();
  try {
    await mkdir(path.join(root, ".obsidian"));
    await mkdir(path.join(root, "Notes", "Deep"), { recursive: true });
    assert.equal(await findVaultRoot(path.join(root, "Notes", "Deep")), root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the nearest vault marker wins over an enclosing Git repository", async () => {
  const root = await tempDir();
  try {
    await mkdir(path.join(root, ".git"));
    const vault = path.join(root, "notes");
    await mkdir(path.join(vault, ".obsidian"), { recursive: true });
    assert.equal(await findVaultRoot(vault), vault);
    assert.equal(await findVaultRoot(root), root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("openVault refuses a folder with no vault marker unless creating", async () => {
  const root = await tempDir();
  try {
    await assert.rejects(openVault(root), /No vault found/);
    const ctx = await openVault(root, { allowCreate: true });
    assert.equal(ctx.root, root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("scanner accepts tilde and indented fences and skips .trash", async () => {
  const root = await tempDir();
  try {
    await mkdir(path.join(root, ".trash"));
    await writeFile(
      path.join(root, "note.md"),
      [
        card("test.backtick", "Backtick?"),
        card("test.tilde", "Tilde?", "~~~"),
        "- A list item",
        card("test.indented", "Indented?", "```", "  "),
      ].join("\n"),
    );
    await writeFile(
      path.join(root, ".trash", "old.md"),
      card("test.trashed", "Trashed?"),
    );
    const result = await scanCards(root);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(
      result.cards.map((c) => c.id),
      ["test.backtick", "test.indented", "test.tilde"],
    );
    assert.equal(result.cards.find((c) => c.id === "test.tilde").line, 10);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("cards quoted inside another code block are documentation, not cards", async () => {
  const root = await tempDir();
  try {
    await writeFile(
      path.join(root, "docs.md"),
      [
        "```text",
        card("test.example", "Example?", "~~~"),
        "```",
        "````markdown",
        card("test.longer-fence", "Longer?"),
        "````",
        card("test.real", "Real?"),
        "~~~learning-card",
        "schema: 1",
      ].join("\n"),
    );
    const result = await scanCards(root);
    assert.deepEqual(
      result.cards.map((c) => c.id),
      ["test.real"],
    );
    assert.match(
      result.errors.join("\n"),
      /docs\.md:\d+: learning-card fence is never closed/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
