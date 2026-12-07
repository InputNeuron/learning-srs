---
name: study-topic
description: Run an interactive spaced-repetition study session from this vault's learning cards and record every rating in the FSRS event log. Use when the user asks to study, review due material, practice a topic, or record a learning attempt.
---

# Study a topic

Use the `learning-srs` MCP tools when they are available. Otherwise run the same operations through the CLI: `npm run learn -- <command> --json` (or `npx learning-srs <command> --json`). The steps name the MCP tool first and the CLI command in parentheses. If a tool reports that it cannot tell which vault to use, call it again with `vault` set to the absolute path of the current workspace.

1. Sync authored cards: `scan_cards` (`cards scan`).
2. Fetch due cards: `next_cards` with `limit: 10` (`deck --limit 10`). If none are due, say so and offer a new-card or topic-focused practice session; do not fabricate a due review.
3. Keep each card's `id` and `revision` in working context, never in visible text. If the host offers a native flashcard UI, treat it as presentation only: its check/cross state is not scheduling data.
4. Review one card at a time. Show the front without the back or rubric, and ask for an answer before revealing anything.
5. Assess the response against the back and rubric. Briefly explain omissions or misconceptions, and keep the learner's exact response.
6. Recommend one FSRS rating:
   - `again`: incorrect or unable to retrieve
   - `hard`: correct only with major hesitation or meaningful gaps
   - `good`: correct with normal effort
   - `easy`: immediate, confident, and complete
7. Let the learner override the rating. Immediately record it with `submit_review` (`review --stdin`, JSON on stdin): `cardId`, `rating`, `expectedRevision`, the exact `response`, and a concise `assessment`. Do not batch writes until the end.
8. Continue until the learner stops or no due cards remain. Finish with `status` and summarize attempts, ratings, and the next due time. If the vault is a Git repository, offer to commit the new files under `Learning/.srs/`.

The append-only event log is authoritative. Never hand-edit scheduling state or review events. On a revision conflict, fetch the cards again before recording.
