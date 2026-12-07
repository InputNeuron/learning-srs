---
name: setup-vault
description: Set up spaced repetition in the current Markdown or Obsidian vault by creating the Learning/.srs store. Use when the user wants to start using learning-srs in a vault, or when a learning-srs tool reports that no vault or store exists.
---

# Set up a vault

1. Confirm the vault folder with the user if it is not the current project. A vault is found by its nearest `Learning/.srs/config.json`, `.obsidian/`, or `.git/`.
2. Call the `init_vault` MCP tool with `vault` set to the vault's absolute path (CLI: `npx learning-srs init --no-skills --json`). Pass `installSkills: true` only if the user also uses an agent that reads repo-local skills from `.agents/skills/` (for example Codex) and does not load this plugin.
3. If the vault is a Git repository, make sure `.gitignore` contains `Learning/.srs/write.lock/` and `Learning/.srs/**/*.tmp`. Commit `Learning/.srs/config.json`, events, and card projections; never the lock.
4. In Obsidian, the `Learning/.srs/` folder is hidden by the leading dot, so it will not clutter the file explorer.
5. Explain the next step: add `learning-card` blocks to notes (the `author-learning-cards` skill), then study with the `study-topic` skill.
