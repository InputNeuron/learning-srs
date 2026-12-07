# learning-srs

Git-friendly, event-sourced spaced repetition for Markdown and Obsidian vaults. Scheduling uses FSRS through `ts-fsrs`; authored notes remain ordinary Markdown.

Each consuming vault owns its data:

- `learning-card` YAML blocks live beside source notes.
- `Learning/.srs/events/` contains immutable review events.
- `Learning/.srs/cards/` contains one rebuildable scheduling projection per card.
- `.agents/skills/` contains Codex workflows installed from this package.

The package owns scheduling, validation, persistence, and the reusable skill templates. It does not centralize the review histories of unrelated vaults.

## Install as a Claude Code plugin

The repository is its own plugin marketplace. The plugin carries the engine, the study and authoring skills, and a local MCP server; each vault keeps only its notes and `Learning/.srs/` data.

```text
/plugin marketplace add InputNeuron/learning-srs
/plugin install learning-srs@inputneuron
```

For OpenAI Codex, the same repository is a Codex marketplace (`.agents/plugins/marketplace.json`):

```sh
codex plugin marketplace add InputNeuron/learning-srs
codex plugin add learning-srs@inputneuron
```

Both clients share the skills in `skills/` and run the same self-contained server, `dist/learning-srs.mjs`, so no `npm install` is needed at runtime. Rebuild it with `npm run build` after changing `src/`; CI fails if the committed bundle is stale.

Then, in any Markdown or Obsidian vault, run `/learning-srs:setup-vault` (or ask Claude to set up spaced repetition). A vault is the nearest folder above the working directory that contains `Learning/.srs/config.json`, `.obsidian/`, or `.git/`; Git is optional.

### MCP server

`learning-srs mcp` runs an MCP server on stdio. It is a local process started by the client: nothing is hosted and no port is opened. Tools: `status`, `next_cards`, `submit_review`, `scan_cards`, `validate_cards`, `list_cards`, `history`, `check`, and `init_vault`. Every tool accepts an optional `vault` path; otherwise it uses `LEARNING_SRS_VAULT`, then the client's workspace roots (MCP `roots/list`), then `CLAUDE_PROJECT_DIR`, then the working directory. The server never treats its own plugin folder as a vault, since Codex starts it there. `submit_review` requires `expectedRevision`.

To use the server without the plugin (for example from Codex or another MCP client), configure `npx learning-srs mcp` as a stdio server.

## Add to a vault as an npm package

During local development:

```sh
npm install --save-exact ../learning-srs
npx learning-srs init
```

From GitHub:

```sh
npm install --save-exact github:InputNeuron/learning-srs#v0.3.0
npx learning-srs init
```

Add convenience scripts to the vault's `package.json`:

```json
{
  "scripts": {
    "learn": "learning-srs",
    "learn:check": "learning-srs cards validate --strict && learning-srs rebuild --check"
  }
}
```

`learning-srs init` creates the store configuration and installs missing repo-local Codex skills (`--no-skills` skips them; plugin users do not need them). It does not replace existing skill folders unless passed `--force`.

## Commands

```sh
npx learning-srs cards validate
npx learning-srs cards scan
npx learning-srs due --json
npx learning-srs deck --limit 10 --json
npx learning-srs next --json
npx learning-srs rebuild --check
npx learning-srs doctor --json
```

`deck` returns the due cards' fronts, backs, rubrics, stable IDs, and optimistic
revisions. It is intended for an agent that renders ChatGPT's native flashcard
UI while collecting custom answers in the conversation. The ChatGPT deck is a
presentation layer; review answers and scheduling decisions are persisted only
through `review` events.

Review input is JSON on stdin:

```sh
printf '%s' '{"cardId":"example.card","rating":"good","expectedRevision":1}' \
  | npx learning-srs review --stdin --json
```

For custom-answer review, include the learner's exact `response` and the
agent's concise `assessment`. Both are written to the immutable event before
the per-card projection is updated.

## Concurrency model

Writes use an atomic same-worktree lock and optimistic card revisions. Separate Git worktrees append distinct event files; if two branches review the same card from the same revision, replay reports the semantic fork rather than silently discarding either review.
