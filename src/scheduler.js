import { createHash } from "node:crypto";
import { DefaultScheduler, Rating } from "ts-fsrs";
import { canonicalJson } from "./store.js";

export const DEFAULT_CONFIG = {
  schemaVersion: 1,
  scheduler: {
    version: "FSRS-7",
    desiredRetention: 0.9,
    enableShortTerm: true,
    learningSteps: ["1m", "10m"],
    relearningSteps: ["10m"],
    enableFuzz: false,
    maximumInterval: 36500,
  },
};

export function configHash(config) {
  return createHash("sha256").update(canonicalJson(config)).digest("hex");
}

export async function makeScheduler(config) {
  return DefaultScheduler(config.scheduler);
}

export function serializeFsrs(value) {
  return JSON.parse(JSON.stringify(value));
}

export function deserializeCard(card) {
  return {
    ...card,
    dueAt: new Date(card.dueAt),
    lastReviewAt: card.lastReviewAt ? new Date(card.lastReviewAt) : null,
  };
}

export function ratingValue(value) {
  const normalized = String(value).toLowerCase();
  const ratings = {
    again: Rating.Again,
    hard: Rating.Hard,
    good: Rating.Good,
    easy: Rating.Easy,
  };
  if (!(normalized in ratings))
    throw new Error("rating must be again, hard, good, or easy");
  return ratings[normalized];
}
