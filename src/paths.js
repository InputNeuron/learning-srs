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

export async function findRepositoryRoot(start = process.cwd()) {
  let current = path.resolve(start);
  while (true) {
    if (await exists(path.join(current, ".git"))) return current;
    const parent = path.dirname(current);
    if (parent === current)
      throw new Error(`Could not find a Git repository above ${start}`);
    current = parent;
  }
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
