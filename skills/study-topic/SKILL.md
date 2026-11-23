---
name: study-topic
description: Run an interactive spaced-repetition study session using this repository's learning cards, ChatGPT flashcards when available, custom answers, and the FSRS event log. Use when the user asks to study, review due material, practice a topic, or record a learning attempt.
---

# Study a topic

1. Run `npm run learn -- cards scan --json` so authored cards and projections are synchronized.
2. Run `npm run learn -- deck --limit 10 --json`. If no cards are due, say so and offer a new-card or topic-focused practice session; do not fabricate a due review.
3. When the host supports ChatGPT's native flashcard UI, create one deck from the returned `front` and `back` values. Keep each card's `id` and `revision` in the working context, not in the visible card text. Treat the native deck as presentation only: its library state and binary check/cross controls are not scheduling data.
4. Review one card at a time. Show the front without exposing the back or rubric, and ask the learner to type a custom answer before flipping or revealing it. If the host cannot create the native UI, use the same protocol conversationally.
5. Assess the response against the back and rubric. Briefly explain omissions or misconceptions, and preserve the learner's exact response.
6. Recommend one FSRS rating:
   - `again`: incorrect or unable to retrieve
   - `hard`: correct only with major hesitation or meaningful gaps
   - `good`: correct with normal effort
   - `easy`: immediate, confident, and complete
7. Let the learner override the recommendation. Immediately pipe a JSON object containing `cardId`, `rating`, the exact custom `response`, a concise `assessment`, and the card's `expectedRevision` into `npm run learn -- review --stdin --json`. Do not defer writes until the end of the deck.
8. Remove the reviewed card from the active deck mapping and continue until the learner stops or no due cards remain. At the end, run `npm run learn -- status --json` and summarize attempts, ratings, and next due time.

The append-only event log is authoritative. Never infer a rating from ChatGPT's native ✔️/❌ state, hand-edit scheduling state, or hand-edit review events. If a revision conflict occurs, fetch the deck again before recording.
