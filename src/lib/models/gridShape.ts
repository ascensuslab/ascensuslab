// PG-G1 (2026-12-14, walk 7 plan 6 — b-results/playground-models-plan.md): the Playground grid's shape of the one catalog.
// GET /api/models?providers=all&all=1 answered 897 entries, 1.2 MB of JSON (115 kB br): on www its download took
// 207–481 ms beside the page's other reads, and the grid reads only a few fields of each entry. `view=grid` answers
// those fields — every field the catalogue's rows read (catalogView.catalogRows → rowOf, families.versionOfEntry,
// forLineOf, the twins and the groups; the grid golden's recording Proxy pins the list) — with the price cut to the one
// tier a tile shows (the cheapest priced one, catalogView.cheapestTier), and the curated set's order as ids (the
// curated list was a second GET read only for its order). Measured on the snapshot: 357 kB raw, 31 kB br; its rows equal
// the full list's, all of them.
// The default answer of /api/models (no `view`) is untouched: the Studio's pickers, Settings › Models, the model page and
// the MCP read it as before. A grid answer names its shape (GRID_SHAPE); a client of another build, or an answer that
// fails the check below, reads the full list instead (usePlaygroundData) — a tile never draws from a field it lacks.
// No dependencies but the types: the route, the client and the early boot import it.

import type { AnyEntry, CatalogEntry, GpuEntry, LlmEntry, PriceRow, UnifiedListAnswer } from "@/lib/models/types";

/** the `view` value that asks for the grid's shape */
export const GRID_VIEW = "grid";

/** a media entry's fields the grid reads (+ `price`, cut to one tier) */
export const GRID_MEDIA_KEYS = ["provider", "id", "name", "kind", "task", "family", "vendor", "developer", "coverUrl", "added"] as const satisfies readonly (keyof CatalogEntry)[];
/** a chat model's (+ `pricing` prompt / completion, `curated.note`) */
export const GRID_LLM_KEYS = ["provider", "kind", "id", "modelId", "name", "vendor", "context", "vision", "video", "audio", "structuredOutputs", "free", "released"] as const satisfies readonly (keyof LlmEntry)[];
/** a GPU worker: the whole entry (two of them, a few fields each) */
export const GRID_GPU_KEYS = ["provider", "kind", "id", "workerId", "name", "out", "href", "usdPerImage"] as const satisfies readonly (keyof GpuEntry)[];

/** the shape's name: the fields it carries — a client that expects other fields reads the full list */
export const GRID_SHAPE = `grid1|media:${GRID_MEDIA_KEYS.join(",")},price.rows[].unit+usd|llm:${GRID_LLM_KEYS.join(",")},pricing.prompt+completion,curated.note|gpu:${GRID_GPU_KEYS.join(",")}`;

export type GridPriceRow = Pick<PriceRow, "unit" | "usd">;
export type GridMedia = Pick<CatalogEntry, (typeof GRID_MEDIA_KEYS)[number]> & { price: { rows: GridPriceRow[] } };
export type GridLlm = Pick<LlmEntry, (typeof GRID_LLM_KEYS)[number]> & { pricing: Pick<LlmEntry["pricing"], "prompt" | "completion">; curated?: { note?: string } };
export type GridGpu = Pick<GpuEntry, (typeof GRID_GPU_KEYS)[number]>;
/** one entry of the grid's answer */
export type GridEntry = GridMedia | GridLlm | GridGpu;

/** GET /api/models?providers=…&all=1&view=grid */
export type GridListAnswer = Omit<UnifiedListAnswer, "models"> & {
  models: GridEntry[];
  view: typeof GRID_VIEW;
  shape: string;
  /** the curated set's ids, in its order (what GET /api/models?providers=… answers, as ids) */
  curatedIds: string[];
};

/** the one tier a tile shows: the cheapest priced one (usd > 0; the first of equals, as catalogView.cheapestTier) — none
 *  priced → no tier (the tile says the price comes before it runs) */
export function gridPriceOf(rows: readonly GridPriceRow[]): { rows: GridPriceRow[] } {
  const priced = rows.filter((r) => r.usd > 0);
  if (!priced.length) return { rows: [] };
  const t = priced.reduce((a, b) => (b.usd < a.usd ? b : a));
  return { rows: [{ unit: t.unit, usd: t.usd }] };
}

const pick = <T extends object, K extends keyof T>(e: T, keys: readonly K[]): Pick<T, K> => {
  const o = {} as Pick<T, K>;
  // a field the entry leaves out stays out (an `added` the snapshot does not know), as in the full answer
  for (const k of keys) if (k in e) o[k] = e[k];
  return o;
};

/** an entry of the one catalog in the grid's shape. Pure. */
export function gridEntryOf(e: AnyEntry): GridEntry {
  if (e.kind === "llm") {
    const o: GridLlm = { ...pick(e, GRID_LLM_KEYS), pricing: { prompt: e.pricing.prompt, completion: e.pricing.completion } };
    if (e.curated) o.curated = e.curated.note === undefined ? {} : { note: e.curated.note };
    return o;
  }
  if (e.kind === "gpu") return pick(e, GRID_GPU_KEYS);
  return { ...pick(e, GRID_MEDIA_KEYS), price: gridPriceOf(e.price.rows) };
}

/** the grid's answer from the full list and the curated set. Pure. */
export function gridAnswerOf(models: readonly AnyEntry[], curated: readonly AnyEntry[], rest: Omit<UnifiedListAnswer, "models" | "count">): GridListAnswer {
  return { ...rest, models: models.map(gridEntryOf), count: models.length, view: GRID_VIEW, shape: GRID_SHAPE, curatedIds: curated.map((e) => e.id) };
}

// ── the client's check: every entry whole for its kind, else the full list is read ─────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => typeof v === "string";
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const bool = (v: unknown) => typeof v === "boolean";
const optStr = (v: unknown) => v === undefined || str(v);

/** one entry carries every field the grid reads, of the right type (pure) */
export function isGridEntry(v: unknown): v is GridEntry {
  if (!isObj(v) || !str(v.id) || !str(v.name)) return false;
  if (v.kind === "llm")
    return (
      str(v.modelId) && str(v.vendor) && num(v.context) && bool(v.vision) && bool(v.video) && bool(v.audio) && bool(v.structuredOutputs) && bool(v.free) &&
      isObj(v.pricing) && num(v.pricing.prompt) && num(v.pricing.completion) && optStr(v.released) && (v.curated === undefined || (isObj(v.curated) && optStr(v.curated.note)))
    );
  if (v.kind === "gpu") return str(v.workerId) && str(v.href) && num(v.usdPerImage);
  if (v.kind !== "video" && v.kind !== "image" && v.kind !== "audio") return false;
  return (
    str(v.task) && str(v.family) && str(v.vendor) && bool(v.developer) && (v.coverUrl === null || optStr(v.coverUrl)) && optStr(v.added) &&
    isObj(v.price) && Array.isArray(v.price.rows) && v.price.rows.every((r) => isObj(r) && num(r.usd) && str(r.unit))
  );
}

/** why `v` is not a grid answer of THIS build: the first part that fails — the first broken entry by its id — or null
 *  when it is one (pure; the client's one warning names it, so a walk sees a fallback) */
export function gridAnswerFault(v: unknown): string | null {
  if (!isObj(v)) return v === null ? "no answer" : "not an object";
  if (v.view !== GRID_VIEW) return "view";
  if (v.shape !== GRID_SHAPE) return "shape";
  if (!Array.isArray(v.models)) return "models";
  const bad = v.models.find((e) => !isGridEntry(e));
  if (bad !== undefined) return `entry ${isObj(bad) && str(bad.id) ? bad.id : "(no id)"}`;
  if (!Array.isArray(v.curatedIds) || !v.curatedIds.every(str)) return "curatedIds";
  return null;
}

/** a grid answer of THIS build's shape, every entry whole, the curated ids strings (pure) — anything else: the caller
 *  reads the full list */
export function isGridAnswer(v: unknown): v is GridListAnswer {
  return gridAnswerFault(v) === null;
}
