// Workflows — the data access (docs/WORKFLOWS.md §3 + §4 EB, 2026-10-07). SERVER ONLY (the service-role client: the
// tables are select-own for the browser, written by the service only — supabase/phase-ao-workflows.sql, which Daniel
// applies). Every other slice calls these as black boxes: the runner (EC), the MCP (ED), the routes (EF), presets (PP).
// Plain supabase-js, no RPC, no raw SQL; narrow selects; every write sets `updated_at` (the tables have no trigger).
// A database problem throws WorkflowStoreError (`status` 500; a missing table → the migration's name, like the
// characters' CHARACTERS_MIGRATION); a caller's mistake throws it with 400 / 404 / 409 and words the MCP and the
// routes pass on as they are. The provider is never named here.
//
//   createRun        the run row — or a batch PARENT (`items`) + one CHILD per item in ONE insert (atomic: the
//                    children's parent_run_id points into the same statement): child ids = childRunId(parent, i),
//                    child inputs = { ...inputs, ...items[i] }, status queued, the parent (or the single run)
//                    `next_wake_at = now()` — the children's stay null: the PARENT starts them `concurrency` at a time
//                    (a due child would let the tick start every item at once); `cost.estimatedUsd` = the estimate
//                    (a child: its share); the run's character rides in `params.characterId` (no column; NodeCtx
//                    reads it through runCharacterId); step rows are NOT made here — the first advance does
//                    E1 (2026-10-12): `itemMeta[i]` = the item's label + the input keys it gave → the child's
//                    params.label / params.itemKeys (the runs table has no label column — no schema change)
//   getRun / getSteps / listRuns (summaries: no definition, `name` read from it) / listChildren / runView (pure)
//   readChildLinks / readJobBriefs (E1): a batch's item → its jobs (the rows its steps linked) → each job's status,
//                    first output, error and references — get_run's children map
//   saveWorkflow     insert (version 1) or update (version + 1, guarded on the version read — two saves racing: one
//                    wins, the other gets 409); the slug = the definition's, else the name's (slugified; a taken
//                    derived slug gets "-2", "-3" …; a taken explicit one is a 409); the stored definition carries the
//                    row's slug + version (one truth)
//                    copyOf `builtin:<slug>` (copy-on-edit, SL): always an INSERT of the user's — the system slug when
//                    free, else "<slug>-2", "-3" … (the definition's own slug ignored), version 1, created_by user | agent
//   getWorkflow / listWorkflows / archiveWorkflow (the slug is free again) / resolveWorkflowRef (`builtin:<slug>`
//                    → the built-in, id null, slug "builtin:<slug>" — what a run's workflow_slug and a preset's
//                    workflow_slug hold) / loadWorkflowResolver (every sub-workflow a definition uses, loaded, as the
//                    SYNC resolver validateDefinition / expandWorkflows take)
//   the system library (SL, 2026-10-07 — Daniel: "Built-ins are templates: workflows I found working; a system library
//                    of workflows; a user can delete them; you can save your own"): hideSystemWorkflow /
//                    restoreSystemWorkflow / hiddenSystemSlugs. NO migration — a hidden system workflow is a MARKER ROW
//                    in `workflows`: the user's id, the system slug, the system definition at hide time,
//                    created_by "system", archived_at set (so it is never live: the unique index
//                    workflows_user_slug_live_idx is partial — `where archived_at is null` — and a copy of the user's
//                    with the same slug lives beside it; listWorkflows / getWorkflow / archiveWorkflow / the update path
//                    read live rows only, and getWorkflow's includeArchived never reaches a marker). Restore = the
//                    marker deleted. saveWorkflow never writes created_by "system" (that word is the marker's)
//   savePreset / getPreset / listPresets / deletePreset

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { posterUrlOf } from "@/lib/poster";
import { recipeForNewRun } from "@/lib/recipes";
import { recordRunUses } from "@/lib/wardrobeUses";
import { childRunId } from "./ids";
import { workerMode } from "./worker";
import { workflowRefsOf, type WorkflowResolver } from "./expand";
import {
  BUILTIN_PREFIX, BUILTIN_SLUGS, SLUG_RE, WORKFLOW_LIMITS, WORKFLOW_WORDS, WorkflowDefinitionSchema, builtinSlugOf, isBuiltinRef,
  type BuiltinSlug, type ChildRunView, type RunCost, type RunCounts, type RunEstimate, type RunParamsMeta, type RunStatus, type RunView,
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
  /** E1: the item's values and its label (params.label / params.itemKeys) — absent on a row read before E1 */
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
  /** E1: per item, its label (≤ 120 characters) and the input keys the caller gave for it → the child's params */
  itemMeta?: ({ label?: string | null; keys?: string[] } | null | undefined)[] | null;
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
  // lower case: Postgres answers uuids lower-cased, and childRunId must hash the text the runner reads back
  const id = (input.id ?? randomUUID()).toLowerCase();
  const concurrency = Math.min(WORKFLOW_LIMITS.maxConcurrency, Math.max(1, Math.round(input.concurrency ?? WORKFLOW_LIMITS.defaultConcurrency)));
  const now = iso(input.now);
  // E5: a run made in trigger mode says so from its first read (its children inherit it); absent = the tick
  const params: StoredRunParams = {
    ...input.params,
    ...(input.characterId ? { characterId: input.characterId } : {}),
    ...(workerMode() === "trigger" ? { worker: "trigger" as const } : {}),
  };
  // a built-in that has a recipe runs as that recipe (src/lib/recipes) — only on the Trigger.dev worker; in a batch each
  // item is the recipe's run and the batch itself stays the graph runner's (it admits the items, `concurrency` at once)
  const recipe = workerMode() === "trigger" ? recipeForNewRun(input.workflow) : null;
  if (recipe && !items) params.recipe = recipe.slug;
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
    params: recipe ? { ...childParams(params, input.itemMeta?.[i]), recipe: recipe.slug } : childParams(params, input.itemMeta?.[i]),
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
  // LB2 (2026-11-04): the Library pictures the run's inputs use (the parent and every child) → wardrobe_uses, for the
  // picture's "Used in". Awaited (the detail opened right after shows it); never throws — the run stands as made
  await recordRunUses(admin, rows);
  return parent;
}

/** E1: a child's params — the batch's, + the item's label (one line, ≤ 120 characters) and the keys it gave */
function childParams(params: StoredRunParams, meta: { label?: string | null; keys?: string[] } | null | undefined): StoredRunParams {
  if (!meta) return params;
  const label = typeof meta.label === "string" ? meta.label.replace(/\s+/g, " ").trim().slice(0, ITEM_LABEL_MAX) : "";
  const keys = Array.isArray(meta.keys) ? meta.keys.filter((k) => typeof k === "string").slice(0, WORKFLOW_LIMITS.maxInputs) : null;
  return { ...params, ...(label ? { label } : {}), ...(keys ? { itemKeys: keys } : {}) };
}
/** an item's label at most this long (a post id, a file name, "clip 3 · beach") */
export const ITEM_LABEL_MAX = 120;

/** one run; `userId` null = any owner (the runner's / the tick's service reads) */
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

/** a batch parent's children, in item order */
export async function listChildren(admin: SupabaseClient, parentId: string): Promise<ChildRunRow[]> {
  if (!isUuid(parentId)) return [];
  const { data, error } = await admin.from("workflow_runs").select(CHILD_COLUMNS).eq("parent_run_id", parentId).order("item_index", { ascending: true });
  if (error) throw dbError("workflow_runs children", error);
  return (data ?? []) as unknown as ChildRunRow[];
}

// ── a batch's items → their jobs (E1, get_run's children map) ─────────────────────────────────────────────────
/** an item's own values: the keys it gave (params.itemKeys), else — a child made before E1 — the values that differ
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
/** a name → a slug: lower-case ASCII, dashes, ≤ 60 ("Trending → Wan → 1080p" → "trending-wan-1080p") */
export function slugify(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, WORKFLOW_LIMITS.slugMax)
    .replace(/-+$/g, "");
  return SLUG_RE.test(s) ? s : "workflow";
}
/** the first of base, base-2, base-3 … not in `taken` */
function freeSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const tail = `-${n}`;
    const s = `${base.slice(0, WORKFLOW_LIMITS.slugMax - tail.length).replace(/-+$/g, "")}${tail}`;
    if (!taken.has(s)) return s;
  }
  return `${base.slice(0, WORKFLOW_LIMITS.slugMax - 9)}-${randomUUID().slice(0, 8)}`;
}

export type SaveWorkflowInput = {
  userId: string;
  /** given = update that workflow (one of the user's own, not archived) */
  id?: string | null;
  /** validated by the caller (validateDefinition); stored AS WRITTEN (its `workflow` steps not expanded) */
  definition: unknown;
  createdBy: WorkflowRow["created_by"];
  /** copy-on-edit (SL): a `builtin:<slug>` ref — the definition is saved as a NEW workflow of the user's (never an
   *  update; `id` must be absent): the system slug when no live workflow of the user's has it, else "<slug>-2" … */
  copyOf?: string | null;
  now?: () => number;
};

export async function saveWorkflow(admin: SupabaseClient, input: SaveWorkflowInput): Promise<WorkflowRow> {
  const parsed = WorkflowDefinitionSchema.safeParse(input.definition);
  if (!parsed.success) throw new WorkflowStoreError(WORKFLOW_WORDS.notValid(parsed.error.issues.length), 400);
  const def = parsed.data;
  // "system" is the library's marker word (a hidden system workflow) — a saved workflow is the user's or the agent's
  if (input.createdBy === "system") throw new WorkflowStoreError("A saved workflow is made by the user or the agent.", 400);
  const now = iso(input.now);
  const live = async (): Promise<{ id: string; slug: string; version: number }[]> => {
    const { data, error } = await admin.from("workflows").select("id, slug, version").eq("user_id", input.userId).is("archived_at", null);
    if (error) throw dbError("workflows read", error);
    return (data ?? []) as unknown as { id: string; slug: string; version: number }[];
  };
  const taken = (slug: string) => new WorkflowStoreError(`You have a workflow with the slug "${slug}" — pass its id to update it, or another slug.`, 409);

  if (input.id != null && input.copyOf != null) throw new WorkflowStoreError("A copy is a new workflow — send copyOf without an id.", 400);
  const copyOf = input.copyOf != null ? builtinSlugOf(String(input.copyOf)) : null;
  if (input.copyOf != null && !copyOf) throw new WorkflowStoreError(WORKFLOW_WORDS.noSuchWorkflow(String(input.copyOf)), 404);
  if (input.id != null) {
    if (!isUuid(input.id)) throw new WorkflowStoreError(WORKFLOW_WORDS.noSuchWorkflow(input.id), 404);
    const rows = await live();
    const row = rows.find((r) => r.id === input.id);
    if (!row) throw new WorkflowStoreError(WORKFLOW_WORDS.noSuchWorkflow(input.id), 404);
    const slug = def.slug ?? row.slug;
    if (slug !== row.slug && rows.some((r) => r.slug === slug && r.id !== row.id)) throw taken(slug);
    const version = row.version + 1;
    const { data, error } = await admin
      .from("workflows")
      .update({ slug, name: def.name, version, definition: { ...def, slug, version }, updated_at: now })
      .eq("id", row.id)
      .eq("user_id", input.userId)
      .eq("version", row.version)
      .is("archived_at", null)
      .select(WORKFLOW_COLUMNS);
    if (error?.code === "23505") throw taken(slug);
    if (error) throw dbError("workflows update", error);
    const out = (data ?? []) as unknown as WorkflowRow[];
    if (out.length !== 1) throw new WorkflowStoreError("The workflow changed while it was being saved — read it again and save once more.", 409);
    return out[0];
  }

  // a copy (copy-on-edit) takes the system slug made free — the definition's own slug is the system one's, ignored; a
  // save racing it for that slug → read again and take the next one (twice at most)
  for (let attempt = 1; ; attempt++) {
    const slugs = new Set((await live()).map((r) => r.slug));
    let slug: string;
    if (copyOf) slug = freeSlug(copyOf, slugs);
    else if (def.slug) {
      if (slugs.has(def.slug)) throw taken(def.slug);
      slug = def.slug;
    } else slug = freeSlug(slugify(def.name), slugs);
    const row: WorkflowRow = {
      id: randomUUID(),
      user_id: input.userId,
      slug,
      name: def.name,
      version: 1,
      definition: { ...def, slug, version: 1 },
      created_by: input.createdBy,
      created_at: now,
      updated_at: now,
      archived_at: null,
    };
    const { data, error } = await admin.from("workflows").insert(row).select(WORKFLOW_COLUMNS).single();
    if (error?.code === "23505" && copyOf && attempt < 3) continue;
    if (error?.code === "23505") throw taken(slug);
    if (error || !data) throw dbError("workflows insert", error);
    return data as unknown as WorkflowRow;
  }
}

/** one of the user's workflows by id or slug (live ones; `includeArchived` reaches an archived one by id) */
export async function getWorkflow(admin: SupabaseClient, userId: string, idOrSlug: string, opts: { includeArchived?: boolean } = {}): Promise<WorkflowRow | null> {
  let q = admin.from("workflows").select(WORKFLOW_COLUMNS).eq("user_id", userId);
  if (isUuid(idOrSlug)) {
    q = q.eq("id", idOrSlug);
    // an archived workflow of the user's, never a hidden system workflow's marker row (SL)
    q = opts.includeArchived ? q.in("created_by", ["user", "agent"]) : q.is("archived_at", null);
  } else if (SLUG_RE.test(idOrSlug)) q = q.eq("slug", idOrSlug).is("archived_at", null);
  else return null;
  const { data, error } = await q.maybeSingle();
  if (error) throw dbError("workflows read", error);
  return (data as unknown as WorkflowRow | null) ?? null;
}

/** the user's live workflows, last edited first */
export async function listWorkflows(admin: SupabaseClient, userId: string): Promise<WorkflowRow[]> {
  const { data, error } = await admin
    .from("workflows")
    .select(WORKFLOW_COLUMNS)
    .eq("user_id", userId)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) throw dbError("workflows list", error);
  return (data ?? []) as unknown as WorkflowRow[];
}

/** archive one of the user's workflows (its slug is free again; its runs keep their snapshot) → whether it was live */
export async function archiveWorkflow(admin: SupabaseClient, userId: string, id: string, now?: () => number): Promise<boolean> {
  if (!isUuid(id)) return false;
  const at = iso(now);
  const { data, error } = await admin
    .from("workflows")
    .update({ archived_at: at, updated_at: at })
    .eq("id", id)
    .eq("user_id", userId)
    .is("archived_at", null)
    .select("id");
  if (error) throw dbError("workflows archive", error);
  return Array.isArray(data) && data.length === 1;
}

// ── the system library (SL, 2026-10-07) ──────────────────────────────────────────────────────────────────────
/** the system library's words (the routes' notes, the UI's toasts; WORKFLOW_WORDS.builtinReadOnly takes `readOnly` —
 *  SL NOTES §Glue) */
export const SYSTEM_WORDS = {
  readOnly: WORKFLOW_WORDS.builtinReadOnly, // the contract's sentence (types.ts), one place
  hidden: (name: string) => `${name} is hidden — Show system workflows brings it back.`,
  copied: (name: string) => `Saved as a copy — ${name} (yours).`,
} as const;
/** a marker row's created_by (a hidden system workflow) */
const MARKER_BY = "system" as const;
/** "video" or "builtin:video" → the system slug; anything else → null */
const systemSlugOf = (s: unknown): BuiltinSlug | null => (typeof s === "string" ? builtinSlugOf(isBuiltinRef(s) ? s : `${BUILTIN_PREFIX}${s}`) : null);
const noSystem = (s: unknown) =>
  new WorkflowStoreError(WORKFLOW_WORDS.noSuchWorkflow(typeof s === "string" && isBuiltinRef(s) ? s : `${BUILTIN_PREFIX}${String(s)}`), 404);

/** the system workflows this user has hidden (their marker rows), in the library's order */
export async function hiddenSystemSlugs(admin: SupabaseClient, userId: string): Promise<BuiltinSlug[]> {
  const { data, error } = await admin
    .from("workflows")
    .select("slug")
    .eq("user_id", userId)
    .eq("created_by", MARKER_BY)
    .not("archived_at", "is", null);
  if (error) throw dbError("workflows read", error);
  const got = new Set(((data ?? []) as { slug: string }[]).map((r) => r.slug));
  return BUILTIN_SLUGS.filter((s) => got.has(s));
}

/** hide a system workflow for this user: a marker row (the definition as it is now, archived at once) → { hidden: true };
 *  already hidden → the same answer, nothing written; not a system slug → 404 */
export async function hideSystemWorkflow(
  admin: SupabaseClient,
  userId: string,
  slug: string,
  definition: WorkflowDefinition,
  now?: () => number,
): Promise<{ hidden: true }> {
  const system = systemSlugOf(slug);
  if (!system) throw noSystem(slug);
  const { data: had, error: readError } = await admin
    .from("workflows")
    .select("id")
    .eq("user_id", userId)
    .eq("created_by", MARKER_BY)
    .eq("slug", system)
    .not("archived_at", "is", null)
    .limit(1);
  if (readError) throw dbError("workflows read", readError);
  if (Array.isArray(had) && had.length) return { hidden: true };
  const at = iso(now);
  const name = typeof definition?.name === "string" && definition.name.trim() ? definition.name.slice(0, WORKFLOW_LIMITS.nameMax) : system;
  const version = Number.isInteger(definition?.version) && definition.version >= 1 ? definition.version : 1;
  const { error } = await admin
    .from("workflows")
    .insert({
      id: randomUUID(),
      user_id: userId,
      slug: system,
      name,
      version,
      definition,
      created_by: MARKER_BY,
      created_at: at,
      updated_at: at,
      archived_at: at,
    })
    .select("id");
  if (error) throw dbError("workflows insert", error);
  return { hidden: true };
}

/** show a hidden system workflow again: its marker row(s) deleted → whether one was there; not a system slug → 404 */
export async function restoreSystemWorkflow(admin: SupabaseClient, userId: string, slug: string): Promise<{ restored: boolean }> {
  const system = systemSlugOf(slug);
  if (!system) throw noSystem(slug);
  const { data, error } = await admin
    .from("workflows")
    .delete()
    .eq("user_id", userId)
    .eq("created_by", MARKER_BY)
    .eq("slug", system)
    .not("archived_at", "is", null)
    .select("id");
  if (error) throw dbError("workflows delete", error);
  return { restored: Array.isArray(data) && data.length > 0 };
}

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

/** every sub-workflow `def` uses (down to maxWorkflowDepth), loaded once — the sync resolver validate / expand take */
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
  return (data ?? []) as unknown as WorkflowPresetRow[];
}

/** → whether one of the user's presets was deleted */
export async function deletePreset(admin: SupabaseClient, userId: string, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const { data, error } = await admin.from("workflow_presets").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) throw dbError("workflow_presets delete", error);
  return Array.isArray(data) && data.length === 1;
}
