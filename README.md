# Night Shift: Issue Triage Desk

Entry for the [Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift) (WeMakeDevs × Sonar × Future AGI).

A small crew of agents works the night shift on a sample repository (`sample-app/`, a tiny shopping-cart library called Cartly).
New issues arrive overnight from a simulated intake. The crew triages each one, spots duplicates, and hands small,
well-specified bug fixes to **Tirion**, Sonar's coding agent. In the morning it leaves a report.

## What the agents do

| Step | Who | What happens |
|---|---|---|
| intake | simulated feeder (`src/intake.mjs`) | Writes scheduled issue files into `inbox/incoming/` at their offset from the shift start. It never labels or fixes anything. |
| triage | Omega agent on MiniMax (`minimax-cn:MiniMax-M3`) | Reads the issue, the repository overview and the list of already triaged issues. Returns JSON: type, priority, labels, duplicateOf, simpleFix, reason. |
| fix | fix router → **Tirion** (`tirion --prompt`, headless) | Only for simple, non-duplicate bugs. Tirion works in a separate git worktree on branch `nightshift/fix-issue-N`, then the tests run and the result is committed to that branch. Nothing is merged into `main`. |
| record | recorder | Writes the decision to `state/ledger.json` and logs it. |

The per-issue flow is one **Omega workflow** (`triage → fix → record`). Omega saves a checkpoint after every step to
`state/checkpoints/`. If the process is killed in the middle of an issue, the next start resumes from the last saved
step instead of triaging the issue again (the pull-the-plug test).

Every step appends a timestamped line to `runs/night-shift.log`. A heartbeat is logged every 10 minutes.

## Requirements

- Node.js 22.18 or later
- [Tirion CLI](https://www.tirioncode.com/docs/) on `PATH`, configured with a model provider
- A MiniMax API key in `MINIMAX_API_KEY` (see `.env.example`)
- Omega library: `@future-agi/omega-core` (installed with `npm install`)

## Run

```bash
npm install
export MINIMAX_API_KEY=...            # never commit this
export MINIMAX_BASE_URL=https://api.minimaxi.com/v1   # only for a China-site MiniMax key
node src/shift.mjs --hours 6.5 --poll 60
```

To keep it running unattended, start it with `nohup` or `setsid`. If it stops, start the same command again:
it keeps the original shift start, skips issues already marked done, and resumes an unfinished issue from its checkpoint.

Options: `--hours` planned shift length (default 6.5), `--poll` seconds between polls (default 60).

At the end of the shift the morning report is written to `runs/morning-report.md`. You can also write it earlier with `npm run report`.

## Output

- `runs/night-shift.log`: timestamped log of every step
- `runs/morning-report.md`: morning report
- `runs/tirion/issue-N.json`: Tirion's headless result for each drafted fix
- `state/ledger.json`: triage decisions and fix results
- `state/checkpoints/`: Omega checkpoints per issue
- `sample-app` branches `nightshift/fix-issue-N`: Tirion's draft fixes

## Status

First working version. SonarQube Cloud is not connected yet, so the quality gate is not part of the flow yet and no
draft fix is merged. The 6-hour unattended run log will be added from a real run.

## Other tools

Tirion (coding agent, draft fixes), Omega (`@future-agi/omega-core`, workflow, checkpoints and agents), MiniMax (model).
