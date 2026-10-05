// Bulk › Carousels (docs/BULK_CAROUSELS.md): a photo's state is its SLIDE ROWS — every generations row of
// the batch with params.bulk.itemId === the item and params.carousel (one row per slide, startCarousel
// writes them all first). The item links its carousel's FIRST slide row (bulk_items.generation_id); the
// carousel = every row sharing that row's params.carousel.id. Pure, no React, no IO — bulkDerive's
// itemState, the engine, the monitor and the golden agree through it.
//   · running   — any slide pending / processing ("reading the photo" while every row is pending with
//                 no pose sentence yet: the one Gemini call)
//   · done      — every slide settled and the photo was read (a declined / failed slide counts per photo,
//                 its own Retry is per slide)
//   · failed    — every slide failed AND the reading failed: "Couldn't read the photo …" (nothing was sent
//                 to Atlas), or no slide ever got its sentence (the function died before the reading)
// An item not linked yet (a submit in flight in another tab, a request that died before the link) is
// read from its newest carousel with a slide still pending / processing.

import type { GenRow, ItemRow } from "@/components/bulk/batchEngineCore";
import { isDeclinedReason, readCarouselParams, type CarouselParams } from "@/lib/carousel/types";

export type CarouselSlide = { gen: GenRow; cp: CarouselParams };

type Index = {
  /** carousel id → its slide rows, by idx */
  byCarousel: Map<string, CarouselSlide[]>;
  /** item id → its carousel ids, newest first (by the first row's created_at) */
  byItem: Map<string, string[]>;
};

// one index per gens object (the engine replaces the object on every change)
const cache = new WeakMap<Record<string, GenRow>, Index>();

const itemIdOf = (g: GenRow): string | null => {
  const b = g.params?.bulk;
  return b && typeof b === "object" && typeof (b as { itemId?: unknown }).itemId === "string" ? (b as { itemId: string }).itemId : null;
};

/** The batch's slide rows grouped by carousel and by item (cached per gens object). */
export function carouselIndex(gens: Record<string, GenRow>): Index {
  const hit = cache.get(gens);
  if (hit) return hit;
  const byCarousel = new Map<string, CarouselSlide[]>();
  const itemCarousels = new Map<string, Map<string, number>>();
  for (const gen of Object.values(gens)) {
    const cp = readCarouselParams(gen.params);
    if (!cp) continue;
    const list = byCarousel.get(cp.id);
    if (list) list.push({ gen, cp });
    else byCarousel.set(cp.id, [{ gen, cp }]);
    const itemId = itemIdOf(gen);
    if (itemId) {
      const m = itemCarousels.get(itemId) ?? new Map<string, number>();
      const at = Date.parse(gen.created_at) || 0;
      m.set(cp.id, Math.min(m.get(cp.id) ?? Infinity, at));
      itemCarousels.set(itemId, m);
    }
  }
  for (const list of byCarousel.values()) list.sort((a, b) => a.cp.idx - b.cp.idx);
  const byItem = new Map<string, string[]>();
  for (const [itemId, m] of itemCarousels) byItem.set(itemId, [...m.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id));
  const idx = { byCarousel, byItem };
  cache.set(gens, idx);
  return idx;
}

const live = (s: string) => s === "pending" || s === "processing";

/** "Couldn't read the photo: …" — startCarousel's words when the reading refused / failed (every slide). */
export const isReadingFailure = (error: string | null | undefined): boolean => /^couldn['’]t read the photo/i.test((error ?? "").trim());

export type CarouselPhotoState = "unsent" | "reading" | "running" | "done" | "failed";

export type CarouselItemView = {
  /** the carousel this photo shows (the linked row's; else its newest live one); null = none yet */
  carouselId: string | null;
  /** its slide rows by idx */
  slides: CarouselSlide[];
  /** the planned slide count (the rows' `of`; the rows' count when larger) */
  of: number;
  done: number;
  /** every failed slide (declined included) */
  failed: number;
  /** the failed slides Atlas's filter declined (isDeclinedReason) */
  declined: number;
  /** pending / processing */
  running: number;
  state: CarouselPhotoState;
  /** the reading's reason when the whole photo failed; null otherwise */
  error: string | null;
  /** the linked carousel is not the item's (an unlinked live one found by params.bulk.itemId) */
  unlinked: boolean;
};

/** The carousel a photo shows: the linked row's, else (not linked) its newest carousel with a live slide. */
export function carouselOfItem(it: Pick<ItemRow, "id" | "generation_id">, gens: Record<string, GenRow>): { id: string; unlinked: boolean } | null {
  const linked = it.generation_id ? gens[it.generation_id] : undefined;
  const cp = linked ? readCarouselParams(linked.params) : null;
  if (cp) return { id: cp.id, unlinked: false };
  if (it.generation_id && linked) return null; // linked to a row that is not a slide: not ours to read
  const idx = carouselIndex(gens);
  for (const id of idx.byItem.get(it.id) ?? []) {
    if ((idx.byCarousel.get(id) ?? []).some((s) => live(s.gen.status))) return { id, unlinked: true };
  }
  return null;
}

/** A photo's carousel, counted (see the header). Pure. */
export function carouselItemView(it: Pick<ItemRow, "id" | "generation_id">, gens: Record<string, GenRow>): CarouselItemView {
  const which = carouselOfItem(it, gens);
  const slides = which ? (carouselIndex(gens).byCarousel.get(which.id) ?? []) : [];
  let done = 0;
  let failed = 0;
  let declined = 0;
  let running = 0;
  let of = slides.length;
  for (const s of slides) {
    of = Math.max(of, s.cp.of);
    if (s.gen.status === "completed") done++;
    else if (s.gen.status === "failed") {
      failed++;
      if (isDeclinedReason(s.gen.error)) declined++;
    } else running++;
  }
  let state: CarouselPhotoState;
  let error: string | null = null;
  if (!slides.length) state = "unsent";
  else if (running > 0) {
    // every slide waiting on the reading: pending, no pose sentence yet
    state = slides.every((s) => s.gen.status === "pending" && !s.cp.sentence) ? "reading" : "running";
  } else if (failed === slides.length && (slides.some((s) => isReadingFailure(s.gen.error)) || slides.every((s) => !s.cp.sentence))) {
    state = "failed";
    error = slides.find((s) => isReadingFailure(s.gen.error))?.gen.error ?? slides[0].gen.error ?? "failed";
  } else state = "done";
  return { carouselId: which?.id ?? null, slides, of, done, failed, declined, running, state, error, unlinked: which?.unlinked ?? false };
}

/** The item's display state for bulkDerive.itemState, or null when the item has no carousel (the generic
 *  rules apply: unsent / its own error). Pure. */
export function carouselDisplay(it: Pick<ItemRow, "id" | "generation_id">, gens: Record<string, GenRow>): "generating" | "done" | "failed" | null {
  const v = carouselItemView(it, gens);
  if (v.state === "unsent") return null;
  // the reading and the slides at Atlas are one running photo (the server holds it from its first row)
  if (v.state === "reading" || v.state === "running") return "generating";
  return v.state;
}

/** "6 of 8 slides" · "8 slides" · "2 declined" … — the row's count words. Pure. */
export function slidesLine(v: CarouselItemView): string {
  const parts: string[] = [];
  if (v.state === "reading") parts.push("reading the photo");
  else if (v.state === "running") parts.push(`${v.done} of ${v.of} slides`);
  else if (v.state === "done") parts.push(`${v.done} ${v.done === 1 ? "slide" : "slides"}`);
  if (v.state !== "failed") {
    if (v.declined > 0) parts.push(`${v.declined} declined`);
    if (v.failed - v.declined > 0) parts.push(`${v.failed - v.declined} failed`);
  }
  return parts.join(" · ");
}

/** The row's status word and tone (the swap monitor's tones): queued (not sent) · sending (this tab's submit)
 *  · reading · generating · done · failed; "never sent" on a cancelled batch. Pure. */
export function carouselStatus(v: CarouselItemView, sending: boolean, cancelled: boolean): { word: string; tone: "ok" | "run" | "wait" | "bad" } {
  if (sending) return { word: "sending", tone: "run" };
  switch (v.state) {
    case "reading":
      return { word: "reading", tone: "run" };
    case "running":
      return { word: "generating", tone: "run" };
    case "done":
      return { word: "done", tone: "ok" };
    case "failed":
      return { word: "failed", tone: "bad" };
    default:
      return cancelled ? { word: "never sent", tone: "wait" } : { word: "queued", tone: "wait" };
  }
}

/** A slide's state for its tile: running (pending / processing) · done · declined (Atlas's filter, after the
 *  automatic retry) · failed. Pure. */
export function slideTileState(s: CarouselSlide): "run" | "done" | "declined" | "failed" {
  if (s.gen.status === "completed") return "done";
  if (s.gen.status === "failed") return isDeclinedReason(s.gen.error) ? "declined" : "failed";
  return "run";
}

/** The photo counts the monitor shows (photos, not slides): done · running (sent, not settled, or this tab
 *  sending) · queued (not sent) · failed — and `unsent` (no carousel, no error). Pure. */
export type CarouselPhotoCounts = { total: number; done: number; running: number; queued: number; failed: number; unsent: number; slidesDone: number; declined: number; slidesFailed: number };
export function carouselCounts(items: readonly ItemRow[], gens: Record<string, GenRow>, transient: Record<string, string>): CarouselPhotoCounts {
  const c: CarouselPhotoCounts = { total: items.length, done: 0, running: 0, queued: 0, failed: 0, unsent: 0, slidesDone: 0, declined: 0, slidesFailed: 0 };
  for (const it of items) {
    const v = carouselItemView(it, gens);
    c.slidesDone += v.done;
    if (v.state !== "failed") {
      c.declined += v.declined;
      c.slidesFailed += v.failed - v.declined;
    }
    if (transient[it.id]) c.running++;
    else if (v.state === "done") c.done++;
    else if (v.state === "failed" || (v.state === "unsent" && (it.status === "failed" || !!it.error))) c.failed++;
    else if (v.state === "unsent") {
      c.queued++;
      c.unsent++;
    } else c.running++;
  }
  return c;
}
