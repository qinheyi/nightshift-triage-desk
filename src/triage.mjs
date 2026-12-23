// One Omega workflow per issue:
//   triage (Omega agent, MiniMax)  ->  fix (hands simple bugs to Tirion on a git branch)  ->  record
// Omega saves a checkpoint after every step to state/checkpoints/issue-NNN.json. If the process is
// killed mid-issue, the next start resumes from the last saved step instead of starting over.
import { spawnSync } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { delimiter, isAbsolute, join as joinPath } from "node:path";

/** Resolve a command to an absolute path so it is not looked up through PATH at spawn time. */
function resolveCommand(name) {
  if (isAbsolute(name)) return name;
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir || !isAbsolute(dir)) continue;
    const candidate = joinPath(dir, name);
    try { accessSync(candidate, constants.X_OK); return candidate; } catch { /* try next dir */ }
  }
  return name;
}
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  createProviderFromModel,
  defineWorkflow,
  outputStep,
  tool,
  toolStep
} from "@future-agi/omega-core";
import { RUNS, STATE, log, nowIso, readJson, writeJsonAtomic } from "./util.mjs";
import { loadLedger, saveLedger } from "./ledger.mjs";
import { SAMPLE, repoOverview } from "./repo.mjs";

export const MODEL_SPEC = process.env.NIGHTSHIFT_MODEL ?? "minimax-cn:MiniMax-M3";
const CHECKPOINTS = join(STATE, "checkpoints");
const cpPath = (id) => join(CHECKPOINTS, `issue-${String(id).padStart(3, "0")}.json`);

function parseJsonLoose(text) {
  if (typeof text !== "string") return null;
  // Slice from the first "{" to the last "}" (linear time, no regex backtracking).
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

function git(args, cwd) {
  return spawnSync(resolveCommand("git"), args, { cwd, encoding: "utf8" });
}

/** Create the sample repository's git history once, so fixes can live on branches. */
export function ensureSampleGit() {
  if (existsSync(join(SAMPLE, ".git"))) return;
  git(["init", "-q", "-b", "main"], SAMPLE);
  git(["add", "-A"], SAMPLE);
  git(["-c", "user.name=Night Shift", "-c", "user.email=nightshift@localhost", "commit", "-q", "-m", "Sample repository baseline"], SAMPLE);
}

function runTirionFix(issue, triage) {
  ensureSampleGit();
  const branch = `nightshift/fix-issue-${issue.id}`;
  const wt = join(STATE, "fixes", `issue-${issue.id}`);
  git(["worktree", "remove", "--force", wt], SAMPLE);
  if (existsSync(wt)) rmSync(wt, { recursive: true, force: true });
  git(["branch", "-D", branch], SAMPLE);
  const add = git(["worktree", "add", "-q", "-b", branch, wt, "main"], SAMPLE);
  if (add.status !== 0) return { status: "error", detail: `git worktree add failed: ${add.stderr.trim()}` };

  const prompt = [
    `Fix GitHub issue #${issue.id}: ${issue.title}`,
    issue.body,
    `Triage notes: ${triage.reason ?? ""}`,
    "Change only what is needed in this repository, keep existing tests passing, and add or adjust a test for the fix.",
    "Run `npm test` and make sure it passes. Do not commit; leave the changes in the working tree."
  ].join("\n\n");
  const started = Date.now();
  const env = { ...process.env, MINIMAX_BASE_URL: process.env.MINIMAX_BASE_URL ?? "https://api.minimaxi.com/v1" };
  const r = spawnSync(resolveCommand("tirion"), ["--prompt", prompt, "--access", "workspace", "--format", "result-json"], {
    cwd: wt, env, encoding: "utf8", timeout: 15 * 60_000, maxBuffer: 64 * 1024 * 1024
  });
  mkdirSync(join(RUNS, "tirion"), { recursive: true });
  writeFileSync(join(RUNS, "tirion", `issue-${issue.id}.json`), r.stdout ?? "");
  let outcome = "unknown";
  try {
    outcome = JSON.parse(r.stdout).outcome?.status ?? "unknown";
  } catch {
    outcome = "unparsed";
  }

  const test = spawnSync(resolveCommand("npm"), ["test"], { cwd: wt, encoding: "utf8", timeout: 120_000 });
  const diff = git(["diff", "--stat"], wt).stdout.trim();
  git(["add", "-A"], wt);
  const changed = git(["diff", "--cached", "--name-only"], wt).stdout.trim().split("\n").filter(Boolean);
  if (changed.length) {
    git(["-c", "user.name=Night Shift", "-c", "user.email=nightshift@localhost", "commit", "-q", "-m", `Tirion draft fix for issue #${issue.id}`], wt);
  }
  return {
    status: changed.length === 0 ? "no-change" : test.status === 0 ? "tests-pass" : "tests-fail",
    branch,
    tirionOutcome: outcome,
    tirionExit: r.status,
    changedFiles: changed,
    diffStat: diff,
    seconds: Math.round((Date.now() - started) / 1000),
    sonarqube: "not-connected"
  };
}

export async function processIssue(issue) {
  const ledger = loadLedger();
  const previous = Object.values(ledger.issues).filter((x) => x.status === "done").map((x) => `#${x.id} ${x.title} -> ${x.triage?.type ?? "?"}`);
  const model = createProviderFromModel(MODEL_SPEC);
  const triager = {
    id: "triage-agent",
    name: "Triage agent",
    instructions:
      "You triage GitHub issues for a small JavaScript library. Reply with one JSON object only, no prose, with keys: " +
      '"type" (bug|feature|docs|question), "priority" (low|medium|high), "labels" (array of short strings), ' +
      '"duplicateOf" (issue number or null), "simpleFix" (true only for a small, well-specified bug fix in code), ' +
      '"reason" (one sentence). Use the list of already triaged issues to spot duplicates.',
    model: model.id,
    tools: []
  };

  const fixTool = tool({
    name: "draft_fix",
    description: "Draft a fix with Tirion when the triage marks the issue as a simple bug.",
    inputSchema: { triage: "string" },
    execute: ({ triage }) => {
      const t = parseJsonLoose(triage) ?? {};
      if (!(t.type === "bug" && t.simpleFix === true && !t.duplicateOf)) {
        log("fix-router", `issue #${issue.id}: no code change needed from Tirion (type=${t.type ?? "?"}, simpleFix=${t.simpleFix ?? "?"}, duplicateOf=${t.duplicateOf ?? "none"})`);
        return { skipped: true, triage: t };
      }
      log("fix-router", `issue #${issue.id}: handing to Tirion for a draft fix`);
      const fix = runTirionFix(issue, t);
      log("tirion", `issue #${issue.id}: ${fix.status}; branch ${fix.branch ?? "-"}; files ${fix.changedFiles?.join(", ") || "-"}; ${fix.seconds ?? "?"}s`);
      return { skipped: false, triage: t, fix };
    }
  });

  const recordTool = tool({
    name: "record_result",
    description: "Record the triage decision and fix result in the ledger.",
    inputSchema: { triage: "string", fix: "object" },
    execute: ({ triage, fix }) => {
      const t = parseJsonLoose(triage) ?? { type: "unparsed", raw: String(triage).slice(0, 300) };
      const led = loadLedger();
      led.issues[String(issue.id)] = {
        id: issue.id,
        title: issue.title,
        status: "done",
        triage: t,
        fix: fix?.fix ?? null,
        fixSkipped: fix?.skipped ?? true,
        finishedAt: nowIso()
      };
      saveLedger(led);
      log("recorder", `issue #${issue.id} done: type=${t.type} priority=${t.priority} duplicateOf=${t.duplicateOf ?? "none"} labels=${(t.labels ?? []).join(",")}`);
      return { recorded: true };
    }
  });

  const tools = new ToolRegistry();
  tools.register(fixTool);
  tools.register(recordTool);
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });

  const onEvent = async (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    writeJsonAtomic(cpPath(issue.id), { workflowRunId: event.workflowRunId, savedAt: nowIso(), checkpoint: event.checkpoint });
    log("omega", `issue #${issue.id}: checkpoint saved (superstep ${event.checkpoint.superstep}, phase ${event.checkpoint.phase}, next [${(event.checkpoint.nextNodeIds ?? []).join(", ")}])`);
  };
  const runner = new AgentWorkflowRunner({ runtime, agents: [triager], onEvent, journal: false });

  const workflow = defineWorkflow({
    name: `triage-issue-${issue.id}`,
    steps: [
      agentStep("triage", triager, {
        input:
          `Issue #${issue.id}: {{input.title}}\n{{input.body}}\n\nAlready triaged issues:\n{{input.previous}}\n\nRepository overview:\n{{input.repo}}`,
        retry: { maxAttempts: 3, backoffMs: 5000 }
      }),
      toolStep("fix", "draft_fix", { arguments: { triage: "{{nodes.triage.content}}" } }),
      toolStep("record", "record_result", { arguments: { triage: "{{nodes.triage.content}}", fix: "{{nodes.fix.content}}" } }),
      outputStep("final", { inputFrom: "nodes.record.content" })
    ]
  }).workflow;

  const input = { title: issue.title, body: issue.body, previous: previous.join("\n") || "(none)", repo: repoOverview() };
  const saved = readJson(cpPath(issue.id), null);
  let out;
  if (saved?.checkpoint && !["completed", "succeeded"].includes(saved.checkpoint.phase) && (saved.checkpoint.nextNodeIds ?? []).length > 0) {
    log("omega", `issue #${issue.id}: resuming from checkpoint saved ${saved.savedAt} (next [${saved.checkpoint.nextNodeIds.join(", ")}])`);
    out = await runner.resume(workflow, { input }, { checkpoint: saved.checkpoint });
  } else {
    log("triage-agent", `issue #${issue.id}: triaging "${issue.title}"`);
    out = await runner.run(workflow, { input });
  }
  if (out.status !== "succeeded" && out.status !== "completed") {
    log("omega", `issue #${issue.id}: workflow ended with status ${out.status}: ${JSON.stringify(out.output).slice(0, 300)}`);
    return false;
  }
  return true;
}
