// Pure derivations over batch state (no React, no IO) — shared by the Bulk
// staging grid and the Batch monitor, and unit-testable in isolation.
//
// Display-state precedence is the legacy monitor's contract, moved verbatim:
// transient client action > generation row (DB truth once submitted) > item row
// (caption lifecycle).

import type { BatchRow, GenRow, ItemRow } from "@/components/bulk/batchEngineCore";
import { carouselDisplay, carouselIndex, carouselItemView } from "@/components/bulk/carouselRowView";
import { SWAP_PROMPT_SEC } from "@/lib/bulkSwap";
import { CAROUSEL_USD_PER_SLIDE, readCarouselParams } from "@/lib/carousel/types";
import { readUpscaleParams } from "@/lib/jobs";
import { estSwapSeconds, estSwapUsd, gpuUsd } from "@/lib/pricing";

export type DisplayState =
  | "pending"
  | "captioned"
  | "captioning"
  | "analyzing" // a Wan clip with Gemini (/api/bulk/analyze-wan) — transient, like captioning
  | "submitting"
  | "queued"
  | "generating"
  | "done"
  | "failed";

export function itemState(
  it: ItemRow,
  gens: Record<string, GenRow>,
  transient: Record<string, string>,
): DisplayState {
  const t = transient[it.id];
  if (t) return t as DisplayState; // "captioning" | "analyzing" | "submitting"
  const gen = it.generation_id ? gens[it.generation_id] : undefined;
  // a Bulk › Carousels photo: its state is its carousel's slide rows (carouselRowView) — the linked row
  // is only the first slide; an unlinked photo with a live carousel (another tab's submit) reads it too
  if (gen ? readCarouselParams(gen.params) !== null : carouselIndex(gens).byItem.has(it.id)) {
    const c = carouselDisplay(it, gens);
    if (c) return c;
  }
  if (gen) {
    if (gen.status === "completed") return "done";
    if (gen.status === "failed") return "failed";
    if (gen.status === "processing") return "generating";
    return "queued";
  }
  if (it.status === "failed") return "failed";
  if (it.error) return "failed"; // submit failed before a gen row existed
  if (it.prompt) return "captioned";
  return "pending";
}

const ACTIVE: DisplayState[] = ["captioning", "analyzing", "submitting", "queued", "generating"];

export function isSettled(s: DisplayState): boolean {
  return s === "done" || s === "failed";
}

// ── per-source grouping ──
// Repeats expand into consecutive bulk_items rows sharing a source_url; the
// monitor shows ONE row per source with n result slots, so a source maps to
// its n items client-side. Order = first idx.

export type SlotView = { state: DisplayState; gen?: GenRow; item: ItemRow };

export type SourceGroup = {
  sourceUrl: string;
  items: ItemRow[];
  slots: SlotView[];
  state: "ready" | "running" | "done" | "failed";
  doneCount: number;
  failedCount: number;
  firstIdx: number;
  firstPrompt: string | null;
  error: string | null;
  /** avg seconds across the group's completed gens (undefined until one) */
  avgSec?: number;
  /** earliest created_at (ms) among the group's still-active gens */
  activeSince?: number;
};

export function groupBySource(
  items: ItemRow[],
  gens: Record<string, GenRow>,
  transient: Record<string, string>,
  // Phase Z6: video batches group PER ITEM — a pair's identity is
  // (video, ref image, settings), so two pairs sharing a driving video must
  // NOT merge into one row the way image repeats do. Wan clips batches too:
  // the same clip twice is two videos (the caller passes isVideoBatch).
  perItem = false,
): SourceGroup[] {
  const bySource = new Map<string, ItemRow[]>();
  for (const it of items) {
    const key = perItem ? it.id : it.source_url;
    const list = bySource.get(key);
    if (list) list.push(it);
    else bySource.set(key, [it]);
  }
  const groups: SourceGroup[] = [];
  for (const list of bySource.values()) {
    const sourceUrl = list[0].source_url;
    const slots: SlotView[] = list.map((it) => ({
      state: itemState(it, gens, transient),
      gen: it.generation_id ? gens[it.generation_id] : undefined,
      item: it,
    }));
    const doneCount = slots.filter((s) => s.state === "done").length;
    const failedCount = slots.filter((s) => s.state === "failed").length;
    const anyActive = slots.some((s) => ACTIVE.includes(s.state));
    const state: SourceGroup["state"] = anyActive
      ? "running"
      : failedCount > 0
        ? "failed"
        : doneCount === slots.length && slots.length > 0
          ? "done"
          : "ready";
    const durations = slots
      .map((s) => genDurationSec(s.gen))
      .filter((d): d is number => d != null);
    const activeStarts = slots
      .filter((s) => s.gen && s.gen.status !== "completed" && s.gen.status !== "failed")
      .map((s) => new Date(s.gen!.created_at).getTime());
    const failedSlot = slots.find((s) => s.state === "failed");
    groups.push({
      sourceUrl,
      items: list,
      slots,
      state,
      doneCount,
      failedCount,
      firstIdx: list[0].idx,
      // any sibling's prompt — they're identical by the atomic-caption
      // contract, and sibling 0 specifically may predate a heal
      firstPrompt: list.find((it) => it.prompt)?.prompt ?? null,
      error: failedSlot ? (failedSlot.gen?.error ?? failedSlot.item.error) : null,
      avgSec: durations.length
        ? durations.reduce((a, b) => a + b, 0) / durations.length
        : undefined,
      activeSince: activeStarts.length ? Math.min(...activeStarts) : undefined,
    });
  }
  groups.sort((a, b) => a.firstIdx - b.firstIdx);
  return groups;
}

/** subtle in-tile activity word for a running group (Daniel: "prompting" etc.) */
export function groupActivityLabel(g: SourceGroup): string | undefined {
  const has = (s: DisplayState) => g.slots.some((x) => x.state === s);
  if (has("captioning")) return "prompting";
  if (has("analyzing")) return "analyzing";
  if (has("submitting")) return "queueing";
  if (has("generating")) return "rendering";
  if (has("queued")) return "queued";
  return undefined;
}

// ── batch-level counts (item-level, matching the monitor's four cards) ──

export type Counts = { done: number; running: number; queued: number; failed: number; total: number };

export function batchCounts(
  items: ItemRow[],
  gens: Record<string, GenRow>,
  transient: Record<string, string>,
): Counts {
  const c: Counts = { done: 0, running: 0, queued: 0, failed: 0, total: items.length };
  for (const it of items) {
    const s = itemState(it, gens, transient);
    if (s === "done") c.done++;
    else if (s === "failed") c.failed++;
    else if (s === "captioning" || s === "analyzing" || s === "submitting" || s === "generating") c.running++;
    else c.queued++; // pending | captioned | queued
  }
  return c;
}

/** cancelled-batch language (Addendum 05): in-flight jobs still land; the
 *  rest was never submitted — absent work, not pending work. */
export function cancelledBreakdown(
  items: ItemRow[],
  gens: Record<string, GenRow>,
): { inFlight: number; neverSubmitted: number } {
  let inFlight = 0;
  let neverSubmitted = 0;
  for (const it of items) {
    const s = itemState(it, gens, {});
    if (s === "queued" || s === "generating") inFlight++;
    else if (!isSettled(s)) neverSubmitted++;
  }
  return { inFlight, neverSubmitted };
}

/** compact relative time for the drawer's "when" column */
export function relTime(iso: string, now = Date.now()): string {
  const d = now - new Date(iso).getTime();
  if (d < 90_000) return "now";
  if (d < 3_600_000) return `${Math.round(d / 60_000)} min ago`;
  if (d < 86_400_000) return `${Math.round(d / 3_600_000)}h ago`;
  if (d < 172_800_000) return "yesterday";
  if (d < 7 * 86_400_000) return `${Math.round(d / 86_400_000)} days ago`;
  return new Date(iso).toLocaleDateString();
}

// ── timing / ETA ──
// Per item there is no observable progress (RunPod) — the aggregate is where
// certainty lives. ETA = rolling average over the most recent ≤10 completed
// gens; hidden (undefined) until 3 have completed. Always an estimate: `~`.

function genDurationSec(gen?: GenRow): number | null {
  if (!gen || gen.status !== "completed" || !gen.completed_at) return null;
  return (new Date(gen.completed_at).getTime() - new Date(gen.created_at).getTime()) / 1000;
}

export type Timing = {
  startedAt: number | null;
  elapsedSec: number | null;
  avgSec: number | null;
  etaSec: number | null;
};

export function batchTiming(
  batch: BatchRow | null,
  items: ItemRow[],
  gens: Record<string, GenRow>,
  counts: Counts,
  now: number,
): Timing {
  const startedAt = batch ? new Date(batch.created_at).getTime() : null;
  const settled = counts.done + counts.failed;
  const active =
    settled < counts.total && counts.total > 0 && batch?.status !== "cancelled";
  const elapsedSec = startedAt ? Math.max(0, (now - startedAt) / 1000) : null;
  const done = Object.values(gens)
    .filter((g) => g.status === "completed" && g.completed_at)
    .sort((a, b) => new Date(b.completed_at!).getTime() - new Date(a.completed_at!).getTime())
    .slice(0, 10);
  const durations = done
    .map((g) => genDurationSec(g))
    .filter((d): d is number => d != null);
  const avgSec = durations.length
    ? durations.reduce((a, b) => a + b, 0) / durations.length
    : null;
  let etaSec: number | null = null;
  if (active && avgSec != null && counts.done >= 3) {
    const remaining = counts.total - settled;
    const lanes = Math.max(1, counts.running);
    etaSec = (remaining * avgSec) / lanes;
  }
  return { startedAt, elapsedSec: active ? elapsedSec : null, avgSec, etaSec };
}

// ── cost (client-side estimate; refunds are automatic on failure) ──
// unit comes from each gen's params.creditCost where present (frozen at
// submit), falling back to the current app-wide cost for not-yet-submitted
// items. `spent` nets refunds out, matching the designer's ask.
// Wan clips batches charge no credits (BYOK): their cost is two dollar
// figures instead — atlasUsd (the user's own Atlas key) and analysisUsd
// (Gemini, the app's OpenRouter key).
// Photos (swap) batches charge no credits either: app spend, in dollars — RunPod's GPU seconds
// and Gemini's prompts (docs/BULK_SWAP.md).
// Upscale batches charge no credits (BYOK): Σ seconds × $0.003 on the user's own Atlas key
// (docs/BULK_UPSCALE.md).

export type CostInfo = {
  unit: number;
  spent: number;
  refunded: number;
  projected: number;
  balanceAfter: number | null;
  /** Wan batches only: ≈ $ on the user's own Atlas key — Σ params.atlasUsd over the
   *  batch's generations that have not failed (a retried clip counts once) */
  atlasUsd?: number;
  /** Wan batches only: Gemini's analysis of the clips (app spend) — Σ bulk_items.params.analysisUsd */
  analysisUsd?: number;
  /** Photos (swap) batches only, app spend in dollars: swapGpuUsd + swapPromptUsd */
  swapUsd?: number;
  /** RunPod, per photo: its linked generation's params.gpuSeconds × $0.00044 once completed with
   *  them (exact); estSwapUsd(steps, batch) while it is still to run or has no seconds; 0 for a
   *  failed photo and, on a cancelled batch, for one never submitted */
  swapGpuUsd?: number;
  /** Gemini's prompts: Σ params.promptMeta.usd over every generation of the batch (a retried
   *  photo's earlier attempts included — each one was written and paid) */
  swapPromptUsd?: number;
  /** how many photos swapGpuUsd prices by the estimate (0 = every figure is exact) */
  swapEstimated?: number;
  /** Upscale batches only: ≈ $ on the user's own Atlas key — per clip, its linked row's
   *  params.atlasUsd (the server's: ffmpeg's length × the rate), else the row's sourceSeconds ×
   *  the rate, else (not sent yet) the clip's own measure × the batch's rate; 0 for a failed clip
   *  (Atlas bills no failed task) and, on a cancelled batch, for one never sent */
  upscaleUsd?: number;
  /** the seconds upscaleUsd prices (Σ over the same clips) — "n clips · total length" */
  upscaleSeconds?: number;
  /** how many clips upscaleUsd prices from the client's measure or not at all (not sent yet;
   *  0 = every figure is the server's) — the cost line says "≈" while > 0 */
  upscaleEstimated?: number;
  /** Carousels batches only: carouselAtlasUsd (the user's Atlas key) + carouselReadUsd (Gemini, app) */
  carouselUsd?: number;
  /** ≈ $ on the user's own Atlas key: Σ params.atlasUsd over the batch's carousel slide rows that have
   *  not failed (a blocked slide is never billed), + slides × $0.028 for each photo not sent yet (0 on a
   *  cancelled batch) */
  carouselAtlasUsd?: number;
  /** the readings (one Gemini call per photo, app spend): Σ params.analysisUsd over every slide row (a
   *  re-read photo's earlier reading included — it was paid) */
  carouselReadUsd?: number;
  /** the slides carouselAtlasUsd prices (the non-failed rows + the planned slides of the unsent photos) */
  carouselSlides?: number;
  /** how many photos carouselAtlasUsd prices by the plan (not sent yet; 0 = every figure is the rows') */
  carouselEstimated?: number;
};

/** What a photos batch's estimates need: its steps and images per photo (SwapBatchParams). */
export type SwapCostBasis = { steps: number; batch: number };
/** What an upscale batch's estimate needs: its rate per output second (UpscaleBatchParams). */
export type UpscaleCostBasis = { usdPerSecond: number };
/** What a carousels batch's estimate needs: its slides per photo (slideCount of its plan). */
export type CarouselCostBasis = { slides: number };

const posUsd = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function batchCost(
  items: ItemRow[],
  gens: Record<string, GenRow>,
  counts: Counts,
  unitFallback: number,
  balance: number | null,
  cancelled = false,
  wan = false,
  /** a photos (swap) batch: its steps / batch (see CostInfo.swapUsd) */
  swap?: SwapCostBasis | null,
  /** an upscale batch: its rate (see CostInfo.upscaleUsd) */
  upscale?: UpscaleCostBasis | null,
  /** a carousels batch: its slides per photo (see CostInfo.carouselUsd) */
  carousel?: CarouselCostBasis | null,
): CostInfo {
  if (carousel) {
    let atlas = 0;
    let read = 0;
    let slides = 0;
    for (const g of Object.values(gens)) {
      if (!readCarouselParams(g.params)) continue;
      read += posUsd(g.params?.analysisUsd);
      if (g.status === "failed") continue; // a blocked / refused slide is never billed
      atlas += posUsd(g.params?.atlasUsd) || CAROUSEL_USD_PER_SLIDE;
      slides++;
    }
    let estimated = 0;
    for (const it of items) {
      if (cancelled) break; // never sent, never will be
      if (carouselItemView(it, gens).state !== "unsent" || itemState(it, gens, {}) === "failed") continue;
      atlas += carousel.slides * CAROUSEL_USD_PER_SLIDE;
      slides += carousel.slides;
      estimated++;
    }
    return {
      unit: 0,
      spent: 0,
      refunded: 0,
      projected: 0,
      balanceAfter: balance,
      carouselUsd: atlas + read,
      carouselAtlasUsd: atlas,
      carouselReadUsd: read,
      carouselSlides: slides,
      carouselEstimated: estimated,
    };
  }
  if (upscale) {
    let usd = 0;
    let seconds = 0;
    let estimated = 0;
    for (const it of items) {
      const gen = it.generation_id ? gens[it.generation_id] : undefined;
      if (itemState(it, gens, {}) === "failed") continue; // a refusal, a failed task: nothing billed
      if (!gen && cancelled) continue; // never submitted, never will be
      const up = gen ? readUpscaleParams(gen.params) : null;
      const rowSecs = up?.sourceSeconds ?? 0;
      const stamped = gen ? posUsd(gen.params?.atlasUsd) : 0;
      if (stamped > 0 || rowSecs > 0) {
        usd += stamped > 0 ? stamped : rowSecs * (up?.usdPerSecond || upscale.usdPerSecond);
        seconds += rowSecs;
        continue;
      }
      const own = posUsd(it.params?.seconds);
      usd += own * upscale.usdPerSecond;
      seconds += own;
      estimated++;
    }
    return {
      unit: 0,
      spent: 0,
      refunded: 0,
      projected: 0,
      balanceAfter: balance,
      upscaleUsd: usd,
      upscaleSeconds: seconds,
      upscaleEstimated: estimated,
    };
  }
  if (swap) {
    let gpu = 0;
    let estimated = 0;
    const est = estSwapUsd(swap.steps, swap.batch);
    for (const it of items) {
      const gen = it.generation_id ? gens[it.generation_id] : undefined;
      const s = itemState(it, gens, {});
      if (s === "failed") continue; // nothing we can price: a refusal, a failed job
      if (!gen && cancelled) continue; // never submitted, never will be
      const secs = gen?.status === "completed" ? posUsd(gen.params?.gpuSeconds) : 0;
      if (secs > 0) gpu += gpuUsd(secs);
      else {
        gpu += est;
        estimated++;
      }
    }
    let prompt = 0;
    for (const g of Object.values(gens)) {
      const meta = g.params?.promptMeta;
      if (meta && typeof meta === "object") prompt += posUsd((meta as { usd?: unknown }).usd);
    }
    return {
      unit: 0,
      spent: 0,
      refunded: 0,
      projected: 0,
      balanceAfter: balance,
      swapUsd: gpu + prompt,
      swapGpuUsd: gpu,
      swapPromptUsd: prompt,
      swapEstimated: estimated,
    };
  }
  if (wan) {
    let atlasUsd = 0;
    for (const g of Object.values(gens)) if (g.status !== "failed") atlasUsd += posUsd(g.params?.atlasUsd);
    let analysisUsd = 0;
    for (const it of items) analysisUsd += posUsd(it.params?.analysisUsd);
    return { unit: 0, spent: 0, refunded: 0, projected: 0, balanceAfter: balance, atlasUsd, analysisUsd };
  }
  let charged = 0;
  let refunded = 0;
  let unitSeen: number | null = null;
  for (const g of Object.values(gens)) {
    const u = Number((g.params as { creditCost?: unknown } | null)?.creditCost);
    const unit = Number.isFinite(u) && u > 0 ? u : unitFallback;
    unitSeen = unitSeen ?? unit;
    if (g.status === "failed") refunded += unit;
    else charged += unit;
  }
  const unit = unitSeen ?? unitFallback;
  // Cancelled batches never submit the remainder — the projection is just
  // what was actually charged (refunds already netted).
  const notSubmitted = cancelled ? 0 : counts.total - Object.keys(gens).length;
  const projected = charged + Math.max(0, notSubmitted) * unit;
  return {
    unit,
    spent: charged,
    refunded,
    projected,
    balanceAfter: balance != null ? balance - Math.max(0, projected - charged) : null,
  };
}

// ── formatting ──

export function shortId(id: string | null | undefined): string {
  return id ? id.slice(0, 4) : "····";
}

/** live elapsed, mm:ss */
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** settled duration, one decimal */
export function fmtDur(sec: number): string {
  return `${sec.toFixed(1)}s`;
}

export function fmtEta(sec: number): string {
  if (sec < 90) return `~${Math.max(5, Math.round(sec / 5) * 5)} s left`;
  return `~${Math.round(sec / 60)} min left`;
}

// ── Wan batch monitor (redesign 2026-09 §5 R2) ──

/** "about N min left": the mean elapsed (created → completed) of the batch's DONE items ×
 *  ⌈remaining ÷ lanes⌉ (lanes = WAN_SUBMIT_PARALLEL), in seconds — null until one is done or
 *  when nothing remains. Pure. */
export function wanEtaSec(
  items: ItemRow[],
  gens: Record<string, GenRow>,
  counts: Counts,
  lanes: number,
): number | null {
  const durations: number[] = [];
  for (const it of items) {
    const d = genDurationSec(it.generation_id ? gens[it.generation_id] : undefined);
    if (d != null) durations.push(d);
  }
  const remaining = counts.total - counts.done - counts.failed;
  if (!durations.length || remaining <= 0) return null;
  const mean = durations.reduce((a, b) => a + b, 0) / durations.length;
  return mean * Math.ceil(remaining / Math.max(1, lanes));
}

/** Photos (swap) batches: "about N min left" — the mean elapsed (created → completed: Gemini's
 *  prompt + RunPod) of the batch's DONE photos, else the warm-worker estimate (estSwapSeconds +
 *  Gemini's ≈ 20 s), × ⌈remaining ÷ lanes⌉ (lanes = SWAP_SUBMIT_PARALLEL), in seconds — null when
 *  nothing remains. A cold worker's first minutes are not in the estimate. Pure. */
export function swapEtaSec(
  items: ItemRow[],
  gens: Record<string, GenRow>,
  counts: Counts,
  basis: SwapCostBasis,
  lanes: number,
): number | null {
  const remaining = counts.total - counts.done - counts.failed;
  if (remaining <= 0) return null;
  const durations: number[] = [];
  for (const it of items) {
    const d = genDurationSec(it.generation_id ? gens[it.generation_id] : undefined);
    if (d != null) durations.push(d);
  }
  const per = durations.length
    ? durations.reduce((a, b) => a + b, 0) / durations.length
    : estSwapSeconds(basis.steps, basis.batch) + SWAP_PROMPT_SEC;
  return per * Math.ceil(remaining / Math.max(1, lanes));
}

/** A completed generation's elapsed seconds (created → completed), else null. */
export function genElapsedSec(gen?: GenRow): number | null {
  return genDurationSec(gen);
}

/** Gemini's match for a Wan clip, as one line: "Aria → the woman walking past the storefront ·
 *  keeps the man on the ledge" (the item's params.analysis — assignments[].target, keep[]);
 *  null when the clip was not analyzed. Pure and defensive (a field may be absent). */
export function wanMatchLine(itemParams: unknown, characterName: string): string | null {
  const o = itemParams && typeof itemParams === "object" ? (itemParams as Record<string, unknown>) : {};
  const res = o.analysis && typeof o.analysis === "object" ? (o.analysis as Record<string, unknown>) : null;
  const an = res?.analysis && typeof res.analysis === "object" ? (res.analysis as Record<string, unknown>) : null;
  if (!an) return null;
  const strs = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()) : [];
  const targets = (Array.isArray(an.assignments) ? an.assignments : [])
    .map((a) => (a && typeof a === "object" ? (a as Record<string, unknown>).target : null))
    .filter((t): t is string => typeof t === "string" && t.trim() !== "")
    .map((t) => t.trim());
  const keep = strs(an.keep);
  const who = characterName || "The character";
  const parts: string[] = [];
  if (targets.length) parts.push(`${who} → ${targets.join(" · ")}`);
  if (keep.length) parts.push(`keeps ${keep.join(", ")}`);
  return parts.length ? parts.join(" · ") : `${who} → the person in the clip`;
}

/** Carousels batches: "about N min left" — per photo, the mean elapsed (its first slide's insert → its
 *  last slide's completion: the reading + the slides at Atlas) of the batch's DONE photos, else the
 *  estimate (≈ 100 s a slide, 4 slides of a photo at a time: ⌈slides ÷ 4⌉ × 100 s), × ⌈remaining ÷
 *  lanes⌉ (lanes = CAROUSEL_SUBMIT_PARALLEL), in seconds — null when nothing remains. Pure. */
export function carouselEtaSec(
  items: ItemRow[],
  gens: Record<string, GenRow>,
  counts: Counts,
  basis: CarouselCostBasis,
  lanes: number,
): number | null {
  const remaining = counts.total - counts.done - counts.failed;
  if (remaining <= 0) return null;
  const durations: number[] = [];
  for (const it of items) {
    const v = carouselItemView(it, gens);
    if (v.state !== "done") continue;
    const starts = v.slides.map((s) => Date.parse(s.gen.created_at)).filter(Number.isFinite);
    const ends = v.slides.map((s) => (s.gen.completed_at ? Date.parse(s.gen.completed_at) : NaN)).filter(Number.isFinite);
    if (starts.length && ends.length) durations.push((Math.max(...ends) - Math.min(...starts)) / 1000);
  }
  const per = durations.length
    ? durations.reduce((a, b) => a + b, 0) / durations.length
    : Math.ceil(Math.max(1, basis.slides) / CAROUSEL_SLIDES_AT_ONCE) * CAROUSEL_SLIDE_SEC;
  return per * Math.ceil(remaining / Math.max(1, lanes));
}
/** ≈ one Nano Banana slide, submit → mirrored (the ETA's estimate before a photo is done) */
export const CAROUSEL_SLIDE_SEC = 100;
/** startCarousel submits a photo's slides 4 at a time */
export const CAROUSEL_SLIDES_AT_ONCE = 4;
