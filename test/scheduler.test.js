import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CONFIG,
  deserializeCard,
  makeScheduler,
  ratingValue,
  serializeFsrs,
} from "../src/scheduler.js";

test("scheduler creates and reviews a serializable card", async () => {
  const scheduler = await makeScheduler(DEFAULT_CONFIG);
  const registeredAt = new Date("2026-01-01T00:00:00.000Z");
  const reviewedAt = new Date("2026-01-01T00:01:00.000Z");
  const fresh = await scheduler.newCard({
    cardId: "test.card",
    now: registeredAt,
  });
  const reviewed = await scheduler.review({
    card: deserializeCard(serializeFsrs(fresh)),
    grade: ratingValue("good"),
    now: reviewedAt,
  });

  assert.equal(reviewed.card.cardId, "test.card");
  assert.equal(reviewed.card.reps, 1);
  assert.ok(reviewed.card.dueAt > reviewedAt);
});
