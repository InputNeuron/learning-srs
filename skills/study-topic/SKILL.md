---
name: study-topic
description: Run an interactive spaced-repetition study session using this repository's learning cards and FSRS schedule. Use when the user asks to study, review due material, practice a topic, or record a learning attempt.
---

# Study a topic

1. Run `npm run learn -- cards scan --json` so authored cards and projections are synchronized.
2. Run `npm run learn -- next --json`. If no card is due, say so and offer a new-card or topic-focused practice session; do not fabricate a due review.
3. Present only the prompt. Do not reveal the reference answer or rubric before the learner attempts it.
4. After the response, read the card's source note when needed. Assess the response against the reference answer and rubric. Briefly explain omissions or misconceptions.
5. Recommend one FSRS rating:
   - `again`: incorrect or unable to retrieve
   - `hard`: correct only with major hesitation or meaningful gaps
   - `good`: correct with normal effort
   - `easy`: immediate, confident, and complete
6. Let the learner override the recommendation. Pipe a JSON object containing `cardId`, `rating`, `response`, `assessment`, and the `expectedRevision` returned by `next` into `npm run learn -- review --stdin --json`.
7. Continue until the learner stops or no due cards remain. At the end, run `npm run learn -- status --json` and summarize attempts, ratings, and next due time.

Never hand-edit scheduling state or review events. If a revision conflict occurs, fetch `next` again before recording.
