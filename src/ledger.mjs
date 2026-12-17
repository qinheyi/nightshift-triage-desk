// The ledger records which issues are done and what the agents decided.
// It is the source of truth for "already handled", so a restarted process never triages an issue twice.
import { join } from "node:path";
import { STATE, readJson, writeJsonAtomic } from "./util.mjs";

const LEDGER = join(STATE, "ledger.json");

export function loadLedger() {
  return readJson(LEDGER, { issues: {}, startedAt: null, sessions: [] });
}

export function saveLedger(ledger) {
  writeJsonAtomic(LEDGER, ledger);
}

export function isDone(ledger, id) {
  return ledger.issues[String(id)]?.status === "done";
}
