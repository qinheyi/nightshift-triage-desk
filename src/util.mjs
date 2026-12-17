import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const RUNS = join(ROOT, "runs");
export const STATE = join(ROOT, "state");

export const nowIso = () => new Date().toISOString();

export function ensureDirs() {
  for (const d of [RUNS, STATE, join(STATE, "checkpoints"), join(STATE, "fixes"), join(ROOT, "inbox", "incoming")]) {
    mkdirSync(d, { recursive: true });
  }
}

/** Append one timestamped line to runs/night-shift.log and echo it. */
export function log(agent, message) {
  ensureDirs();
  const line = `${nowIso()} [${agent}] ${message}`;
  appendFileSync(join(RUNS, "night-shift.log"), line + "\n");
  console.log(line);
}

export function readJson(path, fallback = undefined) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Write JSON atomically (temp file + rename) so a kill never leaves a half-written file. */
export function writeJsonAtomic(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n");
  renameSync(tmp, path);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
