// Simulated overnight intake: releases scheduled issues into inbox/incoming/ when their time has come.
// It only writes issue files. It never labels, routes or fixes anything.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, readJson, writeJsonAtomic, log } from "./util.mjs";

const SCHEDULE = join(ROOT, "inbox", "schedule.json");
const INCOMING = join(ROOT, "inbox", "incoming");
const SHIFT = join(ROOT, "state", "shift.json");

export function shiftInfo() {
  return readJson(SHIFT, null);
}

export function releaseDueIssues(now = Date.now()) {
  const shift = shiftInfo();
  if (!shift) return [];
  const start = Date.parse(shift.startedAt);
  const schedule = readJson(SCHEDULE, { issues: [] });
  const released = [];
  for (const issue of schedule.issues) {
    const path = join(INCOMING, `issue-${String(issue.id).padStart(3, "0")}.json`);
    if (existsSync(path)) continue;
    if (now >= start + issue.offsetMinutes * 60_000) {
      const { offsetMinutes, ...rest } = issue;
      writeJsonAtomic(path, { ...rest, arrivedAt: new Date(now).toISOString() });
      released.push(issue.id);
      log("intake", `new issue #${issue.id} arrived: ${issue.title}`);
    }
  }
  return released;
}

export function pendingIssues(doneIds) {
  if (!existsSync(INCOMING)) return [];
  return readdirSync(INCOMING)
    .filter((f) => f.endsWith(".json") && !f.includes(".tmp-"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(INCOMING, f), "utf8")))
    .filter((issue) => !doneIds.has(String(issue.id)));
}
