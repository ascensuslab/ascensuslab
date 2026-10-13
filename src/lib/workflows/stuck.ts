// Workflows — stuck runs (docs/WORKFLOWS.md "Stuck runs"; docs/HAIRLINE_PLAN.md E5). SERVER ONLY. In trigger mode a live
// run is the task's: its loop sleeps until next_wake_at and advances it then (worker.ts). A run whose wake time is more
// than STUCK_AFTER_MS behind, with no live lease, has no live task — the task never started (its trigger failed, the
// queue held it), died past its retries, hit its cap, or slept past a wake an outside write moved earlier. A live task
// is either advancing (then it holds the lease) or sleeping until a wake still ahead; neither is past due by minutes.
// The minute tick (tick.ts, trigger mode) wakes these again — a new task, the newest owns the run — and advances one
// inline only when the wake itself fails (the net). Oldest-due first, like the tick.

import type { SupabaseClient } from "@supabase/supabase-js";
import { normRun } from "./runner";
import type { WorkflowRunRow } from "./types";

/** a live run past its wake time by more than this has no live task */
export const STUCK_AFTER_MS = 10 * 60_000;

export type StuckOpts = {
  now: number;
  userId?: string;
  /** that one run (the MCP's get_run nudge, the run view's) */
  runId?: string;
  limit?: number;
};

/** The live runs (queued / running) whose next_wake_at is more than STUCK_AFTER_MS behind `now`, with no live lease,
 *  oldest due first. A queued batch child is never one (it waits for its parent: next_wake_at null). */
export async function stuckRuns(admin: SupabaseClient, opts: StuckOpts): Promise<WorkflowRunRow[]> {
  const nowIso = new Date(opts.now).toISOString();
  const before = new Date(opts.now - STUCK_AFTER_MS).toISOString();
  let q = admin
    .from("workflow_runs")
    .select("*")
    .in("status", ["queued", "running"])
    .or(`lease_until.is.null,lease_until.lt."${nowIso}"`)
    .lt("next_wake_at", before);
  if (opts.userId) q = q.eq("user_id", opts.userId);
  if (opts.runId) q = q.eq("id", opts.runId);
  const { data, error } = await q.order("next_wake_at", { ascending: true }).limit(Math.max(1, opts.limit ?? 20));
  if (error) throw new Error(`workflow stuck runs: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[]).map(normRun);
}
