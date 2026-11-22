import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";

const sleep = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function ensureStore(paths) {
  await mkdir(paths.events, { recursive: true });
  await mkdir(paths.cards, { recursive: true });
}

export async function readJson(file, fallback = undefined) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" && fallback !== undefined) return fallback;
    throw error;
  }
}

export function canonicalJson(value) {
  const visit = (node) => {
    if (Array.isArray(node)) return node.map(visit);
    if (node && typeof node === "object") {
      return Object.fromEntries(
        Object.entries(node)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, child]) => [key, visit(child)]),
      );
    }
    return node;
  };
  return `${JSON.stringify(visit(value), null, 2)}\n`;
}

export async function writeFileAtomic(file, contents) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  const handle = await open(temporary, "wx", 0o600);
  try {
    await handle.writeFile(contents, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, file);
}

export async function writeJsonAtomic(file, value) {
  await writeFileAtomic(file, canonicalJson(value));
}

function processExists(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

async function staleLock(lockPath) {
  try {
    const metadata = await readJson(path.join(lockPath, "owner.json"), {});
    if (metadata.hostname === os.hostname() && !processExists(metadata.pid))
      return true;
    return Date.now() - (await stat(lockPath)).mtimeMs > 10 * 60 * 1000;
  } catch {
    return false;
  }
}

export async function withStoreLock(paths, operation) {
  const token = randomUUID();
  await ensureStore(paths);
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      await mkdir(paths.lock);
      await writeJsonAtomic(path.join(paths.lock, "owner.json"), {
        token,
        pid: process.pid,
        hostname: os.hostname(),
        acquiredAt: new Date().toISOString(),
      });
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (await staleLock(paths.lock)) {
        await rm(paths.lock, { recursive: true, force: true });
        continue;
      }
      if (attempt === 99)
        throw new Error("Timed out waiting for the learning store lock");
      await sleep(50);
    }
  }
  try {
    return await operation();
  } finally {
    const owner = await readJson(path.join(paths.lock, "owner.json"), {});
    if (owner.token === token)
      await rm(paths.lock, { recursive: true, force: true });
  }
}

export function stateFile(paths, cardId) {
  return path.join(paths.cards, `${cardId}.json`);
}

export async function listJsonFiles(directory) {
  const results = [];
  async function walk(current) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      const candidate = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(candidate);
      else if (entry.isFile() && entry.name.endsWith(".json"))
        results.push(candidate);
    }
  }
  await walk(directory);
  return results.sort();
}

export async function appendEvent(paths, event) {
  const timestamp = event.occurredAt.replaceAll(":", "-");
  const [year, month] = event.occurredAt.slice(0, 7).split("-");
  const target = path.join(
    paths.events,
    year,
    month,
    `${timestamp}-${event.eventId}.json`,
  );
  await writeJsonAtomic(target, event);
  return target;
}
