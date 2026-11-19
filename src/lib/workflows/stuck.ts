// Workflows — stuck runs. SERVER ONLY. A live run is its Trigger.dev task's: the task sleeps until next_wake_at and keeps
// it a few minutes ahead while it works (src/lib/recipes/runtime.ts). A run whose wake time is more than STUCK_AFTER_MS
// behind has no live task — the task never started (its trigger failed, the queue held it), died past its retries, hit
// its cap, or slept past a wake an outside write moved earlier. The minute tick (tick.ts) wakes these again — a new
// task, the newest owns the run. Oldest-due first.

import type { SupabaseClient } from "@supabase/supabase-js";
import { normRun } from "./rows";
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

/** The live runs (queued / running) whose next_wake_at is more than STUCK_AFTER_MS behind `now`, oldest due first. A
 *  queued batch child is never one (it waits for its batch to admit it: next_wake_at null). */
export async function stuckRuns(admin: SupabaseClient, opts: StuckOpts): Promise<WorkflowRunRow[]> {
  const before = new Date(opts.now - STUCK_AFTER_MS).toISOString();
  let q = admin
    .from("workflow_runs")
    .select("*")
    .in("status", ["queued", "running"])
    .lt("next_wake_at", before);
  if (opts.userId) q = q.eq("user_id", opts.userId);
  if (opts.runId) q = q.eq("id", opts.runId);
  const { data, error } = await q.order("next_wake_at", { ascending: true }).limit(Math.max(1, opts.limit ?? 20));
  if (error) throw new Error(`workflow stuck runs: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[]).map(normRun);
}
