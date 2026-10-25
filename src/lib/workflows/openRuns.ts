// The Feed's open runs (slice FQ1, 2026-10-25 — opus5-changes/2026-10-25-feed-queued/BRIEF.md). SERVER ONLY (the
// service-role client: the route has checked the session; every read is the user's own rows). GET
// /api/workflows/runs?open=1[&ids=…] answers through readOpenRuns: the user's open runs (queued · running · paused, the
// newest OPEN_RUNS_MAX) that a Feed card stands for — a batch's CHILDREN (never the batch itself, it has no steps), a
// run about a character (params.characterId, else the first character among its inputs: a run about nobody — the agent's
// test, a Models try — has no card, RB1's rule) — plus the runs named in `ids` whatever their status (the page asks for
// the runs it shows: an end it missed comes back with its final status). Each run in words (src/components/feed/
// queuedRuns.ts OpenAnswer):
//   - its definition compacted ONCE per root run (the batch, else the run) into the steps' words — the step's own title +
//     its model ("Who is who · Gemini 3.8 Flash"; runs/runModel.ts stepLabel, the History run view's rule; a model step's
//     title that does not name its model gets its catalog short name — "Image edit · Nano Banana 2") — and kept in this
//     instance (a run's definition never changes): the browser never reads a definition (a built-in's is ≈ 100 KB of
//     scripts and texts, per child of a batch);
//   - its steps' states: only the paid steps and the failed ones (the card names no free step; a failure is named), not
//     pending — a few rows a run, paged past PostgREST's 1,000;
//   - its own input picture on our storage (the first image / video input of the definition that carries one — the
//     clip, the photo, the post's slide 1) — a URL of anywhere else is never passed on.
// Narrow selects; no write; no provider's name (the words are the definition's titles and the catalogs' names).

import type { SupabaseClient } from "@supabase/supabase-js";
import { FREE_KINDS, stepLabel } from "@/components/runs/runModel";
import { namesAgree, shortModelName } from "@/components/workflows/libraryView";
import {
  OPEN_IDS_MAX,
  OPEN_RUN_STATUSES,
  STUDIO_PREPARE_NOTE,
  type OpenAnswer,
  type OpenDef,
  type OpenRunView,
  type OpenStep,
} from "@/components/feed/queuedRuns";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { getCatalogEntry } from "@/lib/models/catalog";
import { catalogModelId } from "@/lib/mcp/tools/read";
import { isOwnStorageUrl } from "@/lib/media";
import type { WorkflowDefinition } from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the newest open runs a read answers */
export const OPEN_RUNS_MAX = 200;
const RUN_COLUMNS = "id, parent_run_id, item_index, status, workflow_id, workflow_slug, inputs, params, error, created_at, item_count:counts->>items";
const STEP_COLUMNS = "run_id, key, kind, status, map_index, generation_id, generation_ids";
const PAGE = 1000;
/** definitions read at once (each can be ≈ 100 KB) */
const DEF_CHUNK = 10;

type RunRow = {
  id: string;
  parent_run_id: string | null;
  item_index: number | null;
  status: string;
  workflow_id: string | null;
  workflow_slug: string | null;
  inputs: unknown;
  params: unknown;
  error: string | null;
  created_at: string;
  item_count: string | null;
};
type StepRow = { run_id: string; key: string; kind: string; status: string; map_index: number | null; generation_id: string | null; generation_ids: string[] | null };

// ── the definition in words (pure) ──
/** the model id a step names: a literal `with.model` (a gpu step: `with.worker`), or the run's input a `$inputs.<key>`
 *  reference names */
export function stepModelRef(s: { kind: string; with?: Obj }, inputs: Obj): string | null {
  const raw = s.with?.[s.kind === "gpu" ? "worker" : "model"];
  if (typeof raw !== "string" || !raw.trim()) return null;
  const m = /^\$inputs\.([A-Za-z_][\w-]*)$/.exec(raw.trim());
  if (m) {
    const v = inputs[m[1]];
    return typeof v === "string" && v.trim() ? v.trim() : null;
  }
  return raw.startsWith("$") ? null : raw.trim();
}

/** a model id → its own name (the LLM catalog's, else the model catalog's), null = not known */
export function modelNameOfId(id: string): string | null {
  return getLlmModel(id)?.name ?? getCatalogEntry(catalogModelId(id))?.name ?? null;
}

/** One step in words (see the header). */
export function stepWords(def: WorkflowDefinition, s: WorkflowDefinition["steps"][number], inputs: Obj, nameOf: (id: string) => string | null = modelNameOfId): OpenStep {
  const paid = !FREE_KINDS.has(s.kind);
  const id = paid ? stepModelRef(s as { kind: string; with?: Obj }, inputs) : null;
  const full = id && s.kind !== "gpu" ? nameOf(id) : null;
  const names: Record<string, string> = id && full ? { [id]: full } : {};
  // stepLabel reads a literal `with.model`; a reference resolved here stands in as the outputs' model
  const l = stepLabel(def, { key: s.key, kind: s.kind, title: s.title, outputs: id ? { model: id } : null }, names);
  let label = l.model && !l.name.includes(l.model) ? `${l.name} · ${l.model}` : l.name;
  // a model step's own title IS its model's short name ("Wan 3.0") — unless it is a generic word ("Image edit"): then
  // the model it runs, by its short name
  if (s.kind === "model" && full && !namesAgree(label, shortModelName(full))) label = `${label} · ${shortModelName(full)}`;
  return { key: s.key, label, paid };
}

/** The kind of what the run makes: its last paid step that makes media — a model step by its catalog kind, a gpu step a
 *  picture — else a video when it takes a video. */
function makesVideo(def: WorkflowDefinition, inputs: Obj): boolean {
  for (const s of [...def.steps].reverse()) {
    if (s.kind === "gpu") return false;
    if (s.kind !== "model") continue;
    const id = stepModelRef(s as { kind: string; with?: Obj }, inputs);
    const kind = id ? getCatalogEntry(catalogModelId(id))?.kind : undefined;
    if (kind === "video") return true;
    if (kind === "image") return false;
  }
  return def.inputs.some((i) => i.type === "video");
}

/** A run's definition in words (`inputs` = the root run's: a reference's model is read there, else the input's declared
 *  default). */
export function compactDefinition(def: WorkflowDefinition, ref: string | null, inputs: Obj, nameOf?: (id: string) => string | null): OpenDef {
  const withDefaults: Obj = {};
  for (const i of def.inputs) if ((i as { default?: unknown }).default !== undefined) withDefaults[i.key] = (i as { default?: unknown }).default;
  Object.assign(withDefaults, inputs);
  return { name: str(def.name), ref, video: makesVideo(def, withDefaults), steps: def.steps.map((s) => stepWords(def, s, withDefaults, nameOf)) };
}

/** the input keys that carry the run's own picture (image / video), in the definition's order */
const pictureKeysOf = (def: WorkflowDefinition): string[] => def.inputs.filter((i) => i.type === "image" || i.type === "video").map((i) => i.key);
const urlOf = (v: unknown): string => (typeof v === "string" ? v : isObj(v) ? str(v.url) : "");
/** the run's own input picture on our storage, else null */
export function stillOf(keys: readonly string[], inputs: Obj): string | null {
  for (const k of keys) {
    const u = urlOf(inputs[k]).trim();
    if (u && isOwnStorageUrl(u)) return u;
  }
  return null;
}

/** the character the run is about: params.characterId, else its inputs' (characterId · characters[0].characterId) */
export function runCharacterOf(params: unknown, inputs: Obj): string | null {
  const p = isObj(params) ? params : {};
  const first = Array.isArray(inputs.characters) && isObj(inputs.characters[0]) ? inputs.characters[0] : {};
  for (const v of [p.characterId, inputs.characterId, first.characterId]) if (typeof v === "string" && UUID_RE.test(v)) return v.toLowerCase();
  return null;
}

/** a run row is a batch parent (it has items; the children carry the steps) */
const isBatch = (r: Pick<RunRow, "parent_run_id" | "item_count">): boolean => !r.parent_run_id && r.item_count !== null && r.item_count !== undefined;

/** A run row + its steps → the card's view, or null when no card stands for it (a batch, a run about nobody). */
export function openRunViewOf(r: RunRow, steps: readonly StepRow[], keys: readonly string[]): OpenRunView | null {
  if (isBatch(r)) return null;
  const inputs = isObj(r.inputs) ? r.inputs : {};
  const characterId = runCharacterOf(r.params, inputs);
  if (!characterId) return null;
  const states: Record<string, string> = {};
  let linked = false;
  for (const s of steps) {
    if (s.generation_id || (Array.isArray(s.generation_ids) && s.generation_ids.length)) linked = true;
    if (s.map_index === null || s.map_index === undefined) states[s.key] = s.status;
    else if (s.status === "running" && states[s.key] !== "done") states[s.key] = "running";
  }
  const id = r.id.toLowerCase();
  const parent = r.parent_run_id ? r.parent_run_id.toLowerCase() : null;
  const p = isObj(r.params) ? r.params : {};
  return {
    id,
    parent,
    itemIndex: typeof r.item_index === "number" ? r.item_index : null,
    root: parent ?? id,
    status: r.status,
    createdAt: r.created_at,
    characterId,
    prepare: p.note === STUDIO_PREPARE_NOTE,
    still: stillOf(keys, inputs),
    states,
    linked,
    error: r.error ? str(r.error).slice(0, 300) : null,
  };
}

// ── the definitions, kept per instance (a run's definition never changes) ──
type Kept = { def: OpenDef; keys: string[] };
const KEPT_MAX = 500;
const kept = new Map<string, Kept>();
function keep(id: string, k: Kept): void {
  if (kept.size >= KEPT_MAX) kept.delete(kept.keys().next().value as string);
  kept.set(id, k);
}
/** the golden: forget what this instance kept */
export const forgetOpenDefs = (): void => kept.clear();

async function readDefs(admin: SupabaseClient, userId: string, roots: string[]): Promise<Map<string, Kept>> {
  const out = new Map<string, Kept>();
  const miss: string[] = [];
  for (const id of roots) {
    const k = kept.get(id);
    if (k) out.set(id, k);
    else miss.push(id);
  }
  for (let i = 0; i < miss.length; i += DEF_CHUNK) {
    const { data, error } = await admin
      .from("workflow_runs")
      .select("id, workflow_id, workflow_slug, definition, inputs")
      .eq("user_id", userId)
      .in("id", miss.slice(i, i + DEF_CHUNK));
    if (error) throw new Error(`workflow_runs read: ${error.message}`);
    for (const r of (data ?? []) as { id: string; workflow_id: string | null; workflow_slug: string | null; definition: unknown; inputs: unknown }[]) {
      const def = r.definition as WorkflowDefinition | null;
      if (!isObj(def) || !Array.isArray(def.steps) || !Array.isArray(def.inputs)) continue;
      const k: Kept = { def: compactDefinition(def, r.workflow_id ?? r.workflow_slug, isObj(r.inputs) ? r.inputs : {}), keys: pictureKeysOf(def) };
      keep(r.id.toLowerCase(), k);
      out.set(r.id.toLowerCase(), k);
    }
  }
  return out;
}

async function readSteps(admin: SupabaseClient, userId: string, runIds: string[]): Promise<Map<string, StepRow[]>> {
  const out = new Map<string, StepRow[]>();
  const free = [...FREE_KINDS].join(",");
  for (let i = 0; i < runIds.length; i += OPEN_IDS_MAX) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin
        .from("workflow_steps")
        .select(STEP_COLUMNS)
        .eq("user_id", userId)
        .in("run_id", runIds.slice(i, i + OPEN_IDS_MAX))
        .neq("status", "pending")
        .or(`kind.not.in.(${free}),status.eq.failed`)
        .order("created_at", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`workflow_steps read: ${error.message}`);
      for (const s of (data ?? []) as StepRow[]) {
        const k = s.run_id.toLowerCase();
        out.set(k, [...(out.get(k) ?? []), s]);
      }
      if (!data || data.length < PAGE) break;
    }
  }
  return out;
}

export type OpenRunsQuery = { open: boolean; ids: readonly string[] };

/** The answer of GET /api/workflows/runs?open=1[&ids=…] (see the header). */
export async function readOpenRuns(admin: SupabaseClient, userId: string, q: OpenRunsQuery): Promise<OpenAnswer> {
  const ids = [...new Set(q.ids.map((x) => x.trim().toLowerCase()).filter((x) => UUID_RE.test(x)))].slice(0, OPEN_IDS_MAX);
  const rows = new Map<string, RunRow>();
  if (q.open) {
    const { data, error } = await admin
      .from("workflow_runs")
      .select(RUN_COLUMNS)
      .eq("user_id", userId)
      .in("status", [...OPEN_RUN_STATUSES])
      .order("created_at", { ascending: false })
      .limit(OPEN_RUNS_MAX);
    if (error) throw new Error(`workflow_runs read: ${error.message}`);
    for (const r of (data ?? []) as unknown as RunRow[]) rows.set(r.id.toLowerCase(), r);
  }
  const more = ids.filter((id) => !rows.has(id));
  if (more.length) {
    const { data, error } = await admin.from("workflow_runs").select(RUN_COLUMNS).eq("user_id", userId).in("id", more);
    if (error) throw new Error(`workflow_runs read: ${error.message}`);
    for (const r of (data ?? []) as unknown as RunRow[]) rows.set(r.id.toLowerCase(), r);
  }
  // the card runs: no batch, about a character
  const cards = [...rows.values()].filter((r) => !isBatch(r) && !!runCharacterOf(r.params, isObj(r.inputs) ? r.inputs : {}));
  const roots = [...new Set(cards.map((r) => (r.parent_run_id ?? r.id).toLowerCase()))];
  const [defs, steps] = await Promise.all([readDefs(admin, userId, roots), readSteps(admin, userId, cards.map((r) => r.id.toLowerCase()))]);
  const runs: OpenRunView[] = [];
  const answerDefs: Record<string, OpenDef> = {};
  for (const r of cards) {
    const root = (r.parent_run_id ?? r.id).toLowerCase();
    const k = defs.get(root);
    if (!k) continue;
    const v = openRunViewOf(r, steps.get(r.id.toLowerCase()) ?? [], k.keys);
    if (!v) continue;
    runs.push(v);
    answerDefs[root] = k.def;
  }
  const answered = new Set(runs.map((r) => r.id));
  return { runs, defs: answerDefs, skip: ids.filter((id) => !answered.has(id)) };
}
