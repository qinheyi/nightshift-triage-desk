// Night shift loop: releases due issues, triages pending ones one at a time, writes a heartbeat,
// and at the end of the shift writes the morning report. Runs unattended.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, RUNS, STATE, ensureDirs, log, nowIso, readJson, writeJsonAtomic, sleep } from "./util.mjs";
import { loadLedger } from "./ledger.mjs";
import { pendingIssues, releaseDueIssues, shiftInfo } from "./intake.mjs";
import { processIssue, ensureSampleGit, MODEL_SPEC } from "./triage.mjs";

const SHIFT = join(STATE, "shift.json");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

export function morningReport() {
  const ledger = loadLedger();
  const shift = shiftInfo() ?? {};
  const done = Object.values(ledger.issues).filter((x) => x.status === "done").sort((a, b) => a.id - b.id);
  const byType = {};
  for (const d of done) byType[d.triage?.type ?? "unparsed"] = (byType[d.triage?.type ?? "unparsed"] ?? 0) + 1;
  const fixes = done.filter((d) => d.fix);
  const dups = done.filter((d) => d.triage?.duplicateOf);
  const lines = [
    `# Morning report`,
    ``,
    `Good morning. Here is what the night shift did.`,
    ``,
    `- Shift started: ${shift.startedAt ?? "?"}`,
    `- Report written: ${nowIso()}`,
    `- Model: Omega agents on ${MODEL_SPEC}; code fixes drafted by Tirion`,
    `- Issues triaged: ${done.length}`,
    `- By type: ${Object.entries(byType).map(([k, v]) => `${k} ${v}`).join(", ") || "-"}`,
    `- Duplicates spotted: ${dups.map((d) => `#${d.id} -> #${d.triage.duplicateOf}`).join(", ") || "none"}`,
    `- Tirion draft fixes: ${fixes.map((d) => `#${d.id} ${d.fix.status} (${d.fix.branch})`).join("; ") || "none"}`,
    `- Process restarts: ${Math.max(0, (ledger.sessions?.length ?? 1) - 1)}`,
    ``,
    `| Issue | Title | Type | Priority | Duplicate of | Tirion fix |`,
    `|---|---|---|---|---|---|`,
    ...done.map((d) => `| #${d.id} | ${d.title} | ${d.triage?.type ?? "?"} | ${d.triage?.priority ?? "?"} | ${d.triage?.duplicateOf ?? ""} | ${d.fix ? d.fix.status : ""} |`),
    ``,
    `Needs you: review the Tirion draft branches before merging. SonarQube is not connected yet, so no fix has been merged.`,
    ``,
    `Full timeline: runs/night-shift.log`
  ];
  writeFileSync(join(RUNS, "morning-report.md"), lines.join("\n") + "\n");
  log("report", `morning report written to runs/morning-report.md (${done.length} issues triaged)`);
}

async function main() {
  ensureDirs();
  const hours = Number(arg("hours", "6.5"));
  const pollSeconds = Number(arg("poll", "60"));
  let shift = shiftInfo();
  if (!shift) {
    shift = { startedAt: nowIso(), hours };
    writeJsonAtomic(SHIFT, shift);
    log("system", `night shift started; planned length ${hours} h`);
  }
  ensureSampleGit();
  const ledger = loadLedger();
  ledger.sessions = [...(ledger.sessions ?? []), { pid: process.pid, startedAt: nowIso() }];
  writeJsonAtomic(join(STATE, "ledger.json"), ledger);
  if (ledger.sessions.length > 1) log("system", `process started again (session ${ledger.sessions.length}); continuing from saved state`);
  const endAt = Date.parse(shift.startedAt) + hours * 3600_000;
  let lastBeat = 0;
  while (Date.now() < endAt) {
    releaseDueIssues();
    const led = loadLedger();
    const doneIds = new Set(Object.entries(led.issues).filter(([, v]) => v.status === "done").map(([k]) => k));
    const pending = pendingIssues(doneIds);
    for (const issue of pending) {
      try {
        await processIssue(issue);
      } catch (err) {
        log("system", `issue #${issue.id}: error ${String(err?.message ?? err).slice(0, 300)}; will retry on next poll`);
      }
    }
    if (Date.now() - lastBeat >= 10 * 60_000) {
      const l = loadLedger();
      const n = Object.values(l.issues).filter((x) => x.status === "done").length;
      log("heartbeat", `alive; ${n} issues triaged; ${pendingIssues(new Set(Object.entries(l.issues).filter(([, v]) => v.status === "done").map(([k]) => k))).length} pending`);
      writeJsonAtomic(join(RUNS, "heartbeat.json"), { at: nowIso(), pid: process.pid });
      lastBeat = Date.now();
    }
    await sleep(pollSeconds * 1000);
  }
  log("system", "shift length reached; stopping");
  morningReport();
}

import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((err) => {
  log("system", `fatal: ${String(err?.stack ?? err).slice(0, 500)}`);
  process.exit(1);
});
