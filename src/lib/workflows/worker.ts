// Workflows — the worker (docs/HAIRLINE_PLAN.md E5, docs/WORKER.md; 2026-10-12 — Daniel: "think about this platform as
// if it had 100 users daily"). SERVER ONLY. A run advances inside short-lived functions (the MCP ≈ 60 s, a webhook 120 s,
// the minute tick 300 s) with a time floor per step — with eight items at once the tick started 1–2 paid steps a minute
// (E1). The engine is already "advance this run with this budget" (runner.ts advanceRun: a lease per run, a claim per
// step); this file gives it a host with no clock: the Trigger.dev task `workflow-run` (src/trigger/workflowRun.ts), one
// per run row, that loops advanceRun with NO_CLOCK_MS and sleeps (`wait.until`, free) while a provider works.
//
//   workerMode()   "trigger" when WORKFLOWS_WORKER=trigger AND TRIGGER_SECRET_KEY is set (Vercel), or inside the task
//                  itself (runAsWorker — the task needs no switch of its own); else "tick" — dev without the worker, the
//                  walks and every golden keep today's engine, byte for byte.
//   wakeRun        tasks.trigger("workflow-run", { runId, userId }, { idempotencyKey: `${runId}:${wakeBucket(at)}`,
//                  idempotencyKeyTTL "1h", delay: at, concurrencyKey: userId }) — one task per run per minute of wake
//                  time, however many callers ask. A no-op `{ mode: "tick" }` in tick mode; `{ mode: "self" }` inside
//                  that run's own task (its loop is already on it — the settles and the runner it calls must not start
//                  a second one). Never throws: a failed trigger answers `ok: false` and the caller falls back to
//                  today's inline advance (the tick stays the net in both modes).
//   runWorker      the task's loop (below; the task file only binds `wait.until` and the logger): ownership (the
//                  newest task for a run wins — params.workerTask; an older one exits when it sees another id, so a
//                  wake never leaves two loops on one run), then per pass: terminal / paused → the summary; the lease
//                  held by another caller → 15 s; not due (next_wake_at ahead: a provider at work) → wait.until it;
//                  due → tick.serviceRun with NO_CLOCK_MS (the tick's own per-run work: the run's in-flight rows
//                  polled at their providers, missed settles, expired claims, then advanceRun) and one log line. Capped
//                  at MAX_TASK_MS of the task's life and MAX_PASSES passes — it never spins: every pass either advances
//                  or waits ≥ LEASE_WAIT_MS; a stuck run past the cap is the tick's (stuck.ts).
// Callers of wakeRun: the run route on create (_lib/handlers.ts), settleHook when a step settles (the webhooks, the
// reconcile), advanceRun at its release (a live run with a next_wake_at) and when a batch parent admits a child (each
// child its own task), pokeRun, and the minute tick in trigger mode (stuck runs only — tick.ts).

import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RunStatus, WorkflowRunRow } from "./types";

// ── the knobs ────────────────────────────────────────────────────────────────────────────────────────────────
/** the task's id on Trigger.dev (src/trigger/workflowRun.ts) */
export const WORKER_TASK_ID = "workflow-run";
/** The budget one advance gets in the worker. "No clock": every floor passes (the model node's ≤ 110 s, the llm
 *  node's ≤ 60 s) and a multi-file send never runs out of time. Not infinite on purpose: advanceRun leases the run for
 *  the budget + 10 s, so a task that dies mid-advance blocks its run for at most this long (an advance that runs out
 *  only stops with the run due — the loop goes again at once). */
export const NO_CLOCK_MS = 15 * 60_000;
/** the wake key's resolution: wakes within one minute of each other share a task */
export const WAKE_BUCKET_MS = 60_000;
/** the idempotency key's life on Trigger.dev */
export const WAKE_KEY_TTL = "1h";
/** another caller holds the run's lease (a webhook's advance, the MCP's): look again in this long */
export const LEASE_WAIT_MS = 15_000;
/** a run that is live with no next_wake_at and moved nothing (never expected): look again in this long */
export const IDLE_WAIT_MS = 60_000;
/** an advance that threw: look again in this long; after MAX_ERRORS in a row the task fails (Trigger.dev's retries,
 *  then the tick's stuck query) */
export const ERROR_WAIT_MS = 30_000;
export const MAX_ERRORS = 5;
/** the task's own life cap ("the run's own lifetime, hours"): a paid step's timeout is at most 3 h (maxTimeoutS) and
 *  a 100-item batch at 8 at a time runs a few hours; past this the task hands the run back (the tick re-triggers it
 *  once it is overdue — stuck.ts) */
export const MAX_TASK_MS = 6 * 3600_000;
export const MAX_PASSES = 2_000;

export type WorkerMode = "trigger" | "tick";
export type WakePayload = { runId: string; userId: string };
export type WakeOptions = {
  idempotencyKey: string;
  idempotencyKeyTTL: string;
  concurrencyKey: string;
  delay?: Date;
  tags: string[];
};
export type WakeResult =
  | { mode: "tick" }
  | { mode: "self" }
  | { mode: "trigger"; ok: true; key: string; id: string }
  | { mode: "trigger"; ok: false; key: string; error: string };

/** what `tasks.trigger` is to this file (the golden records the calls) */
export type TriggerFn = (taskId: string, payload: WakePayload, options: WakeOptions) => Promise<{ id: string }>;
export type WorkerDeps = {
  trigger: TriggerFn;
  env: Record<string, string | undefined>;
  now: () => number;
};

/** The one way the app triggers a Trigger.dev task: wakeRun below, and the trending store's copies + walks
 *  (src/lib/trending/store.ts enqueueCopies, T1 2026-10-14). The SDK is loaded on the first trigger only (tick mode
 *  never loads it); TRIGGER_SECRET_KEY is the SDK's own env (inside a task the platform provides it). */
export async function triggerTask(taskId: string, payload: unknown, options: Record<string, unknown>): Promise<{ id: string }> {
  const { tasks } = await import("@trigger.dev/sdk");
  const h = await tasks.trigger(taskId, payload as never, options as never);
  return { id: h.id };
}

const defaultTrigger: TriggerFn = (taskId, payload, options) => triggerTask(taskId, payload, options);

let override: Partial<WorkerDeps> | null = null;
/** The golden: a fake trigger / env / clock. null = back to the real ones. */
export function setWorkerDeps(d: Partial<WorkerDeps> | null): void {
  override = d;
}
const deps = (): WorkerDeps => ({ trigger: defaultTrigger, env: process.env, now: () => Date.now(), ...(override ?? {}) });

// ── inside the task ──────────────────────────────────────────────────────────────────────────────────────────
const worker = new AsyncLocalStorage<{ runId: string }>();
/** Run `fn` as the worker of `runId`: every wakeRun for that run inside it is "self" (the loop is on it), and the
 *  engine is in trigger mode whatever the env says (the task is the worker). */
export function runAsWorker<T>(runId: string, fn: () => Promise<T>): Promise<T> {
  return worker.run({ runId }, fn);
}
/** the run whose task this code runs in, or null (a Vercel function) */
export const workerRunId = (): string | null => worker.getStore()?.runId ?? null;

export function workerMode(): WorkerMode {
  if (workerRunId()) return "trigger";
  const env = deps().env;
  return env.WORKFLOWS_WORKER?.trim() === "trigger" && !!env.TRIGGER_SECRET_KEY ? "trigger" : "tick";
}

/** a wake's bucket: the minute of its time (a time already past = now's minute) */
export function wakeBucket(at: number | null | undefined, now: number = deps().now()): number {
  const t = typeof at === "number" && Number.isFinite(at) ? Math.max(at, now) : now;
  return Math.floor(t / WAKE_BUCKET_MS);
}
export const wakeKey = (runId: string, at: number | null | undefined, now?: number): string => `${runId}:${wakeBucket(at, now)}`;

/** Wake the run's task at `at` (epoch ms; absent / past = now). See the header. Never throws. */
export async function wakeRun(runId: string, userId: string, at?: number | null): Promise<WakeResult> {
  if (workerMode() !== "trigger") return { mode: "tick" };
  if (workerRunId() === runId) return { mode: "self" };
  const d = deps();
  const now = d.now();
  const key = wakeKey(runId, at, now);
  const later = typeof at === "number" && Number.isFinite(at) && at > now + 1_000;
  try {
    const h = await d.trigger(WORKER_TASK_ID, { runId, userId }, {
      idempotencyKey: key,
      idempotencyKeyTTL: WAKE_KEY_TTL,
      // one account cannot take every slot (the task's concurrency is per key — src/trigger/workflowRun.ts)
      concurrencyKey: userId,
      ...(later ? { delay: new Date(at) } : {}),
      tags: [`run_${runId}`],
    });
    return { mode: "trigger", ok: true, key, id: h.id };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(`workflow worker: the wake of run ${runId} failed (the tick takes it): ${error}`);
    return { mode: "trigger", ok: false, key, error };
  }
}
/** a wake that put the run in a task's hands (the caller may skip its own inline advance) */
export const wakeTaken = (w: WakeResult): boolean => w.mode === "self" || (w.mode === "trigger" && w.ok);

// ── the task's loop ──────────────────────────────────────────────────────────────────────────────────────────
export type WorkerOutcome = "done" | "failed" | "cancelled" | "paused" | "gone" | "superseded" | "capped";
export type WorkerSummary = {
  runId: string;
  outcome: WorkerOutcome;
  status: RunStatus | null;
  advances: number;
  waits: number;
  ms: number;
};
export type WorkerLog = {
  runId: string;
  pass: number;
  started: number;
  settled: number;
  status: RunStatus;
  /** the steps running at their provider after the advance (keys) */
  running: string[];
  /** the budget the advance used, ms */
  usedMs: number;
  nextWakeAt: string | null;
};
export type RunWorkerDeps = {
  admin: SupabaseClient;
  /** this task's run id on Trigger.dev (ctx.run.id) — the ownership mark */
  taskId: string;
  /** `wait.until` (the task's; never in a Promise.all) */
  waitUntil: (date: Date) => Promise<void>;
  /** one advance: tick.serviceRun with this budget (the goldens' fake) */
  service: (admin: SupabaseClient, run: WorkflowRunRow, budgetMs: number) => Promise<{ leased: boolean; started: number; settled: number }>;
  readRun: (admin: SupabaseClient, runId: string) => Promise<WorkflowRunRow | null>;
  /** the running steps' keys after an advance (the log line) */
  runningSteps?: (admin: SupabaseClient, runId: string) => Promise<string[]>;
  log: (line: WorkerLog | { runId: string; note: string }) => void;
  now: () => number;
};

const TERMINAL: readonly string[] = ["done", "failed", "cancelled", "paused"];
const iso = (ms: number) => new Date(ms).toISOString();
export const ownerOf = (run: WorkflowRunRow): string | null => {
  const p = run.params as Record<string, unknown>;
  return typeof p.workerTask === "string" && p.workerTask ? p.workerTask : null;
};

/** The task takes the run: params.worker = "trigger", params.workerTask = its id (the newest task wins; nobody else
 *  writes params after createRun, and the loop re-reads it every pass). */
export async function claimRun(admin: SupabaseClient, run: WorkflowRunRow, taskId: string, now: number): Promise<void> {
  const params = { ...(run.params as Record<string, unknown>), worker: "trigger", workerTask: taskId, workerSince: iso(now) };
  const { error } = await admin.from("workflow_runs").update({ params }).eq("id", run.id);
  if (error) throw new Error(`workflow worker claim: ${error.message}`);
}

export async function runWorker(payload: WakePayload, d: RunWorkerDeps): Promise<WorkerSummary> {
  const { runId, userId } = payload;
  const t0 = d.now();
  let advances = 0;
  let waits = 0;
  let errors = 0;
  const out = (outcome: WorkerOutcome, status: RunStatus | null): WorkerSummary => ({ runId, outcome, status, advances, waits, ms: d.now() - t0 });
  const sleep = async (ms: number, note: string) => {
    waits++;
    d.log({ runId, note });
    await d.waitUntil(new Date(d.now() + ms));
  };

  let run = await d.readRun(d.admin, runId);
  if (!run || run.user_id !== userId) return out("gone", run?.status ?? null);
  if (TERMINAL.includes(run.status)) return out(run.status as WorkerOutcome, run.status);
  await claimRun(d.admin, run, d.taskId, d.now());

  for (let pass = 0; ; pass++) {
    if (pass >= MAX_PASSES || d.now() - t0 >= MAX_TASK_MS) return out("capped", run?.status ?? null);
    run = await d.readRun(d.admin, runId);
    if (!run) return out("gone", null);
    if (TERMINAL.includes(run.status)) return out(run.status as WorkerOutcome, run.status);
    const owner = ownerOf(run);
    if (owner && owner !== d.taskId) return out("superseded", run.status);
    const nowMs = d.now();
    // another caller is advancing it (a webhook's hook, the MCP's own advance): look again shortly
    if (run.lease_until && Date.parse(run.lease_until) > nowMs) {
      await sleep(LEASE_WAIT_MS, "the lease is held — looking again in 15 s");
      continue;
    }
    // a provider at work: sleep until the run asks to be looked at (checkpointed — a wait is free)
    const wakeAt = run.next_wake_at ? Date.parse(run.next_wake_at) : NaN;
    if (Number.isFinite(wakeAt) && wakeAt > nowMs) {
      waits++;
      d.log({ runId, note: `waiting until ${run.next_wake_at}` });
      await d.waitUntil(new Date(wakeAt));
      continue;
    }
    // due: one advance with no clock (the tick's per-run work: rows polled, missed settles, claims, the advance)
    let r: { leased: boolean; started: number; settled: number };
    const ts = d.now();
    try {
      r = await runAsWorker(runId, () => d.service(d.admin, run!, NO_CLOCK_MS));
      errors = 0;
    } catch (e) {
      errors++;
      const words = e instanceof Error ? e.message : String(e);
      if (errors >= MAX_ERRORS) throw new Error(`workflow worker: run ${runId} failed to advance ${errors} times: ${words}`);
      await sleep(ERROR_WAIT_MS, `the advance threw (${words}) — again in 30 s`);
      continue;
    }
    advances++;
    const after = await d.readRun(d.admin, runId);
    d.log({
      runId,
      pass,
      started: r.started,
      settled: r.settled,
      status: after?.status ?? run.status,
      running: d.runningSteps ? await d.runningSteps(d.admin, runId).catch(() => []) : [],
      usedMs: d.now() - ts,
      nextWakeAt: after?.next_wake_at ?? null,
    });
    if (!after) return out("gone", null);
    if (TERMINAL.includes(after.status)) return out(after.status as WorkerOutcome, after.status);
    if (!r.leased) {
      await sleep(LEASE_WAIT_MS, "the lease is held — looking again in 15 s");
      continue;
    }
    // nothing moved and the run asks for nothing later (a lost claim; live with no wake time): never spin — a due
    // run is looked at again in 15 s, one with no wake time in 60 s (`next_wake_at ?? now + 60 s`)
    const next = after.next_wake_at ? Date.parse(after.next_wake_at) : NaN;
    if (r.started === 0 && r.settled === 0) {
      if (!Number.isFinite(next)) await sleep(IDLE_WAIT_MS, "live with no wake time — looking again in 60 s");
      else if (next <= d.now()) await sleep(LEASE_WAIT_MS, "nothing moved — looking again in 15 s");
    }
  }
}

/** the running steps' keys (the log line) */
export async function runningStepKeys(admin: SupabaseClient, runId: string): Promise<string[]> {
  const { data, error } = await admin.from("workflow_steps").select("key, map_index").eq("run_id", runId).eq("status", "running");
  if (error) throw new Error(`workflow steps read: ${error.message}`);
  return ((data ?? []) as { key: string; map_index: number | null }[]).map((s) => (s.map_index === null ? s.key : `${s.key}[${s.map_index}]`));
}
