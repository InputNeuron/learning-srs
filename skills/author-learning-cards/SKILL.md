---
name: author-learning-cards
description: Create or revise durable learning-card blocks in this vault's Markdown notes, then validate and register them with the event-sourced FSRS store. Use when turning notes or sources into flashcards, improving card quality, or changing existing learning cards.
---

# Author learning cards

Read `references/card-quality.md` before authoring cards. Use the `learning-srs` MCP tools when available; otherwise use the CLI command in parentheses (`npm run learn -- <command> --json` or `npx learning-srs <command> --json`). If a tool reports that it cannot tell which vault to use, call it again with `vault` set to the absolute path of the current workspace.

1. Read the relevant source notes before drafting. Keep explanatory prose in Markdown and scheduling metadata out of the prose.
2. Add a small number of atomic `learning-card` YAML blocks (fenced with ``` or ~~~) beside the material they test. Use stable, namespaced IDs. Never rename an ID that has review history unless the user explicitly requests a migration.
3. Prefer retrieval, comparison, application, and diagnosis prompts over trivia. Supply a concise `reference_answer`, observable rubric items, topic tags, and note links in `source`.
4. Validate: `validate_cards` (`cards validate --strict`). Fix every error.
5. Register: `scan_cards` (`cards scan`) to append registration/content-change events and refresh projections.
6. Verify: `check` (`rebuild --check`). Report the cards added or changed.

Do not edit files under `Learning/.srs/events/` or `Learning/.srs/cards/` by hand.
