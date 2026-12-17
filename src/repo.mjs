// Read-only helpers for looking at the sample repository.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "./util.mjs";

export const SAMPLE = join(ROOT, "sample-app");

export function listFiles(dir = SAMPLE, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) listFiles(p, out);
    else out.push(relative(SAMPLE, p));
  }
  return out;
}

export function repoOverview(maxChars = 6000) {
  const parts = [];
  for (const f of listFiles()) {
    if (!/\.(js|md|json)$/.test(f)) continue;
    parts.push(`=== ${f} ===\n${readFileSync(join(SAMPLE, f), "utf8")}`);
  }
  return parts.join("\n").slice(0, maxChars);
}
