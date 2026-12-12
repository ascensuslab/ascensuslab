// Run and step rows: read, write, settle, cost. SERVER ONLY. The recipe runtime (src/lib/recipes/runtime.ts) moves a
// run; this file is what it, the settle hook, cancel, the tick and the routes share about the rows it writes:
//   - workflow_runs / workflow_steps read and normalised (readRun · readSteps · readChildren · normRun · normStep);
//   - a step's write, conditional on its status and attempt (writeStep), its failure (failRunningStep: a retry with
//     its backoff, `onError: skip`, or failed) and its settle once every row it links is terminal (settleStep →
//     node.onSettle);
//   - a step's node context (ctxFor: the stamp every row carries, the run's note, the owner ids) and the rows its
//     attempt made (rowsOfAttempt: "a paid node that made a row is never sent twice");
//   - the run's counts and cost (stepCounts · costOf: Σ the guard's rowSpendUsd of every row the run stamped), a
//     batch's (batchTotals · batchStatus), and the poke that wakes a run's task (pokeRun);
//   - the in-flight net the task's poll and the tick share (settleLinkedSteps · expireClaims).
// Every write is conditional on the row still being where its caller read it. Every error a step or a run gets is
// WORKFLOW_WORDS', the node's own (never the provider's name), or this file's — a thrown message is scrubbed.
// The dependencies (the node registry, the ids, the clock, the owner ids) are injectable (`deps` / setRunnerDefaults)
// and loaded lazily otherwise.

import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanNote, noteParams } from "@/lib/jobNotes";
import { rowSpendUsd, SPEND_SELECT, type SpendRow } from "@/lib/mcp/guard";
import { ownerIdsOf } from "@/lib/storageOwners";
import {
  retryCauses,
  WORKFLOW_LIMITS,
  WORKFLOW_WORDS,
  type NodeCtx,
  type NodeDef,
  type NodeRegistry,
  type NodeSettleResult,
  type JobReferencePicture,
  type JobReferences,
  type RunCost,
  type RunCounts,
  type RunParamsMeta,
  type RunStatus,
  type SettledRow,
  type StepSpec,
  type WorkflowDefinition,
  type WorkflowRunRow,
  type WorkflowStamp,
  type WorkflowStepRow,
} from "./types";
import type { ResolveScope } from "./resolve";
import { runMachine, wakeRun } from "./worker";
import { isFinalStep } from "./finalSteps";

// ── the dependencies ─────────────────────────────────────────────────────────────────────────────────────────
export type { ResolveScope };
export type RunnerDeps = {
  registry: NodeRegistry;
  /** ids.ts */
  stepId: (runId: string, key: string, mapIndex?: number | null) => string;
  generationIdFor: (stepId: string, attempt: number, i?: number) => string;
  now: () => number;
  /** the run's account's owner-id set (storageOwners.ownerIdsOf) — read before a node's first start; throws when it
   *  could not be read (storageOwners.OwnerIdsUnread) */
  ownerIds: (admin: SupabaseClient, accountId: string) => Promise<readonly string[]>;
};

let defaultsOverride: Partial<RunnerDeps> | null = null;
/** The goldens: dependencies every caller takes unless it brings its own (the settle files call the hook with no
 *  deps — this is how a golden reaches them). null = back to the real modules. */
export function setRunnerDefaults(d: Partial<RunnerDeps> | null): void {
  defaultsOverride = d;
}

/** The given deps over the overrides; whatever is still missing loaded from ./ids and ./nodes. */
export async function resolveRunnerDeps(given: Partial<RunnerDeps> = {}): Promise<RunnerDeps> {
  const have: Partial<RunnerDeps> = { ...(defaultsOverride ?? {}), ...given };
  const out: Partial<RunnerDeps> = { now: () => Date.now(), ownerIds: ownerIdsOf, ...have };
  if (!out.stepId || !out.generationIdFor) {
    const ids = await import("./ids");
    out.stepId ??= ids.stepId;
    out.generationIdFor ??= ids.generationIdFor;
  }
  if (!out.registry) out.registry = (await import("./nodes")).registry;
  return out as RunnerDeps;
}

/** the most slides / rows one step can link (a carousel's ≤ 20) — rowsOfAttempt also looks for this many ids */
const MAX_LINKED = 20;
const ERROR_MAX = 600;
const IN_FLIGHT_ROW = ["pending", "processing"];

// ── small helpers ────────────────────────────────────────────────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const iso = (ms: number) => new Date(ms).toISOString();
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** a thrown message as a step's words: the transports' names never reach a row (the product never names them) */
export function scrubWords(text: string): string {
  return text
    .replace(/\batlas[ \t-]?cloud(?:\.ai)?\b/gi, "the provider")
    .replace(/\b(?:atlas|runpod|openrouter)\b/gi, "the provider")
    .slice(0, ERROR_MAX);
}
/** a required field whose reference came out empty (a skipped step's outputs, a path that is not there) */
export const missingWords = (fields: string[]): string =>
  `${fields.map((f) => `"${f}"`).join(", ")} came out empty — the value it reads is not there (a skipped step, or a path its output does not have).`;
/** a step's error as the run's: `Step "k": …` unless the words already name the step */
export const runErrorOf = (key: string, error: string): string =>
  (error.startsWith(`Step "${key}"`) ? error : `Step "${key}": ${error}`).slice(0, ERROR_MAX);

export function normRun(r: Obj): WorkflowRunRow {
  const cost = isObj(r.cost) ? r.cost : {};
  return {
    ...(r as unknown as WorkflowRunRow),
    inputs: isObj(r.inputs) ? r.inputs : {},
    items: Array.isArray(r.items) ? (r.items as Obj[]) : null,
    concurrency: Math.min(WORKFLOW_LIMITS.maxConcurrency, Math.max(1, Math.floor(num(r.concurrency) || WORKFLOW_LIMITS.defaultConcurrency))),
    params: isObj(r.params) ? (r.params as RunParamsMeta) : {},
    cost: { estimatedUsd: num(cost.estimatedUsd), llmUsd: num(cost.llmUsd), paidUsd: num(cost.paidUsd) },
    counts: isObj(r.counts) ? (r.counts as RunCounts) : emptyCounts(),
  };
}
export function normStep(r: Obj): WorkflowStepRow {
  return {
    ...(r as unknown as WorkflowStepRow),
    map_index: typeof r.map_index === "number" ? r.map_index : r.map_index == null ? null : Number(r.map_index),
    attempt: num(r.attempt),
    usd: num(r.usd),
    generation_ids: Array.isArray(r.generation_ids) ? (r.generation_ids as string[]) : null,
  };
}
const emptyCounts = (): RunCounts => ({ steps: 0, done: 0, running: 0, failed: 0, skipped: 0, pending: 0 });

export async function readRun(admin: SupabaseClient, runId: string): Promise<WorkflowRunRow | null> {
  const { data, error } = await admin.from("workflow_runs").select("*").eq("id", runId).maybeSingle();
  if (error) throw new Error(`workflow run read: ${error.message}`);
  return data ? normRun(data as Obj) : null;
}
export async function readSteps(admin: SupabaseClient, runId: string): Promise<WorkflowStepRow[]> {
  const { data, error } = await admin.from("workflow_steps").select("*").eq("run_id", runId);
  if (error) throw new Error(`workflow steps read: ${error.message}`);
  return ((data ?? []) as Obj[]).map(normStep);
}
export async function readChildren(admin: SupabaseClient, parentId: string): Promise<WorkflowRunRow[]> {
  const { data, error } = await admin.from("workflow_runs").select("*").eq("parent_run_id", parentId);
  if (error) throw new Error(`workflow children read: ${error.message}`);
  return ((data ?? []) as Obj[]).map(normRun).sort((a, b) => (a.item_index ?? 0) - (b.item_index ?? 0));
}

/** the ids a step is linked to (its row, or a carousel's slides) */
export const linkedIds = (s: Pick<WorkflowStepRow, "generation_id" | "generation_ids">): string[] =>
  [...new Set([...(s.generation_id ? [s.generation_id] : []), ...(s.generation_ids ?? [])])];
export const specOf = (def: WorkflowDefinition, key: string): StepSpec | undefined => def.steps.find((s) => s.key === key);
const top = (rows: WorkflowStepRow[]) => rows.filter((r) => r.map_index === null);
/** a step's timeout: its own `timeoutS`, else the node's default, capped by the node's ceiling and the engine's */
export function timeoutSOf(spec: StepSpec | undefined, node: NodeDef | undefined): number {
  const ceiling = Math.min(WORKFLOW_LIMITS.maxTimeoutS, node?.maxTimeoutS || WORKFLOW_LIMITS.maxTimeoutS);
  const want = spec?.timeoutS ?? node?.timeoutS ?? WORKFLOW_LIMITS.defaultInstantTimeoutS;
  return Math.max(1, Math.min(ceiling, want));
}

/** the scope references resolve against: the run's inputs, the finished top-level steps' outputs, the run's id */
export function scopeOf(run: WorkflowRunRow, rows: WorkflowStepRow[]): ResolveScope {
  const steps: ResolveScope["steps"] = {};
  for (const r of top(rows)) if (r.status === "done" || r.status === "skipped") steps[r.key] = { outputs: r.status === "done" ? r.outputs : null };
  return { inputs: run.inputs, steps, run: { id: run.id } };
}

/** NodeCtx for one step at one attempt (start and onSettle). `extraParams` = the MCP's `via` stamp + the note every row
 *  the step makes carries (params.note, jobNotes.ts noteParams — History's "Why" line, the MCP's job view): the step's
 *  own `note` when its node takes one and it was given, else the RUN's (`workflow_runs.params.note`) — + the workflow
 *  stamp. `ownerIds`: the account's owner-id set a start's file checks take — absent (a settle) = none in the ctx
 *  (storageOwners.ownerSetOf falls back to [userId]). */
export function ctxFor(
  admin: SupabaseClient,
  run: WorkflowRunRow,
  step: WorkflowStepRow,
  attempt: number,
  deps: RunnerDeps,
  deadlineMs: number,
  note: string | null = cleanNote(run.params.note),
  ownerIds?: readonly string[],
  /** FG1: the recipe's final steps (Recipe.finals); absent = read from the run's definition */
  finals?: readonly string[],
): NodeCtx {
  const stamp: WorkflowStamp = { runId: run.id, stepId: step.id, key: step.key, attempt };
  if (typeof run.item_index === "number") stamp.itemIndex = run.item_index;
  // FG1: whether its rows are the run's final outputs (a recipe's own list replaces this — recipes/runtime.ts)
  stamp.final = isFinalStep(run, step.key, finals);
  const via = run.params.via;
  const characterId = run.params.characterId;
  return {
    admin,
    userId: run.user_id,
    ...(typeof run.started_by === "string" && run.started_by ? { actorId: run.started_by } : {}),
    ...(ownerIds ? { ownerIds } : {}),
    runId: run.id,
    workflowSlug: run.workflow_slug,
    stepId: step.id,
    stepKey: step.key,
    attempt,
    ...(typeof run.item_index === "number" ? { itemIndex: run.item_index } : {}),
    generationId: (i = 0) => deps.generationIdFor(step.id, attempt, i),
    deadlineMs,
    extraParams: { ...(via ? { via } : {}), ...noteParams(note), workflow: stamp },
    characterId: typeof characterId === "string" ? characterId : null,
    now: deps.now,
  };
}

// ── step writes (each conditional on the step still being where this caller read it) ──────────────────────────
export type StepPatch = Partial<Omit<WorkflowStepRow, "id" | "run_id" | "user_id" | "key" | "kind" | "map_index" | "created_at">>;
export async function writeStep(
  admin: SupabaseClient,
  step: Pick<WorkflowStepRow, "id" | "attempt">,
  from: readonly string[],
  patch: StepPatch,
  nowMs: number,
): Promise<boolean> {
  const { data, error } = await admin
    .from("workflow_steps")
    .update({ ...patch, updated_at: iso(nowMs) })
    .eq("id", step.id)
    .in("status", [...from])
    .eq("attempt", step.attempt)
    .select("id");
  if (error) throw new Error(`workflow step update: ${error.message}`);
  return (data ?? []).length > 0;
}

export type FailureInput = { error: string; transient?: boolean; refused?: boolean; declined?: boolean };
export type FailureOutcome = "retry" | "skipped" | "failed" | "lost";

/** The rows this step's attempt made: every row whose params.workflow stamp names this step at this attempt (the
 *  run's stamp index narrows the read) — a carousel's N slides, all of them, whatever their ids — plus any of the
 *  deterministic ids generationIdFor(step, attempt, 0…19) (a row whose stamp a core dropped). Ordered by those ids'
 *  index (a carousel's slide order), then by created_at. Used by a start's 409 re-entry (link them ALL), an expired
 *  unlinked paid step, and the retry rule (a paid node that made a row is never retried: the user's key may have paid
 *  for it). */
export async function rowsOfAttempt(admin: SupabaseClient, run: WorkflowRunRow, stepId: string, attempt: number, deps: RunnerDeps): Promise<string[]> {
  const ids = Array.from({ length: MAX_LINKED }, (_, i) => deps.generationIdFor(stepId, attempt, i));
  const [stamped, byId] = await Promise.all([
    admin.from("generations").select("id, created_at").eq("user_id", run.user_id).eq("params->workflow->>runId", run.id)
      .eq("params->workflow->>stepId", stepId).eq("params->workflow->>attempt", String(attempt)).order("created_at", { ascending: true }).limit(200),
    admin.from("generations").select("id, created_at").eq("user_id", run.user_id).in("id", ids),
  ]);
  if (stamped.error) throw new Error(`workflow rows read: ${stamped.error.message}`);
  if (byId.error) throw new Error(`workflow rows read: ${byId.error.message}`);
  const all = new Map<string, string>();
  for (const r of [...((stamped.data ?? []) as { id: string; created_at: string }[]), ...((byId.data ?? []) as { id: string; created_at: string }[])]) {
    all.set(r.id, String(r.created_at ?? ""));
  }
  const at = (id: string) => {
    const i = ids.indexOf(id);
    return i < 0 ? MAX_LINKED : i;
  };
  return [...all.keys()].sort((a, b) => at(a) - at(b) || (all.get(a)! < all.get(b)! ? -1 : all.get(a)! > all.get(b)! ? 1 : 0));
}

/** Every row this step's attempt made failed before the provider got it — status failed and no
 *  provider_job_id (the run cores stamp it only after the submit went through; "Ran out of time sending the files" /
 *  "… before sending the run" fail the row before that) — or it made none. Such an attempt billed nothing on the
 *  user's key, so a transient retry may send the step again under its next attempt's ids. A row still pending /
 *  processing, or one the provider took, keeps the made-row rule: never sent twice. */
export async function attemptUnsent(admin: SupabaseClient, run: WorkflowRunRow, stepId: string, attempt: number, deps: RunnerDeps): Promise<boolean> {
  const ids = await rowsOfAttempt(admin, run, stepId, attempt, deps);
  if (!ids.length) return true;
  const { data, error } = await admin.from("generations").select("id, status, provider_job_id").eq("user_id", run.user_id).in("id", ids);
  if (error) throw new Error(`workflow rows read: ${error.message}`);
  const rows = (data ?? []) as { id: string; status: string; provider_job_id: string | null }[];
  return rows.length === ids.length && rows.every((r) => r.status === "failed" && !r.provider_job_id);
}

/** A running step that did not make it: retry (pending + not-before) when its `retry` allows, else skipped
 *  (`onError: skip`) or failed. `refused` is never retried; a paid node that already made a row is never retried by
 *  the engine — except a failure the provider's content filter `declined` when the step says `retry: { on:
 *  "declined" }` (the row failed at the provider; the carousel sends such a slide again once), and a transient failure whose rows all failed before the provider got anything (attemptUnsent: nothing billed); a node
 *  that is not `retryable` never is. `on`: transient → a transient failure, declined → a declined one, any → every
 *  one, a list → any of its causes. Conditional on the step still running at its attempt. */
export async function failRunningStep(
  admin: SupabaseClient,
  run: WorkflowRunRow,
  step: WorkflowStepRow,
  spec: StepSpec | undefined,
  node: NodeDef | undefined,
  f: FailureInput,
  deps: RunnerDeps,
): Promise<FailureOutcome> {
  const nowMs = deps.now();
  const error = f.error.slice(0, ERROR_MAX);
  const causes = retryCauses(spec?.retry?.on);
  const declinedRetry = causes.includes("declined") && f.declined === true;
  let retry =
    !f.refused &&
    !!spec?.retry &&
    step.attempt <= spec.retry.times &&
    node?.retryable !== false &&
    (causes.includes("any") || (causes.includes("transient") && f.transient === true) || declinedRetry);
  if (retry && node?.paid && !declinedRetry && !(await attemptUnsent(admin, run, step.id, step.attempt, deps))) retry = false;
  if (retry) {
    const ok = await writeStep(admin, step, ["running"], {
      status: "pending", error, claimed_until: iso(nowMs + WORKFLOW_LIMITS.retryBackoffMs * Math.max(1, step.attempt)),
      claimed_by: null, finished_at: null,
    }, nowMs);
    return ok ? "retry" : "lost";
  }
  const skip = spec?.onError === "skip";
  const ok = await writeStep(admin, step, ["running"], {
    status: skip ? "skipped" : "failed", outputs: null, error, finished_at: iso(nowMs), claimed_until: null,
  }, nowMs);
  return ok ? (skip ? "skipped" : "failed") : "lost";
}

// ── the settle of a paid step (the hook, the recipe right after a link, the in-flight net) ────────────────────
export type SettleStepOutcome = "done" | "pending" | "noop" | FailureOutcome;
const SETTLED_COLUMNS = "id, status, params, image_urls, error, completed_at, mode";

/** When every row a running step is linked to is terminal: node.onSettle → done / retry / skipped / failed. Rows
 *  still in flight → "pending" (a carousel's other slides); a step no longer running → "noop". A linked row that is
 *  gone (deleted) counts as failed. Idempotent: every write is conditional on the step still running at its attempt. */
export async function settleStep(
  admin: SupabaseClient,
  run: WorkflowRunRow,
  step: WorkflowStepRow,
  deps: RunnerDeps,
): Promise<SettleStepOutcome> {
  if (step.status !== "running") return "noop";
  const ids = linkedIds(step);
  if (!ids.length) return "noop";
  const { data, error } = await admin.from("generations").select(SETTLED_COLUMNS).eq("user_id", run.user_id).in("id", ids);
  if (error) throw new Error(`workflow settle read: ${error.message}`);
  const byId = new Map(((data ?? []) as SettledRow[]).map((r) => [r.id, r]));
  const rows: SettledRow[] = ids.map(
    (id) => byId.get(id) ?? { id, status: "failed", params: null, image_urls: null, error: "The job was deleted before it finished." },
  );
  if (rows.some((r) => IN_FLIGHT_ROW.includes(r.status))) return "pending";
  const spec = specOf(run.definition, step.key);
  const node = deps.registry[step.kind];
  const ctx = ctxFor(admin, run, step, step.attempt, deps, deps.now() + 30_000);
  let res: NodeSettleResult;
  try {
    res = node?.onSettle ? await node.onSettle(rows, ctx) : genericSettle(rows);
  } catch (e) {
    console.error(`workflow settle ${step.id}: onSettle threw:`, errText(e));
    res = { ok: false, error: scrubWords(`The step's result could not be read: ${errText(e)}`) };
  }
  if ("pending" in res) return "pending";
  const nowMs = deps.now();
  if (res.ok) {
    const ok = await writeStep(admin, step, ["running"], {
      status: "done", outputs: res.outputs, error: null, finished_at: iso(nowMs), claimed_until: null,
    }, nowMs);
    return ok ? "done" : "noop";
  }
  return failRunningStep(admin, run, step, spec, node, { error: res.error, transient: res.retry === true, declined: res.declined === true }, deps);
}

/** a paid node without onSettle (none should be): the rows' URLs, or the first failure's words */
function genericSettle(rows: SettledRow[]): NodeSettleResult {
  const bad = rows.find((r) => r.status !== "completed");
  if (bad) return { ok: false, error: bad.error || "The job failed." };
  return { ok: true, outputs: { urls: rows.flatMap((r) => r.image_urls ?? []) } };
}

// ── derive (pure parts) ──────────────────────────────────────────────────────────────────────────────────────
export function stepCounts(rows: WorkflowStepRow[]): RunCounts {
  const t = top(rows);
  const n = (s: string) => t.filter((r) => r.status === s).length;
  return { steps: t.length, done: n("done"), running: n("running"), failed: n("failed"), skipped: n("skipped"), pending: n("pending") + n("ready") };
}

/** Σ rowSpendUsd (guard.ts's rule — what the user's key paid or has committed) of the rows the steps link and, with
 *  `runId`, of every row the run stamped: a step sent again (a declined row → its second attempt's own row) links its
 *  new row only, and the first one, billed or carrying the LLM's cost, stays in the run's cost. */
export async function paidUsdOf(admin: SupabaseClient, userId: string, rows: WorkflowStepRow[], runId?: string): Promise<number> {
  const all = new Set(rows.flatMap(linkedIds));
  if (runId) {
    const { data, error } = await admin.from("generations").select("id").eq("user_id", userId).eq("params->workflow->>runId", runId).limit(1000);
    if (error) throw new Error(`workflow rows read: ${error.message}`);
    for (const r of (data ?? []) as { id: string }[]) all.add(r.id);
  }
  const ids = [...all];
  let sum = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from("generations").select(`id, ${SPEND_SELECT}`).eq("user_id", userId).in("id", ids.slice(i, i + 100));
    if (error) throw new Error(`workflow spend read: ${error.message}`);
    for (const r of (data ?? []) as unknown as (SpendRow & { id: string })[]) sum += rowSpendUsd(r);
  }
  return round6(sum);
}

export async function costOf(admin: SupabaseClient, run: WorkflowRunRow, rows: WorkflowStepRow[]): Promise<RunCost> {
  return {
    estimatedUsd: run.cost.estimatedUsd,
    llmUsd: round6(rows.reduce((s, r) => s + num(r.usd), 0)),
    paidUsd: await paidUsdOf(admin, run.user_id, rows, run.id),
  };
}

/** a batch parent's counts + cost from its children */
export function batchTotals(parent: WorkflowRunRow, kids: WorkflowRunRow[]): { counts: RunCounts; cost: RunCost } {
  const c = emptyCounts();
  for (const k of kids) for (const f of ["steps", "done", "running", "failed", "skipped", "pending"] as const) c[f] += num(k.counts?.[f]);
  const by = (s: RunStatus) => kids.filter((k) => k.status === s).length;
  return {
    counts: { ...c, items: kids.length, itemsDone: by("done"), itemsRunning: by("running"), itemsFailed: by("failed"), itemsQueued: by("queued") },
    cost: {
      estimatedUsd: parent.cost.estimatedUsd,
      llmUsd: round6(kids.reduce((s, k) => s + k.cost.llmUsd, 0)),
      paidUsd: round6(kids.reduce((s, k) => s + k.cost.paidUsd, 0)),
    },
  };
}

/** a batch parent's status from its children: any queued / running → running; else any paused → paused; else
 *  failed if one failed, cancelled if every one was, done otherwise */
export function batchStatus(kids: WorkflowRunRow[]): { status: RunStatus; error: string | null } {
  if (!kids.length) return { status: "done", error: null };
  if (kids.some((k) => k.status === "queued" || k.status === "running")) return { status: "running", error: null };
  if (kids.some((k) => k.status === "paused")) return { status: "paused", error: null };
  const failed = kids.filter((k) => k.status === "failed").length;
  if (failed) return { status: "failed", error: `${failed} of ${kids.length} ${kids.length === 1 ? "item" : "items"} failed — each item's run says why.` };
  if (kids.every((k) => k.status === "cancelled")) return { status: "cancelled", error: null };
  return { status: "done", error: null };
}

/** Bookkeeping for a run that is not live (paused, or finished while its paid steps still settle): counts + cost
 *  written again, conditional on the status read. Never throws. */
export async function refreshRunTotals(admin: SupabaseClient, runId: string, nowMs = Date.now()): Promise<void> {
  try {
    const run = await readRun(admin, runId);
    if (!run || run.status === "queued" || run.status === "running") return;
    let patch: { counts: RunCounts; cost: RunCost };
    if (run.items) patch = batchTotals(run, await readChildren(admin, run.id));
    else {
      const rows = await readSteps(admin, run.id);
      patch = { counts: stepCounts(rows), cost: await costOf(admin, run, rows) };
    }
    await admin.from("workflow_runs").update({ ...patch, updated_at: iso(nowMs) }).eq("id", run.id).eq("status", run.status);
  } catch (e) {
    console.error(`workflow run ${runId}: totals not refreshed:`, errText(e));
  }
}

/** A live run is due now: next_wake_at = now and its task woken (a finished / paused one is left alone). */
export async function pokeRun(admin: SupabaseClient, runId: string, nowMs = Date.now()): Promise<void> {
  const { data, error } = await admin.from("workflow_runs").update({ next_wake_at: iso(nowMs) }).eq("id", runId).in("status", ["queued", "running"]).select("id, user_id, params");
  if (error) console.error(`workflow run ${runId}: poke failed: ${error.message}`);
  const row = ((data ?? []) as { user_id?: string; params?: unknown }[])[0];
  if (row?.user_id) await wakeRun(runId, row.user_id, null, runMachine(row.params));
}

/** The character pictures a PAID step sends — the `references` output of the run's first finished
 *  `character` step (Subject 1's face / body / expressions as { assetId, url }, the outfit { id, name, url }, the
 *  labelled props), each kept only when the step's own resolved fields carry that URL (a step that sends the face alone
 *  records the face alone; a step that sends none of them, nothing). null = none. Pure. */
export function referencesFor(def: WorkflowDefinition, scope: ResolveScope, inputs: Record<string, unknown>): JobReferences | null {
  const sent = new Set<string>();
  const walk = (v: unknown, depth: number): void => {
    if (typeof v === "string") sent.add(v.trim());
    else if (depth < 4 && v && typeof v === "object") for (const x of Array.isArray(v) ? v : Object.values(v)) walk(x, depth + 1);
  };
  walk(inputs, 0);
  const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
  for (const s of def.steps) {
    if (s.kind !== "character") continue;
    const refs = scope.steps[s.key]?.outputs?.references;
    if (!isObj(refs)) continue;
    const out: JobReferences = {};
    for (const role of ["face", "body", "expressions"] as const) {
      const p = refs[role];
      if (isObj(p) && typeof p.url === "string" && sent.has(p.url)) out[role] = pictureRef(p, p.url);
    }
    const o = refs.outfit;
    if (isObj(o) && typeof o.url === "string" && sent.has(o.url)) out.outfit = { id: str(o.id), name: str(o.name), url: o.url };
    if (Array.isArray(refs.props)) {
      const props = refs.props
        .filter((p): p is Obj => isObj(p) && typeof p.url === "string" && sent.has(p.url))
        .map((p) => ({ url: p.url as string, label: typeof p.label === "string" ? p.label : "" }));
      if (props.length) out.props = props;
    }
    if (Object.keys(out).length) return out;
  }
  return null;
}

/** one picture of the character node's `references` as the row records it: { assetId, url } + (the picker rule per use)
 *  `for_use` / `rule` when the node gave them — absent ones are left out */
const PICTURE_RULES: readonly string[] = ["model", "kind", "default", "picked"];
function pictureRef(p: Obj, url: string): JobReferencePicture {
  const out: JobReferencePicture = { assetId: typeof p.assetId === "string" && p.assetId ? p.assetId : null, url };
  if (typeof p.for_use === "string" && p.for_use) out.for_use = p.for_use;
  if (typeof p.rule === "string" && PICTURE_RULES.includes(p.rule)) out.rule = p.rule as JobReferencePicture["rule"];
  return out;
}

/** a map step's children: one pending row per item (deterministic ids; a second write changes nothing) */
export async function insertChildren(admin: SupabaseClient, run: WorkflowRunRow, parent: WorkflowStepRow, n: number, deps: RunnerDeps): Promise<void> {
  const at = iso(deps.now());
  const kids = Array.from({ length: n }, (_, i) => ({
    id: deps.stepId(run.id, parent.key, i), run_id: run.id, user_id: run.user_id, key: parent.key, kind: parent.kind, map_index: i,
    status: "pending", attempt: 0, usd: 0, created_at: at, updated_at: at,
  }));
  for (let i = 0; i < kids.length; i += 50) {
    const { error } = await admin.from("workflow_steps").upsert(kids.slice(i, i + 50), { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error(`workflow map children insert: ${error.message}`);
  }
}

/** a map parent's outputs: for every output key (the node's declared ones — not "*", which only says "any" — + any a
 *  child wrote), the children's values in item order (a skipped / cancelled item → null) */
export function mapOutputs(kids: WorkflowStepRow[], node: NodeDef | undefined): Obj {
  const keys = new Set<string>((node?.outputs ?? []).map((o) => o.key).filter((k) => k !== "*"));
  for (const k of kids) if (isObj(k.outputs)) for (const key of Object.keys(k.outputs)) keys.add(key);
  const out: Obj = {};
  for (const key of keys) out[key] = kids.map((k) => (k.status === "done" && isObj(k.outputs) && k.outputs[key] !== undefined ? k.outputs[key] : null));
  // why each skipped item gave nothing (the provider's words: "blocked by the safety policy" …), only when one did
  if (kids.some((k) => k.status === "skipped" && k.error)) out.skippedErrors = kids.map((k) => (k.status === "skipped" && k.error ? k.error : null));
  return out;
}

// ── the in-flight net (the recipe task's poll and the tick; every write conditional) ────────────────────────────
/** Running steps whose linked rows are all terminal (a hook that never ran: the function died after the row's write,
 *  or a route that could not load the nodes) → settled now. Returns how many moved. */
export async function settleLinkedSteps(admin: SupabaseClient, run: WorkflowRunRow, deps: RunnerDeps): Promise<number> {
  let moved = 0;
  for (const s of (await readSteps(admin, run.id)).filter((r) => r.status === "running" && linkedIds(r).length)) {
    const o = await settleStep(admin, run, s, deps);
    if (o !== "pending" && o !== "noop" && o !== "lost") moved++;
  }
  return moved;
}

/** Running steps whose claim ran out: an instant step → retry when its `retry`
 *  allows, else failed with WORKFLOW_WORDS.serverStopped; a paid step whose row is still in flight → failed with
 *  WORKFLOW_WORDS.timedOut (the row keeps settling into History); a paid step the server stopped before it was
 *  linked → its attempt's rows linked when they exist (the claim renewed), else as an instant step. The write is
 *  conditional on the claim read, so a settle racing it wins cleanly. Returns how many moved. */
export async function expireClaims(admin: SupabaseClient, run: WorkflowRunRow, deps: RunnerDeps): Promise<number> {
  const nowMs = deps.now();
  let moved = 0;
  const rows = await readSteps(admin, run.id);
  for (const s of rows) {
    if (s.status !== "running" || !s.claimed_until || Date.parse(s.claimed_until) > nowMs) continue;
    const spec = specOf(run.definition, s.key);
    const node = deps.registry[s.kind];
    const timeoutS = timeoutSOf(spec, node);
    const ids = linkedIds(s);
    if (node?.paid && ids.length) {
      const skip = spec?.onError === "skip";
      const { data } = await admin.from("workflow_steps")
        .update({ status: skip ? "skipped" : "failed", outputs: null, error: WORKFLOW_WORDS.timedOut(s.key, timeoutS), finished_at: iso(nowMs), claimed_until: null, updated_at: iso(nowMs) })
        .eq("id", s.id).eq("status", "running").eq("attempt", s.attempt).eq("claimed_until", s.claimed_until).select("id");
      if ((data ?? []).length) moved++;
      continue;
    }
    if (node?.paid) {
      const found = await rowsOfAttempt(admin, run, s.id, s.attempt, deps);
      if (found.length) {
        const { data } = await admin.from("workflow_steps")
          .update({
            generation_id: found.length === 1 ? found[0] : null, generation_ids: found.length > 1 ? found : null,
            claimed_until: iso(nowMs + timeoutS * 1000), updated_at: iso(nowMs),
          })
          .eq("id", s.id).eq("status", "running").eq("attempt", s.attempt).eq("claimed_until", s.claimed_until).select("id");
        if ((data ?? []).length) moved++;
        continue;
      }
    }
    // the claim read is the condition: a step re-claimed or settled since then is left alone
    const o = await failRunningStep(admin, run, { ...s }, spec, node, { error: WORKFLOW_WORDS.serverStopped, transient: true }, {
      ...deps,
      now: () => nowMs,
    });
    if (o !== "lost") moved++;
  }
  return moved;
}
