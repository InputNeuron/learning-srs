#!/usr/bin/env node
import path from "node:path";
import { access, cp, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { scanCards } from "./cards.js";
import { findRepositoryRoot, learningPaths } from "./paths.js";
import {
  DEFAULT_CONFIG,
  configHash,
  deserializeCard,
  makeScheduler,
  ratingValue,
  serializeFsrs,
} from "./scheduler.js";
import {
  appendEvent,
  canonicalJson,
  ensureStore,
  listJsonFiles,
  readJson,
  stateFile,
  withStoreLock,
  writeJsonAtomic,
} from "./store.js";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const valueAfter = (flag) => {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
};
const emit = (value) =>
  process.stdout.write(
    has("--json") ? canonicalJson(value) : `${format(value)}\n`,
  );
const format = (value) =>
  typeof value === "string" ? value : JSON.stringify(value, null, 2);
const skillTemplates = fileURLToPath(new URL("../skills", import.meta.url));

async function exists(candidate) {
  try {
    await access(candidate);
    return true;
  } catch {
    return false;
  }
}

async function context() {
  const root = await findRepositoryRoot();
  const paths = learningPaths(root);
  await ensureStore(paths);
  const config = await readJson(paths.config, DEFAULT_CONFIG);
  return { root, paths, config };
}

async function definitions(root) {
  const result = await scanCards(root);
  if (result.errors.length) throw new Error(result.errors.join("\n"));
  return result.cards;
}

async function loadStates(paths) {
  const files = await listJsonFiles(paths.cards);
  return Promise.all(files.map((file) => readJson(file)));
}

function registeredState(card, event, fsrs, config) {
  return {
    schemaVersion: 1,
    cardId: card.id,
    contentHash: card.contentHash,
    source: { file: card.file, line: card.line },
    revision: event.revision,
    throughEvent: event.eventId,
    scheduler: { ...config.scheduler, configHash: configHash(config) },
    fsrs: serializeFsrs(fsrs),
  };
}

async function makeRegistration(card, previous, config, now, scheduler, kind) {
  const revision = (previous?.revision ?? 0) + 1;
  const event = {
    schemaVersion: 1,
    eventId: randomUUID(),
    type: kind,
    cardId: card.id,
    occurredAt: now.toISOString(),
    revision,
    parentEventId: previous?.throughEvent ?? null,
    contentHash: card.contentHash,
    source: { file: card.file, line: card.line },
  };
  const fsrs = previous
    ? previous.fsrs
    : await scheduler.newCard({ cardId: card.id, now });
  return { event, state: registeredState(card, event, fsrs, config) };
}

async function commandInit(ctx) {
  if (!(await readJson(ctx.paths.config, null)))
    await writeJsonAtomic(ctx.paths.config, DEFAULT_CONFIG);
  const installedSkills = [];
  const skippedSkills = [];
  const skillsRoot = path.join(ctx.root, ".agents", "skills");
  await mkdir(skillsRoot, { recursive: true });
  for (const name of ["author-learning-cards", "study-topic"]) {
    const target = path.join(skillsRoot, name);
    if ((await exists(target)) && !has("--force")) {
      skippedSkills.push(name);
      continue;
    }
    await cp(path.join(skillTemplates, name), target, {
      recursive: true,
      force: true,
    });
    installedSkills.push(name);
  }
  emit({
    initialized: path.relative(ctx.root, ctx.paths.store),
    scheduler: DEFAULT_CONFIG.scheduler.version,
    installedSkills,
    skippedSkills,
  });
}

async function commandValidate(ctx) {
  const result = await scanCards(ctx.root);
  if (result.errors.length) throw new Error(result.errors.join("\n"));
  emit({ valid: true, cards: result.cards.length });
}

async function commandList(ctx) {
  const cards = await definitions(ctx.root);
  emit(
    cards.map(
      ({ reference_answer: _answer, rubric: _rubric, ...card }) => card,
    ),
  );
}

async function commandScan(ctx) {
  const cards = await definitions(ctx.root);
  const scheduler = await makeScheduler(ctx.config);
  const now = new Date();
  const changes = [];
  await withStoreLock(ctx.paths, async () => {
    for (const card of cards) {
      const previous = await readJson(stateFile(ctx.paths, card.id), null);
      if (previous?.contentHash === card.contentHash) continue;
      const kind = previous ? "card_content_changed" : "card_registered";
      const { event, state } = await makeRegistration(
        card,
        previous,
        ctx.config,
        now,
        scheduler,
        kind,
      );
      await appendEvent(ctx.paths, event);
      await writeJsonAtomic(stateFile(ctx.paths, card.id), state);
      changes.push({ cardId: card.id, type: kind, revision: state.revision });
    }
  });
  emit({ scanned: cards.length, changes });
}

async function dueCards(ctx) {
  const cards = await definitions(ctx.root);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const now = Date.now();
  const states = await loadStates(ctx.paths);
  return states
    .filter(
      (state) =>
        byId.has(state.cardId) && new Date(state.fsrs.dueAt).getTime() <= now,
    )
    .sort(
      (a, b) =>
        new Date(a.fsrs.dueAt) - new Date(b.fsrs.dueAt) ||
        a.cardId.localeCompare(b.cardId),
    )
    .map((state) => {
      const card = byId.get(state.cardId);
      return {
        cardId: card.id,
        type: card.type,
        tags: card.tags,
        prompt: card.prompt,
        dueAt: state.fsrs.dueAt,
        revision: state.revision,
      };
    });
}

async function commandDue(ctx) {
  const due = await dueCards(ctx);
  const limit = Number(valueAfter("--limit") ?? due.length);
  emit(due.slice(0, limit));
}

async function commandDeck(ctx) {
  const due = await dueCards(ctx);
  const limit = Number(valueAfter("--limit") ?? due.length);
  if (!Number.isInteger(limit) || limit < 0)
    throw new Error("--limit must be a non-negative integer");
  const definitionsById = new Map(
    (await definitions(ctx.root)).map((card) => [card.id, card]),
  );
  emit({
    cards: due.slice(0, limit).map((scheduled) => {
      const card = definitionsById.get(scheduled.cardId);
      return {
        id: card.id,
        type: card.type,
        tags: card.tags,
        front: card.prompt,
        back: card.reference_answer,
        rubric: card.rubric,
        source: card.source,
        revision: scheduled.revision,
        dueAt: scheduled.dueAt,
      };
    }),
  });
}

async function commandNext(ctx) {
  const due = await dueCards(ctx);
  if (!due.length) return emit({ card: null });
  const definitionsById = new Map(
    (await definitions(ctx.root)).map((card) => [card.id, card]),
  );
  const card = definitionsById.get(due[0].cardId);
  emit({
    card: {
      id: card.id,
      type: card.type,
      tags: card.tags,
      prompt: card.prompt,
      rubric: card.rubric,
      source: card.source,
    },
    revision: due[0].revision,
    dueAt: due[0].dueAt,
  });
}

async function readStdinJson() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  if (!text.trim()) throw new Error("review requires a JSON object on stdin");
  return JSON.parse(text);
}

async function commandReview(ctx) {
  const input = await readStdinJson();
  if (typeof input.cardId !== "string") throw new Error("cardId is required");
  const cards = await definitions(ctx.root);
  const card = cards.find((candidate) => candidate.id === input.cardId);
  if (!card) throw new Error(`Unknown card ${input.cardId}`);
  const now = input.occurredAt ? new Date(input.occurredAt) : new Date();
  if (Number.isNaN(now.getTime()))
    throw new Error("occurredAt must be an ISO date");
  let result;
  await withStoreLock(ctx.paths, async () => {
    const previous = await readJson(stateFile(ctx.paths, card.id), null);
    if (!previous)
      throw new Error(`Card ${card.id} is not registered; run cards scan`);
    if (previous.contentHash !== card.contentHash)
      throw new Error(
        `Card ${card.id} changed; run cards scan before reviewing it`,
      );
    if (
      input.expectedRevision !== undefined &&
      input.expectedRevision !== previous.revision
    )
      throw new Error(
        `Revision conflict: expected ${input.expectedRevision}, found ${previous.revision}`,
      );
    const scheduler = await makeScheduler(ctx.config);
    const reviewed = await scheduler.review({
      card: deserializeCard(previous.fsrs),
      grade: ratingValue(input.rating),
      now,
    });
    const event = {
      schemaVersion: 1,
      eventId: randomUUID(),
      type: "review_recorded",
      cardId: card.id,
      occurredAt: now.toISOString(),
      revision: previous.revision + 1,
      parentEventId: previous.throughEvent,
      contentHash: card.contentHash,
      rating: String(input.rating).toLowerCase(),
      response: input.response ?? null,
      assessment: input.assessment ?? null,
      revlog: serializeFsrs(reviewed.revlog),
    };
    const state = registeredState(card, event, reviewed.card, ctx.config);
    await appendEvent(ctx.paths, event);
    await writeJsonAtomic(stateFile(ctx.paths, card.id), state);
    result = {
      cardId: card.id,
      rating: event.rating,
      revision: state.revision,
      dueAt: state.fsrs.dueAt,
      eventId: event.eventId,
    };
  });
  emit(result);
}

async function replay(ctx) {
  const cards = await definitions(ctx.root);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const files = await listJsonFiles(ctx.paths.events);
  const events = await Promise.all(files.map((file) => readJson(file)));
  events.sort(
    (a, b) =>
      a.occurredAt.localeCompare(b.occurredAt) ||
      a.eventId.localeCompare(b.eventId),
  );
  const states = new Map();
  const scheduler = await makeScheduler(ctx.config);
  for (const event of events) {
    const card = byId.get(event.cardId);
    if (!card)
      throw new Error(
        `Event ${event.eventId} references missing card ${event.cardId}`,
      );
    const previous = states.get(card.id);
    if ((previous?.throughEvent ?? null) !== event.parentEventId)
      throw new Error(
        `Fork or missing event before ${event.eventId} for ${card.id}`,
      );
    if ((previous?.revision ?? 0) + 1 !== event.revision)
      throw new Error(`Invalid revision in ${event.eventId}`);
    if (
      event.type === "card_registered" ||
      event.type === "card_content_changed"
    ) {
      const fsrs = previous
        ? previous.fsrs
        : await scheduler.newCard({
            cardId: card.id,
            now: new Date(event.occurredAt),
          });
      states.set(
        card.id,
        registeredState(
          {
            ...card,
            contentHash: event.contentHash,
            file: event.source.file,
            line: event.source.line,
          },
          event,
          fsrs,
          ctx.config,
        ),
      );
    } else if (event.type === "review_recorded") {
      if (!previous)
        throw new Error(`Review ${event.eventId} occurs before registration`);
      const reviewed = await scheduler.review({
        card: deserializeCard(previous.fsrs),
        grade: ratingValue(event.rating),
        now: new Date(event.occurredAt),
      });
      states.set(
        card.id,
        registeredState(
          {
            ...card,
            contentHash: previous.contentHash,
            file: previous.source.file,
            line: previous.source.line,
          },
          event,
          reviewed.card,
          ctx.config,
        ),
      );
    } else throw new Error(`Unknown event type ${event.type}`);
  }
  return { states, eventCount: events.length };
}

async function commandRebuild(ctx, check = has("--check")) {
  const { states, eventCount } = await replay(ctx);
  const drift = [];
  for (const [cardId, expected] of states) {
    const current = await readJson(stateFile(ctx.paths, cardId), null);
    if (canonicalJson(current) !== canonicalJson(expected)) drift.push(cardId);
    if (!check) await writeJsonAtomic(stateFile(ctx.paths, cardId), expected);
  }
  const projected = await loadStates(ctx.paths);
  for (const state of projected)
    if (!states.has(state.cardId)) drift.push(state.cardId);
  if (check && drift.length)
    throw new Error(`Projection drift: ${[...new Set(drift)].join(", ")}`);
  emit({
    events: eventCount,
    cards: states.size,
    drift: [...new Set(drift)],
    mode: check ? "check" : "write",
  });
}

async function commandStatus(ctx) {
  const due = await dueCards(ctx);
  const states = await loadStates(ctx.paths);
  emit({
    registered: states.length,
    due: due.length,
    nextDueAt: due[0]?.dueAt ?? null,
  });
}

async function commandDoctor(ctx) {
  const cardScan = await scanCards(ctx.root);
  if (cardScan.errors.length) throw new Error(cardScan.errors.join("\n"));
  const { states, eventCount } = await replay(ctx);
  const drift = [];
  for (const [cardId, expected] of states) {
    const current = await readJson(stateFile(ctx.paths, cardId), null);
    if (canonicalJson(current) !== canonicalJson(expected)) drift.push(cardId);
  }
  for (const state of await loadStates(ctx.paths))
    if (!states.has(state.cardId)) drift.push(state.cardId);
  if (drift.length)
    throw new Error(`Projection drift: ${[...new Set(drift)].join(", ")}`);
  emit({
    healthy: true,
    authoredCards: cardScan.cards.length,
    registeredCards: states.size,
    events: eventCount,
  });
}

async function commandHistory(ctx) {
  const cardId = args[1];
  if (!cardId) throw new Error("history requires a card id");
  const files = await listJsonFiles(ctx.paths.events);
  const events = (await Promise.all(files.map((file) => readJson(file))))
    .filter((event) => event.cardId === cardId)
    .sort((a, b) => a.revision - b.revision);
  emit(events);
}

function usage() {
  return `Usage: learning-srs <command> [--json]\n\nCommands:\n  init [--force]\n  cards validate|list|scan\n  due [--limit N]\n  deck [--limit N]\n  next\n  review --stdin\n  rebuild [--check]\n  status\n  history CARD_ID\n  doctor`;
}

async function main() {
  if (has("--help") || !args.length)
    return process.stdout.write(`${usage()}\n`);
  const ctx = await context();
  if (args[0] === "init") return commandInit(ctx);
  if (args[0] === "cards" && args[1] === "validate")
    return commandValidate(ctx);
  if (args[0] === "cards" && args[1] === "list") return commandList(ctx);
  if (args[0] === "cards" && args[1] === "scan") return commandScan(ctx);
  if (args[0] === "due") return commandDue(ctx);
  if (args[0] === "deck") return commandDeck(ctx);
  if (args[0] === "next") return commandNext(ctx);
  if (args[0] === "review") return commandReview(ctx);
  if (args[0] === "rebuild") return commandRebuild(ctx);
  if (args[0] === "status") return commandStatus(ctx);
  if (args[0] === "history") return commandHistory(ctx);
  if (args[0] === "doctor") return commandDoctor(ctx);
  throw new Error(usage());
}

main().catch((error) => {
  process.stderr.write(
    `${has("--json") ? canonicalJson({ error: error.message }) : `Error: ${error.message}\n`}`,
  );
  process.exitCode = 1;
});
