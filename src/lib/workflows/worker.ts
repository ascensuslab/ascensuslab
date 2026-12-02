// Workflows — the worker: a run is run by its own Trigger.dev task, `workflow-run` (src/trigger/workflowRun.ts → the
// recipe runtime, src/lib/recipes/runtime.ts), one task per run row. SERVER ONLY.
//   wakeRun        tasks.trigger("workflow-run", { runId, userId }, { idempotencyKey: `${runId}:${wakeBucket(at)}`,
//                  idempotencyKeyTTL "1h", delay: at, concurrencyKey: userId }) — one task per run per minute of wake
//                  time, however many callers ask; `{ mode: "self" }` inside that run's own task (it is already on it).
//                  Never throws: a failed trigger answers `ok: false` (the minute tick's stuck query wakes it again).
//   claimRun       the task takes the run (params.workerTask = its id): the newest task owns it, an older one stops
//                  when it sees another id, so a wake never leaves two tasks on one run.
//   workerReady    TRIGGER_SECRET_KEY is set: runs can start (the run route refuses a run without it).
// Callers of wakeRun: the run route and the MCP on create and continue, the settle hook when a step settles, a batch
// admitting an item (src/lib/recipes/batch.ts), pokeRun, and the minute tick (stuck runs only — tick.ts).

import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowRunRow } from "./types";

// ── the knobs ────────────────────────────────────────────────────────────────────────────────────────────────
/** the task's id on Trigger.dev (src/trigger/workflowRun.ts) */
export const WORKER_TASK_ID = "workflow-run";
/** the wake key's resolution: wakes within one minute of each other share a task */
export const WAKE_BUCKET_MS = 60_000;
/** the idempotency key's life on Trigger.dev */
export const WAKE_KEY_TTL = "1h";

export type WakePayload = { runId: string; userId: string };
export type WakeOptions = {
  idempotencyKey: string;
  idempotencyKeyTTL: string;
  concurrencyKey: string;
  delay?: Date;
  tags: string[];
};
export type WakeResult =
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
 *  (src/lib/trending/store.ts enqueueCopies). The SDK is loaded on the first trigger only; TRIGGER_SECRET_KEY is the
 *  SDK's own env (inside a task the platform provides it). */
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
/** Run `fn` as the worker of `runId`: every wakeRun for that run inside it is "self" (the task is on it). */
export function runAsWorker<T>(runId: string, fn: () => Promise<T>): Promise<T> {
  return worker.run({ runId }, fn);
}
/** the run whose task this code runs in, or null (a Vercel function) */
export const workerRunId = (): string | null => worker.getStore()?.runId ?? null;

/** Runs can start: the Trigger.dev SDK's key is set (inside a task the platform provides it). */
export function workerReady(): boolean {
  return !!workerRunId() || !!deps().env.TRIGGER_SECRET_KEY?.trim();
}
/** the run route's words when it is not */
export const WORKER_NOT_READY = "Runs cannot start: the worker is not configured on the server (TRIGGER_SECRET_KEY is not set). Nothing was run.";

/** a wake's bucket: the minute of its time (a time already past = now's minute) */
export function wakeBucket(at: number | null | undefined, now: number = deps().now()): number {
  const t = typeof at === "number" && Number.isFinite(at) ? Math.max(at, now) : now;
  return Math.floor(t / WAKE_BUCKET_MS);
}
export const wakeKey = (runId: string, at: number | null | undefined, now?: number): string => `${runId}:${wakeBucket(at, now)}`;

/** RL1 (2026-11-30): the machines a run's task may ask for (Trigger.dev's presets; the task's own default is small-1x) */
export const RUN_MACHINES = ["small-1x", "small-2x", "medium-1x", "medium-2x"] as const;
export type RunMachine = (typeof RUN_MACHINES)[number];
/** the machine a run's params ask for (params.machine, set at createRun from its recipe), else undefined = the default */
export function runMachine(params: unknown): RunMachine | undefined {
  const m = params && typeof params === "object" ? (params as { machine?: unknown }).machine : undefined;
  return (RUN_MACHINES as readonly unknown[]).includes(m) ? (m as RunMachine) : undefined;
}

/** Wake the run's task at `at` (epoch ms; absent / past = now). See the header. Never throws. `machine`: the run's
 *  (runMachine(run.params)) — every wake of a run asks for the same one; absent = the task's default. `event`: a wake
 *  for one outside event (the settle hook: `settle:<step id>:<attempt>`) keys on that event instead of the minute — a
 *  step that settles in the same minute as the run's last wake was otherwise swallowed by that wake's key, and the run
 *  sat until its own 60 s poll (12-01: a 5 s cut-out took 40–80 s). */
export async function wakeRun(runId: string, userId: string, at?: number | null, machine?: RunMachine, event?: string): Promise<WakeResult> {
  if (workerRunId() === runId) return { mode: "self" };
  const d = deps();
  const now = d.now();
  const key = event ? `${runId}:${event}` : wakeKey(runId, at, now);
  const later = typeof at === "number" && Number.isFinite(at) && at > now + 1_000;
  try {
    const h = await d.trigger(WORKER_TASK_ID, { runId, userId }, {
      idempotencyKey: key,
      idempotencyKeyTTL: WAKE_KEY_TTL,
      // one account cannot take every slot (the task's concurrency is per key — src/trigger/workflowRun.ts)
      concurrencyKey: userId,
      ...(later ? { delay: new Date(at) } : {}),
      ...(machine ? { machine } : {}),
      tags: [`run_${runId}`],
    });
    return { mode: "trigger", ok: true, key, id: h.id };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(`workflow worker: the wake of run ${runId} failed (the minute tick wakes it again): ${error}`);
    return { mode: "trigger", ok: false, key, error };
  }
}
/** a wake that put the run in a task's hands */
export const wakeTaken = (w: WakeResult): boolean => w.mode === "self" || (w.mode === "trigger" && w.ok);

// ── the task's ownership ─────────────────────────────────────────────────────────────────────────────────────
const iso = (ms: number) => new Date(ms).toISOString();
export const ownerOf = (run: WorkflowRunRow): string | null => {
  const p = run.params as Record<string, unknown>;
  return typeof p.workerTask === "string" && p.workerTask ? p.workerTask : null;
};

/** The task takes the run: params.worker = "trigger", params.workerTask = its id (the newest task wins; nobody else
 *  writes params after createRun, and the task re-reads it at every step). */
export async function claimRun(admin: SupabaseClient, run: WorkflowRunRow, taskId: string, now: number): Promise<void> {
  const params = { ...(run.params as Record<string, unknown>), worker: "trigger", workerTask: taskId, workerSince: iso(now) };
  const { error } = await admin.from("workflow_runs").update({ params }).eq("id", run.id);
  if (error) throw new Error(`workflow worker claim: ${error.message}`);
}
