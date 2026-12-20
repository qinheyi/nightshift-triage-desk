# Night Shift: Issue Triage Desk

Entry for the [Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift) (WeMakeDevs × Sonar × Future AGI).

An autonomous overnight agent crew built on **Omega** (`@future-agi/omega-core`) and **Tirion** (Sonar's coding agent) that triages incoming GitHub-style issues for a sample JavaScript library (`sample-app/`, Cartly), spots duplicates, drafts isolated bug-fix branches with passing unit tests, survives hard process kills via step-level checkpoints, and leaves a morning report for human review.

## Architecture

```
inbox/schedule.json
        │
        ▼ (simulated overnight intake: src/intake.mjs)
inbox/incoming/issue-NNN.json
        │
        ▼ (Omega workflow per issue: src/triage.mjs)
  ┌─────────────────────────────────────────────────────────────────────┐
  │ 1. triage   — Omega Agent (minimax-cn:MiniMax-M3)                   │
  │               Classifies type, priority, labels, duplicateOf,       │
  │               simpleFix, reason.                                    │
  │               ──► checkpoint saved (superstep 1, next [fix])        │
  │                                                                     │
  │ 2. fix      — Fix Router -> Headless Tirion CLI (tirion --prompt)   │
  │               Only for simple, non-duplicate bugs. Runs in an       │
  │               isolated git worktree on branch nightshift/fix-issue-N│
  │               and runs `npm test`. Never merges into `main`.        │
  │               ──► checkpoint saved (superstep 2, next [record])     │
  │                                                                     │
  │ 3. record   — Recorder -> state/ledger.json (atomic write)          │
  │               ──► checkpoint saved (superstep 4, phase finished)    │
  └─────────────────────────────────────────────────────────────────────┘
        │
        ▼ (end of shift: src/shift.mjs / scripts/report.mjs)
runs/morning-report.md + runs/night-shift.log
```

Every step appends a UTC-timestamped line to `runs/night-shift.log`, writes JSON state atomically (`.tmp-<pid>` + `rename`), and logs a heartbeat every 10 minutes.

## Verified Evidence

### 1. Real 8h39m Unattended Overnight Run (Dec 17, 2026)

Artifacts preserved in [`evidence/2026-12-17-unattended-run/`](evidence/2026-12-17-unattended-run/):

- **Duration**: `2026-12-17T00:51:01Z` → `2026-12-17T09:30:36Z` (8h 39m unattended, 0 crashes/restarts)
- **Issues triaged**: **10 / 10** (`bug: 5`, `feature: 2`, `docs: 2`, `question: 1`)
- **Duplicate detection**: Spotted `#5 -> #1` (same >100% discount bug) and skipped redundant Tirion work
- **Tirion draft fixes**: **4 / 4 passing `node --test`** on isolated branches:
  - `nightshift/fix-issue-1` — Clamp `applyDiscount()` above 100% to 0 (`src/cart.js`, `test/cart.test.js`, 66s)
  - `nightshift/fix-issue-6` — Reject negative / over-stock `reserve()` with `RangeError` (`src/inventory.js`, `test/cart.test.js`, 78s)
  - `nightshift/fix-issue-7` — Default `subtotal(items = [])` to handle `undefined` (`src/cart.js`, `test/cart.test.js`, 119s)
  - `nightshift/fix-issue-9` — Decimal half-away-from-zero `formatPrice(1.005)` → `"$1.01"` (`src/cart.js`, `test/cart.test.js`, 7210s)
- **Files**: [`night-shift.log`](evidence/2026-12-17-unattended-run/night-shift.log), [`morning-report.md`](evidence/2026-12-17-unattended-run/morning-report.md), and raw headless Tirion JSON transcripts in [`tirion/`](evidence/2026-12-17-unattended-run/tirion/).

### 2. Real Pull-the-Plug Test (SIGKILL Mid-Job Recovery, Dec 20, 2026)

Artifact preserved in [`evidence/2026-12-20-pull-the-plug/pull-the-plug.log`](evidence/2026-12-20-pull-the-plug/pull-the-plug.log):

1. **Session 1** started at `00:33:59.008Z`, triaged issue #1, saved Omega superstep 1 checkpoint (`00:34:02.611Z`, `next [fix]`), and started Tirion (`00:34:02.614Z`).
2. **Hard kill**: `kill -9` (SIGKILL) terminated the entire process group mid-job at `00:34:02.893Z`.
3. **Session 2** restarted 3 seconds later with the exact same command (`00:34:07.281Z`), detected saved state, **resumed directly from the Omega checkpoint (`next [fix]`) without re-running `triage-agent`**, completed Tirion's draft fix with `tests-pass` in 21s, and recorded `issue #1 done` at `00:34:28.211Z`.

## Requirements

- Node.js 22.18 or later
- [Tirion CLI](https://www.tirioncode.com/docs/) on `PATH` (tested with `tirion 0.5.0`)
- A MiniMax API key in `MINIMAX_API_KEY` (see `.env.example`)
- Omega library: `@future-agi/omega-core` (installed with `npm install`)

## Reproduction

```bash
# 1. Install dependencies & verify sample-app baseline tests
npm install
cd sample-app && node --test && cd ..

# 2. Run the night shift (set your own API key; never commit it)
export MINIMAX_API_KEY=...
export MINIMAX_BASE_URL=https://api.minimaxi.com/v1   # for China-site MiniMax keys
node src/shift.mjs --hours 6.5 --poll 60
```

To reproduce the **pull-the-plug test**:
1. Run `node src/shift.mjs --hours 0.2 --poll 2`.
2. Wait until `runs/night-shift.log` shows `checkpoint saved (superstep 1, phase after_superstep, next [fix])` and `handing to Tirion`, then send `kill -9` to the process group.
3. Restart the exact same command. Omega resumes issue #1 at `next [fix]` without re-triaging.

To generate the morning report on demand:
```bash
npm run report
```

## SonarQube Cloud

`sonar-project.properties` is configured for `qinheyi_nightshift-triage-desk` (organization `qinheyi`, sources `src,scripts,sample-app/src`, tests `sample-app/test`). Draft branches remain unmerged until reviewed and passed through the SonarQube Cloud quality gate.

## Built With

- **Tirion** — Sonar's headless coding agent for isolated draft bug fixes
- **Omega** (`@future-agi/omega-core`) — multi-step agent workflow engine & step-level checkpointing
- **MiniMax** (`MiniMax-M3`) — triage classification & coding model
