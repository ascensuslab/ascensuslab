// Workflows — the tick and the in-flight net. SERVER ONLY. A run moves only in its own Trigger.dev task (the recipe
// runtime, src/lib/recipes/runtime.ts); nothing here starts a step.
//   serviceRun   one run's in-flight net, which the recipe task's poll calls every minute while a paid step is out:
//                (a) its generations rows still in flight settled the way reconcile does (isSwapRow →
//                settleSwapGeneration, isWanRow → settleWanGeneration; source "reconcile") — a webhook that never came: the rows its steps stamped (params.workflow.runId) AND the
//                rows its running steps are linked to (a node may link a row another path made, which carries no stamp,
//                so no hook ever fires for it); (b) running steps whose linked rows are all terminal → node.onSettle;
//                (c) expired claims (rows.ts expireClaims).
//   tickRuns     the minute's work: the trending batch-copy jobs (a sweep only), every live run of the old engine
//                (no params.recipe) ended (cancel.ts endOldEngineRun), and the stuck runs (stuck.ts — past their
//                wake by > 10 min: no live task) woken again (wakeRun; the idempotency key keeps it one task per run per
//                minute).
// Callers of tickRuns: POST /api/workflows/tick (pg_cron every minute, bearer WORKFLOWS_TICK_SECRET),
// /api/cron/reconcile after its sweep, /api/reconcile for the caller, GET /api/workflows/runs/[id] and the MCP
// (reconcile / get_run / wait_for_run — `runId`: that one run).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowRunRow } from "./types";
import { endOldEngineRun, isOldEngineRun } from "./cancel";
import { stuckRuns } from "./stuck";
import { runMachine, wakeRun, wakeTaken } from "./worker";
import { expireClaims, linkedIds, normRun, readSteps, resolveRunnerDeps, settleLinkedSteps, type RunnerDeps } from "./rows";

type SettleRow = { id: string; user_id: string; provider_job_id: string | null; status: string; r2_prefix: string | null; created_at: string; params: unknown };
type SettleOutcome = "completed" | "failed" | "inflight";
export type TickDeps = {
  settleWan: (admin: SupabaseClient, row: SettleRow, opts: { source: "reconcile"; mirrorBudgetMs?: number }) => Promise<SettleOutcome>;
  settleSwap: (admin: SupabaseClient, row: SettleRow, opts: { source: "reconcile" }) => Promise<SettleOutcome>;
  isWanRow: (row: { provider_job_id?: string | null; params?: unknown }) => boolean;
  isSwapRow: (row: { params?: unknown }) => boolean;
  now: () => number;
  /** the rows' deps (the goldens' fakes) */
  runner?: Partial<RunnerDeps>;
  /** the trending batch-copy jobs' net (copyJobs.ts advanceDueCopyJobs; the goldens' fake) */
  copyJobs?: (admin: SupabaseClient, opts: { budgetMs: number }) => Promise<unknown>;
};
export type TickOpts = {
  userId?: string;
  /** that one run (the MCP's get_run, the run view's read) */
  runId?: string;
  budgetMs: number;
  limit?: number;
  deps?: Partial<TickDeps>;
};
export type TickResult = { runs: number; woken: number; ended: number };

/** the most of a sweep's budget the trending copy jobs get (they also run right after their tool answers) */
const COPY_JOBS_SHARE_MS = 60_000;
/** in-flight rows settled per run per pass */
const MAX_ROWS = 25;
/** a row is not settled with less than this left */
const MIN_ROW_MS = 1_500;
const SETTLE_COLUMNS = "id, user_id, provider_job_id, status, r2_prefix, created_at, params";

async function tickDeps(given: Partial<TickDeps>): Promise<TickDeps> {
  const out: Partial<TickDeps> = { now: () => Date.now(), ...given };
  if (!out.settleWan || !out.isWanRow) {
    const wan = await import("@/lib/wanSettle");
    out.settleWan ??= (admin, row, opts) => wan.settleWanGeneration(admin, row, undefined, opts);
    out.isWanRow ??= wan.isWanRow;
  }
  if (!out.settleSwap || !out.isSwapRow) {
    const swap = await import("@/lib/swapSettle");
    out.settleSwap ??= (admin, row, opts) => swap.settleSwapGeneration(admin, row, undefined, opts);
    out.isSwapRow ??= swap.isSwapRow;
  }
  return out as TickDeps;
}

/** The minute's work (the header). Never throws for one run: each is logged and the next one taken. */
export async function tickRuns(admin: SupabaseClient, opts: TickOpts): Promise<TickResult> {
  const now = opts.deps?.now ?? (() => Date.now());
  const out: TickResult = { runs: 0, woken: 0, ended: 0 };
  // the trending batch-copy jobs nobody polls (src/lib/trending/copyJobs.ts), on the sweep callers only (the minute
  // tick, the cron — not a user's nudge or one run's), bounded so a slow one never holds the runs back
  if (!opts.userId && !opts.runId) {
    const share = Math.min(COPY_JOBS_SHARE_MS, Math.floor(Math.max(0, opts.budgetMs) / 4));
    if (share > 0) {
      try {
        const copy = opts.deps?.copyJobs ?? (await import("@/lib/trending/copyJobs")).advanceDueCopyJobs;
        await copy(admin, { budgetMs: share });
      } catch (e) {
        console.error("workflow tick: the copy jobs did not advance:", e instanceof Error ? e.message : e);
      }
    }
  }
  const limit = Math.max(1, opts.limit ?? 20);
  // a live run of the old engine has nothing left to run it: ended, its open steps cancelled
  let q = admin.from("workflow_runs").select("*").in("status", ["queued", "running"]).is("params->>recipe", null);
  if (opts.userId) q = q.eq("user_id", opts.userId);
  if (opts.runId) q = q.eq("id", opts.runId);
  const { data: unstamped, error } = await q.order("created_at", { ascending: true }).limit(limit);
  if (error) throw new Error(`workflow old-engine runs: ${error.message}`);
  for (const run of ((unstamped ?? []) as Record<string, unknown>[]).map(normRun)) {
    out.runs++;
    try {
      if ((await isOldEngineRun(admin, run)) && (await endOldEngineRun(admin, run, now()))) out.ended++;
    } catch (e) {
      console.error(`workflow tick: old-engine run ${run.id} was not ended:`, e instanceof Error ? e.message : e);
    }
  }
  // a live run past its wake time with no live task: woken again (a new task — the newest owns the run)
  for (const run of await stuckRuns(admin, { now: now(), userId: opts.userId, runId: opts.runId, limit })) {
    out.runs++;
    try {
      if (await isOldEngineRun(admin, run)) continue;
      const w = await wakeRun(run.id, run.user_id, null, runMachine(run.params));
      if (wakeTaken(w)) {
        out.woken++;
        console.info(`workflow tick: run ${run.id} was stuck (due ${run.next_wake_at}) — woken`);
      }
    } catch (e) {
      console.error(`workflow tick: stuck run ${run.id} was not woken:`, e instanceof Error ? e.message : e);
    }
  }
  return out;
}

/** A video copy's budget inside the worker's poll (serviceRun): what the poll has left, never under the settle's smallest
 *  default (25 s) nor over the webhook's (105 s). PURE. */
export const pollMirrorBudget = (leftMs: number): number => Math.max(25_000, Math.min(105_000, leftMs));

/** One run's in-flight net (the header): rows polled at their providers, missed settles, expired claims. Returns how
 *  many rows settled. Throws what a read throws. */
export async function serviceRun(
  admin: SupabaseClient,
  run: WorkflowRunRow,
  opts: { budgetMs: number; deps?: Partial<TickDeps> },
): Promise<{ settled: number }> {
  const d = await tickDeps(opts.deps ?? {});
  const runnerDeps = await resolveRunnerDeps({ ...(opts.deps?.runner ?? {}), now: d.now });
  const deadline = d.now() + opts.budgetMs;
  let settled = 0;
  if (run.items) return { settled };
  // (a) the run's rows still in flight — the ones its steps stamped and the ones its running steps follow
  const { data: stamped, error: rowsErr } = await admin
    .from("generations")
    .select(SETTLE_COLUMNS)
    .eq("user_id", run.user_id)
    .eq("params->workflow->>runId", run.id)
    .in("status", ["pending", "processing"])
    .order("created_at", { ascending: true })
    .limit(MAX_ROWS);
  if (rowsErr) throw new Error(`workflow rows read: ${rowsErr.message}`);
  const followed = [...new Set((await readSteps(admin, run.id)).filter((s) => s.status === "running").flatMap(linkedIds))]
    .filter((id) => !((stamped ?? []) as SettleRow[]).some((r) => r.id === id));
  let linkedRows: SettleRow[] = [];
  if (followed.length) {
    const { data, error: linkErr } = await admin
      .from("generations")
      .select(SETTLE_COLUMNS)
      .eq("user_id", run.user_id)
      .in("id", followed.slice(0, MAX_ROWS))
      .in("status", ["pending", "processing"]);
    if (linkErr) throw new Error(`workflow linked rows read: ${linkErr.message}`);
    linkedRows = (data ?? []) as SettleRow[];
  }
  for (const row of [...((stamped ?? []) as SettleRow[]), ...linkedRows]) {
    if (deadline - d.now() < MIN_ROW_MS) break;
    const swap = d.isSwapRow(row);
    if (!swap && !d.isWanRow(row)) continue;
    try {
      // the worker's poll has no platform limit to fear: a video's copy gets the poll's own time (≥ 25 s, ≤ 105 s), as
      // the webhook would — a slow or large file the webhook never brought is still saved (wanSettle mirrorBudgetMs)
      const own = { ...row, user_id: run.user_id };
      const r = swap
        ? await d.settleSwap(admin, own, { source: "reconcile" })
        : await d.settleWan(admin, own, { source: "reconcile", mirrorBudgetMs: pollMirrorBudget(deadline - d.now()) });
      if (r !== "inflight") settled++;
    } catch (e) {
      console.error(`workflow net: settle failed for ${row.id}:`, e instanceof Error ? e.message : e);
    }
  }
  // (b) steps whose rows are all terminal but which never heard of it
  await settleLinkedSteps(admin, run, runnerDeps);
  // (c) claims that ran out
  await expireClaims(admin, run, runnerDeps);
  return { settled };
}
