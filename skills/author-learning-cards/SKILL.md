---
name: author-learning-cards
description: Create or revise durable learning-card blocks in this repository's Markdown notes, then validate and register them with the event-sourced FSRS store. Use when turning notes or sources into flashcards, improving card quality, or changing existing learning cards.
---

# Author learning cards

Read `references/card-quality.md` before authoring cards.

1. Read the relevant source notes before drafting. Keep explanatory prose in Markdown and scheduling metadata out of the prose.
2. Add a small number of atomic `learning-card` YAML blocks beside the material they test. Use stable, namespaced IDs. Never rename an ID that has review history unless the user explicitly requests a migration.
3. Prefer retrieval, comparison, application, and diagnosis prompts over trivia. Supply a concise `reference_answer`, observable rubric items, topic tags, and note links in `source`.
4. Run `npm run learn -- cards validate --strict --json`. Fix every error.
5. Run `npm run learn -- cards scan --json` to append registration/content-change events and refresh projections.
6. Run `npm run learn -- rebuild --check --json`. Report the cards added or changed.

Do not edit files under `Learning/.srs/events/` or `Learning/.srs/cards/` by hand.
