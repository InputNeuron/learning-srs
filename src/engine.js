import path from "node:path";
import { access, cp, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { scanCards } from "./cards.js";
import { findVaultRoot, learningPaths } from "./paths.js";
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

export const SKILL_TEMPLATES = fileURLToPath(
  new URL("../skills", import.meta.url),
);
// Skills that `init --skills` copies into a vault for agents that read
// repo-local skills (e.g. Codex). Plugin installs load them from the plugin.
export const VAULT_SKILLS = ["author-learning-cards", "study-topic"];

async function exists(candidate) {
  try {
    await access(candidate);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve the vault that contains `start` and load its configuration.
 * Throws when no vault marker exists unless `allowCreate` is set, in which
 * case `start` itself becomes the vault root (used by `init`).
 */
export async function openVault(
  start = process.cwd(),
  { allowCreate = false } = {},
) {
  let root = await findVaultRoot(start);
  if (!root) {
    if (!allowCreate)
      throw new Error(
        `No vault found at or above ${path.resolve(start)}. Run init there, or point at a folder containing .obsidian, .git, or Learning/.srs/config.json.`,
      );
    root = path.resolve(start);
  }
  const paths = learningPaths(root);
  const config = await readJson(paths.config, DEFAULT_CONFIG);
  return { root, paths, config };
}

export async function definitions(ctx) {
  const result = await scanCards(ctx.root);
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

export async function init(ctx, { skills = true, force = false } = {}) {
  await ensureStore(ctx.paths);
  if (!(await readJson(ctx.paths.config, null)))
    await writeJsonAtomic(ctx.paths.config, DEFAULT_CONFIG);
  const installedSkills = [];
  const skippedSkills = [];
  if (skills) {
    const skillsRoot = path.join(ctx.root, ".agents", "skills");
    await mkdir(skillsRoot, { recursive: true });
    for (const name of VAULT_SKILLS) {
      const target = path.join(skillsRoot, name);
      if ((await exists(target)) && !force) {
        skippedSkills.push(name);
        continue;
      }
      await cp(path.join(SKILL_TEMPLATES, name), target, {
        recursive: true,
        force: true,
      });
      installedSkills.push(name);
    }
  }
  return {
    initialized: path.relative(ctx.root, ctx.paths.store),
    scheduler: DEFAULT_CONFIG.scheduler.version,
    installedSkills,
    skippedSkills,
  };
}

export async function validate(ctx) {
  const result = await scanCards(ctx.root);
  if (result.errors.length) throw new Error(result.errors.join("\n"));
  return { valid: true, cards: result.cards.length };
}

export async function list(ctx) {
  const cards = await definitions(ctx);
  return cards.map(
    ({ reference_answer: _answer, rubric: _rubric, ...card }) => card,
  );
}

export async function scan(ctx) {
  const cards = await definitions(ctx);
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
  return { scanned: cards.length, changes };
}

async function dueWithDefinitions(ctx, now = Date.now()) {
  const cards = await definitions(ctx);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const states = await loadStates(ctx.paths);
  const due = states
    .filter(
      (state) =>
        byId.has(state.cardId) && new Date(state.fsrs.dueAt).getTime() <= now,
    )
    .sort(
      (a, b) =>
        new Date(a.fsrs.dueAt) - new Date(b.fsrs.dueAt) ||
        a.cardId.localeCompare(b.cardId),
    );
  return { due, byId };
}

function parseLimit(limit, fallback) {
  if (limit === undefined || limit === null) return fallback;
  const value = Number(limit);
  if (!Number.isInteger(value) || value < 0)
    throw new Error("limit must be a non-negative integer");
  return value;
}

export async function due(ctx, { limit } = {}) {
  const { due: states, byId } = await dueWithDefinitions(ctx);
  return states.slice(0, parseLimit(limit, states.length)).map((state) => {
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

export async function deck(ctx, { limit } = {}) {
  const { due: states, byId } = await dueWithDefinitions(ctx);
  return {
    cards: states.slice(0, parseLimit(limit, states.length)).map((state) => {
      const card = byId.get(state.cardId);
      return {
        id: card.id,
        type: card.type,
        tags: card.tags,
        front: card.prompt,
        back: card.reference_answer,
        rubric: card.rubric,
        source: card.source,
        revision: state.revision,
        dueAt: state.fsrs.dueAt,
      };
    }),
  };
}

export async function next(ctx) {
  const { due: states, byId } = await dueWithDefinitions(ctx);
  if (!states.length) return { card: null };
  const card = byId.get(states[0].cardId);
  return {
    card: {
      id: card.id,
      type: card.type,
      tags: card.tags,
      prompt: card.prompt,
      rubric: card.rubric,
      source: card.source,
    },
    revision: states[0].revision,
    dueAt: states[0].fsrs.dueAt,
  };
}

export async function review(ctx, input, { requireRevision = false } = {}) {
  if (!input || typeof input !== "object")
    throw new Error("review requires a JSON object");
  if (typeof input.cardId !== "string") throw new Error("cardId is required");
  if (requireRevision && !Number.isInteger(input.expectedRevision))
    throw new Error("expectedRevision is required");
  const cards = await definitions(ctx);
  const card = cards.find((candidate) => candidate.id === input.cardId);
  if (!card) throw new Error(`Unknown card ${input.cardId}`);
  const now = input.occurredAt ? new Date(input.occurredAt) : new Date();
  if (Number.isNaN(now.getTime()))
    throw new Error("occurredAt must be an ISO date");
  const grade = ratingValue(input.rating);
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
      grade,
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
  return result;
}

export async function replay(ctx) {
  const cards = await definitions(ctx);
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

async function projectionDrift(ctx, states) {
  const drift = [];
  for (const [cardId, expected] of states) {
    const current = await readJson(stateFile(ctx.paths, cardId), null);
    if (canonicalJson(current) !== canonicalJson(expected)) drift.push(cardId);
  }
  for (const state of await loadStates(ctx.paths))
    if (!states.has(state.cardId)) drift.push(state.cardId);
  return [...new Set(drift)];
}

export async function rebuild(ctx, { check = false } = {}) {
  const { states, eventCount } = await replay(ctx);
  const drift = await projectionDrift(ctx, states);
  if (check && drift.length)
    throw new Error(`Projection drift: ${drift.join(", ")}`);
  if (!check)
    await withStoreLock(ctx.paths, async () => {
      for (const [cardId, expected] of states)
        await writeJsonAtomic(stateFile(ctx.paths, cardId), expected);
    });
  return {
    events: eventCount,
    cards: states.size,
    drift,
    mode: check ? "check" : "write",
  };
}

export async function status(ctx) {
  const { due: states } = await dueWithDefinitions(ctx);
  const registered = await loadStates(ctx.paths);
  return {
    registered: registered.length,
    due: states.length,
    nextDueAt: states[0]?.fsrs.dueAt ?? null,
  };
}

export async function doctor(ctx) {
  const cardScan = await scanCards(ctx.root);
  if (cardScan.errors.length) throw new Error(cardScan.errors.join("\n"));
  const { states, eventCount } = await replay(ctx);
  const drift = await projectionDrift(ctx, states);
  if (drift.length) throw new Error(`Projection drift: ${drift.join(", ")}`);
  return {
    healthy: true,
    authoredCards: cardScan.cards.length,
    registeredCards: states.size,
    events: eventCount,
  };
}

export async function history(ctx, cardId) {
  if (!cardId) throw new Error("history requires a card id");
  const files = await listJsonFiles(ctx.paths.events);
  return (await Promise.all(files.map((file) => readJson(file))))
    .filter((event) => event.cardId === cardId)
    .sort((a, b) => a.revision - b.revision);
}
