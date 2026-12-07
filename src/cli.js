#!/usr/bin/env node
import { canonicalJson } from "./store.js";
import * as engine from "./engine.js";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const valueAfter = (flag) => {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
};
const format = (value) =>
  typeof value === "string" ? value : JSON.stringify(value, null, 2);
const emit = (value) =>
  process.stdout.write(
    has("--json") ? canonicalJson(value) : `${format(value)}\n`,
  );

async function readStdinJson() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  if (!text.trim()) throw new Error("review requires a JSON object on stdin");
  return JSON.parse(text);
}

function usage() {
  return `Usage: learning-srs <command> [--json] [--vault PATH]\n\nCommands:\n  init [--force] [--no-skills]\n  cards validate|list|scan\n  due [--limit N]\n  deck [--limit N]\n  next\n  review --stdin\n  rebuild [--check]\n  status\n  history CARD_ID\n  doctor\n  mcp            run the MCP server on stdio`;
}

async function main() {
  if (has("--help") || !args.length)
    return process.stdout.write(`${usage()}\n`);
  if (args[0] === "mcp") {
    const { serve } = await import("./mcp.js");
    return serve();
  }
  const start =
    valueAfter("--vault") || process.env.LEARNING_SRS_VAULT || process.cwd();
  const ctx = await engine.openVault(start, {
    allowCreate: args[0] === "init",
  });
  const limit = valueAfter("--limit");
  const [command, sub] = args;
  if (command === "init")
    return emit(
      await engine.init(ctx, {
        skills: !has("--no-skills"),
        force: has("--force"),
      }),
    );
  if (command === "cards" && sub === "validate")
    return emit(await engine.validate(ctx));
  if (command === "cards" && sub === "list")
    return emit(await engine.list(ctx));
  if (command === "cards" && sub === "scan")
    return emit(await engine.scan(ctx));
  if (command === "due") return emit(await engine.due(ctx, { limit }));
  if (command === "deck") return emit(await engine.deck(ctx, { limit }));
  if (command === "next") return emit(await engine.next(ctx));
  if (command === "review")
    return emit(await engine.review(ctx, await readStdinJson()));
  if (command === "rebuild")
    return emit(await engine.rebuild(ctx, { check: has("--check") }));
  if (command === "status") return emit(await engine.status(ctx));
  if (command === "history") return emit(await engine.history(ctx, sub));
  if (command === "doctor") return emit(await engine.doctor(ctx));
  throw new Error(usage());
}

main().catch((error) => {
  process.stderr.write(
    `${has("--json") ? canonicalJson({ error: error.message }) : `Error: ${error.message}\n`}`,
  );
  process.exitCode = 1;
});
