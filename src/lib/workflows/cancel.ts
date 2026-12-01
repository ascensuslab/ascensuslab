// Workflows — cancel, continue, and the end of an old-engine run. SERVER ONLY.
//   cancelRun        the run → cancelled with WORKFLOW_WORDS.cancelled(sent); what never started (pending / ready steps,
//                    an instant step mid-call, a map step's unstarted items) → cancelled; a paid step whose row is in
//                    flight is LEFT to settle — the user's key already pays for it, its output lands in History and on
//                    the step (`sent` = how many such steps; a carousel = one job, as the MCP guard counts it). A batch
//                    parent cancels every child that has not finished (its `sent` = theirs). A child cancelled alone
//                    pokes its parent (the batch's task derives). Conditional on the status read (a run that finished
//                    meanwhile is not touched).
//   continueRun      a run paused by `stop_after` ("see the prompts first") → running, stop_after cleared, its task
//                    woken; a paused batch continues every paused item. A paused run of the old engine is refused.
//   continueItems    some items of a batch, each paused by `stop_after` → running with a NEW stop_after (null = to the
//                    end), their tasks woken, the batch running again (Blueprint mode's Run: the reels you OK'd go on
//                    to the next check, the rest stay). An item that is not paused is left alone and named.
//   rerunItems       some paused items of a batch made again from some of their steps (CSW5, the Blueprints page's
//                    "Swap again" / "Cut out again"): those steps back to pending, the item running with a new stop.
//   endOldEngineRun  a run made before every run had a recipe (no params.recipe): nothing runs it any more — it is
//                    cancelled with WORKFLOW_WORDS.oldEngine, and its steps that never sent anything with it (the
//                    minute tick and the run's task call it).

import type { SupabaseClient } from "@supabase/supabase-js";
import { isTerminalRun, WORKFLOW_WORDS, type RunStatus, type WorkflowRunRow } from "./types";
import { batchStatus, batchTotals, costOf, linkedIds, pokeRun, readChildren, readRun, readSteps, stepCounts } from "./rows";
import { runMachine, wakeRun } from "./worker";

export type CancelResult = { ok: true; sent: number } | { ok: false; status: number; error: string };
export type ContinueResult = { ok: true; status: RunStatus } | { ok: false; status: number; error: string };
export type ContinueItemsResult = { ok: true; continued: string[]; left: { id: string; why: string }[] } | { ok: false; status: number; error: string };

const NO_RUN = "No run with that id.";
const iso = (ms: number) => new Date(ms).toISOString();

export async function cancelRun(
  admin: SupabaseClient,
  userId: string,
  runId: string,
  opts: { now?: () => number; fromParent?: boolean } = {},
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
  // a cancelled copy from Trending drops back to plain (its trending_copies row → failed; copies.ts)
  if (typeof (run.params as { note?: unknown } | null)?.note === "string") {
    await (await import("@/lib/trending/copies")).settleTrendingCopy(admin, run, "cancelled");
  }
  // a child cancelled on its own: its batch's task derives the batch's status and admits the next item
  if (run.parent_run_id && !opts.fromParent) await pokeRun(admin, run.parent_run_id, now());
  return { ok: true, sent };
}

/** A run of the old engine: no params.recipe, and — a batch — no item that has one. */
export async function isOldEngineRun(admin: SupabaseClient, run: WorkflowRunRow): Promise<boolean> {
  if (typeof run.params.recipe === "string" && run.params.recipe) return false;
  if (!run.items) return true;
  return !(await readChildren(admin, run.id)).some((k) => typeof k.params.recipe === "string" && k.params.recipe);
}

/** The end of a run of the old engine (the header). Returns whether this call ended it. */
export async function endOldEngineRun(admin: SupabaseClient, run: WorkflowRunRow, nowMs = Date.now()): Promise<boolean> {
  if (run.items) {
    for (const kid of await readChildren(admin, run.id)) if (!isTerminalRun(kid.status)) await endOldEngineRun(admin, kid, nowMs);
  }
  const at = iso(nowMs);
  await admin
    .from("workflow_steps")
    .update({ status: "cancelled", finished_at: at, claimed_until: null, updated_at: at })
    .eq("run_id", run.id)
    .in("status", ["pending", "ready", "running"])
    .is("generation_id", null)
    .is("generation_ids", null);
  const counts = run.items ? batchTotals(run, await readChildren(admin, run.id)).counts : stepCounts(await readSteps(admin, run.id));
  const { data, error } = await admin
    .from("workflow_runs")
    .update({ status: "cancelled", error: WORKFLOW_WORDS.oldEngine, counts, next_wake_at: null, finished_at: at, updated_at: at })
    .eq("id", run.id)
    .in("status", ["queued", "running", "paused"])
    .select("id");
  if (error) throw new Error(`workflow old-engine end: ${error.message}`);
  return (data ?? []).length > 0;
}

export async function continueRun(
  admin: SupabaseClient,
  userId: string,
  runId: string,
  opts: { now?: () => number } = {},
): Promise<ContinueResult> {
  const now = opts.now ?? (() => Date.now());
  const run = await readRun(admin, runId);
  if (!run || run.user_id !== userId) return { ok: false, status: 404, error: NO_RUN };
  if (run.status !== "paused") return { ok: false, status: 409, error: `This run is ${run.status}, not paused — there is nothing to continue.` };
  if (await isOldEngineRun(admin, run)) return { ok: false, status: 409, error: WORKFLOW_WORDS.oldEngine };
  const at = iso(now());
  const go = { status: "running", stop_after: null, error: null, next_wake_at: at, updated_at: at };
  const continued: WorkflowRunRow[] = [];
  if (run.items) {
    // every item goes on past its stop: the paused ones now, the queued ones when they are admitted
    for (const kid of await readChildren(admin, run.id)) {
      if (kid.status === "paused") {
        const { data } = await admin.from("workflow_runs").update(go).eq("id", kid.id).eq("status", "paused").select("id");
        if ((data ?? []).length) continued.push(kid);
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
  for (const kid of continued) await wakeRun(kid.id, kid.user_id, null, runMachine(kid.params));
  await wakeRun(run.id, run.user_id, null, runMachine(run.params));
  // a batch whose items all ran on: its status comes from them
  const status = run.items ? batchStatus(await readChildren(admin, run.id)).status : "running";
  return { ok: true, status };
}

export async function continueItems(
  admin: SupabaseClient,
  userId: string,
  parentId: string,
  itemIds: readonly string[],
  stopAfter: string | null,
  opts: { now?: () => number } = {},
): Promise<ContinueItemsResult> {
  const now = opts.now ?? (() => Date.now());
  const run = await readRun(admin, parentId);
  if (!run || run.user_id !== userId || !run.items) return { ok: false, status: 404, error: "No batch with that id." };
  if (isTerminalRun(run.status)) return { ok: false, status: 409, error: `This batch is ${run.status} — nothing more runs in it.` };
  if (await isOldEngineRun(admin, run)) return { ok: false, status: 409, error: WORKFLOW_WORDS.oldEngine };
  if (stopAfter !== null && !run.definition.steps.some((s) => s.key === stopAfter)) {
    return { ok: false, status: 400, error: `No step "${stopAfter}" in this batch's workflow.` };
  }
  const at = iso(now());
  const want = new Set(itemIds);
  const continued: WorkflowRunRow[] = [];
  const left: { id: string; why: string }[] = [];
  for (const kid of await readChildren(admin, run.id)) {
    if (!want.has(kid.id)) continue;
    want.delete(kid.id);
    if (kid.status !== "paused") {
      left.push({ id: kid.id, why: `It is ${kid.status}, not waiting at a check.` });
      continue;
    }
    const { data, error } = await admin
      .from("workflow_runs")
      .update({ status: "running", stop_after: stopAfter, error: null, next_wake_at: at, updated_at: at })
      .eq("id", kid.id)
      .eq("status", "paused")
      .select("id");
    if (error) throw new Error(`workflow continue item: ${error.message}`);
    if ((data ?? []).length) continued.push(kid);
    else left.push({ id: kid.id, why: "It changed meanwhile." });
  }
  for (const id of want) left.push({ id, why: "Not in this batch." });
  if (!continued.length) return { ok: true, continued: [], left };
  // the batch runs again (a paused parent never advances: its items' advances would not derive it)
  await admin.from("workflow_runs").update({ status: "running", error: null, next_wake_at: at, updated_at: at }).eq("id", run.id).eq("status", "paused");
  for (const kid of continued) await wakeRun(kid.id, kid.user_id, null, runMachine(kid.params));
  await wakeRun(run.id, run.user_id, null, runMachine(run.params));
  return { ok: true, continued: continued.map((k) => k.id), left };
}

/** some items of a batch, each paused, made again from some of their steps (CSW5 — the Blueprints page's "Swap again",
 *  "Cut out again"): each plan's steps go back to pending (their map children removed; the generations they made stay
 *  where they are), its params.ok becomes `ok`, and the item runs again with `stopAfter` — the recipe answers every step
 *  still done from its row and makes the pending ones anew. An item that is not paused is left alone and named. */
export async function rerunItems(
  admin: SupabaseClient,
  userId: string,
  parentId: string,
  plans: readonly { id: string; steps: readonly string[]; stopAfter: string | null; ok: readonly string[] }[],
  opts: { now?: () => number } = {},
): Promise<ContinueItemsResult> {
  const now = opts.now ?? (() => Date.now());
  const run = await readRun(admin, parentId);
  if (!run || run.user_id !== userId || !run.items) return { ok: false, status: 404, error: "No batch with that id." };
  if (isTerminalRun(run.status)) return { ok: false, status: 409, error: `This batch is ${run.status} — nothing more runs in it.` };
  if (await isOldEngineRun(admin, run)) return { ok: false, status: 409, error: WORKFLOW_WORDS.oldEngine };
  const keys = new Set(run.definition.steps.map((s) => s.key));
  const bad = plans.flatMap((p) => [...p.steps, ...(p.stopAfter ? [p.stopAfter] : [])]).find((k) => !keys.has(k));
  if (bad) return { ok: false, status: 400, error: `No step "${bad}" in this batch's workflow.` };
  const at = iso(now());
  const byId = new Map(plans.map((p) => [p.id, p]));
  const continued: WorkflowRunRow[] = [];
  const left: { id: string; why: string }[] = [];
  for (const kid of await readChildren(admin, run.id)) {
    const plan = byId.get(kid.id);
    if (!plan) continue;
    byId.delete(kid.id);
    if (kid.status !== "paused") {
      left.push({ id: kid.id, why: `It is ${kid.status}, not waiting.` });
      continue;
    }
    // the item first (paused → running, conditional), so two presses never reset it twice
    const params = kid.params && typeof kid.params === "object" ? (kid.params as Record<string, unknown>) : {};
    const { data, error } = await admin
      .from("workflow_runs")
      .update({ status: "running", stop_after: plan.stopAfter, error: null, next_wake_at: at, updated_at: at, params: { ...params, ok: [...plan.ok] } })
      .eq("id", kid.id)
      .eq("status", "paused")
      .select("id");
    if (error) throw new Error(`workflow rerun item: ${error.message}`);
    if (!(data ?? []).length) {
      left.push({ id: kid.id, why: "It changed meanwhile." });
      continue;
    }
    const steps = [...plan.steps];
    const { error: delErr } = await admin.from("workflow_steps").delete().eq("run_id", kid.id).in("key", steps).not("map_index", "is", null);
    if (delErr) throw new Error(`workflow rerun item: ${delErr.message}`);
    const { error: upErr } = await admin
      .from("workflow_steps")
      .update({ status: "pending", inputs: null, outputs: null, error: null, generation_id: null, generation_ids: null, claimed_until: null, claimed_by: null, started_at: null, finished_at: null, updated_at: at })
      .eq("run_id", kid.id)
      .in("key", steps)
      .is("map_index", null);
    if (upErr) throw new Error(`workflow rerun item: ${upErr.message}`);
    continued.push(kid);
  }
  for (const id of byId.keys()) left.push({ id, why: "Not in this batch." });
  if (!continued.length) return { ok: true, continued: [], left };
  await admin.from("workflow_runs").update({ status: "running", error: null, next_wake_at: at, updated_at: at }).eq("id", run.id).eq("status", "paused");
  for (const kid of continued) await wakeRun(kid.id, kid.user_id, null, runMachine(kid.params));
  await wakeRun(run.id, run.user_id, null, runMachine(run.params));
  return { ok: true, continued: continued.map((k) => k.id), left };
}
