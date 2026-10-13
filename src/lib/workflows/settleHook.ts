// Workflows — the settle hook (docs/WORKFLOWS.md §4 EC, 2026-10-07). SERVER ONLY. The two settle functions
// (settleWanGeneration — Wan, upscale, carousel slides, model runs on the user's key; settleSwapGeneration — the RunPod
// swaps) call afterSettle right after a row's terminal write when the row carries params.workflow (a workflow step
// made it — readWorkflowParams), through a DYNAMIC import (like the carousel retry: the settle files load none of the
// workflow code for an ordinary row). A row settled → its step → the run advances, inside the request that settled it:
// the provider's webhook, the browser's reconcile, the cron, the tick. No browser has to stay open.
//   onGenerationSettled  NEVER throws. Finds the step (the stamp's stepId when the row is linked to it, else
//                        generation_id = row.id, else generation_ids @> {row.id}); a step not linked yet → nothing (the
//                        runner settles it right after its link write); the step's other rows still in flight → nothing
//                        (a carousel's slides: onSettle only after the last); else node.onSettle → done / retry /
//                        skipped / failed (runner.settleStep, conditional on the step still running); then advanceRun
//                        with what is left of the caller's budget. A run nobody can lease (paused, finished, cancelled
//                        with paid steps still settling) gets its counts + cost written again instead. On any error the
//                        run is poked (next_wake_at = now) so the tick takes it.
//   afterSettle          the settle files' entry: the budget from who settled (the caller's remaining time — the
//                        provider webhook ≈ 110 s of its 120; the RunPod webhook 45 s of 60; reconcile, the tick's own
//                        settles and the swap status poll 0 = bookkeeping only: the step settles and the run derives,
//                        the next steps start from the tick / the reconcile's own advanceDueRuns right after).
// E5 (2026-10-12, the worker — worker.ts): in TRIGGER mode a step settled here wakes the run's task (wakeRun, at once)
// instead of advancing inline; inside that task (its own poll of the rows) the wake is "self" and nothing more happens
// here — the task's loop advances next. A wake that fails → the inline advance as in tick mode.
// A1 (2026-10-12, Hairline reviews — docs/REVIEWS.md): after the advance, a queued Plan review whose run has now ended
// becomes done and the app presents the Results review for that run (src/lib/reviews/store.ts afterRunSettled, through a
// dynamic import; one cheap read when the user has no queued plan; never throws). In trigger mode the task ends the run;
// the reviews' read path (settleDue) closes the plan then.

import type { SupabaseClient } from "@supabase/supabase-js";
import { readWorkflowParams, type SettledRow, type WorkflowStepRow } from "./types";
import {
  advanceRun,
  linkedIds,
  normStep,
  pokeRun,
  readRun,
  refreshRunTotals,
  resolveRunnerDeps,
  settleStep,
  type RunnerDeps,
} from "./runner";
import { wakeRun, wakeTaken, workerMode } from "./worker";

type Obj = Record<string, unknown>;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** the hook's whole budget per caller (ms of the caller's function left when its settle started) */
export const HOOK_BUDGET_MS = {
  /** /api/webhooks/atlas: maxDuration 120 */
  wanWebhook: 110_000,
  /** /api/webhooks/runpod: maxDuration 60 (docs/WORKFLOWS.md EC) */
  swapWebhook: 45_000,
} as const;

async function findStep(admin: SupabaseClient, row: { id: string; user_id: string; params: unknown }): Promise<WorkflowStepRow | null> {
  const stamp = readWorkflowParams(row.params);
  const own = (r: unknown): WorkflowStepRow | null => {
    if (!r || typeof r !== "object") return null;
    const s = normStep(r as Obj);
    return s.user_id === row.user_id && linkedIds(s).includes(row.id) ? s : null;
  };
  if (stamp) {
    const { data, error } = await admin.from("workflow_steps").select("*").eq("id", stamp.stepId).maybeSingle();
    if (error) throw new Error(`workflow step read: ${error.message}`);
    const s = own(data);
    if (s) return s;
  }
  const { data: one, error: e1 } = await admin.from("workflow_steps").select("*").eq("generation_id", row.id).limit(1);
  if (e1) throw new Error(`workflow step read: ${e1.message}`);
  const a = own((one ?? [])[0]);
  if (a) return a;
  const { data: many, error: e2 } = await admin.from("workflow_steps").select("*").contains("generation_ids", [row.id]).limit(1);
  if (e2) throw new Error(`workflow step read: ${e2.message}`);
  return own((many ?? [])[0]);
}

/** A generations row a workflow step is linked to reached completed / failed: settle the step, advance the run. Never
 *  throws (the settle that called it has already written the row). */
export async function onGenerationSettled(
  admin: SupabaseClient,
  row: SettledRow & { user_id: string },
  opts: { budgetMs: number; source: string; deps?: Partial<RunnerDeps> },
): Promise<void> {
  const started = Date.now();
  const stamp = readWorkflowParams(row.params);
  let runId: string | null = stamp?.runId ?? null;
  try {
    const step = await findStep(admin, row);
    if (!step) return; // not linked (yet): the runner settles it right after its link write
    runId = step.run_id;
    const run = await readRun(admin, step.run_id);
    if (!run || run.user_id !== row.user_id) return;
    const deps = await resolveRunnerDeps(opts.deps);
    const out = await settleStep(admin, run, step, deps);
    if (out === "pending" || out === "noop" || out === "lost") return;
    if (run.status === "queued" || run.status === "running") {
      // E5: in trigger mode the run's task advances it (woken now — "self" inside that task, whose loop goes on); the
      // hook advances inline only in tick mode or when the wake failed
      if (workerMode() === "trigger" && wakeTaken(await wakeRun(run.id, run.user_id))) return;
      const left = Math.max(0, opts.budgetMs - (Date.now() - started));
      const r = await advanceRun(admin, run.id, { budgetMs: left, source: "settle", deps });
      if (!r.leased && r.status !== "queued" && r.status !== "running") await refreshRunTotals(admin, run.id);
    } else {
      await refreshRunTotals(admin, run.id);
    }
    await reviewsAfterSettle(admin, row.user_id, step.run_id);
  } catch (e) {
    console.error(`workflow settle hook (${opts.source}) for row ${row.id}:`, errText(e));
    if (runId) await pokeRun(admin, runId).catch(() => undefined);
  }
}

/** A1: the reviews' half of a settle (see the header). Never throws. */
async function reviewsAfterSettle(admin: SupabaseClient, userId: string, runId: string): Promise<void> {
  try {
    const { afterRunSettled } = await import("@/lib/reviews/store");
    await afterRunSettled(admin, userId, runId);
  } catch (e) {
    console.error(`workflow settle hook: reviews after run ${runId}:`, errText(e));
  }
}

/** The settle files' one call (see the header): the budget from who settled, then onGenerationSettled. */
export async function afterSettle(
  admin: SupabaseClient,
  row: { id: string; user_id: string; params: unknown },
  outcome: "completed" | "failed",
  ctx: { kind: "wan" | "swap"; source: string; startedAt: number; budgetMs?: number },
): Promise<void> {
  const total =
    ctx.budgetMs ??
    (ctx.source === "webhook" ? (ctx.kind === "wan" ? HOOK_BUDGET_MS.wanWebhook : HOOK_BUDGET_MS.swapWebhook) - (Date.now() - ctx.startedAt) : 0);
  const params = row.params && typeof row.params === "object" && !Array.isArray(row.params) ? (row.params as Obj) : null;
  await onGenerationSettled(
    admin,
    { id: row.id, user_id: row.user_id, status: outcome, params, image_urls: null, error: null },
    { budgetMs: Math.max(0, total), source: `${ctx.kind}:${ctx.source}` },
  );
}
