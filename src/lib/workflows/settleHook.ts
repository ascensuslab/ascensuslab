// Workflows — the settle hook. SERVER ONLY. The two settle functions (settleWanGeneration — Wan, upscale, carousel
// slides, model runs on the user's key; settleSwapGeneration — the RunPod swaps) call afterSettle right after a row's
// terminal write when the row carries params.workflow (a workflow step made it — readWorkflowParams), through a DYNAMIC
// import (the settle files load none of the workflow code for an ordinary row).
//   onGenerationSettled  NEVER throws. Finds the step (the stamp's stepId when the row is linked to it, else
//                        generation_id = row.id, else generation_ids @> {row.id}); a step not linked yet → nothing (the
//                        recipe settles it right after its link write); the step's other rows still in flight → nothing
//                        (a carousel's slides: onSettle only after the last); else node.onSettle → done / retry /
//                        skipped / failed (rows.settleStep, conditional on the step still running); then the run's task
//                        is woken (wakeRun — "self" inside that task, whose own poll settled the row). A run that is not
//                        live (paused, finished, cancelled with paid steps still settling) gets its counts + cost
//                        written again instead. On any error the run is poked (next_wake_at = now + a wake).
//   afterSettle          the settle files' entry.

import type { SupabaseClient } from "@supabase/supabase-js";
import { readWorkflowParams, type SettledRow, type WorkflowStepRow } from "./types";
import { linkedIds, normStep, pokeRun, readRun, refreshRunTotals, resolveRunnerDeps, settleStep, type RunnerDeps } from "./rows";
import { runMachine, wakeRun } from "./worker";

type Obj = Record<string, unknown>;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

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

/** A generations row a workflow step is linked to reached completed / failed: settle the step, wake the run's task.
 *  Never throws (the settle that called it has already written the row). */
export async function onGenerationSettled(
  admin: SupabaseClient,
  row: SettledRow & { user_id: string },
  opts: { source: string; deps?: Partial<RunnerDeps> },
): Promise<void> {
  const stamp = readWorkflowParams(row.params);
  let runId: string | null = stamp?.runId ?? null;
  try {
    const step = await findStep(admin, row);
    if (!step) return; // not linked (yet): the recipe settles it right after its link write
    runId = step.run_id;
    const run = await readRun(admin, step.run_id);
    if (!run || run.user_id !== row.user_id) return;
    const deps = await resolveRunnerDeps(opts.deps);
    const out = await settleStep(admin, run, step, deps);
    if (out === "pending" || out === "noop" || out === "lost") return;
    if (run.status === "queued" || run.status === "running") await wakeRun(run.id, run.user_id, null, runMachine(run.params), `settle:${step.id}:${step.attempt}`);
    else await refreshRunTotals(admin, run.id);
  } catch (e) {
    console.error(`workflow settle hook (${opts.source}) for row ${row.id}:`, errText(e));
    if (runId) await pokeRun(admin, runId).catch(() => undefined);
  }
}

/** The settle files' one call (see the header). `ctx` says who settled (the log's words). */
export async function afterSettle(
  admin: SupabaseClient,
  row: { id: string; user_id: string; params: unknown },
  outcome: "completed" | "failed",
  ctx: { kind: "wan" | "swap"; source: string },
): Promise<void> {
  const params = row.params && typeof row.params === "object" && !Array.isArray(row.params) ? (row.params as Obj) : null;
  await onGenerationSettled(
    admin,
    { id: row.id, user_id: row.user_id, status: outcome, params, image_urls: null, error: null },
    { source: `${ctx.kind}:${ctx.source}` },
  );
}
