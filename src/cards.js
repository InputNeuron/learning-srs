import path from "node:path";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import YAML from "yaml";

const SKIPPED_DIRECTORIES = new Set([
  ".git",
  ".idea",
  ".obsidian",
  ".trash",
  "node_modules",
  "write.lock",
]);
const CARD_ID = /^[a-z0-9][a-z0-9._-]{2,127}$/;
const CARD_TYPES = new Set(["basic", "cloze", "free-recall", "exercise"]);

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, child]) => [key, stable(child)]),
    );
  }
  return value;
}

export function hashCard(card) {
  const authored = {
    schema: card.schema,
    id: card.id,
    type: card.type,
    tags: card.tags,
    prompt: card.prompt,
    reference_answer: card.reference_answer,
    rubric: card.rubric,
    source: card.source,
  };
  return createHash("sha256")
    .update(JSON.stringify(stable(authored)))
    .digest("hex");
}

async function markdownFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
      if (entry.name === ".srs" && path.basename(directory) === "Learning")
        continue;
      files.push(...(await markdownFiles(path.join(directory, entry.name))));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(path.join(directory, entry.name));
    }
  }
  return files.sort();
}

const FENCE_OPEN = /^([ \t]*)(`{3,}|~{3,})(.*)$/;

/**
 * Find top-level fenced blocks whose info string is `learning-card`.
 * Fences follow CommonMark: a block closes on a line of the same fence
 * character at least as long as the opener. Blocks nested inside another
 * fence (for example a documentation example) are not cards.
 */
export function extractCardBlocks(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let open = null;
  for (let index = 0; index < lines.length; index += 1) {
    const current = lines[index];
    if (open) {
      const close = current.match(/^[ \t]*(`{3,}|~{3,})[ \t]*$/);
      if (
        close &&
        close[1][0] === open.marker[0] &&
        close[1].length >= open.marker.length
      ) {
        if (open.isCard)
          blocks.push({
            line: open.line,
            body: open.body
              .map((bodyLine) =>
                bodyLine.startsWith(open.indent)
                  ? bodyLine.slice(open.indent.length)
                  : bodyLine,
              )
              .join("\n"),
          });
        open = null;
      } else open.body.push(current);
      continue;
    }
    const match = current.match(FENCE_OPEN);
    if (!match) continue;
    const [, indent, marker, info] = match;
    // A backtick fence's info string cannot itself contain backticks.
    if (marker[0] === "`" && info.includes("`")) continue;
    open = {
      indent,
      marker,
      line: index + 1,
      isCard: info.trim().split(/\s+/)[0] === "learning-card",
      body: [],
    };
  }
  if (open?.isCard) blocks.push({ line: open.line, body: null });
  return blocks;
}

function validateCard(raw, location) {
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { errors: [`${location}: card block must be a YAML object`] };
  }
  if (raw.schema !== 1) errors.push(`${location}: schema must be 1`);
  if (typeof raw.id !== "string" || !CARD_ID.test(raw.id))
    errors.push(`${location}: id must match ${CARD_ID}`);
  if (!CARD_TYPES.has(raw.type))
    errors.push(
      `${location}: type must be one of ${[...CARD_TYPES].join(", ")}`,
    );
  if (typeof raw.prompt !== "string" || raw.prompt.trim().length < 3)
    errors.push(`${location}: prompt must contain at least 3 characters`);
  if (
    typeof raw.reference_answer !== "string" ||
    raw.reference_answer.trim().length < 1
  )
    errors.push(`${location}: reference_answer is required`);
  if (
    !Array.isArray(raw.tags) ||
    raw.tags.some((tag) => typeof tag !== "string" || !tag.trim())
  )
    errors.push(`${location}: tags must be an array of non-empty strings`);
  if (
    raw.rubric !== undefined &&
    (!Array.isArray(raw.rubric) ||
      raw.rubric.some((item) => typeof item !== "string"))
  )
    errors.push(`${location}: rubric must be an array of strings`);
  if (
    raw.source !== undefined &&
    (!Array.isArray(raw.source) ||
      raw.source.some((item) => typeof item !== "string"))
  )
    errors.push(`${location}: source must be an array of strings`);
  return { errors };
}

export async function scanCards(root) {
  const files = await markdownFiles(root);
  const cards = [];
  const errors = [];

  for (const file of files) {
    const text = await readFile(file, "utf8");
    for (const { line, body } of extractCardBlocks(text)) {
      const relativeFile = path.relative(root, file);
      const location = `${relativeFile}:${line}`;
      if (body === null) {
        errors.push(`${location}: learning-card fence is never closed`);
        continue;
      }
      let raw;
      try {
        raw = YAML.parse(body);
      } catch (error) {
        errors.push(`${location}: invalid YAML: ${error.message}`);
        continue;
      }
      const result = validateCard(raw, location);
      errors.push(...result.errors);
      if (result.errors.length === 0) {
        const card = {
          schema: raw.schema,
          id: raw.id,
          type: raw.type,
          tags: [...new Set(raw.tags.map((tag) => tag.trim()))].sort(),
          prompt: raw.prompt.trim(),
          reference_answer: raw.reference_answer.trim(),
          rubric: raw.rubric ?? [],
          source: raw.source ?? [],
          file: relativeFile,
          line,
        };
        card.contentHash = hashCard(card);
        cards.push(card);
      }
    }
  }

  const ids = new Map();
  const prompts = new Map();
  for (const card of cards) {
    if (ids.has(card.id))
      errors.push(
        `duplicate card id ${card.id}: ${ids.get(card.id)} and ${card.file}:${card.line}`,
      );
    else ids.set(card.id, `${card.file}:${card.line}`);
    const normalizedPrompt = card.prompt.toLowerCase().replace(/\s+/g, " ");
    if (prompts.has(normalizedPrompt))
      errors.push(
        `duplicate prompt: ${prompts.get(normalizedPrompt)} and ${card.file}:${card.line}`,
      );
    else prompts.set(normalizedPrompt, `${card.file}:${card.line}`);
  }
  return { cards: cards.sort((a, b) => a.id.localeCompare(b.id)), errors };
}
