import path from "node:path";
import { access } from "node:fs/promises";

async function exists(candidate) {
  try {
    await access(candidate);
    return true;
  } catch {
    return false;
  }
}

// A directory is a vault root when it already holds a learning store, is an
// Obsidian vault, or is a Git repository. The nearest marker wins, so a vault
// nested inside a larger repository is found before the repository root.
const VAULT_MARKERS = [
  path.join("Learning", ".srs", "config.json"),
  ".obsidian",
  ".git",
];

export async function findVaultRoot(start = process.cwd()) {
  let current = path.resolve(start);
  while (true) {
    for (const marker of VAULT_MARKERS)
      if (await exists(path.join(current, marker))) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

export async function findRepositoryRoot(start = process.cwd()) {
  const root = await findVaultRoot(start);
  if (!root)
    throw new Error(
      `Could not find a vault above ${start} (looked for Learning/.srs/config.json, .obsidian, or .git)`,
    );
  return root;
}

export function learningPaths(root) {
  const learning = path.join(root, "Learning");
  const store = path.join(learning, ".srs");
  return {
    root,
    learning,
    store,
    config: path.join(store, "config.json"),
    events: path.join(store, "events"),
    cards: path.join(store, "cards"),
    lock: path.join(store, "write.lock"),
  };
}
