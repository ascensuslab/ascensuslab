// The batch engine, framework-free. One EngineCore per batch lives in a
// module-level registry, so the run loop belongs to the browser realm, not to
// a screen: navigating Bulk ⇄ Batch monitor mid-run never interrupts or
// restarts it, and the `running` guard is realm-wide — at most one loop per
// batch per tab, by construction. Two TABS (or one tab reloaded mid-run — the
// old realm's sent requests still finish on the server) are not covered by it:
// since 2026-09-26 generate-wan claims each clip server-side (one submitter per
// item; the loser answers { skipped, claimed }), and submitDue below skips a clip
// that already has a live generation, linked or not.
//
// Only Wan 3.0 clips batches run (kind "wan", docs/CHARACTERS_BULK_WAN.md
// §8.4): two phases in runWan — Gemini's analysis per clip (3 in flight, only
// when the batch asked for it), then one Wan submit per clip (2 in flight) on
// the user's own Atlas key. Phase results flow through values returned by each
// call, never re-read from UI state mid-run.
// Bulk › Photos batches (kind "swap", docs/BULK_SWAP.md) run too: ONE phase in
// runSwap — one /api/bulk/generate-swap per photo (8 in flight; each ≈ 25 s:
// Gemini writes the prompt on the server, then RunPod), claimed server-side like
// generate-wan. Their rows settle through the 6 s reconcile fallback AND a 3 s
// poll of /api/swap/status (pollSwap — the useBatchEngine hook drives both), which
// also carries the worker's live progress into gens[*].params.progress.
// Bulk › Upscale batches (kind "upscale", docs/BULK_UPSCALE.md) run too: ONE phase
// in runUpscale — one /api/bulk/generate-upscale per clip (8 in flight; each
// downloads and measures the clip, then Atlas's submit on the user's own key),
// claimed server-side like generate-wan. Their rows are Atlas rows ("atlas:" —
// wanSettle): they settle through the 6 s reconcile fallback (reconcile's isWanRow
// takes params.upscale rows) and Realtime, like a Wan clip — no extra poll (no
// live progress to carry; docs/BULK_UPSCALE.md "Settling").
// Bulk › Carousels batches (kind "carousel", docs/BULK_CAROUSELS.md) run too: ONE phase in
// runCarousel — one /api/bulk/generate-carousel per photo (2 in flight: each reads the photo with
// Gemini, then fans out up to 20 Nano Banana submits on the user's own key), claimed server-side
// like generate-wan. A photo is MANY rows (one per slide, params.carousel); its state is theirs
// (carouselRowView via bulkDerive.itemState). Slide rows are Atlas rows: they settle like upscale's.
// Every other batch is READ here, never run: old image batches (the caption →
// submit loop went with the image pipeline, 2026-09-26 — tag
// image-pipeline-final) and old SKY pairs batches (2026-09-24). Their monitor
// hydrates, polls the reconcile sweep and zips like before; runLoop only says
// why it stops.

import { createClient } from "@/lib/supabase/client";
import { parallel } from "@/lib/parallel";
import { isCarouselBatch, isSwapBatch, isUpscaleBatch, isWanBatch } from "@/lib/bulkKind";
import type { WanBatchParams, WanItemParams } from "@/lib/bulkWan";
import { swapGradedUrls, type SwapBatchParams, type SwapItemParams } from "@/lib/bulkSwap";
import type { UpscaleBatchParams, UpscaleItemParams } from "@/lib/bulkUpscale";
import type { CarouselBatchParams, CarouselItemParams } from "@/lib/bulkCarousel";
import { CAROUSEL_USD_PER_SLIDE, planSlides, readPlan, slideName } from "@/lib/carousel/types";
import { carouselItemView } from "@/components/bulk/carouselRowView";
import { UPSCALE_USD_PER_SECOND } from "@/lib/pricing";
import { itemState, isSettled } from "@/components/bulk/bulkDerive";

export type BatchParams = {
  templateId?: string;
  templateName?: string;
  trigger?: string;
  features?: string;
  hfUrl?: string;
  strength?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  turboLoraStrength?: number;
  aspect?: string;
  width?: number;
  height?: number;
  mp?: number;
  denoise?: number;
  repeats?: number;
  // Old SKY video (pairs) batches (retired 2026-09-24) — still stored, read
  // only so the monitor can render them. kind absent = image batch.
  kind?: string;
  wanLoraUrl?: string;
  wanLoraStrength?: number;
  poseStrength?: number;
  poseEnd?: number;
  costPerItem?: number;
  // frames batches: captured-frame url → the ORIGINAL video it was scrubbed
  // from (remote/board-sent videos only). Cosmetic provenance — lets
  // Send-to-Board show the video as the row's input instead of the frame.
  frameOrigins?: Record<string, string>;
} & Partial<Omit<WanBatchParams, "kind" | "costPerItem">> // Wan clips batches (kind "wan")
  & Partial<Omit<SwapBatchParams, "kind" | "costPerItem">> // Photos batches (kind "swap", docs/BULK_SWAP.md)
  & Partial<Omit<UpscaleBatchParams, "kind" | "costPerItem">> // Upscale batches (kind "upscale", docs/BULK_UPSCALE.md)
  & Partial<Omit<CarouselBatchParams, "kind" | "costPerItem" | "photos">>; // Carousels batches (kind "carousel", docs/BULK_CAROUSELS.md)

export type BatchRow = {
  id: string;
  name: string | null;
  total: number;
  status: string; // preparing | running | done | cancelled
  params: BatchParams | null;
  created_at: string;
};

export type ItemRow = {
  id: string;
  idx: number;
  source_url: string; // image batches: source image · video batches: DRIVING VIDEO
  width: number | null; // video batches: the pair's OUTPUT preset dims
  height: number | null;
  prompt: string | null;
  status: string; // pending | captioned | failed (failed = caption failed)
  error: string | null;
  generation_id: string | null;
  // Phase Z6 — video pairs (null on image batches / pre-migration rows)
  pair_url: string | null; // the character reference image
  fps: number | null;
  max_seconds: number | null;
  // Bulk Wan (phase-ac) — a clip's own data; read for Wan, swap and upscale batches only
  // (WAN_ITEM_COLS), absent on every other batch. A swap item's: SwapItemParams; an upscale
  // clip's: UpscaleItemParams; a carousel photo's: CarouselItemParams.
  params?: (WanItemParams & SwapItemParams & UpscaleItemParams & CarouselItemParams) | null;
};

export type GenRow = {
  id: string;
  batch_id: string | null;
  status: string; // pending | processing | completed | failed
  prompt: string | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
  params: Record<string, unknown> | null;
  /** "atlas:<prediction>" once sent (read since 2026-10-04: a carousel slide's lightbox tells queued from
   *  generating by it); absent on optimistic rows */
  provider_job_id?: string | null;
};

const GEN_COLS =
  "id, batch_id, status, prompt, image_urls, error, created_at, completed_at, params, provider_job_id";
const ITEM_COLS =
  "id, idx, source_url, width, height, prompt, status, error, generation_id, pair_url, fps, max_seconds";
/** a Wan (or swap, or upscale) batch's items also carry bulk_items.params (phase-ac — none can
 *  exist without that column, so image batches keep reading ITEM_COLS on any database) */
const WAN_ITEM_COLS = `${ITEM_COLS}, params`;
/** batches whose items carry bulk_items.params */
const hasItemParams = (p: unknown): boolean => isWanBatch(p) || isSwapBatch(p) || isUpscaleBatch(p) || isCarouselBatch(p);
export const FALLBACK_MS = 6000;
const WAN_ANALYZE_PARALLEL = 8; // Gemini calls in flight (each ≈ 10–20 s, app spend) — 8 since 2026-09-26 (Daniel)
export const WAN_SUBMIT_PARALLEL = 8; // Wan submits in flight (each downloads the clip and uploads to Atlas) — 8 since 2026-09-26 (Daniel)
export const WAN_NO_KEY_NOTICE = "Save your Atlas key first — Account menu";
/** Photos: generate-swap calls in flight (each ≈ 25 s — Gemini writes the prompt, then the RunPod
 *  submit); RunPod's own queue takes it from there */
export const SWAP_SUBMIT_PARALLEL = 8;
/** Photos: the /api/swap/status poll while any swap row of the batch runs (the Studio's
 *  SWAP_POLL_MS), ≤ SWAP_STATUS_IDS ids a call (the route's cap) */
export const SWAP_POLL_MS = 3000;
const SWAP_STATUS_IDS = 20;
/** Upscale: generate-upscale calls in flight (each downloads + measures the clip, then the Atlas
 *  submit — seconds, not minutes); Atlas's own queue takes it from there */
export const UPSCALE_SUBMIT_PARALLEL = 8;
/** Carousels: generate-carousel calls in flight — each reads its photo (Gemini) and then submits up to
 *  20 slides to Atlas 4 at a time on the user's own key, so 2 photos keep ≤ 8 Atlas calls in flight */
export const CAROUSEL_SUBMIT_PARALLEL = 2;
/** An old image batch can't be resumed (its monitor offers no Resume / Retry anyway). */
const IMAGES_REMOVED_NOTICE = "This image batch can't be resumed — the image pipeline was removed on 2026-09-26.";

const GEN_RANK: Record<string, number> = { pending: 0, processing: 1, completed: 2, failed: 2 };

/** A swap generations row (params.swap is an object) — swapSettle's isSwapRow, client-side. */
const isSwapGen = (g: GenRow): boolean => {
  const sw = g.params?.swap;
  return !!sw && typeof sw === "object" && !Array.isArray(sw);
};
const inFlight = (g: GenRow): boolean => g.status === "pending" || g.status === "processing";

/** The item ids with a pending / processing generation (params.bulk.itemId, written by
 *  startWanJob / startSwapJob / startUpscaleJob) — the same rule as generate-wan's, generate-swap's
 *  and generate-upscale's second belt (2026-09-26). */
function liveItemIds(gens: Record<string, GenRow>): Set<string> {
  const out = new Set<string>();
  for (const g of Object.values(gens)) {
    if (g.status !== "pending" && g.status !== "processing") continue;
    const bulk = g.params?.bulk;
    if (bulk && typeof bulk === "object" && "itemId" in bulk && typeof bulk.itemId === "string") out.add(bulk.itemId);
  }
  return out;
}

export type EngineSnap = {
  batch: BatchRow | null;
  notFound: boolean;
  items: ItemRow[];
  gens: Record<string, GenRow>;
  transient: Record<string, string>;
  running: boolean;
  zipping: boolean;
  zipProgress: { label: string; pct: number } | null;
  notice: string | null;
};

const EMPTY_SNAP: Omit<EngineSnap, "batch"> & { batch: null } = {
  batch: null,
  notFound: false,
  items: [],
  gens: {},
  transient: {},
  running: false,
  zipping: false,
  zipProgress: null,
  notice: null,
};

export class EngineCore {
  readonly batchId: string;
  private snap: EngineSnap = { ...EMPTY_SNAP };
  private listeners = new Set<() => void>();
  private cancelFlag = false;
  /** survives navigation: the settle→PATCH-done write fires once per batch */
  private doneMarked = false;
  /** pollSwap: one call at a time; where the next call starts when more than 20 rows run */
  private polling = false;
  private pollCursor = 0;

  constructor(batchId: string) {
    this.batchId = batchId;
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): EngineSnap => this.snap;

  private patch(p: Partial<EngineSnap>) {
    this.snap = { ...this.snap, ...p };
    for (const fn of this.listeners) fn();
  }

  mergeGen = (row: GenRow) => {
    const cur = this.snap.gens[row.id];
    // Never let an optimistic/stale status downgrade a further-along one.
    if (cur && GEN_RANK[cur.status] > GEN_RANK[row.status]) return;
    this.patch({ gens: { ...this.snap.gens, [row.id]: { ...cur, ...row } } });
  };

  private setItemPatch(id: string, p: Partial<ItemRow>) {
    this.patch({
      items: this.snap.items.map((it) => (it.id === id ? { ...it, ...p } : it)),
    });
  }

  private markTransient(id: string, v: string | null) {
    const next = { ...this.snap.transient };
    if (v) next[id] = v;
    else delete next[id];
    this.patch({ transient: next });
  }

  /** true while any item is non-terminal — drives the fallback poll + ticks.
   *  On a CANCELLED batch only gen-backed work counts (jobs already queued
   *  still finish); never-submitted items stay "queued" forever and must not
   *  keep the poll alive. */
  hasActive(): boolean {
    const cancelled = this.snap.batch?.status === "cancelled";
    return this.snap.items.some((it) => {
      const s = itemState(it, this.snap.gens, {});
      if (isSettled(s)) return false;
      if (cancelled) return s === "queued" || s === "generating";
      return true;
    });
  }

  // Authoritative refetch — also what the run loop uses between phases.
  fetchAll = async (): Promise<{ items: ItemRow[]; gens: Record<string, GenRow> }> => {
    const supabase = createClient();
    const itemsQuery = (cols: string) =>
      supabase.from("bulk_items").select(cols).eq("batch_id", this.batchId).order("idx");
    const wanCols = hasItemParams(this.snap.batch?.params); // known after hydrate
    const [{ data: b }, { data: its }, { data: gs }] = await Promise.all([
      supabase.from("bulk_batches").select("*").eq("id", this.batchId).maybeSingle(),
      itemsQuery(wanCols ? WAN_ITEM_COLS : ITEM_COLS),
      supabase.from("generations").select(GEN_COLS).eq("batch_id", this.batchId),
    ]);
    let itemList = (its ?? []) as unknown as ItemRow[];
    // a Wan / swap batch seen for the first time by this read: its items again, with their params
    if (!wanCols && b && hasItemParams(b.params)) {
      itemList = ((await itemsQuery(WAN_ITEM_COLS)).data ?? []) as unknown as ItemRow[];
    }
    const genMap: Record<string, GenRow> = {};
    for (const g of (gs ?? []) as GenRow[]) genMap[g.id] = g;
    const merged = { ...this.snap.gens };
    for (const g of Object.values(genMap)) {
      const cur = merged[g.id];
      if (!cur || GEN_RANK[g.status] >= GEN_RANK[cur.status]) merged[g.id] = { ...cur, ...g };
    }
    this.patch({
      ...(b ? { batch: b as BatchRow } : {}),
      items: itemList,
      gens: merged,
    });
    return { items: itemList, gens: genMap };
  };

  /** batch-row lookup on mount; flags notFound for the screen to handle.
   *  Hydrate first, reconcile after (2026-09-26): the rows render from a first fetchAll while the
   *  sweep runs beside it; once both are done fetchAll runs again (after the first resolved, so an
   *  older read never lands last). The promise still resolves only after that post-sweep read, so
   *  the caller's auto-resume decides on exactly the state it saw before. */
  hydrate = async (): Promise<boolean> => {
    const { data: b } = await createClient()
      .from("bulk_batches")
      .select("*")
      .eq("id", this.batchId)
      .maybeSingle();
    if (!b) {
      this.patch({ notFound: true });
      return false;
    }
    this.patch({ batch: b as BatchRow, notFound: false });
    const swept = fetch("/api/reconcile", { method: "POST" }).catch(() => {});
    await this.fetchAll();
    await swept;
    await this.fetchAll();
    return true;
  };

  reconcile = async () => {
    await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
    await this.fetchAll();
  };

  /** Plain (auto-resume, Resume): runs whatever is missing. `retry` (the user's "Retry n failed"):
   *  also re-sends the Wan clips / photos / upscale clips whose latest generation failed — each one a
   *  new paid prediction (the user's Atlas key; for a photo, Gemini + RunPod on the app's), so a plain
   *  run never does. Only Wan, photos and upscale batches run: an old SKY or image batch stops with a
   *  notice (its rows stay viewable). */
  runLoop = async (opts?: { retry?: boolean }) => {
    if (this.snap.running) return;
    this.cancelFlag = false;
    this.patch({ running: true, notice: null });
    try {
      const { items: fresh, gens: gens0 } = await this.fetchAll();
      // fetchAll just patched the batch row, so the kind is authoritative here.
      if (this.snap.batch?.params?.kind === "video") {
        this.patch({ notice: "This SKY video batch can't be resumed — the generator was removed." });
        return;
      }
      if (isSwapBatch(this.snap.batch?.params)) {
        await this.runSwap(fresh, gens0, opts?.retry === true);
        return;
      }
      if (isUpscaleBatch(this.snap.batch?.params)) {
        await this.runUpscale(fresh, gens0, opts?.retry === true);
        return;
      }
      if (isCarouselBatch(this.snap.batch?.params)) {
        await this.runCarousel(fresh, gens0, opts?.retry === true);
        return;
      }
      if (!isWanBatch(this.snap.batch?.params)) {
        this.patch({ notice: IMAGES_REMOVED_NOTICE });
        return;
      }
      await this.runWan(fresh, gens0, opts?.retry === true);
    } finally {
      this.patch({ running: false });
    }
  };

  /** A Wan 3.0 clips batch (§8.4), inside runLoop (which owns `running`):
   *  phase 1 — only when the batch asked for Gemini: every clip without an analysis — never
   *    analyzed, or its analysis failed ("analysis: …": re-run by any run, app spend of ≈ $0.01)
   *    → /api/bulk/analyze-wan, WAN_ANALYZE_PARALLEL at a time, shown as "analyzing";
   *  phase 2 — refetch; every clip that is ready (analyzed when the batch asked for it) and has no
   *    generation yet → /api/bulk/generate-wan, WAN_SUBMIT_PARALLEL at a time. A clip whose latest
   *    generation failed is sent again only by a `retry` run (the user's "Retry n failed"): every
   *    resend is a new paid prediction on the user's Atlas key, so auto-resume, Resume and the poll
   *    never make one (the clip shows failed, with the Retry chip).
   *  A 409 (cancelled elsewhere) stops quietly; a 428 (no Atlas key) stops with a notice and blames
   *  no clip. Nothing here moves credits: Wan is BYOK. */
  private runWan = async (fresh: ItemRow[], gens0: Record<string, GenRow>, retry: boolean) => {
    const analyze = this.snap.batch?.params?.analyze === true;
    const analysisDue = (it: ItemRow) =>
      analyze && !it.params?.analysis && (it.status !== "failed" || (it.error ?? "").startsWith("analysis:"));
    // DB truth: a clip whose analysis failed (status failed) or never landed is never sent
    const submitDue = (it: ItemRow, gens: Record<string, GenRow>, live: Set<string>) => {
      if (it.status === "failed" || (analyze && !it.params?.analysis)) return false;
      // a live generation for this clip, linked or not yet (2026-09-26: a submit in flight writes
      // the link only when it returns, ~10 s — a run in that window re-sent the clip, paid twice)
      if (live.has(it.id)) return false;
      if (!it.generation_id) return true; // never produced a generation row
      if (!retry) return false; // a resend = a new paid prediction: the user's Retry only
      const gen = gens[it.generation_id];
      return !gen || gen.status === "failed"; // generate-wan itself skips a live one
    };

    // Retry-after-settle: a done batch with real work is running again (the next settle re-marks it)
    const live0 = liveItemIds(gens0);
    if (this.snap.batch?.status === "done" && fresh.some((it) => analysisDue(it) || submitDue(it, gens0, live0))) {
      this.doneMarked = false;
      await fetch("/api/bulk/batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: this.batchId, status: "running" }),
      }).catch(() => {});
      if (this.snap.batch) this.patch({ batch: { ...this.snap.batch, status: "running" } });
    }

    // ── phase 1: Gemini's analysis, one call per clip ──
    await parallel(fresh.filter(analysisDue), WAN_ANALYZE_PARALLEL, async (it) => {
      if (this.cancelFlag) return;
      this.markTransient(it.id, "analyzing");
      try {
        const res = await fetch("/api/bulk/analyze-wan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: it.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          this.cancelFlag = true;
          return;
        }
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        this.setItemPatch(it.id, {
          status: "captioned",
          error: null,
          prompt: typeof data.prompt === "string" ? data.prompt : it.prompt,
          params: { ...it.params, analysis: data.analysis, analysisUsd: data.usd },
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.setItemPatch(it.id, { status: "failed", error: msg.startsWith("analysis:") ? msg : `analysis: ${msg}` });
      } finally {
        this.markTransient(it.id, null);
      }
    });
    if (this.cancelFlag) return;

    // ── phase 2: every analysis settled — submit each ready clip ──
    const { items: fresh2, gens: freshGens } = await this.fetchAll();
    const live2 = liveItemIds(freshGens);
    let noKey = false;
    await parallel(fresh2.filter((it) => submitDue(it, freshGens, live2)), WAN_SUBMIT_PARALLEL, async (it) => {
      if (this.cancelFlag || noKey) return;
      this.markTransient(it.id, "submitting");
      try {
        const res = await fetch("/api/bulk/generate-wan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: it.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          // batch cancelled from another tab — stop, don't stamp errors
          this.cancelFlag = true;
          return;
        }
        if (res.status === 428 || data.error === "no_atlas_key") {
          // every further submit would fail the same way: stop, blame no clip
          noKey = true;
          return;
        }
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        // another request holds this clip's claim (another tab, a run before a reload): its own
        // link lands with the next refetch — leave the row as it is (2026-09-26)
        if (data.claimed) return;
        this.setItemPatch(it.id, { generation_id: data.generationId, error: null });
        if (!data.skipped) {
          this.mergeGen({
            id: data.generationId,
            batch_id: this.batchId,
            status: "pending",
            prompt: null,
            image_urls: null,
            error: null,
            created_at: new Date().toISOString(),
            completed_at: null,
            // the Atlas estimate rides along until the real row lands (the cost card reads it)
            params: typeof data.usd === "number" ? { wan: true, atlasUsd: data.usd } : null,
          });
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.setItemPatch(it.id, { error: msg.startsWith("submit:") ? msg : `submit: ${msg}` });
      } finally {
        this.markTransient(it.id, null);
      }
    });
    if (noKey) this.patch({ notice: WAN_NO_KEY_NOTICE });
  };

  /** A Bulk › Photos batch (docs/BULK_SWAP.md), inside runLoop (which owns `running`): ONE phase —
   *  every photo with no generation yet → /api/bulk/generate-swap, SWAP_SUBMIT_PARALLEL at a time,
   *  shown as "submitting" (≈ 25 s each: the server has Gemini write the prompt, then submits to
   *  RunPod). A photo whose latest generation failed is sent again only by a `retry` run (the
   *  user's "Retry n failed": each resend is a new Gemini prompt + RunPod job); one with a live
   *  generation, linked or not (liveItemIds — the server's belt), never. `claimed` (another
   *  request holds the photo) → left alone; `skipped` (a live / finished generation) → linked, and
   *  the batch is read again once the phase ends. A 409 (cancelled elsewhere) stops quietly;
   *  `notConfigured` (RunPod / OpenRouter missing on the server) stops with the server's words and
   *  blames no photo. Nothing here moves credits: swap is the app's spend. */
  private runSwap = async (fresh: ItemRow[], gens0: Record<string, GenRow>, retry: boolean) => {
    const submitDue = (it: ItemRow, gens: Record<string, GenRow>, live: Set<string>) => {
      if (it.status === "failed") return false;
      if (live.has(it.id)) return false; // a submit in flight writes the link only when it returns
      if (!it.generation_id) return true; // never produced a generation row
      if (!retry) return false; // a resend = a new Gemini prompt + RunPod job: the user's Retry only
      const gen = gens[it.generation_id];
      return !gen || gen.status === "failed"; // generate-swap itself skips a live one
    };

    // Retry-after-settle: a done batch with real work is running again (the next settle re-marks it)
    const live0 = liveItemIds(gens0);
    const due = fresh.filter((it) => submitDue(it, gens0, live0));
    if (this.snap.batch?.status === "done" && due.length) {
      this.doneMarked = false;
      await fetch("/api/bulk/batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: this.batchId, status: "running" }),
      }).catch(() => {});
      if (this.snap.batch) this.patch({ batch: { ...this.snap.batch, status: "running" } });
    }

    const bp = this.snap.batch?.params;
    let stop: string | null = null;
    let refetch = false;
    await parallel(due, SWAP_SUBMIT_PARALLEL, async (it) => {
      if (this.cancelFlag || stop) return;
      this.markTransient(it.id, "submitting");
      try {
        const res = await fetch("/api/bulk/generate-swap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: it.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          // batch cancelled from another tab — stop, don't stamp errors
          this.cancelFlag = true;
          return;
        }
        if (data.notConfigured) {
          // every further submit would fail the same way: stop, blame no photo
          stop = typeof data.error === "string" && data.error ? data.error : "Swap isn't set up on the server.";
          return;
        }
        if (!res.ok) {
          // a failed attempt's row (Gemini refused, the submit failed) is linked server-side
          if (typeof data.generationId === "string") refetch = true;
          throw new Error(data.error ?? `HTTP ${res.status}`);
        }
        // another request holds this photo's claim: its own link lands with the next read
        if (data.claimed) return;
        if (data.skipped) {
          this.setItemPatch(it.id, { generation_id: data.generationId, error: null });
          refetch = true;
          return;
        }
        this.setItemPatch(it.id, {
          generation_id: data.generationId,
          error: null,
          params: { ...it.params, ...(typeof data.seed === "number" ? { seed: data.seed } : {}) },
        });
        // the row until Realtime / the next read brings the real one (never over one already here)
        if (!this.snap.gens[data.generationId]) {
          this.mergeGen({
            id: data.generationId,
            batch_id: this.batchId,
            status: "processing", // startSwapJob answers after the stamp
            prompt: null,
            image_urls: null,
            error: null,
            created_at: new Date().toISOString(),
            completed_at: null,
            params: {
              swap: { seed: data.seed, batch: bp?.batch, steps: bp?.steps },
              bulk: { batchId: this.batchId, itemId: it.id, idx: it.idx },
            },
          });
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.setItemPatch(it.id, { error: msg.startsWith("submit:") ? msg : `submit: ${msg}` });
      } finally {
        this.markTransient(it.id, null);
      }
    });
    if (stop) this.patch({ notice: stop });
    if (refetch && !this.cancelFlag) await this.fetchAll();
  };

  /** A Bulk › Upscale batch (docs/BULK_UPSCALE.md), inside runLoop (which owns `running`): ONE phase —
   *  every clip with no generation yet → /api/bulk/generate-upscale, UPSCALE_SUBMIT_PARALLEL at a
   *  time, shown as "submitting" (the server downloads + measures the clip, then submits to Atlas on
   *  the user's own key). A clip whose latest generation failed is sent again only by a `retry` run
   *  (the user's "Retry n failed": each resend is a new paid upscale); one with a live generation,
   *  linked or not (liveItemIds — the server's belt), never. `claimed` (another request holds the
   *  clip) → left alone; `skipped` (a live / finished generation) → linked, and the batch is read
   *  again once the phase ends. A 409 (cancelled elsewhere) stops quietly; a 428 (no active Atlas key)
   *  or `keyRefused` (Atlas refused the key) stops with a notice and blames no clip — the clips not
   *  yet sent wait (Resume after a new key). Nothing here moves credits: upscale is BYOK. */
  private runUpscale = async (fresh: ItemRow[], gens0: Record<string, GenRow>, retry: boolean) => {
    const submitDue = (it: ItemRow, gens: Record<string, GenRow>, live: Set<string>) => {
      if (it.status === "failed") return false;
      if (live.has(it.id)) return false; // a submit in flight writes the link only when it returns
      if (!it.generation_id) return true; // never produced a generation row
      if (!retry) return false; // a resend = a new paid upscale: the user's Retry only
      const gen = gens[it.generation_id];
      return !gen || gen.status === "failed"; // generate-upscale itself skips a live one
    };

    // Retry-after-settle: a done batch with real work is running again (the next settle re-marks it)
    const live0 = liveItemIds(gens0);
    const due = fresh.filter((it) => submitDue(it, gens0, live0));
    if (this.snap.batch?.status === "done" && due.length) {
      this.doneMarked = false;
      await fetch("/api/bulk/batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: this.batchId, status: "running" }),
      }).catch(() => {});
      if (this.snap.batch) this.patch({ batch: { ...this.snap.batch, status: "running" } });
    }

    const bp = this.snap.batch?.params;
    let stop: string | null = null;
    let refetch = false;
    await parallel(due, UPSCALE_SUBMIT_PARALLEL, async (it) => {
      if (this.cancelFlag || stop) return;
      this.markTransient(it.id, "submitting");
      try {
        const res = await fetch("/api/bulk/generate-upscale", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ batchId: this.batchId, itemId: it.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          // batch cancelled from another tab — stop, don't stamp errors
          this.cancelFlag = true;
          return;
        }
        if (res.status === 428 || data.error === "no_atlas_key") {
          // every further submit would fail the same way: stop, blame no clip
          stop = WAN_NO_KEY_NOTICE;
          return;
        }
        if (data.keyRefused) {
          // Atlas refused the key: the same for every clip — stop with its words, blame no clip (the
          // failed row it left is not linked: the clip waits for Resume)
          stop = typeof data.error === "string" && data.error ? data.error : WAN_NO_KEY_NOTICE;
          refetch = true;
          return;
        }
        if (!res.ok) {
          // a failed attempt's row (the submit refused, a stamp that failed) is linked server-side
          if (typeof data.generationId === "string") refetch = true;
          throw new Error(data.error ?? `HTTP ${res.status}`);
        }
        // another request holds this clip's claim: its own link lands with the next read
        if (data.claimed) return;
        if (data.skipped) {
          this.setItemPatch(it.id, { generation_id: data.generationId, error: null });
          refetch = true;
          return;
        }
        const seconds = typeof data.seconds === "number" && data.seconds > 0 ? data.seconds : undefined;
        this.setItemPatch(it.id, {
          generation_id: data.generationId,
          error: null,
          params: { ...it.params, ...(seconds ? { seconds } : {}) },
        });
        // the row until Realtime / the next read brings the real one (never over one already here —
        // a row that settled before this answer landed stays as it is)
        if (!this.snap.gens[data.generationId]) {
          this.mergeGen({
            id: data.generationId,
            batch_id: this.batchId,
            status: "processing", // startUpscaleJob answers after the stamp
            prompt: null,
            image_urls: null,
            error: null,
            created_at: new Date().toISOString(),
            completed_at: null,
            params: {
              upscale: {
                engine: bp?.engine ?? "byteplus",
                resolution: bp?.resolution,
                fps: bp?.fps ?? 60,
                sourceId: null,
                sourceUrl: it.source_url,
                sourceSeconds: seconds ?? null,
                usdPerSecond: bp?.usdPerSecond ?? UPSCALE_USD_PER_SECOND,
              },
              ...(typeof data.usd === "number" ? { atlasUsd: data.usd } : {}),
              creditCost: 0,
              bulk: { batchId: this.batchId, itemId: it.id, idx: it.idx },
            },
          });
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.setItemPatch(it.id, { error: msg.startsWith("submit:") ? msg : `submit: ${msg}` });
      } finally {
        this.markTransient(it.id, null);
      }
    });
    if (stop) this.patch({ notice: stop });
    if (refetch && !this.cancelFlag) await this.fetchAll();
  };

  /** A Bulk › Carousels batch (docs/BULK_CAROUSELS.md), inside runLoop (which owns `running`): ONE phase —
   *  every photo with no carousel yet → /api/bulk/generate-carousel, CAROUSEL_SUBMIT_PARALLEL at a time,
   *  shown as "submitting" (the server reads the photo with Gemini, then submits each slide to Atlas on
   *  the user's own key — the answer comes once every slide is sent). A photo whose carousel FAILED (the
   *  reading refused, or every slide failed before any was read) is sent again only by a `retry` run (the
   *  user's "Retry n failed": a new reading + every slide); a declined / failed slide of a read photo is
   *  never resent here — its own ↺ Retry is per slide (POST /api/carousel/retry). One with a live carousel,
   *  linked or not (liveItemIds — the server's belt), never. `claimed` → left alone; `skipped` → linked,
   *  and the batch is read again once the phase ends. A 409 (cancelled elsewhere) stops quietly; a 428 /
   *  `noKey` (no active Atlas key), `keyRefused` (Atlas refused the key) or `notConfigured` (the reader's
   *  key missing on the server) stops with a notice and blames no photo — the photos not yet sent wait
   *  (Resume after the fix). Nothing here moves credits: Nano Banana is BYOK, the reading app spend. */
  private runCarousel = async (fresh: ItemRow[], gens0: Record<string, GenRow>, retry: boolean) => {
    const submitDue = (it: ItemRow, gens: Record<string, GenRow>, live: Set<string>) => {
      if (it.status === "failed") return false;
      if (live.has(it.id)) return false; // a submit in flight writes the link only when it returns
      if (!it.generation_id) return true; // never produced a carousel
      if (!retry) return false; // a resend = a new reading + every slide: the user's Retry only
      const gen = gens[it.generation_id];
      return !gen || carouselItemView(it, gens).state === "failed"; // generate-carousel itself skips a live one
    };

    // Retry-after-settle: a done batch with real work is running again (the next settle re-marks it)
    const live0 = liveItemIds(gens0);
    const due = fresh.filter((it) => submitDue(it, gens0, live0));
    if (this.snap.batch?.status === "done" && due.length) {
      this.doneMarked = false;
      await fetch("/api/bulk/batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: this.batchId, status: "running" }),
      }).catch(() => {});
      if (this.snap.batch) this.patch({ batch: { ...this.snap.batch, status: "running" } });
    }

    const bp = this.snap.batch?.params;
    const plan = readPlan(bp?.plan);
    const planned = plan ? planSlides(plan) : [];
    let stop: string | null = null;
    let refetch = false;
    await parallel(due, CAROUSEL_SUBMIT_PARALLEL, async (it) => {
      if (this.cancelFlag || stop) return;
      this.markTransient(it.id, "submitting");
      try {
        const res = await fetch("/api/bulk/generate-carousel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: it.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          // batch cancelled from another tab — stop, don't stamp errors
          this.cancelFlag = true;
          return;
        }
        if (res.status === 428 || data.noKey || data.error === "no_atlas_key") {
          // every further submit would fail the same way: stop, blame no photo
          stop = WAN_NO_KEY_NOTICE;
          return;
        }
        if (data.keyRefused || data.notConfigured) {
          // the same for every photo — stop with the server's words, blame no photo (a refused key's
          // failed rows are not linked: the photo waits for Resume)
          stop = typeof data.error === "string" && data.error ? data.error : WAN_NO_KEY_NOTICE;
          refetch = true;
          return;
        }
        if (!res.ok) {
          // a reading that failed links its carousel's first row server-side (the rows show the reason)
          if (typeof data.generationId === "string") refetch = true;
          throw new Error(data.error ?? `HTTP ${res.status}`);
        }
        // another request holds this photo's claim: its own link lands with the next read
        if (data.claimed) return;
        if (data.skipped) {
          this.setItemPatch(it.id, { generation_id: data.generationId, error: null });
          refetch = true;
          return;
        }
        this.setItemPatch(it.id, { generation_id: data.generationId, error: null });
        // the slide rows until Realtime / the next read brings the real ones (never over one already here)
        const ids: string[] = Array.isArray(data.generationIds) ? data.generationIds.filter((x: unknown) => typeof x === "string") : [];
        const carouselId = typeof data.carouselId === "string" ? data.carouselId : null;
        if (carouselId && plan) {
          ids.forEach((id, k) => {
            if (this.snap.gens[id] || !planned[k]) return;
            this.mergeGen({
              id,
              batch_id: this.batchId,
              status: "processing", // startCarousel answers once the slides are submitted
              prompt: null,
              image_urls: null,
              error: null,
              created_at: new Date().toISOString(),
              completed_at: null,
              params: {
                carousel: { id: carouselId, idx: k + 1, of: ids.length, style: planned[k].style, n: planned[k].n, plan, photoUrl: it.source_url, retried: 0 },
                atlasUsd: CAROUSEL_USD_PER_SLIDE,
                creditCost: 0,
                bulk: { batchId: this.batchId, itemId: it.id, idx: it.idx },
              },
            });
          });
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        this.setItemPatch(it.id, { error: msg.startsWith("submit:") ? msg : `submit: ${msg}` });
      } finally {
        this.markTransient(it.id, null);
      }
    });
    if (stop) this.patch({ notice: stop });
    if (refetch && !this.cancelFlag) await this.fetchAll();
  };

  /** Photos batches: GET /api/swap/status for the batch's swap rows still in flight (the hook calls
   *  this every SWAP_POLL_MS). The route settles / refreshes each against RunPod; the answer's
   *  status and live progress land in gens[*].params.progress (a row without progress yet — queued,
   *  a cold worker — drops it), and a row that reached a final status is read again whole (images,
   *  params) and merged like a Realtime event. ≤ 20 ids a call: the submitted rows first, rotating
   *  through them when more than 20 run; the rest are rows still writing their prompt. One call at
   *  a time; a failed call waits for the next tick. A no-op while nothing runs. */
  pollSwap = async () => {
    if (this.polling || !isSwapBatch(this.snap.batch?.params)) return;
    const live = Object.values(this.snap.gens).filter((g) => isSwapGen(g) && inFlight(g));
    if (!live.length) return;
    const submitted = live.filter((g) => g.status === "processing").map((g) => g.id);
    const writing = live.filter((g) => g.status === "pending").map((g) => g.id);
    let ids: string[];
    if (submitted.length > SWAP_STATUS_IDS) {
      const start = this.pollCursor % submitted.length;
      ids = [...submitted.slice(start), ...submitted.slice(0, start)].slice(0, SWAP_STATUS_IDS);
      this.pollCursor = start + SWAP_STATUS_IDS;
    } else {
      ids = [...submitted, ...writing].slice(0, SWAP_STATUS_IDS);
    }
    this.polling = true;
    try {
      const res = await fetch(`/api/swap/status?ids=${ids.join(",")}`, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json().catch(() => null)) as { rows?: unknown } | null;
      const rows = (Array.isArray(body?.rows) ? body.rows : []) as { id?: unknown; status?: unknown; progress?: unknown }[];
      const settled: string[] = [];
      const next = { ...this.snap.gens };
      let changed = false;
      for (const r of rows) {
        if (typeof r.id !== "string" || typeof r.status !== "string") continue;
        const cur = next[r.id];
        if (!cur) continue;
        if (r.status === "completed" || r.status === "failed") {
          settled.push(r.id);
          continue;
        }
        if (!inFlight(cur) || (r.status !== "pending" && r.status !== "processing")) continue;
        const params: Record<string, unknown> = { ...(cur.params ?? {}) };
        const progress = r.progress && typeof r.progress === "object" ? r.progress : undefined;
        if (progress) params.progress = progress;
        else delete params.progress;
        const status = GEN_RANK[r.status] > GEN_RANK[cur.status] ? r.status : cur.status;
        if (status === cur.status && JSON.stringify(cur.params?.progress ?? null) === JSON.stringify(progress ?? null)) continue;
        next[r.id] = { ...cur, status, params };
        changed = true;
      }
      if (changed) this.patch({ gens: next });
      if (settled.length) {
        const { data } = await createClient().from("generations").select(GEN_COLS).in("id", settled);
        for (const g of (data ?? []) as GenRow[]) this.mergeGen(g);
      }
    } catch {
      // offline / a platform error page: the next tick asks again
    } finally {
      this.polling = false;
    }
  };

  /** true while any of the batch's swap rows is pending / processing (drives pollSwap's timer) */
  hasLiveSwap(): boolean {
    return Object.values(this.snap.gens).some((g) => isSwapGen(g) && inFlight(g));
  }

  /** Bulk › Carousels: send ONE declined / failed slide again (the user's ↺ Retry on a slide — POST
   *  /api/carousel/retry, the same prompt, no reading again, a new prediction on the user's key). On
   *  success the row is `processing` again here at once — the one place a failed row moves back: Realtime
   *  and fetchAll never downgrade a settled row (GEN_RANK), so the user's own retry says so itself.
   *  → { ok } or { ok: false, error } (the route's words: 409 still in flight, 428 no key, 502 …). */
  retrySlide = async (generationId: string): Promise<{ ok: true } | { ok: false; error: string }> => {
    try {
      const res = await fetch("/api/carousel/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ generationId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const error = res.status === 428 || data.error === "no_atlas_key" ? WAN_NO_KEY_NOTICE : typeof data.error === "string" && data.error ? data.error : `HTTP ${res.status}`;
        return { ok: false, error };
      }
      const cur = this.snap.gens[generationId];
      if (cur) {
        this.patch({ gens: { ...this.snap.gens, [generationId]: { ...cur, status: "processing", error: null, completed_at: null, image_urls: null } } });
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  };

  cancel = async () => {
    this.cancelFlag = true;
    await fetch("/api/bulk/batch", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: this.batchId, status: "cancelled" }),
    }).catch(() => {});
    this.patch({
      batch: this.snap.batch ? { ...this.snap.batch, status: "cancelled" } : null,
      notice: "Cancelled — nothing further will be submitted; jobs already queued will finish.",
    });
  };

  // When everything settles, flip the batch to done (once, not if cancelled).
  // Called from the hook's settle effect; the once-guard lives here so it
  // survives screen switches.
  maybeMarkDone = () => {
    const { batch, items, gens, running } = this.snap;
    if (running || this.doneMarked) return;
    if (!batch || batch.status !== "running" || items.length === 0) return;
    const allSettled = items.every((it) => isSettled(itemState(it, gens, {})));
    if (!allSettled) return;
    this.doneMarked = true;
    fetch("/api/bulk/batch", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: this.batchId, status: "done" }),
    })
      .then(() => {
        const b = this.snap.batch;
        if (b && b.status === "running") this.patch({ batch: { ...b, status: "done" } });
      })
      .catch(() => {
        this.doneMarked = false;
      });
  };

  downloadZip = async () => {
    const { items, gens, batch } = this.snap;
    const swap = isSwapBatch(batch?.params);
    // one file per result: a video / image batch's first output as <idx>.<ext>; a photos batch's
    // GRADED images only (the raw decodes stay out), as <idx>-<n>.png; a carousels batch: per photo
    // the original first (<idx>-original.<ext>, untouched) then its done slides (<idx>-<style>_<n>.jpg)
    const done = isCarouselBatch(batch?.params)
      ? carouselZipEntries(items, gens)
      : items
          .map((it) => ({ it, gen: it.generation_id ? gens[it.generation_id] : undefined }))
          .filter((x) => x.gen?.status === "completed" && x.gen.image_urls?.[0])
          .flatMap(({ it, gen }) => {
            const idx = String(it.idx + 1).padStart(3, "0");
            if (!swap) return [{ raw: gen!.image_urls![0], name: idx }];
            return swapGradedUrls(gen!).map((raw, n) => ({ raw, name: `${idx}-${n + 1}` }));
          });
    if (done.length === 0 || this.snap.zipping) return;
    this.patch({
      zipping: true,
      notice: null,
      zipProgress: { label: `fetching 0/${done.length}`, pct: 0 },
    });
    try {
      const JSZip = (await import("jszip")).default; // zip code loads on demand
      const zip = new JSZip();
      let failures = 0;
      let fetched = 0;
      await parallel(done, 4, async ({ raw, name }, i) => {
        try {
          // A unique query param dodges BOTH caches that serve CORS-less copies:
          // the browser's opaque <img> entry AND — the real culprit —
          // Cloudflare's edge, which HITs on objects cached before the bucket
          // CORS rule (or from no-Origin <img> loads) and returns them with no
          // access-control-allow-origin. A fresh key forces a MISS → R2 →
          // proper CORS headers. cache: "reload" alone can't reach past the edge.
          const url = `${raw}${raw.includes("?") ? "&" : "?"}cors=${Date.now()}-${i}`;
          let res: Response | null = null;
          for (let attempt = 0; attempt < 3 && !res?.ok; attempt++) {
            if (attempt) await new Promise((r) => setTimeout(r, 400 * attempt));
            res = await fetch(url, { cache: "reload", mode: "cors" }).catch(() => null);
          }
          if (!res?.ok) throw new Error(res ? String(res.status) : "fetch failed");
          // videos ride the same zip — never file an .mp4 as .png
          const ext = raw.match(/\.(png|jpe?g|webp|gif|mp4|webm|mov)(\?|$)/i)?.[1]
            ?? ((res.headers.get("content-type") ?? "").startsWith("video/") ? "mp4" : "png");
          zip.file(`${name}.${ext}`, await res.blob());
        } catch {
          failures++;
        } finally {
          fetched++;
          this.patch({
            zipProgress: {
              label: `fetching ${fetched}/${done.length}`,
              pct: (fetched / done.length) * 70,
            },
          });
        }
      });
      if (Object.keys(zip.files).length === 0) {
        this.patch({
          notice:
            "Couldn't fetch any images for the zip — if images display but won't zip, the R2 bucket needs a CORS rule for this origin.",
        });
        return;
      }
      const blob = await zip.generateAsync({ type: "blob" }, (meta) =>
        this.patch({
          zipProgress: {
            label: `compressing ${Math.round(meta.percent)}%`,
            pct: 70 + meta.percent * 0.3,
          },
        }),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${batch?.name || "bulk"}-${this.batchId.slice(0, 8)}.zip`;
      a.click();
      URL.revokeObjectURL(a.href);
      if (failures > 0) {
        this.patch({
          notice: `${failures} image(s) couldn't be fetched into the zip — still viewable in the rows.`,
        });
      }
    } finally {
      this.patch({ zipping: false, zipProgress: null });
    }
  };
}

/** A carousels batch's zip, in order (exported for the golden): per photo with at least one done slide,
 *  its original (`<idx>-original` — the extension from its URL) then each done slide by idx
 *  (`<idx>-<style>_<n>`, slideName — the mirror's .jpg) — idx 1-based, 3 digits, like the other
 *  batches. */
export function carouselZipEntries(items: readonly ItemRow[], gens: Record<string, GenRow>): { raw: string; name: string }[] {
  const out: { raw: string; name: string }[] = [];
  for (const it of [...items].sort((a, b) => a.idx - b.idx)) {
    const slides = carouselItemView(it, gens).slides.filter((s) => s.gen.status === "completed" && s.gen.image_urls?.[0]);
    if (!slides.length) continue;
    const idx = String(it.idx + 1).padStart(3, "0");
    out.push({ raw: it.source_url, name: `${idx}-original` });
    for (const s of slides) out.push({ raw: s.gen.image_urls![0], name: `${idx}-${slideName(s.cp)}` });
  }
  return out;
}

const registry = new Map<string, EngineCore>();

export function getEngine(batchId: string): EngineCore {
  let core = registry.get(batchId);
  if (!core) {
    core = new EngineCore(batchId);
    registry.set(batchId, core);
  }
  return core;
}
