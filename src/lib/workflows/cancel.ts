// Workflows — cancel and continue (docs/WORKFLOWS.md §4 EC, 2026-10-07). SERVER ONLY.
//   cancelRun    the run → cancelled with WORKFLOW_WORDS.cancelled(sent); what never started (pending / ready steps, an
//                instant step mid-call, a map step's unstarted items) → cancelled; a paid step whose row is in flight is
//                LEFT to settle — the user's key already pays for it, its output lands in History and on the step
//                (`sent` = how many such steps; a carousel = one job, as the MCP guard counts it). A batch parent
//                cancels every child that has not finished (its `sent` = theirs). A child cancelled alone makes its
//                parent derive. Conditional on the status read (a run that finished meanwhile is not touched).
//   continueRun  a run paused by `stop_after` ("see the prompts first") → running, stop_after cleared, then advanced
//                (20 s from the UI, the caller's from the MCP); a paused batch continues every paused item.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isTerminalRun, WORKFLOW_WORDS, type RunStatus } from "./types";
import {
  advanceRun,
  batchStatus,
  batchTotals,
  costOf,
  linkedIds,
  readChildren,
  readRun,
  readSteps,
  stepCounts,
  type AdvanceSource,
  type RunnerDeps,
} from "./runner";

export type CancelResult = { ok: true; sent: number } | { ok: false; status: number; error: string };
export type ContinueResult = { ok: true; status: RunStatus; started: number } | { ok: false; status: number; error: string };

const NO_RUN = "No run with that id.";
const iso = (ms: number) => new Date(ms).toISOString();

export async function cancelRun(
  admin: SupabaseClient,
  userId: string,
  runId: string,
  opts: { now?: () => number; deps?: Partial<RunnerDeps>; fromParent?: boolean } = {},
): Promise<CancelResult> {
  const now = opts.now ?? (() => Date.now());
  const run = await readRun(admin, runId);
  if (!run || run.user_id !== userId) return { ok: false, status: 404, error: NO_RUN };
  if (isTerminalRun(run.status)) return { ok: false, status: 409, error: `This run is already ${run.status} — there is nothing to cancel.` };

  let sent = 0;
  let totals: Record<string, unknown>;
  if (run.items) {
    for (const kid of await readChildren(admin, run.id)) {
      if (isTerminalRun(kid.status)) continue;
      const r = await cancelRun(admin, userId, kid.id, { ...opts, now, fromParent: true });
      if (r.ok) sent += r.sent;
    }
    const kids = await readChildren(admin, run.id);
    totals = batchTotals(run, kids);
  } else {
    const at = iso(now());
    const steps = await readSteps(admin, run.id);
    sent = steps.filter((s) => s.status === "running" && linkedIds(s).length > 0).length;
    const stop = { status: "cancelled", finished_at: at, claimed_until: null, updated_at: at };
    // never started (a pending step backing off after a retry too)
    await admin.from("workflow_steps").update(stop).eq("run_id", run.id).in("status", ["pending", "ready"]);
    // running but nothing sent: an instant step mid-call (its done write then finds it cancelled), a map parent
    await admin.from("workflow_steps").update(stop).eq("run_id", run.id).eq("status", "running").is("generation_id", null).is("generation_ids", null);
    const rows = await readSteps(admin, run.id);
    totals = { counts: stepCounts(rows), cost: await costOf(admin, run, rows) };
  }
  const at = iso(now());
  const { data, error } = await admin
    .from("workflow_runs")
    .update({ ...totals, status: "cancelled", error: WORKFLOW_WORDS.cancelled(sent), next_wake_at: null, finished_at: at, updated_at: at })
    .eq("id", run.id)
    .in("status", ["queued", "running", "paused"])
    .select("id");
  if (error) throw new Error(`workflow cancel: ${error.message}`);
  if (!(data ?? []).length) {
    const after = await readRun(admin, run.id);
    return { ok: false, status: 409, error: `This run is already ${after?.status ?? "finished"} — there is nothing to cancel.` };
  }
  // H2 (2026-10-14): a cancelled copy from Trending drops back to plain (its trending_copies row → failed; copies.ts)
  if (typeof (run.params as { note?: unknown } | null)?.note === "string") {
    await (await import("@/lib/trending/copies")).settleTrendingCopy(admin, run, "cancelled");
  }
  // a child cancelled on its own: the parent derives (bookkeeping only — it admits nothing with no time)
  if (run.parent_run_id && !opts.fromParent) {
    await advanceRun(admin, run.parent_run_id, { budgetMs: 0, source: "ui", deps: opts.deps }).catch((e) =>
      console.error(`workflow cancel ${run.id}: the parent did not derive:`, e instanceof Error ? e.message : e),
    );
  }
  return { ok: true, sent };
}

export async function continueRun(
  admin: SupabaseClient,
  userId: string,
  runId: string,
  opts: { budgetMs?: number; source?: AdvanceSource; now?: () => number; deps?: Partial<RunnerDeps> } = {},
): Promise<ContinueResult> {
  const now = opts.now ?? (() => Date.now());
  const budgetMs = opts.budgetMs ?? 20_000;
  const source = opts.source ?? "ui";
  const run = await readRun(admin, runId);
  if (!run || run.user_id !== userId) return { ok: false, status: 404, error: NO_RUN };
  if (run.status !== "paused") return { ok: false, status: 409, error: `This run is ${run.status}, not paused — there is nothing to continue.` };
  const at = iso(now());
  const go = { status: "running", stop_after: null, error: null, next_wake_at: at, updated_at: at };
  const continued: string[] = [];
  if (run.items) {
    // every item goes on past its stop: the paused ones now, the queued ones when they are admitted
    for (const kid of await readChildren(admin, run.id)) {
      if (kid.status === "paused") {
        const { data } = await admin.from("workflow_runs").update(go).eq("id", kid.id).eq("status", "paused").select("id");
        if ((data ?? []).length) continued.push(kid.id);
      } else if (kid.status === "queued" && kid.stop_after) {
        await admin.from("workflow_runs").update({ stop_after: null, updated_at: at }).eq("id", kid.id).eq("status", "queued");
      }
    }
  }
  const { data, error } = await admin.from("workflow_runs").update(go).eq("id", run.id).eq("status", "paused").select("id");
  if (error) throw new Error(`workflow continue: ${error.message}`);
  if (!(data ?? []).length) {
    const after = await readRun(admin, run.id);
    return { ok: false, status: 409, error: `This run is ${after?.status ?? "gone"}, not paused — there is nothing to continue.` };
  }
  let started = 0;
  const t0 = now();
  for (const [i, id] of continued.entries()) {
    const share = Math.floor((budgetMs - (now() - t0)) / (continued.length - i + 1));
    if (share < 1_000) break;
    const r = await advanceRun(admin, id, { budgetMs: share, source, admitted: true, deps: opts.deps });
    started += r.started;
  }
  const r = await advanceRun(admin, run.id, { budgetMs: Math.max(0, budgetMs - (now() - t0)), source, deps: opts.deps });
  started += r.started;
  // a batch whose items all ran on: its status comes from them
  const status = run.items ? batchStatus(await readChildren(admin, run.id)).status : r.status;
  return { ok: true, status, started };
}
