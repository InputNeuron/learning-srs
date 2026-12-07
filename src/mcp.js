// Minimal MCP server over stdio (newline-delimited JSON-RPC 2.0).
// It is a local process started by the MCP client; nothing is hosted and no
// port is opened. Every tool delegates to the same engine as the CLI.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import * as engine from "./engine.js";

const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);
const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const vaultProperty = {
  vault: {
    type: "string",
    description:
      "Absolute path inside the vault. Defaults to LEARNING_SRS_VAULT, then CLAUDE_PROJECT_DIR, then the server's working directory.",
  },
};
const objectSchema = (properties = {}, required = []) => ({
  type: "object",
  properties: { ...properties, ...vaultProperty },
  required,
  additionalProperties: false,
});

export const TOOLS = [
  {
    name: "status",
    description:
      "Count registered and due learning cards and give the next due time.",
    inputSchema: objectSchema(),
    readOnly: true,
    run: (ctx) => engine.status(ctx),
  },
  {
    name: "next_cards",
    description:
      "Return up to `limit` due cards with front, back, rubric, source, and the revision to pass back to submit_review. Show the learner only the front until they answer.",
    inputSchema: objectSchema({
      limit: { type: "integer", minimum: 0, default: 10 },
    }),
    readOnly: true,
    run: (ctx, input) => engine.deck(ctx, { limit: input.limit ?? 10 }),
  },
  {
    name: "submit_review",
    description:
      "Record one graded review as an immutable event and reschedule the card. Call once per answer, immediately; a revision conflict means fetch next_cards again.",
    inputSchema: objectSchema(
      {
        cardId: { type: "string" },
        rating: { type: "string", enum: ["again", "hard", "good", "easy"] },
        expectedRevision: {
          type: "integer",
          description: "The revision returned by next_cards for this card.",
        },
        response: {
          type: "string",
          description: "The learner's exact unaided answer.",
        },
        assessment: {
          type: "string",
          description: "Concise assessment against the rubric.",
        },
        occurredAt: { type: "string", description: "ISO time; default now." },
      },
      ["cardId", "rating", "expectedRevision"],
    ),
    run: (ctx, input) => {
      const { vault: _vault, ...review } = input;
      return engine.review(ctx, review, { requireRevision: true });
    },
  },
  {
    name: "scan_cards",
    description:
      "Register new or changed learning-card blocks. Run after authoring or editing cards and before a study session.",
    inputSchema: objectSchema(),
    run: (ctx) => engine.scan(ctx),
  },
  {
    name: "validate_cards",
    description: "Validate every learning-card block in the vault.",
    inputSchema: objectSchema(),
    readOnly: true,
    run: (ctx) => engine.validate(ctx),
  },
  {
    name: "list_cards",
    description: "List authored cards without answers or rubrics.",
    inputSchema: objectSchema(),
    readOnly: true,
    run: (ctx) => engine.list(ctx),
  },
  {
    name: "history",
    description: "Return the event history for one card.",
    inputSchema: objectSchema({ cardId: { type: "string" } }, ["cardId"]),
    readOnly: true,
    run: (ctx, input) => engine.history(ctx, input.cardId),
  },
  {
    name: "check",
    description:
      "Replay the event log and verify the committed projections match it (detects Git forks and drift).",
    inputSchema: objectSchema(),
    readOnly: true,
    run: (ctx) => engine.doctor(ctx),
  },
  {
    name: "init_vault",
    description:
      "Create Learning/.srs/config.json in a vault. Set installSkills to also copy skills into .agents/skills for agents that do not load plugins.",
    inputSchema: objectSchema({
      installSkills: { type: "boolean", default: false },
    }),
    create: true,
    run: (ctx, input) =>
      engine.init(ctx, { skills: input.installSkills === true }),
  },
];

function vaultStart(input) {
  return (
    input.vault ||
    process.env.LEARNING_SRS_VAULT ||
    process.env.CLAUDE_PROJECT_DIR ||
    process.cwd()
  );
}

export async function callTool(name, input = {}) {
  const tool = TOOLS.find((candidate) => candidate.name === name);
  if (!tool)
    throw Object.assign(new Error(`Unknown tool ${name}`), { code: -32602 });
  const ctx = await engine.openVault(vaultStart(input), {
    allowCreate: tool.create === true,
  });
  return tool.run(ctx, input);
}

function toolListing() {
  return TOOLS.map(({ name, description, inputSchema, readOnly }) => ({
    name,
    description,
    inputSchema,
    annotations: { readOnlyHint: readOnly === true },
  }));
}

export async function handle(message) {
  const { id, method, params = {} } = message;
  if (method === "initialize") {
    const requested = params.protocolVersion;
    return {
      protocolVersion: SUPPORTED_PROTOCOLS.includes(requested)
        ? requested
        : SUPPORTED_PROTOCOLS[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "learning-srs", version: pkg.version },
      instructions:
        "Spaced-repetition store for a Markdown/Obsidian vault. Use next_cards to fetch due cards, quiz the learner without revealing the back, then submit_review once per answer with the card's revision. Never edit Learning/.srs files by hand.",
    };
  }
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: toolListing() };
  if (method === "tools/call") {
    try {
      const result = await callTool(params.name, params.arguments ?? {});
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        structuredContent: Array.isArray(result) ? { items: result } : result,
      };
    } catch (error) {
      if (error.code === -32602) throw error;
      return {
        content: [{ type: "text", text: `Error: ${error.message}` }],
        isError: true,
      };
    }
  }
  if (id === undefined) return undefined; // notification we do not handle
  throw Object.assign(new Error(`Method not found: ${method}`), {
    code: -32601,
  });
}

export function serve(input = process.stdin, output = process.stdout) {
  const write = (payload) => output.write(`${JSON.stringify(payload)}\n`);
  // Tool calls share one lock-protected store; run them one at a time so a
  // burst of calls never contends for the write lock.
  let queue = Promise.resolve();
  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on("line", (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      write({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      return;
    }
    queue = queue.then(async () => {
      const isRequest = message.id !== undefined && message.id !== null;
      try {
        const result = await handle(message);
        if (isRequest) write({ jsonrpc: "2.0", id: message.id, result });
      } catch (error) {
        if (isRequest)
          write({
            jsonrpc: "2.0",
            id: message.id,
            error: { code: error.code ?? -32603, message: error.message },
          });
      }
    });
  });
  return new Promise((resolve) => lines.on("close", () => queue.then(resolve)));
}

const invokedDirectly = (() => {
  try {
    return (
      realpathSync(fileURLToPath(import.meta.url)) ===
      realpathSync(process.argv[1] ?? "")
    );
  } catch {
    return false;
  }
})();
if (invokedDirectly) serve();
