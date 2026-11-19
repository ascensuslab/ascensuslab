// Workflows — THE runner (docs/WORKFLOWS.md §4 EC, 2026-10-07 — Daniel: "Bulk is just running that specific workflow
// multiple times with different inputs"; "if we can reproduce the current setups with workflows in a nice manner we can
// just remove the bar completely"). SERVER ONLY. advanceRun moves ONE run as far as its budget allows and is safe to
// call from anywhere, any number of times, at once: inside the two settle functions (settleHook.ts — a row settled →
// its step → the next steps), from the minute tick (tick.ts — pg_cron through pg_net), the cron / browser reconcile,
// the MCP and the UI's nudge. No browser has to stay open.
//   1. LEASE — one conditional update (status queued|running, no live lease) takes the run for this call; 0 rows =
//      another caller has it and nothing else happens. The lease lasts leaseMs, or the budget + 10 s when longer (an
//      advance never outlives its own lease). A queued batch CHILD is only ever started by its parent (the parent's
//      `concurrency`): any other caller is redirected to the parent.
//   2. A batch PARENT (`items`): starts `concurrency − running` queued children (each its own advanceRun with an even
//      share of the budget) and derives its status / counts / cost from them. It never has steps.
//   3. The first advance materialises one workflow_steps row per step (deterministic ids, on conflict do nothing) and
//      flips queued → running.
//   4. The loop (while more than 2 s is left): a failed step ends the run; a map parent whose children are all
//      terminal is done (its outputs = one list per output key, in item order); the `stop_after` step done → paused;
//      readySteps → each: `when` false → skipped; a `map` → its children (one row per item, the list kept on the
//      parent's `inputs.items`) — `concurrency` of them claimed at once; a node → CLAIM (conditional on the step still
//      pending at the attempt read — two callers never both win) → node.start: outputs → done; generation id(s) →
//      linked, the step stays running until its row(s) settle (and is settled right here when they already have);
//      a core's 409 on the deterministic id → EVERY row this attempt made linked (found by its params.workflow stamp:
//      stepId + attempt — all N rows of a node that makes several, not just the first id; re-entry); a throw /
//      { ok: false } →
//      transient + `retry` → pending again after retryBackoffMs × attempt (the step's `claimed_until` holds that
//      not-before while it is pending), `refused` never retried, a paid node that already made a row never retried —
//      but one the provider's content filter `declined` under `retry: { on: "declined" }` (RB2, 2026-10-07: today's
//      carousel sends a declined slide again once; the row failed at the provider, the next attempt makes its own);
//      else `onError: skip` → skipped (null outputs), else failed (the run fails). E1 (2026-10-12): `on` may be a list
//      (transient + declined); a paid node whose attempt made rows that ALL failed before the provider got anything
//      (status failed, no provider_job_id — the run core's "Ran out of time sending the files") is retried under a
//      transient retry: nothing was billed, the next attempt makes its own row (generationIdFor's next attempt).
//      A node that needs more time than is
//      left is not started — its own `minStartLeftMs` (on the resolved inputs), else paidStartMinLeftMs (45 s) for a
//      paid one, instantStartMinLeftMs (15 s) for an `llm` one — the loop stops and the tick takes it (the run keeps
//      its due time). E1: a node that finds, once started, that too little is left and sent nothing answers
//      `{ deferred: true }` (the llm node's "Only N s were left") → the step goes back to pending AT THE SAME ATTEMPT
//      (no claim, no backoff, no retry spent, never failed) and the run stops as above — the same "time" stop, so the
//      next pass starts it. (Until E1 that answer was a transient failure, and a step without `retry` — every llm step
//      of the four system workflows — FAILED on it: the "starts again shortly" that never happened, half of the
//      agent's 54-item Image batch.) A PAID step's rows carry params.references (E1): the pictures of the run's
//      `character` step it sends (referencesFor). At most maxStartsPerAdvance PAID starts per call — instant steps (template, measure,
//      character, llm) start freely within the budget (a raw carousel's 8 template children never hold its edits
//      back). Every row a step makes carries the run's note (params.note via extraParams; a node that takes a `note`
//      — model → params.run.note — gets it when the step gives none). Pending steps nothing can ever make ready (a dep
//      that will never be done, nothing in flight) are cancelled and the run fails with words — a run never hangs.
//   5. DERIVE — status (done: outputs from the declared `outputs`; failed: pending steps cancelled, running paid ones
//      left to settle into History; paused; running), counts, cost (llmUsd = Σ step usd; paidUsd = Σ rowSpendUsd of
//      the linked rows — the MCP guard's rule), next_wake_at (now when work was left for lack of time; else the
//      earliest claim / retry not-before, so the tick looks at it; within a minute while ANY paid step is running — the
//      provider's webhook may never reach the server that settles (dev, or a webhook lost on prod: the paid gate of
//      2026-10-07 night), so the tick's (a) polls the rows' providers once a minute; it also covers a row the step did
//      not stamp — a node that links a row another path made — for which no hook ever fires) —
//      written WITH the release, conditional on lease_token = mine and the status still queued|running (a cancel in
//      between wins).
//   6. After the release the steps are read once more: a step that settled while this call derived (its hook could
//      not take the lease) → advance again while time is left, else next_wake_at = now (the tick takes it). This
//      check-after-unlock is what makes "the hook could not get the lease" safe.
//   7. A child → its parent advances with what is left (the parent derives, admits the next item).
//   8. E5 (2026-10-12, the worker — worker.ts, docs/WORKER.md): in TRIGGER mode a live run is a Trigger.dev task's
//      (one per run row, looping this function with no clock). Two hooks, both no-ops in tick mode (the default — the
//      goldens and the walks see the engine unchanged): (i) at the release, a live run with a next_wake_at is woken at
//      that time (wakeRun — idempotent per run per minute; "self" inside the run's own task, whose loop sleeps until
//      it); pokeRun wakes too; (ii) a batch PARENT does not advance its admitted children inline — each is flipped
//      queued → running (due now) and woken, so every item advances in its own task at once (a wake that fails → that
//      child is advanced inline as in tick mode). The floors stay: with the worker's budget (NO_CLOCK_MS) they pass.
// OF1 (2026-11-05 — storageOwners.ts): every node start gets NodeCtx.ownerIds = the run's ACCOUNT's owner-id set (the account +
// the former owners whose content was moved into it — a moved file keeps its former account's id in its key), the own-file
// rule's owner in the measure / llm / character / model nodes. RunnerDeps.ownerIds reads it at most ONCE per advance call,
// just before the first claim (never per step, never at a settle — no node checks files there); unread → that step stays
// pending at its attempt (nothing claimed), the pass stops ("owners") and the run is due again in OWNERS_RETRY_MS — the run
// is never failed for it.
// H2's app spending cap (2026-10-24) is RETIRED (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md): no step runs on an app key any
// more (the llm and gpu nodes run on the user's own OpenRouter / RunPod keys), so nothing is claimed before a start.
// Every write is conditional (status in …, attempt = the one read, lease_token = mine). Every error a step or a run
// gets is WORKFLOW_WORDS', the node's own (never the provider's name), or this file's — a throw's message is scrubbed.
// Dependencies (the pure core of slice EB, the registry of slice NN, the clock, the lease token) are injectable
// (`deps` / setRunnerDefaults) and loaded lazily otherwise — scripts/workflows-runner-golden.mts runs all of it on an
// in-memory database with fake nodes.

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanNote, noteParams } from "@/lib/jobNotes";
import { rowSpendUsd, SPEND_SELECT, type SpendRow } from "@/lib/mcp/guard";
import { ownerIdsOf } from "@/lib/storageOwners";
import {
  isTerminalRun,
  isTerminalStep,
  retryCauses,
  WORKFLOW_LIMITS,
  WORKFLOW_WORDS,
  type NodeCtx,
  type NodeDef,
  type NodeRegistry,
  type NodeSettleResult,
  type NodeStartResult,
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
import type { FieldReq, ResolvedWith, ResolveScope } from "./resolve";
import { wakeRun, wakeTaken, workerMode } from "./worker";

// ── the dependencies ─────────────────────────────────────────────────────────────────────────────────────────
export type { ResolveScope };
export type RunnerDeps = {
  registry: NodeRegistry;
  /** graph.ts: the pending steps whose deps are all done (rows = the run's top-level rows) */
  readySteps: (def: WorkflowDefinition, rows: WorkflowStepRow[]) => string[];
  /** resolve.ts (`missing` = the required fields whose reference came out empty) */
  resolveWith: (withObj: Record<string, unknown> | undefined, scope: ResolveScope, fields?: readonly FieldReq[]) => ResolvedWith;
  resolveValue: (v: unknown, scope: ResolveScope) => unknown;
  whenValue: (when: StepSpec["when"], scope: ResolveScope) => boolean;
  /** ids.ts */
  stepId: (runId: string, key: string, mapIndex?: number | null) => string;
  generationIdFor: (stepId: string, attempt: number, i?: number) => string;
  now: () => number;
  /** a fresh lease token */
  token: () => string;
  /** OF1: the run's account's owner-id set (storageOwners.ownerIdsOf) — read at most once per advance call, before the
   *  first node start; throws when it could not be read (storageOwners.OwnerIdsUnread) */
  ownerIds: (admin: SupabaseClient, accountId: string) => Promise<readonly string[]>;
};

let defaultsOverride: Partial<RunnerDeps> | null = null;
/** The goldens: dependencies every advance takes unless the call brings its own (the settle files call the hook with
 *  no deps — this is how a golden reaches them). null = back to the real modules. */
export function setRunnerDefaults(d: Partial<RunnerDeps> | null): void {
  defaultsOverride = d;
}

/** The clock the runner would use — the given one, the goldens' override, else Date.now — without loading anything (the
 *  tick reads it before it knows whether any run is due). */
export const runnerNow = (given: Partial<RunnerDeps> = {}): (() => number) => given.now ?? defaultsOverride?.now ?? (() => Date.now());

/** The given deps over the overrides; whatever is still missing loaded from ./ids, ./graph, ./resolve, ./nodes. */
export async function resolveRunnerDeps(given: Partial<RunnerDeps> = {}): Promise<RunnerDeps> {
  const have: Partial<RunnerDeps> = { ...(defaultsOverride ?? {}), ...given };
  const out: Partial<RunnerDeps> = { now: () => Date.now(), token: () => randomUUID(), ownerIds: ownerIdsOf, ...have };
  if (!out.stepId || !out.generationIdFor) {
    const ids = await import("./ids");
    out.stepId ??= ids.stepId;
    out.generationIdFor ??= ids.generationIdFor;
  }
  if (!out.readySteps) out.readySteps = (await import("./graph")).readySteps;
  if (!out.resolveWith || !out.resolveValue || !out.whenValue) {
    const resolve = await import("./resolve");
    out.resolveWith ??= resolve.resolveWith;
    out.resolveValue ??= resolve.resolveValue;
    out.whenValue ??= resolve.whenValue;
  }
  if (!out.registry) out.registry = (await import("./nodes")).registry;
  return out as RunnerDeps;
}

// ── the knobs (WORKFLOW_LIMITS holds the ones Daniel can change) ─────────────────────────────────────────────
/** the loop stops with this much left: the derive + the release */
const LOOP_RESERVE_MS = 2_000;
/** a node's ctx.deadlineMs = the advance's deadline less this (the link + the derive after it) */
const NODE_DEADLINE_MARGIN_MS = 1_500;
/** the lease covers the budget + this when the budget is longer than leaseMs */
const LEASE_SLACK_MS = 10_000;
/** a batch child is not admitted with less than this (it would only lease and release) */
const MIN_CHILD_BUDGET_MS = 1_000;
/** a batch parent with items in flight looks at itself this often even when no child pokes it */
const PARENT_HEARTBEAT_MS = 10 * 60_000;
const MAX_PASSES = 80;
/** check-after-unlock re-advances per call (then next_wake_at = now) */
const MAX_REDO = 2;
/** the most slides / rows one step can link (a carousel's ≤ 20) — the 409 re-entry also looks for this many ids */
const MAX_LINKED = 20;
/** the instant kinds that need WORKFLOW_LIMITS.instantStartMinLeftMs unless they say otherwise (an LLM call: a video
 *  analysis takes 10–30 s; the others — template, measure, character — take seconds) */
const SLOW_INSTANT_KINDS: readonly string[] = ["llm"];
/** What must be left for a node to start (it would only meet its own ctx.deadlineMs; the tick takes it): the node's own
 *  `minStartLeftMs` when it declares one — a number, or a function of the RESOLVED inputs (the llm node: the Wan
 *  analysis 60 s, with a video 30 s, else 15 s) — else paidStartMinLeftMs (45 s) for a paid node, instantStartMinLeftMs
 *  (15 s) for kind `llm`, the loop's own reserve for any other. A node's function that throws / answers nonsense → the
 *  default rule. */
export function startMinLeftMs(node: Pick<NodeDef, "kind" | "paid" | "minStartLeftMs">, inputs: Record<string, unknown> = {}): number {
  const base = node.paid ? WORKFLOW_LIMITS.paidStartMinLeftMs : SLOW_INSTANT_KINDS.includes(node.kind) ? WORKFLOW_LIMITS.instantStartMinLeftMs : LOOP_RESERVE_MS;
  const own = node.minStartLeftMs;
  if (own === undefined) return base;
  let ms: unknown;
  try {
    ms = typeof own === "function" ? own(inputs) : own;
  } catch {
    return base;
  }
  return typeof ms === "number" && Number.isFinite(ms) && ms >= 0 ? Math.max(ms, LOOP_RESERVE_MS) : base;
}
/** While a paid step is running, the run looks at itself this often (Fable, 2026-10-07 night — the paid gate: the step's
 *  claim is its node's timeout, 45–90 min away, and a webhook that never reaches the server that settles — dev, or one
 *  lost on prod — would leave the run unseen until then): the tick's (a) polls the rows' providers (one GET each; the
 *  settles are idempotent), then settles the step. It is also the only way a row the step did not stamp settles (a
 *  node that links a row another path made: no hook ever fires for that row). An instant step keeps its claim. */
const PAID_POLL_MS = 60_000;
const ERROR_MAX = 600;
const IN_FLIGHT_ROW = ["pending", "processing"];
/** OF1: the owner ids could not be read — the run is looked at again this much later (the worker's error wait) */
const OWNERS_RETRY_MS = 30_000;

/** E5: "worker" = the Trigger.dev task (lease_by / claimed_by say so) */
export type AdvanceSource = "mcp" | "settle" | "tick" | "ui" | "cron" | "worker";
export type AdvanceOpts = {
  budgetMs: number;
  source: AdvanceSource;
  registry?: NodeRegistry;
  now?: () => number;
  /** internal: a batch parent starting this queued child (nobody else starts one — the parent's concurrency) */
  admitted?: boolean;
  /** the goldens */
  deps?: Partial<RunnerDeps>;
};
export type AdvanceResult = { leased: boolean; status: RunStatus; started: number; settled: number };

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
const childrenOf = (rows: WorkflowStepRow[], key: string) =>
  rows.filter((r) => r.key === key && r.map_index !== null).sort((a, b) => (a.map_index ?? 0) - (b.map_index ?? 0));
const isPending = (r: WorkflowStepRow) => r.status === "pending" || r.status === "ready";
/** a pending step backing off after a retry: its claimed_until is the not-before */
const backingOff = (r: WorkflowStepRow, nowMs: number) => isPending(r) && !!r.claimed_until && Date.parse(r.claimed_until) > nowMs;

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
 *  stamp. `ownerIds` (OF1): the account's owner-id set a start's file checks take — absent (a settle) = none in the ctx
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
): NodeCtx {
  const stamp: WorkflowStamp = { runId: run.id, stepId: step.id, key: step.key, attempt };
  if (typeof run.item_index === "number") stamp.itemIndex = run.item_index;
  const via = run.params.via;
  const characterId = run.params.characterId;
  return {
    admin,
    userId: run.user_id,
    ...(ownerIds ? { ownerIds } : {}),
    runId: run.id,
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
 *  index (a carousel's slide order), then by created_at. Used by the 409 re-entry (link them ALL), the tick's unlinked
 *  paid step, and the retry rule (a paid node that made a row is never retried: the user's key may have paid for it). */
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

/** E1 (2026-10-12): every row this step's attempt made failed before the provider got it — status failed and no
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
 *  "declined" }` (the row failed at the provider; today's carousel sends such a slide again once — RB2), and (E1) a
 *  transient failure whose rows all failed before the provider got anything (attemptUnsent: nothing billed); a node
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

/** A step that fails before it was claimed (its `when` / `map` / fields could not be read): skipped or failed. */
async function failPendingStep(admin: SupabaseClient, step: WorkflowStepRow, spec: StepSpec | undefined, error: string, nowMs: number): Promise<FailureOutcome> {
  const skip = spec?.onError === "skip";
  const ok = await writeStep(admin, step, ["pending", "ready"], {
    status: skip ? "skipped" : "failed", outputs: null, error: error.slice(0, ERROR_MAX), finished_at: iso(nowMs), claimed_until: null,
  }, nowMs);
  return ok ? (skip ? "skipped" : "failed") : "lost";
}

// ── the settle of a paid step (the hook, the runner right after a link, the tick's safety net) ────────────────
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

/** The rows the steps link (+ with `runId`, every row the run stamped — an earlier attempt's), read once: Σ rowSpendUsd
 *  (guard.ts's rule — what the user's key paid or has committed)
 *  and the running steps linked to a row that does not carry THEIR stamp (no hook will fire for it — PAID_POLL_MS). */
export async function linkedRowsInfo(
  admin: SupabaseClient,
  userId: string,
  rows: WorkflowStepRow[],
  runId?: string,
): Promise<{ paidUsd: number; foreign: Set<string> }> {
  const all = new Set(rows.flatMap(linkedIds));
  if (runId) {
    // every row the run stamped counts too: a step sent again (a declined row → its second attempt's own row, RB2)
    // links its new row only — the first one, billed or carrying the LLM's cost, must not drop out of the run's cost
    const { data, error } = await admin.from("generations").select("id").eq("user_id", userId).eq("params->workflow->>runId", runId).limit(1000);
    if (error) throw new Error(`workflow rows read: ${error.message}`);
    for (const r of (data ?? []) as { id: string }[]) all.add(r.id);
  }
  const ids = [...all];
  const stampOf = new Map<string, string | null>();
  let sum = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from("generations").select(`id, wfStep:params->workflow->>stepId, ${SPEND_SELECT}`).eq("user_id", userId).in("id", ids.slice(i, i + 100));
    if (error) throw new Error(`workflow spend read: ${error.message}`);
    for (const r of (data ?? []) as unknown as (SpendRow & { id: string; wfStep?: string | null })[]) {
      sum += rowSpendUsd(r);
      stampOf.set(r.id, r.wfStep ?? null);
    }
  }
  const foreign = new Set<string>();
  for (const s of rows) {
    if (s.status === "running" && linkedIds(s).some((id) => stampOf.has(id) && stampOf.get(id) !== s.id)) foreign.add(s.id);
  }
  return { paidUsd: round6(sum), foreign };
}
export async function paidUsdOf(admin: SupabaseClient, userId: string, rows: WorkflowStepRow[], runId?: string): Promise<number> {
  return (await linkedRowsInfo(admin, userId, rows, runId)).paidUsd;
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

/** the signature the check-after-unlock compares: every step's status */
const stepsSig = (rows: WorkflowStepRow[]) =>
  rows.map((r) => `${r.key}#${r.map_index ?? ""}=${r.status}`).sort().join("|");
const kidsSig = (kids: WorkflowRunRow[]) => kids.map((k) => `${k.id}=${k.status}`).join("|");

/** Lease-free bookkeeping for a run nobody can lease (paused, or finished while its paid steps still settle): counts
 *  + cost written again, conditional on the status read and no lease. Never throws. */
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
    await admin.from("workflow_runs").update({ ...patch, updated_at: iso(nowMs) }).eq("id", run.id).eq("status", run.status).is("lease_token", null);
  } catch (e) {
    console.error(`workflow run ${runId}: totals not refreshed:`, errText(e));
  }
}

/** next_wake_at = now for a run that can still move (the tick takes it; E5 trigger mode: its task is woken); a finished
 *  / paused one is left alone */
export async function pokeRun(admin: SupabaseClient, runId: string, nowMs = Date.now()): Promise<void> {
  if (workerMode() !== "trigger") {
    const { error } = await admin.from("workflow_runs").update({ next_wake_at: iso(nowMs) }).eq("id", runId).in("status", ["queued", "running"]);
    if (error) console.error(`workflow run ${runId}: poke failed: ${error.message}`);
    return;
  }
  const { data, error } = await admin.from("workflow_runs").update({ next_wake_at: iso(nowMs) }).eq("id", runId).in("status", ["queued", "running"]).select("id, user_id");
  if (error) console.error(`workflow run ${runId}: poke failed: ${error.message}`);
  const row = ((data ?? []) as { user_id?: string }[])[0];
  if (row?.user_id) await wakeRun(runId, row.user_id);
}

/** E5: the wake hook at a release (see the header, 8) — a live run with a wake time gets its task at that time */
async function wakeAtRelease(run: WorkflowRunRow, status: RunStatus, nextWakeAt: unknown): Promise<void> {
  if (status !== "running" || typeof nextWakeAt !== "string" || workerMode() !== "trigger") return;
  const at = Date.parse(nextWakeAt);
  await wakeRun(run.id, run.user_id, Number.isFinite(at) ? at : null);
}

// ── advanceRun ───────────────────────────────────────────────────────────────────────────────────────────────
export async function advanceRun(admin: SupabaseClient, runId: string, opts: AdvanceOpts): Promise<AdvanceResult> {
  return advance(admin, runId, opts, 0);
}

async function advance(admin: SupabaseClient, runId: string, opts: AdvanceOpts, depth: number): Promise<AdvanceResult> {
  const deps = await resolveRunnerDeps({ ...(opts.deps ?? {}), ...(opts.registry ? { registry: opts.registry } : {}), ...(opts.now ? { now: opts.now } : {}) });
  const t0 = deps.now();
  const deadline = t0 + Math.max(0, opts.budgetMs);
  const pre = await readRun(admin, runId);
  if (!pre) throw new Error("workflow run not found");
  // a queued batch child: only its parent starts it (the parent's concurrency) — anyone else nudges the parent
  if (pre.parent_run_id && pre.status === "queued" && !opts.admitted) {
    await admin.from("workflow_runs").update({ next_wake_at: null }).eq("id", runId).eq("status", "queued");
    const p = await advance(admin, pre.parent_run_id, { ...opts, budgetMs: Math.max(0, deadline - deps.now()), admitted: false }, depth);
    return { leased: false, status: "queued", started: p.started, settled: p.settled };
  }

  // a recipe's run is advanced by its own task (src/lib/recipes/runtime.ts), never here: whoever nudges it wakes that task
  if (pre.params.recipe) {
    if (!isTerminalRun(pre.status)) await wakeRun(pre.id, pre.user_id);
    return { leased: false, status: pre.status, started: 0, settled: 0 };
  }

  // 1. the lease (the timestamp double-quoted: "." and ":" are reserved inside PostgREST's or=(…))
  const token = deps.token();
  const nowIso = iso(t0);
  const { data: leasedRows, error: leaseErr } = await admin
    .from("workflow_runs")
    .update({
      lease_until: iso(t0 + Math.max(WORKFLOW_LIMITS.leaseMs, opts.budgetMs + LEASE_SLACK_MS)),
      lease_token: token,
      lease_by: opts.source,
      updated_at: nowIso,
    })
    .eq("id", runId)
    .in("status", ["queued", "running"])
    .or(`lease_until.is.null,lease_until.lt."${nowIso}"`)
    .select("*");
  if (leaseErr) throw new Error(`workflow lease: ${leaseErr.message}`);
  if (!(leasedRows ?? []).length) return { leased: false, status: pre.status, started: 0, settled: 0 };
  const run = normRun((leasedRows as Obj[])[0]);

  const r = run.items ? await advanceParent(admin, run, token, deps, opts, deadline, depth) : await advanceSteps(admin, run, token, deps, opts, deadline, depth);

  // 7. a child → its parent derives (and admits the next item) with what is left
  if (run.parent_run_id && !opts.admitted) {
    try {
      const p = await advance(admin, run.parent_run_id, { ...opts, budgetMs: Math.max(0, deadline - deps.now()), admitted: false }, depth);
      r.started += p.started;
      r.settled += p.settled;
    } catch (e) {
      console.error(`workflow run ${runId}: the parent did not advance:`, errText(e));
      await pokeRun(admin, run.parent_run_id, deps.now());
    }
  }
  return r;
}

/** release with the derived fields; when the status moved under us (a cancel) only the lease is released */
async function release(admin: SupabaseClient, runId: string, token: string, patch: Obj, nowMs: number): Promise<boolean> {
  const { data, error } = await admin
    .from("workflow_runs")
    .update({ ...patch, lease_until: null, lease_token: null, lease_by: null, updated_at: iso(nowMs) })
    .eq("id", runId)
    .eq("lease_token", token)
    .in("status", ["queued", "running"])
    .select("id");
  if (error) throw new Error(`workflow release: ${error.message}`);
  if ((data ?? []).length) return true;
  await admin.from("workflow_runs").update({ lease_until: null, lease_token: null, lease_by: null }).eq("id", runId).eq("lease_token", token);
  return false;
}

// 2. a batch parent
async function advanceParent(
  admin: SupabaseClient,
  run: WorkflowRunRow,
  token: string,
  deps: RunnerDeps,
  opts: AdvanceOpts,
  deadline: number,
  depth: number,
): Promise<AdvanceResult> {
  let started = 0;
  let settled = 0;
  let kids = await readChildren(admin, run.id);
  const running = kids.filter((k) => k.status === "running").length;
  const take = kids.filter((k) => k.status === "queued").slice(0, Math.max(0, run.concurrency - running));
  let leftOver = false;
  // E5 (the header, 8 ii): in trigger mode an admitted child is flipped to running (due now) and gets its own task
  const delegate = workerMode() === "trigger";
  for (const [i, kid] of take.entries()) {
    if (delegate) {
      const at = iso(deps.now());
      const { data: flipped, error: flipErr } = await admin
        .from("workflow_runs")
        .update({ status: "running", started_at: kid.started_at ?? at, next_wake_at: at, updated_at: at })
        .eq("id", kid.id)
        .eq("status", "queued")
        .select("id");
      if (flipErr) {
        console.error(`workflow batch ${run.id}: item ${kid.item_index} was not admitted: ${flipErr.message}`);
        leftOver = true;
        continue;
      }
      if (!(flipped ?? []).length) continue; // cancelled meanwhile
      if (wakeTaken(await wakeRun(kid.id, kid.user_id))) continue;
      // the wake failed: this child is advanced here, as in tick mode (the tick's stuck query is the net after that)
    }
    const left = deadline - deps.now() - LOOP_RESERVE_MS;
    if (left < MIN_CHILD_BUDGET_MS) {
      leftOver = true;
      if (delegate) continue;
      break;
    }
    try {
      const r = await advance(admin, kid.id, { ...opts, budgetMs: Math.floor(left / (take.length - i)), admitted: true }, depth);
      started += r.started;
      settled += r.settled;
    } catch (e) {
      console.error(`workflow batch ${run.id}: item ${kid.item_index} did not start:`, errText(e));
      leftOver = true;
    }
  }
  kids = await readChildren(admin, run.id);
  const { status, error } = batchStatus(kids);
  const nowMs = deps.now();
  const live = kids.some((k) => k.status === "queued" || k.status === "running");
  const slotsLeft = kids.filter((k) => k.status === "queued").length > 0 && kids.filter((k) => k.status === "running").length < run.concurrency;
  const terminal = status === "done" || status === "failed" || status === "cancelled";
  const patch: Obj = {
    ...batchTotals(run, kids),
    status,
    error,
    outputs: terminal ? { items: kids.map((k) => k.outputs ?? null) } : null,
    next_wake_at: status !== "running" ? null : leftOver || slotsLeft ? iso(nowMs) : live ? iso(nowMs + PARENT_HEARTBEAT_MS) : null,
    started_at: run.started_at ?? iso(nowMs),
    finished_at: terminal ? iso(nowMs) : null,
  };
  const wrote = await release(admin, run.id, token, patch, nowMs);
  if (wrote) await wakeAtRelease(run, status, patch.next_wake_at);
  const out: AdvanceResult = { leased: true, status: wrote ? status : (await readRun(admin, run.id))?.status ?? status, started, settled };
  // 6. check after unlock: a child that moved while this derived (its advance could not lease the parent)
  if (wrote && status === "running") {
    const again = await readChildren(admin, run.id);
    if (kidsSig(again) !== kidsSig(kids)) {
      if (depth < MAX_REDO && deadline - deps.now() > LOOP_RESERVE_MS) {
        const r = await advance(admin, run.id, { ...opts, budgetMs: deadline - deps.now(), admitted: false }, depth + 1);
        return { leased: true, status: r.status, started: started + r.started, settled: settled + r.settled };
      }
      await pokeRun(admin, run.id, deps.now());
    }
  }
  return out;
}

/** why the loop stopped: out of budget; a node that needs more time than is left (a paid one, an LLM one — the tick
 *  takes it); the per-call start limit; paused; failed */
type StopReason = null | "budget" | "time" | "starts" | "paused" | "failed" | "owners";

// 3–6. a run with steps
async function advanceSteps(
  admin: SupabaseClient,
  run: WorkflowRunRow,
  token: string,
  deps: RunnerDeps,
  opts: AdvanceOpts,
  deadline: number,
  depth: number,
): Promise<AdvanceResult> {
  const def = run.definition;
  const left = () => deadline - deps.now();
  let started = 0;
  /** the per-call cap counts PAID starts only (maxStartsPerAdvance): instant steps start freely within the budget */
  let paidStarted = 0;
  let settled = 0;
  let stop: StopReason = null;
  let runError: string | null = null;
  /** OF1: the run's account's owner-id set — read at most once per advance call, before the first claim (startNode) */
  let owners: readonly string[] | null = null;

  // 3. the first advance: one row per step, then queued → running
  let rows = await readSteps(admin, run.id);
  if (!rows.length) {
    const at = iso(deps.now());
    const fresh = def.steps.map((s) => ({
      id: deps.stepId(run.id, s.key, null), run_id: run.id, user_id: run.user_id, key: s.key, kind: s.kind, map_index: null,
      status: "pending", attempt: 0, usd: 0, created_at: at, updated_at: at,
    }));
    const { error } = await admin.from("workflow_steps").upsert(fresh, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error(`workflow steps insert: ${error.message}`);
    rows = await readSteps(admin, run.id);
  }
  if (run.status === "queued") {
    const at = iso(deps.now());
    await admin.from("workflow_runs").update({ status: "running", started_at: run.started_at ?? at, updated_at: at })
      .eq("id", run.id).eq("status", "queued").eq("lease_token", token);
    run.status = "running";
    run.started_at ??= at;
  }

  // one step's start (a top-level step, or a map child with its item)
  const startNode = async (row: WorkflowStepRow, spec: StepSpec, scope: ResolveScope): Promise<"started" | "lost" | "time" | "starts" | "owners" | FailureOutcome> => {
    const node = deps.registry[row.kind];
    if (!node) {
      const o = await failPendingStep(admin, row, spec, `Step "${row.key}": there is no node "${row.kind}".`, deps.now());
      if (o === "failed") runError = runErrorOf(row.key, `there is no node "${row.kind}".`);
      return o;
    }
    if (node.paid && paidStarted >= WORKFLOW_LIMITS.maxStartsPerAdvance) return "starts";
    let inputs: Obj;
    try {
      const r = deps.resolveWith(isObj(spec.with) ? spec.with : {}, scope, node.inputs);
      if (r.missing.length) throw new Error(missingWords(r.missing));
      inputs = r.values;
    } catch (e) {
      const words = scrubWords(errText(e));
      const o = await failPendingStep(admin, row, spec, words, deps.now());
      if (o === "failed") runError = runErrorOf(row.key, words);
      return o;
    }
    // the note the step's rows carry: its own `note` (a node that takes one: model → params.run.note), else the run's
    // — handed to such a node as its `note` when the step gives none, so params.note and params.run.note agree
    const takesNote = node.inputs.some((f) => f.name === "note");
    const note = (takesNote ? cleanNote(inputs.note) : null) ?? cleanNote(run.params.note);
    if (takesNote && note && !cleanNote(inputs.note)) inputs = { ...inputs, note };
    // the time this node needs (its own minStartLeftMs on the resolved inputs, else the paid / llm rule)
    if (left() < startMinLeftMs(node, inputs)) return "time";
    // OF1: the account's owner-id set (the own-file rule's owner) — once per advance call, before the first claim; unread →
    // nothing claimed, the pass stops and the run is due again (OWNERS_RETRY_MS) — never failed for it
    if (!owners) {
      try {
        owners = await deps.ownerIds(admin, run.user_id);
      } catch (e) {
        console.error(`storageOwners: workflow run ${run.id}: the owner ids could not be read — "${row.key}" waits, the run is due again: ${errText(e)}`);
        return "owners";
      }
    }
    const nowMs = deps.now();
    const attempt = row.attempt + 1;
    const claimed = await writeStep(admin, row, ["pending", "ready"], {
      status: "running", attempt, inputs, claimed_until: iso(nowMs + timeoutSOf(spec, node) * 1000), claimed_by: opts.source,
      started_at: iso(nowMs), finished_at: null, error: null, outputs: null, generation_id: null, generation_ids: null, usd: 0,
    }, nowMs);
    if (!claimed) return "lost";
    started++;
    if (node.paid) paidStarted++;
    const step: WorkflowStepRow = { ...row, status: "running", attempt, inputs };
    const ctx = ctxFor(admin, run, step, attempt, deps, deadline - NODE_DEADLINE_MARGIN_MS, note, owners);
    // E1: the rows a paid step makes say which of the character's pictures they were sent with
    if (node.paid) {
      const references = referencesFor(def, scope, inputs);
      if (references) ctx.extraParams = { ...ctx.extraParams, references };
    }
    let res: NodeStartResult;
    try {
      res = await node.start(ctx, inputs);
    } catch (e) {
      console.error(`workflow step ${row.id} (${row.kind}) threw:`, errText(e));
      res = { ok: false, status: 500, error: scrubWords(errText(e)), transient: true };
    }
    return afterStart(row, step, spec, node, attempt, res);
  };

  /** what a start's answer does to its step (startNode's second half) */
  const afterStart = async (
    row: WorkflowStepRow,
    step: WorkflowStepRow,
    spec: StepSpec,
    node: NodeDef,
    attempt: number,
    res: NodeStartResult,
  ): Promise<"started" | "lost" | "time" | "starts" | FailureOutcome> => {
    // E1: too little time and nothing sent → back to pending at the attempt it had (as if never claimed: no backoff,
    // no retry spent, never failed) and the loop stops as for the start rule — the run is due now, the next pass starts
    // it. A paid node that says so but made a row anyway is not deferred (the made-row rule below decides).
    if (!res.ok && res.deferred === true && (!node.paid || !(await rowsOfAttempt(admin, run, step.id, attempt, deps)).length)) {
      const t = deps.now();
      const back = await writeStep(admin, step, ["running"], {
        status: "pending", attempt: row.attempt, inputs: row.inputs ?? null, claimed_until: null, claimed_by: null,
        started_at: null, finished_at: null, error: null,
      }, t);
      if (!back) return "lost";
      started--;
      if (node.paid) paidStarted--;
      return "time";
    }
    const via = run.params.via?.token ?? null;
    let link: { one: string | null; many: string[] | null } | null = null;
    if (res.ok) {
      const many = res.generationIds?.length ? res.generationIds : null;
      const one = res.generationId ?? null;
      if (one || many) link = { one, many };
      else {
        const t = deps.now();
        const ok = await writeStep(admin, step, ["running"], {
          status: "done", outputs: isObj(res.outputs) ? res.outputs : {}, usd: Math.max(0, num(res.usd)), via_token: via,
          finished_at: iso(t), claimed_until: null,
        }, t);
        if (ok && row.map_index === null && run.stop_after === row.key) stop = "paused";
        return ok ? "started" : "lost";
      }
    } else if (res.status === 409 && node.paid) {
      // the deterministic id is taken: this attempt's row(s) already exist (a re-entry) — link them
      const found = await rowsOfAttempt(admin, run, step.id, attempt, deps);
      if (found.length) link = found.length === 1 ? { one: found[0], many: null } : { one: null, many: found };
    }
    if (link) {
      const t = deps.now();
      const ok = await writeStep(admin, step, ["running"], { generation_id: link.one, generation_ids: link.many, usd: 0, via_token: via }, t);
      if (!ok) return "lost";
      // a row that settled before this link (its hook found nothing to settle): settled here
      const o = await settleStep(admin, run, { ...step, generation_id: link.one, generation_ids: link.many }, deps);
      if (o === "done" || o === "failed" || o === "skipped" || o === "retry") settled++;
      if (o === "failed") runError = runErrorOf(row.key, (await readSteps(admin, run.id)).find((s) => s.id === row.id)?.error ?? "failed");
      return "started";
    }
    if (res.ok) return "started"; // unreachable: an ok result either linked or finished above
    const o = await failRunningStep(admin, run, step, spec, node, { error: res.error, transient: res.transient, refused: res.refused, declined: res.declined }, deps);
    if (o === "failed") runError = runErrorOf(row.key, res.error);
    return o;
  };

  // 4. the loop (instant steps start freely, so a long chain of them is bounded by MAX_PASSES: then the run is due again)
  let pass = 0;
  for (; pass < MAX_PASSES && !stop && !runError; pass++) {
    if (left() <= LOOP_RESERVE_MS) {
      stop = "budget";
      break;
    }
    rows = await readSteps(admin, run.id);
    const tops = top(rows);
    // a failed step (here, by the hook or the tick) ends the run; a failed map child fails its parent
    const failedRow = rows.find((r) => r.status === "failed");
    if (failedRow) {
      if (failedRow.map_index !== null) {
        const parent = tops.find((r) => r.key === failedRow.key);
        if (parent && parent.status === "running") {
          await writeStep(admin, parent, ["running"], {
            status: "failed", error: `Item ${failedRow.map_index + 1}: ${failedRow.error ?? "failed"}`.slice(0, ERROR_MAX), finished_at: iso(deps.now()),
          }, deps.now());
        }
        runError = runErrorOf(failedRow.key, `item ${failedRow.map_index + 1}: ${failedRow.error ?? "failed"}`);
      } else runError = runErrorOf(failedRow.key, failedRow.error ?? "failed");
      break;
    }
    // map parents whose children are all terminal → done, one list per output key (skipped items null)
    let moved = false;
    for (const p of tops.filter((r) => r.status === "running" && !!specOf(def, r.key)?.map)) {
      const kids = childrenOf(rows, p.key);
      const items = isObj(p.inputs) && Array.isArray(p.inputs.items) ? p.inputs.items : null;
      if (!kids.length && items && items.length) {
        // the parent was claimed but its children never written (a crash in between): write them now
        await insertChildren(admin, run, p, items.length, deps);
        moved = true;
        continue;
      }
      if (!kids.every((k) => isTerminalStep(k.status))) continue;
      const ok = await writeStep(admin, p, ["running"], {
        status: "done", outputs: mapOutputs(kids, deps.registry[p.kind]), finished_at: iso(deps.now()), claimed_until: null,
      }, deps.now());
      if (ok) moved = true;
      if (ok && run.stop_after === p.key) stop = "paused";
    }
    if (stop) break;
    if (moved) continue;
    if (tops.every((r) => isTerminalStep(r.status))) break;
    // the stop_after step is behind us → paused
    if (run.stop_after) {
      const s = tops.find((r) => r.key === run.stop_after);
      if (s && (s.status === "done" || s.status === "skipped")) {
        stop = "paused";
        break;
      }
    }
    // the work: ready top-level steps + the children their map parents may run now
    const nowMs = deps.now();
    const readyKeys = new Set(deps.readySteps(def, tops));
    const ready = tops.filter((r) => readyKeys.has(r.key) && isPending(r) && !backingOff(r, nowMs));
    const kids: { row: WorkflowStepRow; parent: WorkflowStepRow }[] = [];
    for (const p of tops.filter((r) => r.status === "running" && !!specOf(def, r.key)?.map)) {
      const spec = specOf(def, p.key)!;
      const all = childrenOf(rows, p.key);
      const limit = spec.concurrency ?? run.concurrency;
      const busy = all.filter((k) => k.status === "running").length;
      const free = all.filter((k) => isPending(k) && !backingOff(k, nowMs)).slice(0, Math.max(0, limit - busy));
      for (const k of free) kids.push({ row: k, parent: p });
    }
    if (!ready.length && !kids.length) {
      // nothing can start: in flight (wait), backing off (wait), or blocked for good — a dep that will never be done
      // (graph.ts blockedSteps: the runner cancels them; the derive then fails the run — a run never hangs)
      const inFlight = rows.some((r) => r.status === "running") || rows.some((r) => backingOff(r, nowMs));
      const blocked = tops.filter(isPending);
      if (!inFlight && blocked.length) {
        for (const b of blocked) await writeStep(admin, b, ["pending", "ready"], { status: "cancelled", outputs: null, finished_at: iso(nowMs) }, nowMs);
        continue;
      }
      break;
    }
    const scope = scopeOf(run, rows);
    let progressed = false;
    for (const row of ready) {
      if (stop || runError) break;
      if (left() <= LOOP_RESERVE_MS) {
        stop = "budget";
        break;
      }
      const spec = specOf(def, row.key);
      if (!spec) continue;
      // `when` false → skipped
      if (spec.when !== undefined) {
        let go: boolean;
        try {
          go = deps.whenValue(spec.when, scope);
        } catch (e) {
          const words = scrubWords(errText(e));
          const o = await failPendingStep(admin, row, spec, words, deps.now());
          if (o === "failed") runError = runErrorOf(row.key, words);
          progressed = true;
          continue;
        }
        if (!go) {
          const t = deps.now();
          if (await writeStep(admin, row, ["pending", "ready"], { status: "skipped", outputs: null, finished_at: iso(t) }, t)) progressed = true;
          continue;
        }
      }
      if (spec.map) {
        if (await fanOut(admin, run, row, spec, scope, deps, opts.source, (e) => (runError = e))) progressed = true;
        continue;
      }
      const o = await startNode(row, spec, scope);
      if (o === "time" || o === "starts" || o === "owners") {
        stop = o;
        break;
      }
      if (o !== "lost") progressed = true;
    }
    for (const { row, parent } of kids) {
      if (stop || runError) break;
      if (left() <= LOOP_RESERVE_MS) {
        stop = "budget";
        break;
      }
      const spec = specOf(def, row.key)!;
      const items = isObj(parent.inputs) && Array.isArray(parent.inputs.items) ? parent.inputs.items : [];
      const o = await startNode(row, spec, { ...scope, item: items[row.map_index ?? 0] });
      if (o === "time" || o === "starts" || o === "owners") {
        stop = o;
        break;
      }
      if (o !== "lost") progressed = true;
    }
    if (!progressed) break;
  }
  if (pass >= MAX_PASSES && !stop && !runError) stop = "starts";

  // 5. derive + release
  rows = await readSteps(admin, run.id);
  const nowMs = deps.now();
  const tops = top(rows);
  let status: RunStatus = "running";
  let error: string | null = null;
  let outputs: Obj | null = null;
  const failedRow = rows.find((r) => r.status === "failed");
  if (!runError && failedRow) runError = runErrorOf(failedRow.key, failedRow.error ?? "failed");
  const deadRow = tops.find((r) => r.status === "cancelled");
  if (!runError && deadRow && tops.every((r) => isTerminalStep(r.status))) {
    runError = runErrorOf(deadRow.key, "it could not run — a step it reads did not finish.");
  }
  if (runError) {
    status = "failed";
    error = runError;
    // what never started is cancelled, and what runs with nothing sent (a map parent); paid steps in flight settle
    // into History (their rows are billed)
    const stopped = { status: "cancelled", finished_at: iso(nowMs), claimed_until: null, updated_at: iso(nowMs) };
    await admin.from("workflow_steps").update(stopped).eq("run_id", run.id).in("status", ["pending", "ready"]);
    await admin.from("workflow_steps").update(stopped).eq("run_id", run.id).eq("status", "running").is("generation_id", null).is("generation_ids", null);
    rows = await readSteps(admin, run.id);
  } else if (tops.length && tops.every((r) => isTerminalStep(r.status))) {
    status = "done";
    const scope = scopeOf(run, rows);
    outputs = {};
    for (const o of def.outputs) {
      let v: unknown = null;
      try {
        v = deps.resolveValue(o.from, scope);
      } catch {
        v = null;
      }
      outputs[o.key] = v === undefined ? null : v;
    }
  } else if (stop === "paused") {
    status = "paused";
    error = WORKFLOW_WORDS.paused(run.stop_after ?? "");
  }
  const terminal = status === "done" || status === "failed";
  let wake: number | null = null;
  if (status === "running") {
    if (stop === "budget" || stop === "time" || stop === "starts") {
      // keep a due run's place in the queue: the earlier due time stands (the tick serves oldest due first)
      const was = run.next_wake_at ? Date.parse(run.next_wake_at) : NaN;
      wake = Number.isFinite(was) && was <= nowMs ? was : nowMs;
    }
    // OF1: the owner ids could not be read — the step never started; the run looks again shortly
    if (stop === "owners") wake = nowMs + OWNERS_RETRY_MS;
    for (const r of rows) {
      if (!r.claimed_until) continue;
      if (r.status === "running" || backingOff(r, nowMs)) {
        const at = Date.parse(r.claimed_until);
        if (Number.isFinite(at)) wake = wake === null ? at : Math.min(wake, at);
      }
    }
    // ready work nobody started (a lost claim, a pass limit): now
    if (wake === null && deps.readySteps(def, tops).some((k) => tops.find((r) => r.key === k && isPending(r) && !backingOff(r, nowMs)))) wake = nowMs;
  }
  const linked = await linkedRowsInfo(admin, run.user_id, rows, run.id);
  // a running PAID step (its webhook may never come — or its row is one it did not stamp): look again within a minute
  const paidRunning = rows.some((r) => r.status === "running" && deps.registry[r.kind]?.paid === true);
  if (status === "running" && (paidRunning || linked.foreign.size)) wake = Math.min(wake ?? Infinity, nowMs + PAID_POLL_MS);
  const patch: Obj = {
    status,
    error,
    outputs,
    counts: stepCounts(rows),
    cost: { estimatedUsd: run.cost.estimatedUsd, llmUsd: round6(rows.reduce((sum, r) => sum + num(r.usd), 0)), paidUsd: linked.paidUsd },
    next_wake_at: wake === null ? null : iso(wake),
    finished_at: terminal ? iso(nowMs) : null,
  };
  const wrote = await release(admin, run.id, token, patch, nowMs);
  if (wrote) await wakeAtRelease(run, status, patch.next_wake_at);
  // H2 (2026-10-14): a reel copied from Trending settles its trending_copies row here (done → the Done mark); only a run
  // carrying the copy note reaches the table (src/lib/trending/copies.ts — never throws)
  if (wrote && terminal && typeof (run.params as { note?: unknown } | null)?.note === "string") {
    await (await import("@/lib/trending/copies")).settleTrendingCopy(admin, run, status);
  }
  const finalStatus = wrote ? status : (await readRun(admin, run.id))?.status ?? status;

  // 6. check after unlock
  if (wrote && (status === "running" || status === "paused")) {
    const again = await readSteps(admin, run.id);
    if (stepsSig(again) !== stepsSig(rows)) {
      if (status === "paused") await refreshRunTotals(admin, run.id, deps.now());
      else if (depth < MAX_REDO && left() > LOOP_RESERVE_MS) {
        const r = await advance(admin, run.id, { ...opts, budgetMs: left(), admitted: true }, depth + 1);
        return { leased: true, status: r.status, started: started + r.started, settled: settled + r.settled };
      } else await pokeRun(admin, run.id, deps.now());
    }
  }
  return { leased: true, status: finalStatus, started, settled };
}

/** E1 (2026-10-12): the character pictures a PAID step sends — the `references` output of the run's first finished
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

/** one picture of the character node's `references` as the row records it: { assetId, url } + (E2, the picker rule per
 *  use) `for_use` / `rule` when the node gave them — absent ones are left out */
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

/** a map step: its list read, the parent claimed with the list on `inputs.items`, one child per item (an empty list
 *  → done at once, every output an empty list). Returns whether anything moved. */
async function fanOut(
  admin: SupabaseClient,
  run: WorkflowRunRow,
  row: WorkflowStepRow,
  spec: StepSpec,
  scope: ResolveScope,
  deps: RunnerDeps,
  source: AdvanceSource,
  onRunError: (e: string) => void,
): Promise<boolean> {
  let list: unknown;
  try {
    list = deps.resolveValue(spec.map, scope);
  } catch (e) {
    list = new Error(scrubWords(errText(e)));
  }
  const words =
    list instanceof Error ? list.message
      : !Array.isArray(list) ? `"map" needs a list; ${spec.map} is ${list === null || list === undefined ? "empty" : `a ${typeof list}`}.`
        : list.length > WORKFLOW_LIMITS.maxMapItems ? `"map" takes at most ${WORKFLOW_LIMITS.maxMapItems} items; this list has ${list.length}.`
          : null;
  const nowMs = deps.now();
  if (words) {
    const o = await failPendingStep(admin, row, spec, words, nowMs);
    if (o === "failed") onRunError(runErrorOf(row.key, words));
    return o !== "lost";
  }
  const items = list as unknown[];
  const claimed = await writeStep(admin, row, ["pending", "ready"], {
    status: "running", attempt: row.attempt + 1, inputs: { items }, claimed_by: source, claimed_until: null, started_at: iso(nowMs),
    finished_at: null, error: null, outputs: null,
  }, nowMs);
  if (!claimed) return false;
  const parent = { ...row, attempt: row.attempt + 1, status: "running" as const, inputs: { items } };
  if (!items.length) {
    await writeStep(admin, parent, ["running"], { status: "done", outputs: mapOutputs([], deps.registry[row.kind]), finished_at: iso(nowMs) }, nowMs);
    return true;
  }
  await insertChildren(admin, run, parent, items.length, deps);
  return true;
}

/** a map parent's outputs: for every output key (the node's declared ones — not "*", which only says "any" — + any a
 *  child wrote), the children's values in item order (a skipped / cancelled item → null) */
export function mapOutputs(kids: WorkflowStepRow[], node: NodeDef | undefined): Obj {
  const keys = new Set<string>((node?.outputs ?? []).map((o) => o.key).filter((k) => k !== "*"));
  for (const k of kids) if (isObj(k.outputs)) for (const key of Object.keys(k.outputs)) keys.add(key);
  const out: Obj = {};
  for (const key of keys) out[key] = kids.map((k) => (k.status === "done" && isObj(k.outputs) && k.outputs[key] !== undefined ? k.outputs[key] : null));
  return out;
}

// ── the tick's two step checks (tick.ts; lease-free, every write conditional) ─────────────────────────────────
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

/** Running steps whose claim ran out (docs/WORKFLOWS.md EC tick (b)): an instant step → retry when its `retry`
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
