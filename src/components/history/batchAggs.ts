// The old Bulk batches as History lists them (bulk_batches + the aggregates of their generations): fetchBatchList +
// aggsOf (aggregateGens). History reads a batch's aggregates only once its list reaches it (OP11). The app no longer
// writes bulk_batches rows (the MCP's carousel batch tools still do); the old ones keep rendering.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { gpuUsd } from "@/lib/pricing";
import { pageAll, readTopRows } from "@/lib/pageAll";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const posNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export type BatchAgg = {
  id: string;
  name: string | null;
  total: number;
  status: string;
  /** bulk_batches.params as stored (a Wan / Photos / Upscale / Carousels batch's frozen inputs) */
  params: Record<string, unknown> | null;
  created_at: string;
  done: number;
  failed: number;
  running: number; // gen-backed, non-terminal
  thumbs: string[];
  /** Wan and upscale batches: Σ params.atlasUsd of the non-failed generations (the user's Atlas key)
   *  — an upscale batch's "$x on the Atlas key" (sent clips only; no estimate for what is not sent) */
  atlasUsd?: number;
  /** Wan batches: Σ params.analysisUsd (Gemini, app spend) */
  analysisUsd?: number;
  /** Photos (swap) batches: the graded images of the completed generations (a photo gives 1–3; up to 4 on older batches) */
  images?: number;
  /** Photos (swap) batches, app spend so far: Σ gpuSeconds × $0.00044 of the completed
   *  generations + Σ promptMeta.usd of every generation (Gemini) — no estimate for what still runs */
  swapUsd?: number;
  /** Carousels batches: the done slides (completed slide rows of each photo's newest carousel) */
  slides?: number;
};

export type AggGen = {
  batch_id: string;
  status: string;
  image_urls: string[] | null;
  atlasUsd?: unknown;
  analysisUsd?: unknown;
  /** swap rows (Bulk › Photos): images per photo, the worker's outputs, RunPod seconds, Gemini's cost */
  swapBatch?: unknown;
  swapOutputs?: unknown;
  gpuSeconds?: unknown;
  promptUsd?: unknown;
  /** carousel slide rows (Bulk › Carousels): the carousel's id and the photo (bulk item) it belongs to */
  carouselId?: unknown;
  itemId?: unknown;
};
/** the generations columns a batch row aggregates (the Wan costs and the swap figures as JSON
 *  paths — the rest of params stays on the server) */
const AGG_GEN_COLS =
  "batch_id, status, image_urls, atlasUsd:params->atlasUsd, analysisUsd:params->analysisUsd, " +
  "swapBatch:params->swap->batch, swapOutputs:params->swapOutputs, gpuSeconds:params->gpuSeconds, promptUsd:params->promptMeta->usd, " +
  "carouselId:params->carousel->>id, itemId:params->bulk->>itemId";
export type Agg = {
  done: number;
  failed: number;
  running: number;
  thumbs: string[];
  atlasUsd: number;
  analysisUsd: number;
  images: number;
  swapUsd: number;
  slides: number;
};
/** A completed swap row's graded images: the worker's "output" outputs, else params.swap.batch,
 *  else half its image_urls (graded first, then raw) — swapGradedUrls' rule, on the JSON paths. */
function gradedCount(g: AggGen): number {
  const outs = Array.isArray(g.swapOutputs)
    ? g.swapOutputs.filter((o) => (obj(o).prefix === "output" || obj(o).prefix === "final") && typeof obj(o).url === "string").length
    : 0;
  if (outs) return outs;
  const n = Number(g.swapBatch);
  if (Number.isInteger(n) && n > 0) return Math.min(n, g.image_urls?.length ?? n);
  return Math.ceil((g.image_urls?.length ?? 0) / 2);
}
/** per batch: done / failed / running counts, ≤ 5 thumbs, the Wan costs, and the swap figures
 *  (exported for scripts/swap-bulk-golden.mts). A carousels batch (its rows carry a carousel id): the
 *  counts are PHOTOS — per photo its newest carousel (the rows come in created_at order): running while
 *  any slide runs, failed when every slide failed, else done — and `slides` = the done slides of those
 *  carousels; its atlasUsd / analysisUsd are the slide rows' sums as for any Atlas row. */
export function aggregateGens(gens: readonly AggGen[]): Map<string, Agg> {
  const agg = new Map<string, Agg>();
  // carousels: batch → item → its newest carousel id, and carousel → its slide statuses
  const newest = new Map<string, Map<string, string>>();
  const slideStatus = new Map<string, string[]>();
  for (const g of gens) {
    let a = agg.get(g.batch_id);
    if (!a) {
      a = { ...EMPTY_AGG, thumbs: [] };
      agg.set(g.batch_id, a);
    }
    // a swap row: params.swap.batch is a number (the JSON path is null on every other row)
    const swap = g.swapBatch !== null && g.swapBatch !== undefined;
    if (typeof g.carouselId === "string" && g.carouselId) {
      const it = typeof g.itemId === "string" && g.itemId ? g.itemId : `carousel:${g.carouselId}`;
      const m = newest.get(g.batch_id) ?? new Map<string, string>();
      m.set(it, g.carouselId);
      newest.set(g.batch_id, m);
      const st = slideStatus.get(g.carouselId) ?? [];
      st.push(g.status);
      slideStatus.set(g.carouselId, st);
    }
    if (g.status === "completed") {
      a.done++;
      // a swap row's image_urls[0] is its first GRADED image (the worker orders them graded first)
      if (a.thumbs.length < 5 && g.image_urls?.[0]) a.thumbs.push(g.image_urls[0]);
      if (swap) {
        a.images += gradedCount(g);
        a.swapUsd += gpuUsd(posNum(g.gpuSeconds));
      }
    } else if (g.status === "failed") a.failed++;
    else a.running++;
    if (g.status !== "failed") a.atlasUsd += posNum(g.atlasUsd); // failed runs are never billed
    a.analysisUsd += posNum(g.analysisUsd);
    if (swap) a.swapUsd += posNum(g.promptUsd); // Gemini wrote (and billed) every attempt's prompt
  }
  // a carousels batch counts photos, not rows
  for (const [batchId, items] of newest) {
    const a = agg.get(batchId);
    if (!a) continue;
    a.done = 0;
    a.failed = 0;
    a.running = 0;
    a.slides = 0;
    for (const cid of items.values()) {
      const st = slideStatus.get(cid) ?? [];
      a.slides += st.filter((x) => x === "completed").length;
      if (st.some((x) => x === "pending" || x === "processing")) a.running++;
      else if (st.length && st.every((x) => x === "failed")) a.failed++;
      else a.done++;
    }
  }
  return agg;
}
const EMPTY_AGG: Agg = { done: 0, failed: 0, running: 0, thumbs: [], atlasUsd: 0, analysisUsd: 0, images: 0, swapUsd: 0, slides: 0 };

/** a listed batch before its aggregates (bulk_batches' own columns) */
export type BatchRow = Omit<BatchAgg, "done" | "failed" | "running" | "thumbs">;

/** The newest `limit` batches (optionally only those since `sinceIso`), their own rows only — cheap (≤ 40 rows). History
 *  reads the aggregates of a batch only once its list reaches it (OP11, `aggsOf`). `supabase`: the session's client — the
 *  browser's, or the server's for GET /api/history/read (lib/history/read.ts). `more`: every page came back whole
 *  (readTopRows' full; the length cannot tell once a duplicate was dropped). */
export async function fetchBatchList(supabase: SupabaseClient, limit: number, sinceIso?: string): Promise<{ list: BatchRow[]; more: boolean }> {
  // archived batches stay off the list; the generations aggregate is per listed batch, so it needs no filter. In pages
  // past PostgREST's 1,000-row clamp (readTopRows): History asks 40 × its scale
  const { data: batches, error, full } = await readTopRows(limit, (from, to) => {
    let q = supabase.from("bulk_batches").select("id, name, total, status, params, created_at").is("archived_at", null);
    if (sinceIso) q = q.gte("created_at", sinceIso);
    return q.order("created_at", { ascending: false }).range(from, to);
  });
  if (error) throw new Error(error.message);
  return { list: (batches ?? []) as BatchRow[], more: full };
}

/** The aggregates of these batches (an id with no generations gets the empty one). */
export async function aggsOf(ids: readonly string[]): Promise<Map<string, Agg>> {
  if (!ids.length) return new Map();
  const supabase = createClient();
  // paged past the PostgREST 1,000-row clamp — 30 batches can own more (History reads 100); hitting the clamp blanks
  // History's newest rows. Three pages asked at once (live: 2–3 pages, 1.6 s one after the other; History draws
  // nothing until the last lands); joined in page order, so aggregateGens sees the same order
  const gens = await pageAll<AggGen>((from, to) =>
    supabase
      .from("generations")
      .select(AGG_GEN_COLS)
      .in("batch_id", [...ids])
      .order("created_at")
      .range(from, to)
      .returns<AggGen[]>(),
    1000,
    20,
    3,
  );
  return aggsFor(ids, aggregateGens(gens));
}

/** every asked id answered: its aggregate, or the empty one when it owns no rows — History waits at a batch until it is
 *  answered, so an id left out would hold the list there for good (pure; history:ui pins it) */
export function aggsFor(ids: readonly string[], agg: ReadonlyMap<string, Agg>): Map<string, Agg> {
  const out = new Map<string, Agg>();
  for (const id of ids) out.set(id, agg.get(id) ?? EMPTY_AGG);
  return out;
}

/** a listed batch with its aggregates, or with the empty ones while they are not read */
export const withAgg = (b: BatchRow, a: Agg | undefined): BatchAgg => ({ ...b, ...(a ?? EMPTY_AGG) });
