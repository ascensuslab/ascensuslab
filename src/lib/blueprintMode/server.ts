// The Blueprints page on the server (CS4 Blueprint mode; CSW5 — the handoff's README 13). SERVER ONLY. A batch is the
// engine's batch run: a parent (params.source "batch", params.batch = { v, blueprint, settings }) with a child run per
// reel, made through the run route's one path (startRun: keys, quote, caps, then createRun + wake; app/api/workflows/
// _lib/handlers.ts startBatchRoute). Every child stops at the first check (the cut-out); this file reads a batch for the
// page, keeps the ticks on each reel (its params.ok), sends the ticked reels on (continueItems), runs one band again for
// some reels (rerunItems: its steps made anew, the run stopping after them) and takes another keyframe for a reel.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getCharacterForUser } from "@/lib/charactersServer";
import { continueItems, rerunItems } from "@/lib/workflows/cancel";
import { FrameError, grabFrame } from "@/lib/blueprints/frameServer";
import { estimateRun } from "@/lib/workflows/estimate";
import { registry } from "@/lib/workflows/nodes";
import { readChildren, readRun } from "@/lib/workflows/rows";
import type { WorkflowDefinition, WorkflowRunRow } from "@/lib/workflows/types";
import { hasValue, missingFor, missingForPress, missingWords, pictureInputs, type PictureNeed } from "./pictures";
import { bandOf, blueprintOf, checksOf, pressStop, stopOf, type BlueprintSpec } from "./spec";
import { againSteps, runnable, type BatchRead, type BatchSummary, type ReelRead, type RunState, type StepRead, type StepState } from "./view";

export type { BatchSummary };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export class BatchRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

/** the batch's own part of its params */
export type BatchStamp = { v: 1; blueprint: string; settings: Record<string, string> };
export const readBatchStamp = (params: unknown): BatchStamp | null => {
  const b = isObj(params) && params.source === "batch" && isObj(params.batch) ? params.batch : null;
  if (!b || typeof b.blueprint !== "string") return null;
  const settings = isObj(b.settings) ? Object.fromEntries(Object.entries(b.settings).filter(([, v]) => typeof v === "string")) as Record<string, string> : {};
  return { v: 1, blueprint: b.blueprint, settings };
};

/** a blueprint's settings as sent: each one of its options, else its default */
export function settingsOf(spec: BlueprintSpec, given: unknown): Record<string, string> {
  const g = isObj(given) ? given : {};
  return Object.fromEntries(spec.settings.map((s) => [s.key, typeof g[s.key] === "string" && s.options.includes(g[s.key] as string) ? (g[s.key] as string) : s.default]));
}

// ── what a batch shares: her pictures (pictures.ts) ──

/** the shared inputs of a batch of this blueprint for this character (the reels are the items). Her pictures go in as
 *  she has them, a missing one null: a press asks only for the pictures its steps send (ensurePictures). */
export async function batchInputs(admin: SupabaseClient, userId: string, spec: BlueprintSpec, characterId: string, settings: Record<string, string>): Promise<Obj> {
  const c = await getCharacterForUser(admin, userId, characterId);
  if (!c) throw new BatchRefusal("No character with that id.", 404);
  if (spec.workflow !== "reel") throw new BatchRefusal(`The blueprint "${spec.name}" cannot start yet.`);
  return { ...pictureInputs(spec, c), characterId: c.id, resolution: settings.resolution ?? "480p", takes: 1 };
}

/** before a press (`press`: a check's press, every band it runs; `band`: that band again): the pictures its steps send.
 *  One the batch started without is taken from her pictures now (written on the batch and every reel); one she still
 *  has none of refuses the press, in words that say what to add. */
export async function ensurePictures(admin: SupabaseClient, userId: string, run: WorkflowRunRow, spec: BlueprintSpec, scope: { press: string } | { band: string }): Promise<void> {
  const inputs = isObj(run.inputs) ? run.inputs : {};
  const key = "press" in scope ? scope.press : scope.band;
  const missing: PictureNeed[] = "press" in scope ? missingForPress(spec, key, inputs) : missingFor(spec, key, inputs);
  if (!missing.length) return;
  const label = bandOf(spec, key)?.label ?? key;
  const characterId = str(inputs.characterId) ?? str(isObj(run.params) ? run.params.characterId : null);
  const c = characterId ? await getCharacterForUser(admin, userId, characterId) : null;
  if (!c) throw new BatchRefusal(`This batch's character is gone, and ${label} needs her pictures. Nothing was run.`, 409);
  const now = pictureInputs(spec, c);
  const still = missing.filter((m) => !hasValue(now[m.key]));
  if (still.length) throw new BatchRefusal(missingWords(c.name, label, still), 409);
  const patch = Object.fromEntries(missing.map((m) => [m.key, now[m.key]]));
  const at = new Date().toISOString();
  const { error } = await admin.from("workflow_runs").update({ inputs: { ...inputs, ...patch }, updated_at: at }).eq("id", run.id).eq("user_id", userId);
  if (error) throw new Error(`batch pictures: ${error.message}`);
  for (const kid of await readChildren(admin, run.id)) {
    const ki = isObj(kid.inputs) ? kid.inputs : {};
    const { error: e2 } = await admin.from("workflow_runs").update({ inputs: { ...ki, ...patch }, updated_at: at }).eq("id", kid.id).eq("user_id", userId);
    if (e2) throw new Error(`batch pictures: ${e2.message}`);
  }
}

// ── prices ──

/** what each step costs for one reel (≈, the price list) */
export function stepUsdOf(def: WorkflowDefinition, inputs: Obj, reelInput: string): Record<string, number> {
  const est = estimateRun(def, inputs, [{ [reelInput]: "https://storage.example/reel.mp4" }], registry);
  const items = Math.max(1, est.items);
  return Object.fromEntries(est.steps.map((s) => [s.key, Math.round((s.usd / items) * 1e6) / 1e6]));
}

// ── reading a batch ──

const STEP_STATES: readonly StepState[] = ["pending", "ready", "running", "done", "failed", "skipped", "cancelled"];
/** a step's row as the page needs it: its picture or video, its text (an LLM's answer, cut), its error */
export function stepRead(row: Obj): StepRead {
  const o = isObj(row.outputs) ? row.outputs : {};
  const urls = Array.isArray(o.urls) ? o.urls : [];
  const url = str(o.video) ?? str(o.url) ?? str(urls.find((u) => typeof u === "string" && u)) ?? null;
  const text = str(o.text) ?? str(o.description) ?? str(o.motion) ?? str(o.prompt);
  const status = STEP_STATES.includes(row.status as StepState) ? (row.status as StepState) : "pending";
  const at = typeof o.t === "number" && Number.isFinite(o.t) ? o.t : typeof o.at === "number" && Number.isFinite(o.at) ? o.at : null;
  return { status, url, text: text ? text.slice(0, 6000) : null, error: str(row.error), finishedAt: str(row.finished_at), at };
}
/** the checks OK'd on a reel (its params.ok) */
export const okOf = (params: unknown): string[] => (isObj(params) && Array.isArray(params.ok) ? params.ok.filter((k): k is string => typeof k === "string") : []);

export function reelRead(kid: WorkflowRunRow, rows: Obj[], reelInput: string): ReelRead {
  const steps: Record<string, StepRead> = {};
  for (const r of rows) if (r.map_index === null || r.map_index === undefined) steps[String(r.key)] = stepRead(r);
  const p = isObj(kid.params) ? kid.params : {};
  const clip = str(isObj(kid.inputs) ? kid.inputs[reelInput] : null) ?? "";
  return {
    id: kid.id,
    index: kid.item_index ?? 0,
    label: str(p.label) ?? clip.split("/").pop()?.replace(/\.[a-z0-9]+$/i, "") ?? "",
    clip,
    status: kid.status as RunState,
    stopAfter: kid.stop_after,
    error: kid.error,
    ok: okOf(p),
    steps,
  };
}

async function stepRows(admin: SupabaseClient, runIds: string[]): Promise<Obj[]> {
  const out: Obj[] = [];
  for (let i = 0; i < runIds.length; i += 50) {
    const ids = runIds.slice(i, i + 50);
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from("workflow_steps").select("run_id, key, map_index, status, outputs, error, finished_at").in("run_id", ids).is("map_index", null).range(from, from + 999);
      if (error) throw new Error(`batch steps read: ${error.message}`);
      out.push(...((data ?? []) as Obj[]));
      if ((data ?? []).length < 1000) break;
    }
  }
  return out;
}

/** the batch for the page; null = not the user's, or not a batch */
export async function readBatch(admin: SupabaseClient, userId: string, id: string): Promise<BatchRead | null> {
  const run = await readRun(admin, id);
  const stamp = run && run.user_id === userId && run.items ? readBatchStamp(run.params) : null;
  const spec = stamp ? blueprintOf(stamp.blueprint) : null;
  if (!run || !stamp || !spec) return null;
  const kids = await readChildren(admin, run.id);
  const rows = await stepRows(admin, kids.map((k) => k.id));
  const byRun = new Map<string, Obj[]>();
  for (const r of rows) byRun.set(String(r.run_id), [...(byRun.get(String(r.run_id)) ?? []), r]);
  return {
    id: run.id,
    blueprint: spec.id,
    status: run.status as RunState,
    createdAt: run.created_at,
    characterId: str(isObj(run.params) ? run.params.characterId : null),
    settings: stamp.settings,
    stepUsd: stepUsdOf(run.definition, run.inputs ?? {}, spec.reelInput),
    reels: kids.map((k) => reelRead(k, byRun.get(k.id) ?? [], spec.reelInput)),
  };
}

export function summaryOf(spec: BlueprintSpec, run: Pick<WorkflowRunRow, "id" | "created_at" | "status"> & { characterId?: string | null }, kids: Pick<WorkflowRunRow, "status" | "stop_after">[]): BatchSummary {
  const waits = checksOf(spec).map((c) => ({ check: c.key, label: c.label, n: kids.filter((k) => k.status === "paused" && k.stop_after === stopOf(c)).length })).filter((w) => w.n > 0);
  return { id: run.id, createdAt: run.created_at, reels: kids.length, status: run.status, characterId: run.characterId ?? null, waits, running: kids.filter((k) => k.status === "running" || k.status === "queued").length };
}

export async function listBatches(admin: SupabaseClient, userId: string, spec: BlueprintSpec): Promise<BatchSummary[]> {
  const { data, error } = await admin
    .from("workflow_runs")
    .select("id, created_at, status, characterId:params->>characterId")
    .eq("user_id", userId)
    .is("parent_run_id", null)
    .eq("params->>source", "batch")
    .eq("params->batch->>blueprint", spec.id)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throw new Error(`batches read: ${error.message}`);
  const runs = (data ?? []) as (Pick<WorkflowRunRow, "id" | "created_at" | "status"> & { characterId: string | null })[];
  if (!runs.length) return [];
  const { data: kidsData, error: kidsErr } = await admin.from("workflow_runs").select("parent_run_id, status, stop_after").in("parent_run_id", runs.map((r) => r.id)).limit(5000);
  if (kidsErr) throw new Error(`batches read: ${kidsErr.message}`);
  const kids = (kidsData ?? []) as { parent_run_id: string; status: WorkflowRunRow["status"]; stop_after: string | null }[];
  return runs.map((r) => summaryOf(spec, r, kids.filter((k) => k.parent_run_id === r.id)));
}

// ── the checks ──

async function batchOf(admin: SupabaseClient, userId: string, id: string): Promise<{ run: WorkflowRunRow; spec: BlueprintSpec }> {
  const run = await readRun(admin, id);
  const stamp = run && run.user_id === userId && run.items ? readBatchStamp(run.params) : null;
  const spec = stamp ? blueprintOf(stamp.blueprint) : null;
  if (!run || !spec) throw new BatchRefusal("No batch with that id.", 404);
  return { run, spec };
}

/** OK (or not) a check on these reels — each reel's params.ok; only a check whose tile is made can be OK'd */
export async function markOk(admin: SupabaseClient, userId: string, batchId: string, check: string, reelIds: readonly string[], ok: boolean): Promise<{ marked: string[] }> {
  const { run, spec } = await batchOf(admin, userId, batchId);
  const c = checksOf(spec).find((x) => x.key === check);
  if (!c) throw new BatchRefusal(`No check "${check}" in ${spec.name}.`);
  const want = new Set(reelIds);
  const kids = (await readChildren(admin, run.id)).filter((k) => want.has(k.id));
  const rows = await stepRows(admin, kids.map((k) => k.id));
  const marked: string[] = [];
  for (const kid of kids) {
    const made = rows.some((r) => r.run_id === kid.id && r.key === c.out && r.status === "done");
    if (ok && !made) continue;
    const params = isObj(kid.params) ? kid.params : {};
    const had = okOf(params);
    const next = ok ? [...new Set([...had, c.key])] : had.filter((k) => k !== c.key);
    if (next.length === had.length && next.every((k, i) => k === had[i])) {
      marked.push(kid.id);
      continue;
    }
    const { error } = await admin.from("workflow_runs").update({ params: { ...params, ok: next } }).eq("id", kid.id).eq("user_id", userId);
    if (error) throw new Error(`batch OK: ${error.message}`);
    marked.push(kid.id);
  }
  return { marked };
}

/** Run for N: the reels OK'd at the check before `check` (and waiting there) go on to `check`; the rest stay */
export async function runCheck(admin: SupabaseClient, userId: string, batchId: string, check: string, reelIds: readonly string[]): Promise<{ continued: string[]; left: { id: string; why: string }[] }> {
  const { run, spec } = await batchOf(admin, userId, batchId);
  if (!checksOf(spec).some((x) => x.key === check)) throw new BatchRefusal(`No check "${check}" in ${spec.name}.`);
  const read = await readBatch(admin, userId, run.id);
  if (!read) throw new BatchRefusal("No batch with that id.", 404);
  const may = new Set(runnable(spec, read, check));
  const go = reelIds.filter((id) => may.has(id));
  const notOk = reelIds.filter((id) => !may.has(id)).map((id) => ({ id, why: "Not ticked at the check before, out of date there, or not waiting there." }));
  if (!go.length) return { continued: [], left: notOk };
  await ensurePictures(admin, userId, run, spec, { press: check });
  const r = await continueItems(admin, userId, run.id, go, pressStop(spec, check));
  if (!r.ok) throw new BatchRefusal(r.error, r.status);
  return { continued: r.continued, left: [...notOk, ...r.left] };
}

// ── a band again, and another keyframe (the magnifying glass) ──

/** "{verb} again" on a band for these reels: each paused reel's band made anew (its again steps, or its redo steps
 *  when it is out of date), the run stopping right after it; the ticks at and after the first step made anew are taken
 *  off (the new pictures need a new look). A reel running, failed or finished is left alone and named. */
export async function runAgain(admin: SupabaseClient, userId: string, batchId: string, bandKey: string, reelIds: readonly string[]): Promise<{ continued: string[]; left: { id: string; why: string }[] }> {
  const { run, spec } = await batchOf(admin, userId, batchId);
  const band = bandOf(spec, bandKey);
  if (!band || !band.again.length) throw new BatchRefusal(`${band?.label ?? bandKey} cannot run again here.`);
  const read = await readBatch(admin, userId, run.id);
  if (!read) throw new BatchRefusal("No batch with that id.", 404);
  const want = new Set(reelIds);
  const left: { id: string; why: string }[] = [];
  const plans: { id: string; steps: string[]; stopAfter: string; ok: string[] }[] = [];
  const order = spec.groups.flatMap((g) => [...g.steps]);
  for (const r of read.reels) {
    if (!want.has(r.id)) continue;
    want.delete(r.id);
    if (r.status !== "paused") {
      left.push({ id: r.id, why: `It is ${r.status}, not waiting.` });
      continue;
    }
    const steps = [...againSteps(spec, r, band)];
    const from = Math.min(...steps.map((k) => order.indexOf(k)));
    const ok = r.ok.filter((k) => {
      const b = bandOf(spec, k);
      return !!b && order.indexOf(stopOf(b)) < from;
    });
    plans.push({ id: r.id, steps, stopAfter: stopOf(band), ok });
  }
  for (const id of want) left.push({ id, why: "Not in this batch." });
  if (!plans.length) return { continued: [], left };
  await ensurePictures(admin, userId, run, spec, { band: band.key });
  const r = await rerunItems(admin, userId, run.id, plans);
  if (!r.ok) throw new BatchRefusal(r.error, r.status);
  return { continued: r.continued, left: [...left, ...r.left] };
}

/** Take this frame for Reel n: the reel's frame at `at` seconds (ffmpeg, free) becomes its keyframe; the bands after it
 *  are then out of date (their headers offer to run them again). Only a reel waiting at a stop. */
export async function takeFrame(admin: SupabaseClient, user: { id: string; ownerIds: readonly string[] }, batchId: string, reelId: string, at: number): Promise<{ url: string }> {
  const { run, spec } = await batchOf(admin, user.id, batchId);
  const band = spec.groups.find((g) => g.type === "band" && g.tool === "keyframe");
  if (!band || band.type !== "band") throw new BatchRefusal(`${spec.name} has no keyframe to take.`);
  const kid = (await readChildren(admin, run.id)).find((k) => k.id === reelId);
  if (!kid) throw new BatchRefusal("No reel with that id in this batch.", 404);
  if (kid.status !== "paused") throw new BatchRefusal(`This reel is ${kid.status}; a keyframe is taken while it waits.`, 409);
  const clip = str(isObj(kid.inputs) ? kid.inputs[spec.reelInput] : null);
  if (!clip) throw new BatchRefusal("This reel has no video to take a frame from.", 409);
  let url: string;
  try {
    url = (await grabFrame({ userId: user.id, ownerIds: user.ownerIds, url: clip, at })).url;
  } catch (e) {
    if (e instanceof FrameError) throw new BatchRefusal(e.message, e.status);
    throw e;
  }
  const t = new Date().toISOString();
  const { data, error } = await admin
    .from("workflow_steps")
    .update({ outputs: { url, at, by: "hand" }, finished_at: t, updated_at: t })
    .eq("run_id", kid.id)
    .eq("key", band.out)
    .is("map_index", null)
    .eq("status", "done")
    .select("id");
  if (error) throw new Error(`keyframe: ${error.message}`);
  if (!(data ?? []).length) throw new BatchRefusal("This reel has no keyframe yet.", 409);
  return { url };
}
