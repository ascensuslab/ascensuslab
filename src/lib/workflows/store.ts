// Workflows — the data access. SERVER ONLY (the service-role client: the tables are select-own for the browser,
// written by the service only). Plain supabase-js, no RPC, no raw SQL; narrow selects; every write sets `updated_at`
// (the tables have no trigger). A database problem throws WorkflowStoreError (`status` 500; a missing table → the
// migration's name); a caller's mistake throws it with 400 / 404 / 409 and words the MCP and the routes pass on as they
// are. The provider is never named here.
//
//   createRun        the run row — or a batch PARENT (`items`) + one CHILD per item in ONE insert (atomic: the
//                    children's parent_run_id points into the same statement): child ids = childRunId(parent, i),
//                    child inputs = { ...inputs, ...items[i] }, status queued, the parent (or the single run)
//                    `next_wake_at = now()` — the children's stay null (the parent admits them `concurrency` at a
//                    time); `cost.estimatedUsd` = the estimate (a child: its share); the run's character rides in
//                    `params.characterId` (no column; NodeCtx reads it through runCharacterId); `params.recipe` = the
//                    recipe that runs it (src/lib/recipes recipeForNewRun — the children inherit it), and a workflow no
//                    recipe runs is refused (WORKFLOW_WORDS.noRecipe); step rows are NOT made here — the recipe makes
//                    each as it reaches it. `itemMeta[i]` = the item's label + the input keys it gave → the child's
//                    params.label / params.itemKeys
//   getRun / getSteps / listRuns (summaries: no definition, `name` read from it) / listChildren / runView (pure)
//   readChildLinks / readJobBriefs: a batch's item → its jobs (the rows its steps linked) → each job's status,
//                    first output, error and references — get_run's children map
//   getWorkflow / resolveWorkflowRef (`builtin:<slug>` → the built-in, id null, slug "builtin:<slug>" — what a run's
//                    workflow_slug and a preset's workflow_slug hold) / loadWorkflowResolver (every sub-workflow a
//                    definition uses, loaded, as the SYNC resolver validateDefinition takes)
//   savePreset / getPreset / listPresets / deletePreset

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { posterUrlOf } from "@/lib/poster";
import { trashDelete } from "@/lib/trash/store";
import { recipeForNewRun } from "@/lib/recipes";
import { recordRunUses } from "@/lib/wardrobeUses";
import { childRunId } from "./ids";
import { workflowRefsOf, type WorkflowResolver } from "./expand";
import {
  BUILTIN_PREFIX, SLUG_RE, WORKFLOW_LIMITS, WORKFLOW_WORDS, builtinSlugOf, isBuiltinRef,
  type ChildRunView, type RunCost, type RunCounts, type RunEstimate, type RunParamsMeta, type RunStatus, type RunView,
  type StepStatus, type StepView, type WorkflowDefinition, type WorkflowPresetRow, type WorkflowRow, type WorkflowRunRow,
  type WorkflowStepRow,
} from "./types";

// ── errors ─────────────────────────────────────────────────────────────────────────────────────────────────────
export const WORKFLOWS_MIGRATION = "run supabase/phase-ao-workflows.sql";
export class WorkflowStoreError extends Error {
  readonly status: number;
  readonly code: string | null;
  constructor(message: string, status = 500, code: string | null = null) {
    super(message);
    this.name = "WorkflowStoreError";
    this.status = status;
    this.code = code;
  }
}
export const isWorkflowStoreError = (e: unknown): e is WorkflowStoreError => e instanceof WorkflowStoreError;
/** relation / column missing (Postgres / PostgREST) — the migration is not applied */
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
type DbError = { code?: string | null; message?: string | null } | null | undefined;
function dbError(what: string, error: DbError): WorkflowStoreError {
  if (error && MISSING.has(error.code ?? "")) return new WorkflowStoreError(WORKFLOWS_MIGRATION, 500, error.code ?? null);
  return new WorkflowStoreError(`${what}: ${error?.message ?? "no answer"}`, 500, error?.code ?? null);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const iso = (now?: () => number) => new Date(now ? now() : Date.now()).toISOString();

// ── the columns (narrow selects) ─────────────────────────────────────────────────────────────────────────────
export const RUN_COLUMNS =
  "id, user_id, workflow_id, workflow_slug, workflow_version, definition, preset_id, parent_run_id, item_index, inputs, items, " +
  "concurrency, status, outputs, error, cost, counts, params, stop_after, lease_until, lease_token, lease_by, next_wake_at, " +
  "created_at, started_at, finished_at, updated_at";
export const STEP_COLUMNS =
  "id, run_id, user_id, key, kind, map_index, status, attempt, inputs, outputs, generation_id, generation_ids, usd, via_token, " +
  "error, claimed_until, claimed_by, started_at, finished_at, created_at, updated_at";
const WORKFLOW_COLUMNS = "id, user_id, slug, name, version, definition, created_by, created_at, updated_at, archived_at";
const PRESET_COLUMNS = "id, user_id, workflow_id, workflow_slug, name, values, character_id, created_at, updated_at";
/** a list row: everything but the heavy jsonb (definition / inputs / items / outputs); the name read out of the definition */
const SUMMARY_COLUMNS =
  "id, workflow_id, workflow_slug, workflow_version, name:definition->>name, preset_id, parent_run_id, item_index, concurrency, " +
  "status, error, cost, counts, params, stop_after, next_wake_at, created_at, started_at, finished_at, updated_at";
const CHILD_COLUMNS = "id, item_index, status, error, cost, counts, outputs, inputs, params, next_wake_at, lease_until, started_at, finished_at, updated_at";

export type WorkflowRunSummary = Pick<
  WorkflowRunRow,
  | "id" | "workflow_id" | "workflow_slug" | "workflow_version" | "preset_id" | "parent_run_id" | "item_index" | "concurrency"
  | "status" | "error" | "cost" | "counts" | "params" | "stop_after" | "next_wake_at" | "created_at" | "started_at"
  | "finished_at" | "updated_at"
> & {
  /** the definition's name (read out of the snapshot by the select) */
  name: string;
  /** a batch parent: how many items (its counts.items); null for a single run / a child */
  itemCount: number | null;
};
export type ChildRunRow = Pick<
  WorkflowRunRow,
  "id" | "item_index" | "status" | "error" | "cost" | "counts" | "outputs" | "next_wake_at" | "lease_until" | "started_at" | "finished_at" | "updated_at"
> &
  /** the item's values and its label (params.label / params.itemKeys) — absent on an older row */
  Partial<Pick<WorkflowRunRow, "inputs" | "params">>;
/** `workflow_runs.params` as stored: RunParamsMeta + the run's character (proposed for types.ts — EB NOTES) */
export type StoredRunParams = RunParamsMeta & { characterId?: string | null };
export const runCharacterId = (run: { params: unknown }): string | null => {
  const p = run.params;
  return isObj(p) && typeof p.characterId === "string" ? p.characterId : null;
};

const ZERO_COST: RunCost = { estimatedUsd: 0, llmUsd: 0, paidUsd: 0 };

// ── runs ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type CreateRunInput = {
  /** the caller's id (a UUID), else a random one */
  id?: string | null;
  userId: string;
  /** resolveWorkflowRef's answer, the definition VALIDATED (sub-workflows expanded) — the run's snapshot */
  workflow: { id: string | null; slug: string | null; name: string; version: number; definition: WorkflowDefinition };
  inputs: Record<string, unknown>;
  /** a batch: one child run per item (its values over `inputs`); empty / absent = one run */
  items?: Record<string, unknown>[] | null;
  concurrency?: number | null;
  presetId?: string | null;
  characterId?: string | null;
  params: RunParamsMeta;
  /** a step key: the run pauses once it is done (a batch: every child) */
  stopAfter?: string | null;
  /** per item, its label (≤ 120 characters) and the input keys the caller gave for it → the child's params */
  itemMeta?: ({ label?: string | null; keys?: string[] } | null | undefined)[] | null;
  /** RD2a: per item, its OWN params over the batch's (a server caller's — the Library's Clean outfits: the child's Studio
   *  stamp, character and autoClean) */
  itemParams?: (Record<string, unknown> | null | undefined)[] | null;
  estimate: RunEstimate;
  /** TM1 (phase-by): the person who started it → workflow_runs.started_by on the run and its children (absent / null =
   *  not written — before phase-by the column is not there; team.ts actorOf) */
  startedBy?: string | null;
  /** the clock (the golden's) */
  now?: () => number;
};

const stepCounts = (n: number): RunCounts => ({ steps: n, done: 0, running: 0, failed: 0, skipped: 0, pending: n });

export async function createRun(admin: SupabaseClient, input: CreateRunInput): Promise<WorkflowRunRow> {
  const def = input.workflow.definition;
  const items = input.items && input.items.length ? input.items : null;
  if (items && items.length > WORKFLOW_LIMITS.maxItems) throw new WorkflowStoreError(WORKFLOW_WORDS.tooManyItems, 400);
  if (items && items.some((x) => !isObj(x))) throw new WorkflowStoreError("every item is an object of input values: { <input key>: value, … }", 400);
  if (!isObj(input.inputs)) throw new WorkflowStoreError("inputs is an object: { <input key>: value, … }", 400);
  if (input.stopAfter && !def.steps.some((s) => s.key === input.stopAfter))
    throw new WorkflowStoreError(`stop_after: no step "${input.stopAfter}" — the steps: ${def.steps.map((s) => s.key).join(", ")}`, 400);
  if (input.id != null && !isUuid(input.id)) throw new WorkflowStoreError("a run id is a UUID", 400);
  if (input.characterId != null && !isUuid(input.characterId)) throw new WorkflowStoreError("character_id is a UUID", 400);
  if (input.presetId != null && !isUuid(input.presetId)) throw new WorkflowStoreError("preset_id is a UUID", 400);
  // lower case: Postgres answers uuids lower-cased, and childRunId must hash the text the task reads back
  const id = (input.id ?? randomUUID()).toLowerCase();
  const concurrency = Math.min(WORKFLOW_LIMITS.maxConcurrency, Math.max(1, Math.round(input.concurrency ?? WORKFLOW_LIMITS.defaultConcurrency)));
  const now = iso(input.now);
  // the recipe that runs it (src/lib/recipes); in a batch each item is the recipe's run and the parent admits them
  // (src/lib/recipes/batch.ts)
  const recipe = recipeForNewRun(input.workflow);
  if (!recipe) throw new WorkflowStoreError(WORKFLOW_WORDS.noRecipe, 400);
  // RL1 / OM1: the machine its recipe asks for — fixed, or chosen from the run's inputs (a batch's item: from its own)
  const machineFor = (inputs: Obj): string | undefined => (typeof recipe.machine === "function" ? recipe.machine(inputs) : recipe.machine);
  const machine = machineFor(input.inputs);
  const params: StoredRunParams = {
    ...input.params,
    ...(input.characterId ? { characterId: input.characterId } : {}),
    recipe: recipe.slug,
    ...(machine ? { machine } : {}),
  };
  const estimatedUsd = Number.isFinite(input.estimate.usd) ? round6(Math.max(0, input.estimate.usd)) : 0;
  const base = {
    user_id: input.userId,
    workflow_id: input.workflow.id,
    workflow_slug: input.workflow.slug,
    workflow_version: input.workflow.version,
    definition: def,
    preset_id: input.presetId ?? null,
    concurrency,
    status: "queued" as RunStatus,
    outputs: null,
    error: null,
    params,
    stop_after: input.stopAfter ?? null,
    lease_until: null,
    lease_token: null,
    lease_by: null,
    created_at: now,
    started_at: null,
    finished_at: null,
    updated_at: now,
  };
  const parent: WorkflowRunRow = {
    ...base,
    id,
    parent_run_id: null,
    item_index: null,
    inputs: input.inputs,
    items,
    cost: { ...ZERO_COST, estimatedUsd },
    counts: items
      ? { ...stepCounts(0), items: items.length, itemsDone: 0, itemsRunning: 0, itemsFailed: 0, itemsQueued: items.length }
      : stepCounts(def.steps.length),
    next_wake_at: now,
  };
  const children: WorkflowRunRow[] = (items ?? []).map((x, i) => ({
    ...base,
    params: itemMachine({ ...childParams(params, input.itemMeta?.[i]), ...(input.itemParams?.[i] ?? {}) } as StoredRunParams, typeof recipe.machine === "function" ? machineFor({ ...input.inputs, ...x }) : null),
    id: childRunId(id, i),
    parent_run_id: id,
    item_index: i,
    inputs: { ...input.inputs, ...x },
    items: null,
    cost: { ...ZERO_COST, estimatedUsd: round6(estimatedUsd / items!.length) },
    counts: stepCounts(def.steps.length),
    next_wake_at: null,
  }));
  const by = input.startedBy && isUuid(input.startedBy) ? input.startedBy.toLowerCase() : null;
  const rows = by ? [parent, ...children].map((r) => ({ ...r, started_by: by })) : [parent, ...children];
  const { data, error } = await admin.from("workflow_runs").insert(rows).select("id");
  if (error?.code === "23505") throw new WorkflowStoreError("that run exists already", 409, "23505");
  if (error) throw dbError("workflow_runs insert", error);
  if (!Array.isArray(data) || data.length !== 1 + children.length) throw new WorkflowStoreError("workflow_runs insert: not every row came back", 500);
  // the Library pictures the run's inputs use (the parent and every child) → wardrobe_uses, for the picture's "Used in". Awaited (the detail opened right after shows it); never throws — the run stands as made
  await recordRunUses(admin, rows);
  return parent;
}

/** OM1: a batch item's params with the machine its own inputs ask for (`null` = the recipe's is fixed: kept as the
 *  batch's; undefined = the task's default, so the batch's is dropped) */
function itemMachine(params: StoredRunParams, machine: string | undefined | null): StoredRunParams {
  if (machine === null) return params;
  const own: StoredRunParams = { ...params };
  delete own.machine;
  return machine ? { ...own, machine } : own;
}

/** a child's params — the batch's, + the item's label (one line, ≤ 120 characters) and the keys it gave */
function childParams(params: StoredRunParams, meta: { label?: string | null; keys?: string[] } | null | undefined): StoredRunParams {
  if (!meta) return params;
  const label = typeof meta.label === "string" ? meta.label.replace(/\s+/g, " ").trim().slice(0, ITEM_LABEL_MAX) : "";
  const keys = Array.isArray(meta.keys) ? meta.keys.filter((k) => typeof k === "string").slice(0, WORKFLOW_LIMITS.maxInputs) : null;
  return { ...params, ...(label ? { label } : {}), ...(keys ? { itemKeys: keys } : {}) };
}
/** an item's label at most this long (a post id, a file name, "clip 3 · beach") */
export const ITEM_LABEL_MAX = 120;

/** one run; `userId` null = any owner (the task's and the net's service reads) */
export async function getRun(admin: SupabaseClient, userId: string | null, id: string): Promise<WorkflowRunRow | null> {
  if (!isUuid(id)) return null;
  let q = admin.from("workflow_runs").select(RUN_COLUMNS).eq("id", id);
  if (userId !== null) q = q.eq("user_id", userId);
  const { data, error } = await q.maybeSingle();
  if (error) throw dbError("workflow_runs read", error);
  return (data as unknown as WorkflowRunRow | null) ?? null;
}

export type ListRunsOptions = { limit?: number; status?: RunStatus | RunStatus[]; parentsOnly?: boolean };
/** the user's runs, newest first (summaries; parentsOnly = no batch children) */
export async function listRuns(admin: SupabaseClient, userId: string, opts: ListRunsOptions = {}): Promise<WorkflowRunSummary[]> {
  let q = admin.from("workflow_runs").select(SUMMARY_COLUMNS).eq("user_id", userId);
  if (opts.parentsOnly) q = q.is("parent_run_id", null);
  if (opts.status !== undefined) q = Array.isArray(opts.status) ? q.in("status", opts.status) : q.eq("status", opts.status);
  const limit = Math.min(100, Math.max(1, Math.round(opts.limit ?? 20)));
  const { data, error } = await q.order("created_at", { ascending: false }).limit(limit);
  if (error) throw dbError("workflow_runs list", error);
  return ((data ?? []) as unknown as WorkflowRunSummary[]).map((r) => ({
    ...r,
    name: typeof r.name === "string" ? r.name : "",
    itemCount: isObj(r.counts) && typeof r.counts.items === "number" ? r.counts.items : null,
  }));
}

/** a run's step rows (every map child included), in the order they were made */
export async function getSteps(admin: SupabaseClient, runId: string): Promise<WorkflowStepRow[]> {
  if (!isUuid(runId)) return [];
  const { data, error } = await admin.from("workflow_steps").select(STEP_COLUMNS).eq("run_id", runId).order("created_at", { ascending: true });
  if (error) throw dbError("workflow_steps read", error);
  return ((data ?? []) as unknown as WorkflowStepRow[]).map((r) => ({ ...r, usd: Number(r.usd) || 0 }));
}

/** Batch-read multiple runs owned by `userId` in ONE query (replaces 40× N+1 GET /api/workflows/runs/[id] bursts). */
export async function getRunsByIds(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<WorkflowRunRow[]> {
  const valid = [...new Set(ids.map((s) => s.toLowerCase()).filter(isUuid))].slice(0, 60);
  if (!valid.length) return [];
  const { data, error } = await admin.from("workflow_runs").select(RUN_COLUMNS).eq("user_id", userId).in("id", valid);
  if (error) throw dbError("workflow_runs batch read", error);
  return (data ?? []) as unknown as WorkflowRunRow[];
}

/** Batch-read all step rows for multiple runs in ONE query, grouped by run_id in creation order. */
export async function getStepsByRunIds(admin: SupabaseClient, runIds: readonly string[]): Promise<Map<string, WorkflowStepRow[]>> {
  const valid = [...new Set(runIds.map((s) => s.toLowerCase()).filter(isUuid))].slice(0, 60);
  const byRun = new Map<string, WorkflowStepRow[]>();
  if (!valid.length) return byRun;
  const { data, error } = await admin.from("workflow_steps").select(STEP_COLUMNS).in("run_id", valid).order("created_at", { ascending: true });
  if (error) throw dbError("workflow_steps batch read", error);
  for (const raw of (data ?? []) as unknown as WorkflowStepRow[]) {
    const row: WorkflowStepRow = { ...raw, usd: Number(raw.usd) || 0 };
    const list = byRun.get(row.run_id);
    if (list) list.push(row);
    else byRun.set(row.run_id, [row]);
  }
  return byRun;
}

/** a batch parent's children, in item order */
export async function listChildren(admin: SupabaseClient, parentId: string): Promise<ChildRunRow[]> {
  if (!isUuid(parentId)) return [];
  const { data, error } = await admin.from("workflow_runs").select(CHILD_COLUMNS).eq("parent_run_id", parentId).order("item_index", { ascending: true });
  if (error) throw dbError("workflow_runs children", error);
  return (data ?? []) as unknown as ChildRunRow[];
}

// ── a batch's items → their jobs (get_run's children map) ─────────────────────────────────────────────────────
/** an item's own values: the keys it gave (params.itemKeys), else — an older child — the values that differ
 *  from the batch's shared inputs */
function itemInputs(inputs: Obj, params: unknown, shared: Obj): Obj {
  const keys = isObj(params) && Array.isArray(params.itemKeys) ? (params.itemKeys as unknown[]).filter((k): k is string => typeof k === "string") : null;
  const out: Obj = {};
  for (const [k, v] of Object.entries(inputs)) {
    if (keys ? keys.includes(k) : JSON.stringify(v) !== JSON.stringify(shared[k])) out[k] = v;
  }
  return out;
}

/** every job each child run's steps linked (generation_id / generation_ids), in the order of its steps' rows */
export async function readChildLinks(admin: SupabaseClient, childIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const ids = childIds.filter(isUuid);
  // only the steps that linked a job (PostgREST answers at most 1000 rows: a batch's every step would not fit)
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await admin
      .from("workflow_steps")
      .select("run_id, generation_id, generation_ids, created_at, map_index")
      .in("run_id", ids.slice(i, i + 50))
      .or("generation_id.not.is.null,generation_ids.not.is.null")
      .order("created_at", { ascending: true })
      .limit(1000);
    if (error) throw dbError("workflow_steps read", error);
    for (const r of (data ?? []) as { run_id: string; generation_id: string | null; generation_ids: string[] | null }[]) {
      const list = out.get(r.run_id) ?? [];
      for (const g of [...(r.generation_id ? [r.generation_id] : []), ...(Array.isArray(r.generation_ids) ? r.generation_ids : [])]) {
        if (!list.includes(g)) list.push(g);
      }
      out.set(r.run_id, list);
    }
  }
  return out;
}

/** what get_run shows of one job: its status, its first output (on our storage) + a video's still, its error, the
 *  character pictures it was sent with */
export type JobBrief = { id: string; status: string; url: string | null; posterUrl: string | null; error: string | null; references: Obj | null };
/** the user's jobs by id → JobBrief (a job that is gone is left out) */
export async function readJobBriefs(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Map<string, JobBrief>> {
  const out = new Map<string, JobBrief>();
  const want = [...new Set(ids.filter(isUuid))];
  for (let i = 0; i < want.length; i += 100) {
    const { data, error } = await admin
      .from("generations")
      .select("id, status, error, image_urls, outputs:params->run->outputs, references:params->references")
      .eq("user_id", userId)
      .in("id", want.slice(i, i + 100));
    if (error) throw dbError("generations read", error);
    for (const r of (data ?? []) as { id: string; status: string; error: string | null; image_urls: unknown; outputs: unknown; references: unknown }[]) {
      const mirrored = Array.isArray(r.outputs) ? r.outputs.map((o) => (isObj(o) && typeof o.url === "string" ? o.url : null)).filter((u): u is string => !!u) : [];
      const urls = mirrored.length ? mirrored : Array.isArray(r.image_urls) ? r.image_urls.filter((u): u is string => typeof u === "string" && !!u) : [];
      const url = urls[0] ?? null;
      out.set(r.id, { id: r.id, status: r.status, url, posterUrl: posterUrlOf(url), error: r.error ?? null, references: isObj(r.references) ? r.references : null });
    }
  }
  return out;
}

// ── the view (pure) ────────────────────────────────────────────────────────────────────────────────────────────
const isPending = (s: StepStatus) => s === "pending" || s === "ready";

/** what the API, the MCP and the UI show of a run: the steps in the definition's order (a map step: its parent row,
 *  then its children by index; a step with no row yet: pending), the counts from the rows when there are any */
/** a step row's `inputs` for the view: a script's `code` / `ports` left out (the definition holds them — the row would
 *  repeat a 28 KB script per item otherwise); null before the claim (RAW, 2026-10-07 — Fable glue after S5's §Glue) */
function stepInputsView(r: Pick<WorkflowStepRow, "kind" | "inputs">): Record<string, unknown> | null {
  const v = r.inputs;
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  if (r.kind !== "script") return v as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(v as Record<string, unknown>)) if (key !== "code" && key !== "ports") out[key] = value;
  return out;
}

export function runView(run: WorkflowRunRow, steps: readonly WorkflowStepRow[], children?: readonly ChildRunRow[] | null): RunView {
  const def = run.definition;
  const byKey = new Map<string, WorkflowStepRow[]>();
  for (const r of steps) {
    const list = byKey.get(r.key);
    if (list) list.push(r);
    else byKey.set(r.key, [r]);
  }
  const fromRow = (r: WorkflowStepRow, title: string): StepView => ({
    key: r.key,
    kind: r.kind,
    title,
    status: r.status,
    attempt: r.attempt,
    mapIndex: r.map_index,
    generationId: r.generation_id,
    generationIds: r.generation_ids,
    usd: Number(r.usd) || 0,
    error: r.error,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    inputs: stepInputsView(r),
    outputs: r.outputs,
  });
  const out: StepView[] = [];
  for (const s of def.steps) {
    const title = s.title ?? s.key;
    const rows = (byKey.get(s.key) ?? []).slice().sort((a, b) => (a.map_index ?? -1) - (b.map_index ?? -1));
    byKey.delete(s.key);
    if (!rows.length) {
      out.push({ key: s.key, kind: s.kind, title, status: "pending", attempt: 0, mapIndex: null, generationId: null, generationIds: null, usd: 0, error: null, startedAt: null, finishedAt: null, outputs: null });
      continue;
    }
    for (const r of rows) out.push(fromRow(r, title));
  }
  for (const rows of byKey.values()) for (const r of rows) out.push(fromRow(r, r.key)); // a row the definition does not name (never expected)

  let counts: RunCounts = { ...run.counts };
  const top = steps.filter((r) => r.map_index === null || r.map_index === undefined);
  if (top.length) {
    const status = new Map(top.map((r) => [r.key, r.status]));
    const st = def.steps.map((s) => status.get(s.key) ?? "pending");
    counts = {
      ...counts,
      steps: def.steps.length,
      done: st.filter((x) => x === "done").length,
      running: st.filter((x) => x === "running").length,
      failed: st.filter((x) => x === "failed").length,
      skipped: st.filter((x) => x === "skipped").length,
      pending: st.filter(isPending).length,
    };
  }
  const note = isObj(run.params) && typeof run.params.note === "string" ? run.params.note : null;
  const view: RunView = {
    id: run.id,
    status: run.status,
    workflow: { id: run.workflow_id, slug: run.workflow_slug, name: def.name, version: run.workflow_version },
    presetId: run.preset_id,
    parentRunId: run.parent_run_id,
    itemIndex: run.item_index,
    counts,
    cost: { ...ZERO_COST, ...run.cost },
    inputs: run.inputs,
    outputs: run.outputs,
    error: run.error,
    stopAfter: run.stop_after,
    steps: out,
    note,
    ...(isObj(run.params) && isObj(run.params.blueprint) ? { blueprint: run.params.blueprint as Record<string, unknown> } : {}),
    ...(isObj(run.params) && isObj(run.params.studio) ? { studio: run.params.studio as Record<string, unknown> } : {}),
    worker: isObj(run.params) && run.params.worker === "trigger" ? "trigger" : "tick",
    createdAt: run.created_at,
    startedAt: run.started_at,
    finishedAt: run.finished_at,
  };
  if (children) {
    view.children = children
      .slice()
      .sort((a, b) => (a.item_index ?? 0) - (b.item_index ?? 0))
      .map((c): ChildRunView => ({
        id: c.id, itemIndex: c.item_index ?? 0, status: c.status, error: c.error, cost: { ...ZERO_COST, ...c.cost }, counts: c.counts,
        label: isObj(c.params) && typeof c.params.label === "string" && c.params.label ? c.params.label : null,
        ...(isObj(c.inputs) ? { inputs: itemInputs(c.inputs, c.params, run.inputs) } : {}),
      }));
  }
  return view;
}

// ── workflows ──────────────────────────────────────────────────────────────────────────────────────────────────
/** one of the user's workflows by id or slug (live ones; `includeArchived` reaches an archived one by id) */
export async function getWorkflow(admin: SupabaseClient, userId: string, idOrSlug: string, opts: { includeArchived?: boolean } = {}): Promise<WorkflowRow | null> {
  let q = admin.from("workflows").select(WORKFLOW_COLUMNS).eq("user_id", userId);
  if (isUuid(idOrSlug)) {
    q = q.eq("id", idOrSlug);
    // an archived workflow of the user's, never a hidden system workflow's marker row
    q = opts.includeArchived ? q.in("created_by", ["user", "agent"]) : q.is("archived_at", null);
  } else if (SLUG_RE.test(idOrSlug)) q = q.eq("slug", idOrSlug).is("archived_at", null);
  else return null;
  const { data, error } = await q.maybeSingle();
  if (error) throw dbError("workflows read", error);
  return (data as unknown as WorkflowRow | null) ?? null;
}

/** the system library's words (WORKFLOW_WORDS.builtinReadOnly, one place) */
export const SYSTEM_WORDS = {
  readOnly: WORKFLOW_WORDS.builtinReadOnly,
} as const;

export type ResolvedWorkflow = { id: string | null; slug: string | null; name: string; version: number; definition: WorkflowDefinition };
export type BuiltinDefinitions = Readonly<Record<string, WorkflowDefinition>>;

/** `builtin:<slug>` → the built-in (id null, slug "builtin:<slug>"); else one of the user's live workflows by id / slug */
export async function resolveWorkflowRef(admin: SupabaseClient, userId: string, ref: string, builtins: BuiltinDefinitions): Promise<ResolvedWorkflow | null> {
  if (typeof ref !== "string" || !ref) return null;
  if (isBuiltinRef(ref)) {
    const slug = builtinSlugOf(ref);
    const def = slug ? builtins[slug] : undefined;
    return slug && def ? { id: null, slug: `${BUILTIN_PREFIX}${slug}`, name: def.name, version: def.version, definition: def } : null;
  }
  const row = await getWorkflow(admin, userId, ref);
  return row ? { id: row.id, slug: row.slug, name: row.name, version: row.version, definition: row.definition } : null;
}

/** every sub-workflow `def` uses (down to maxWorkflowDepth), loaded once — the sync resolver validate takes */
export async function loadWorkflowResolver(admin: SupabaseClient, userId: string, def: Pick<WorkflowDefinition, "steps">, builtins: BuiltinDefinitions): Promise<WorkflowResolver> {
  const known = new Map<string, WorkflowDefinition | null>();
  let frontier = workflowRefsOf(def);
  for (let depth = 1; depth <= WORKFLOW_LIMITS.maxWorkflowDepth && frontier.length; depth++) {
    const next: string[] = [];
    for (const ref of frontier) {
      if (known.has(ref)) continue;
      const got = await resolveWorkflowRef(admin, userId, ref, builtins);
      known.set(ref, got?.definition ?? null);
      if (got) for (const r of workflowRefsOf(got.definition)) if (!known.has(r) && !next.includes(r)) next.push(r);
    }
    frontier = next;
  }
  return (ref: string) => known.get(ref) ?? null;
}

// ── presets ────────────────────────────────────────────────────────────────────────────────────────────────────
export type SavePresetInput = {
  userId: string;
  /** given = update that preset */
  id?: string | null;
  /** one of the two (resolveWorkflowRef's answer): a saved workflow's id, or `builtin:<slug>` */
  workflowId?: string | null;
  workflowSlug?: string | null;
  name: string;
  /** keyed by the definition's input keys (presets.ts presetValuesFor checks them first) */
  values: Record<string, unknown>;
  characterId?: string | null;
  now?: () => number;
};

export async function savePreset(admin: SupabaseClient, input: SavePresetInput): Promise<WorkflowPresetRow> {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > WORKFLOW_LIMITS.nameMax) throw new WorkflowStoreError(`A preset's name is 1–${WORKFLOW_LIMITS.nameMax} characters.`, 400);
  if (!isObj(input.values)) throw new WorkflowStoreError("values is an object: { <input key>: value, … }", 400);
  if (input.characterId != null && !isUuid(input.characterId)) throw new WorkflowStoreError("character_id is a UUID", 400);
  let target: { workflow_id: string | null; workflow_slug: string | null };
  if (input.workflowId != null) {
    if (!isUuid(input.workflowId)) throw new WorkflowStoreError(WORKFLOW_WORDS.noSuchWorkflow(input.workflowId), 404);
    target = { workflow_id: input.workflowId, workflow_slug: null };
  } else if (typeof input.workflowSlug === "string" && builtinSlugOf(input.workflowSlug)) {
    target = { workflow_id: null, workflow_slug: input.workflowSlug };
  } else throw new WorkflowStoreError(WORKFLOW_WORDS.noSuchWorkflow(String(input.workflowSlug ?? "")), 404);
  const now = iso(input.now);
  const fields = { ...target, name, values: input.values, character_id: input.characterId ?? null, updated_at: now };

  if (input.id != null) {
    if (!isUuid(input.id)) throw new WorkflowStoreError(`No preset "${input.id}".`, 404);
    const { data, error } = await admin.from("workflow_presets").update(fields).eq("id", input.id).eq("user_id", input.userId).select(PRESET_COLUMNS);
    if (error?.code === "23503") throw new WorkflowStoreError("The workflow or the character of that preset does not exist.", 400, "23503");
    if (error) throw dbError("workflow_presets update", error);
    const out = (data ?? []) as unknown as WorkflowPresetRow[];
    if (out.length !== 1) throw new WorkflowStoreError(`No preset "${input.id}".`, 404);
    return out[0];
  }
  const { data, error } = await admin
    .from("workflow_presets")
    .insert({ id: randomUUID(), user_id: input.userId, ...fields, created_at: now })
    .select(PRESET_COLUMNS)
    .single();
  if (error?.code === "23503") throw new WorkflowStoreError("The workflow or the character of that preset does not exist.", 400, "23503");
  if (error || !data) throw dbError("workflow_presets insert", error);
  return data as unknown as WorkflowPresetRow;
}

export async function getPreset(admin: SupabaseClient, userId: string, id: string): Promise<WorkflowPresetRow | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await admin.from("workflow_presets").select(PRESET_COLUMNS).eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw dbError("workflow_presets read", error);
  return (data as unknown as WorkflowPresetRow | null) ?? null;
}

/** the user's presets, last edited first; narrowed to one workflow (its id, or `builtin:<slug>`) when given */
export async function listPresets(admin: SupabaseClient, userId: string, opts: { workflowId?: string | null; workflowSlug?: string | null } = {}): Promise<WorkflowPresetRow[]> {
  let q = admin.from("workflow_presets").select(PRESET_COLUMNS).eq("user_id", userId);
  if (opts.workflowId) q = q.eq("workflow_id", opts.workflowId);
  else if (opts.workflowSlug) q = q.eq("workflow_slug", opts.workflowSlug);

  const { data, error } = await q.order("updated_at", { ascending: false }).limit(200);
  if (error) throw dbError("workflow_presets list", error);
  // ST2: the Studio's prompt templates share the table (workflow_slug "studio:prompt", src/lib/studio/templates.ts) —
  // they are not a workflow's presets
  return ((data ?? []) as unknown as WorkflowPresetRow[]).filter((r) => !(r.workflow_slug ?? "").startsWith("studio:"));
}

/** → whether one of the user's presets was deleted — into the Trash (docs/TRASH.md), restorable */
export async function deletePreset(admin: SupabaseClient, userId: string, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const trashed = await trashDelete(admin, userId, "template", [id]);
  if (trashed) return trashed.length === 1;
  // the Trash not set up (a fresh database): deleted as before
  const { data, error } = await admin.from("workflow_presets").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) throw dbError("workflow_presets delete", error);
  return Array.isArray(data) && data.length === 1;
}
