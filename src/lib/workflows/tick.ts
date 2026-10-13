// Workflows — the tick (docs/WORKFLOWS.md §4 EC, 2026-10-07 — Daniel: "Bulk is just running that specific workflow
// multiple times with different inputs" — and nobody has to keep a tab open for it). SERVER ONLY.
// advanceDueRuns: the runs whose next_wake_at has come (status queued / running, no live lease), OLDEST due first
// (a run the start-time rule sent back keeps its due time — runner.ts — so it is never starved by newer ones). The
// HEAD run (the oldest due) gets up to WORKFLOW_LIMITS.tickHeadShareMs (120 s: a Wan analysis and a paid start both
// fit), the others an even share of what is left, all within the caller's budgetMs (the tick ≈ 290 s; the MCP and the
// reconcile routes keep their small budgets). Nothing due → the answer at once: the due read is the only work (the
// nodes and the settle modules load only when a run is due). Per run:
//   (a) its in-flight generations rows settled the way reconcile does (isSwapRow → settleSwapGeneration, isWanRow →
//       settleWanGeneration; source "reconcile", their hook with 0 = bookkeeping) — a webhook that never came: the rows
//       its steps stamped (params.workflow.runId — the phase-ao index) AND the rows its running paid steps are linked to
//       (generation_id / generation_ids) — a node may link a row another path made, which carries no stamp, so no hook
//       ever fires for it (the runner wakes a run with a paid step in flight every minute);
//   (d) running steps whose linked rows are all terminal → node.onSettle, the hook's own path (a row with no stamp; a
//       hook that never ran: the function died after the row's write, or a route that could not load the nodes);
//   (b) expired claims: an instant step → retry when its `retry` allows, else failed with WORKFLOW_WORDS.serverStopped;
//       a paid step whose row is still in flight past its timeout → failed with WORKFLOW_WORDS.timedOut (its row keeps
//       settling into History);
//   (c) advanceRun with what is left of its share.
// Callers: POST /api/workflows/tick (pg_cron every minute, bearer WORKFLOWS_TICK_SECRET), /api/cron/reconcile after its
// sweep (the 04:00 net), /api/reconcile for the caller (the browser on mount), the MCP (reconcile / get_run /
// wait_for_run, for the user — or `runId`: that one run, due or not). Without pg_cron a headless run moves on the next
// of those — up to a day.
// E5 (2026-10-12, the worker — worker.ts, docs/WORKER.md): the per-run work above is `serviceRun`, which the Trigger.dev
// task calls in its loop with no clock. In TRIGGER mode (WORKFLOWS_WORKER=trigger + TRIGGER_SECRET_KEY) this function is
// the net only: the stuck runs (stuck.ts — past their wake by > 10 min with no lease: no live task) are woken again
// (wakeRun; the idempotency key keeps it one task per run per minute) and NOTHING is advanced here — except a run whose
// wake fails, which is served inline as in tick mode. In TICK mode (the default) it is exactly what it was.

import type { SupabaseClient } from "@supabase/supabase-js";
import { WORKFLOW_LIMITS, type WorkflowRunRow } from "./types";
import { stuckRuns } from "./stuck";
import { wakeRun, wakeTaken, workerMode, workerRunId } from "./worker";
import {
  advanceRun,
  expireClaims,
  linkedIds,
  normRun,
  readSteps,
  resolveRunnerDeps,
  runnerNow,
  settleLinkedSteps,
  type AdvanceSource,
  type RunnerDeps,
} from "./runner";

type SettleRow = { id: string; user_id: string; provider_job_id: string | null; status: string; r2_prefix: string | null; created_at: string; params: unknown };
type SettleOutcome = "completed" | "failed" | "inflight";
export type TickDeps = {
  advance: typeof advanceRun;
  settleWan: (admin: SupabaseClient, row: SettleRow, opts: { source: "reconcile"; hookBudgetMs: number }) => Promise<SettleOutcome>;
  settleSwap: (admin: SupabaseClient, row: SettleRow, opts: { source: "reconcile"; hookBudgetMs: number }) => Promise<SettleOutcome>;
  isWanRow: (row: { provider_job_id?: string | null; params?: unknown }) => boolean;
  isSwapRow: (row: { params?: unknown }) => boolean;
  /** the clock (default: the runner's) */
  now: () => number;
  /** the runner's (the goldens' fakes) */
  runner?: Partial<RunnerDeps>;
  /** the trending batch-copy jobs' net (E2's advanceDueCopyJobs; the goldens' fake) */
  copyJobs?: (admin: SupabaseClient, opts: { budgetMs: number }) => Promise<unknown>;
};
export type TickOpts = {
  userId?: string;
  /** that one run, due or not (the MCP's get_run) */
  runId?: string;
  budgetMs: number;
  limit?: number;
  source: AdvanceSource;
  deps?: Partial<TickDeps>;
};
export type TickResult = { runs: number; settled: number; started: number };

/** a run is not started with less than this left (it would only lease and release) */
const MIN_RUN_MS = 1_500;
/** the most of a sweep's budget the trending copy jobs get (they also run right after their tool answers) */
const COPY_JOBS_SHARE_MS = 60_000;
/** in-flight rows settled per run per tick */
const MAX_ROWS = 25;
const SETTLE_COLUMNS = "id, user_id, provider_job_id, status, r2_prefix, created_at, params";

async function tickDeps(given: Partial<TickDeps>, now: () => number): Promise<TickDeps> {
  const out: Partial<TickDeps> = { advance: advanceRun, now, ...given };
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

export async function advanceDueRuns(admin: SupabaseClient, opts: TickOpts): Promise<TickResult> {
  const now = opts.deps?.now ?? runnerNow(opts.deps?.runner);
  const t0 = now();
  const deadline = t0 + Math.max(0, opts.budgetMs);
  // E2 / E5 (Fable, 2026-10-12): the net for the trending batch-copy jobs nobody polls (src/lib/trending/copyJobs.ts),
  // both modes, on the sweep callers only (the minute tick, the 04:00 cron — not a user's nudge or one run's), first
  // and bounded (COPY_JOBS_SHARE_MS) so the runs keep the rest. Never fails the tick.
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
  // E5: in trigger mode the runs are the worker's — this is the net (stuck runs woken again), it advances nothing itself
  // unless a wake fails. Inside the worker (a task calling this) it is always tick mode for the run it serves.
  if (workerMode() === "trigger" && !workerRunId()) return wakeStuckRuns(admin, opts, now, deadline);
  const nowIso = new Date(t0).toISOString();
  let q = admin.from("workflow_runs").select("*").in("status", ["queued", "running"]).or(`lease_until.is.null,lease_until.lt."${nowIso}"`);
  if (opts.userId) q = q.eq("user_id", opts.userId);
  q = opts.runId ? q.eq("id", opts.runId) : q.lte("next_wake_at", nowIso);
  const { data, error } = await q.order("next_wake_at", { ascending: true }).limit(Math.max(1, opts.limit ?? 10));
  if (error) throw new Error(`workflow due runs: ${error.message}`);
  const due = ((data ?? []) as Record<string, unknown>[]).map(normRun);
  const out: TickResult = { runs: 0, settled: 0, started: 0 };
  if (!due.length) return out;
  // only now the heavy parts: the registry (every node's module) and the two settle modules
  const runnerDeps = await resolveRunnerDeps({ ...(opts.deps?.runner ?? {}), now });
  const d = await tickDeps(opts.deps ?? {}, now);

  for (const [i, run] of due.entries()) {
    const left = deadline - d.now();
    if (left < MIN_RUN_MS) break;
    // the head: up to tickHeadShareMs; the others: an even share of what is left
    const share = i === 0 ? Math.min(left, WORKFLOW_LIMITS.tickHeadShareMs) : Math.floor(left / (due.length - i));
    out.runs++;
    try {
      const r = await serviceWith(admin, run, share, opts.source, d, runnerDeps);
      out.started += r.started;
      out.settled += r.settled;
    } catch (e) {
      console.error(`workflow tick: run ${run.id} did not advance:`, e instanceof Error ? e.message : e);
    }
  }
  return out;
}

/** One run's whole turn, the tick's per-run work: (a) its in-flight rows settled at their providers, (d) missed settles,
 *  (b) expired claims, (c) advanceRun with what is left of `budgetMs`. The worker's pass (worker.ts runWorker) is this
 *  with NO_CLOCK_MS. Throws what the advance throws. */
export async function serviceRun(
  admin: SupabaseClient,
  run: WorkflowRunRow,
  opts: { budgetMs: number; source: AdvanceSource; deps?: Partial<TickDeps> },
): Promise<{ leased: boolean; started: number; settled: number }> {
  const now = opts.deps?.now ?? runnerNow(opts.deps?.runner);
  const runnerDeps = await resolveRunnerDeps({ ...(opts.deps?.runner ?? {}), now });
  const d = await tickDeps(opts.deps ?? {}, now);
  return serviceWith(admin, run, opts.budgetMs, opts.source, d, runnerDeps);
}

async function serviceWith(
  admin: SupabaseClient,
  run: WorkflowRunRow,
  share: number,
  source: AdvanceSource,
  d: TickDeps,
  runnerDeps: RunnerDeps,
): Promise<{ leased: boolean; started: number; settled: number }> {
  const runDeadline = d.now() + share;
  let settled = 0;
  // (a) the run's rows still in flight — the ones its steps stamped and the ones its running steps follow —
  //     settled as reconcile does (a stamped row's hook only does the bookkeeping)
  if (!run.items) {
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
      if (runDeadline - d.now() < MIN_RUN_MS) break;
      const swap = d.isSwapRow(row);
      if (!swap && !d.isWanRow(row)) continue;
      try {
        const r = await (swap ? d.settleSwap : d.settleWan)(admin, { ...row, user_id: run.user_id }, { source: "reconcile", hookBudgetMs: 0 });
        if (r !== "inflight") settled++;
      } catch (e) {
        console.error(`workflow tick: settle failed for ${row.id}:`, e instanceof Error ? e.message : e);
      }
    }
    // (d) steps whose rows are all terminal but which never heard of it
    await settleLinkedSteps(admin, run, runnerDeps);
    // (b) claims that ran out
    await expireClaims(admin, run, runnerDeps);
  }
  // (c) the advance
  const r = await d.advance(admin, run.id, { budgetMs: Math.max(0, runDeadline - d.now()), source, deps: runnerDeps });
  return { leased: r.leased, started: r.started, settled: settled + r.settled };
}

/** Trigger mode (E5): the stuck runs (stuck.ts — past their wake by > 10 min, no lease: no live task) get a task again;
 *  a wake that fails → that run is served inline as in tick mode (the tick stays the net). `runs` = the runs looked
 *  at, `started` / `settled` = what the inline fallback did. */
async function wakeStuckRuns(admin: SupabaseClient, opts: TickOpts, now: () => number, deadline: number): Promise<TickResult> {
  const out: TickResult = { runs: 0, settled: 0, started: 0 };
  const stuck = await stuckRuns(admin, { now: now(), userId: opts.userId, runId: opts.runId, limit: opts.limit ?? 20 });
  let fallback: { d: TickDeps; runner: RunnerDeps } | null = null;
  for (const [i, run] of stuck.entries()) {
    out.runs++;
    const w = await wakeRun(run.id, run.user_id);
    if (wakeTaken(w)) {
      console.info(`workflow tick: run ${run.id} was stuck (due ${run.next_wake_at}) — woken (${w.mode === "trigger" && w.ok ? w.key : w.mode})`);
      continue;
    }
    const left = deadline - now();
    if (left < MIN_RUN_MS) continue;
    try {
      fallback ??= { runner: await resolveRunnerDeps({ ...(opts.deps?.runner ?? {}), now }), d: await tickDeps(opts.deps ?? {}, now) };
      const share = Math.min(WORKFLOW_LIMITS.tickHeadShareMs, Math.floor(left / (stuck.length - i)));
      const r = await serviceWith(admin, run, share, opts.source, fallback.d, fallback.runner);
      out.started += r.started;
      out.settled += r.settled;
    } catch (e) {
      console.error(`workflow tick: stuck run ${run.id} did not advance:`, e instanceof Error ? e.message : e);
    }
  }
  return out;
}
