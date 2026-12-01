// The Carousel engine of the Image Studio (CB1, 2026-12-01 — the owner: "i think we should move the carousel to a engine
// inside image studio" → "yeah lets just do that"). PURE: no React, no network — StudioPlay, the /studio/carousel
// redirect, Trending's hand-offs and scripts/character-swap-golden.mts read it.
//
// Carousel = Character swap in bulk over a carousel's slides: the place holds the slides IN ORDER (≤ SWAP_BULK_MAX), one
// press = one run of the Character swap workflow per slide (its takes = Tries), exactly BK1's bulk press, and every run of
// the press carries ONE set: params.studio.carousel = { set, slide (1-based), of }. The strip keeps each slide its own try
// (tagged "S i/n"); the try view's Carousel section shows the set in slide order, downloads it as one zip (slide-01.jpg…,
// the original files) and puts its source slides back in the bar. An old run without the stamp reads as no set.

import { CAROUSEL_ENGINE, swapBody, type CarouselStamp, type SwapRequest } from "@/lib/studio/characterSwap";
import type { StudioPic } from "@/lib/studio/play";

export type { CarouselStamp };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** a Trending item's id (lib/trending/shape.ts ITEM_ID_RE — kept here so this file stays free of the trending lib) */
const ITEM_ID_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200}$/;

/** a run's params.studio.carousel read back; anything else (an old run, a plain swap) → null. Pure. */
export function readCarouselStamp(studio: unknown): CarouselStamp | null {
  const c = studio && typeof studio === "object" ? (studio as { carousel?: unknown }).carousel : null;
  if (!c || typeof c !== "object" || Array.isArray(c)) return null;
  const o = c as Record<string, unknown>;
  const set = typeof o.set === "string" && UUID_RE.test(o.set) ? o.set.toLowerCase() : null;
  const of = typeof o.of === "number" && Number.isInteger(o.of) && o.of >= 1 && o.of <= 100 ? o.of : null;
  const slide = typeof o.slide === "number" && Number.isInteger(o.slide) && o.slide >= 1 && of !== null && o.slide <= of ? o.slide : null;
  return set && of !== null && slide !== null ? { set, slide, of } : null;
}

/** a slide's tag in the bar, by its place: "Slide 2/5" */
export const placeSlideTag = (i: number, n: number): string => `Slide ${i + 1}/${n}`;
/** a slide's small tag on its tile in the strip: "S 2/5" */
export const stripSlideTag = (c: Pick<CarouselStamp, "slide" | "of">): string => `S ${c.slide}/${c.of}`;

/** a Carousel press's bodies: one Character swap run per slide, in order, each stamped with the set and its slide. Pure. */
export function carouselPressBodies(
  places: readonly { place: StudioPic; size: string }[],
  base: Omit<SwapRequest, "id" | "place" | "size" | "reuse" | "from" | "engine" | "carousel">,
  id: () => string,
  set: string,
): ReturnType<typeof swapBody>[] {
  const of = places.length;
  return places.map((p, i) => swapBody({ ...base, id: id(), place: p.place, size: p.size, engine: CAROUSEL_ENGINE, carousel: { set, slide: i + 1, of } }));
}

// ── a set read from the strip ──
/** a try of the strip as the set needs it: its run, when it was made, its stamp */
export type SetTry = { id: string; at: number; set?: CarouselStamp | null };
/** one slide of a set: its runs, the newest first (a Swap again of a slide is a newer run of it) */
export type SetSlide = { slide: number; runs: string[] };
export type CarouselSet = { set: string; of: number; slides: SetSlide[]; loaded: number };
/** the set's slides in order, from the tries read so far (a slide none of whose runs is read yet has no runs: "k of n
 *  loaded"). Pure. */
export function carouselSetOf(tries: readonly SetTry[], set: string): CarouselSet | null {
  const mine = tries.filter((t) => t.set?.set === set);
  if (!mine.length) return null;
  const of = Math.max(...mine.map((t) => t.set!.of));
  const slides: SetSlide[] = Array.from({ length: of }, (_, k) => ({
    slide: k + 1,
    runs: mine.filter((t) => t.set!.slide === k + 1).sort((a, b) => b.at - a.at).map((t) => t.id),
  }));
  return { set, of, slides, loaded: slides.filter((s) => s.runs.length > 0).length };
}
/** the run a slide shows: the one on show when it is one of the slide's (a try picked), else its newest run that made
 *  its picture, else its newest. Pure. */
export function slideRunOf(s: SetSlide, shownRun: string | null, done: (runId: string) => boolean): string | null {
  if (shownRun && s.runs.includes(shownRun)) return shownRun;
  return s.runs.find(done) ?? s.runs[0] ?? null;
}

/** the zip's files: each slide's picture in slide order, named slide-01.<its own extension>… (the original files, never
 *  re-encoded — the zip holds what storage holds). Pure. */
export function carouselZipFiles(results: readonly { slide: number; url: string }[]): { url: string; name: string }[] {
  const ext = (u: string) => (/\.([a-z0-9]{2,5})$/i.exec(decodeURIComponent(u.split(/[?#]/)[0].split("/").pop() ?? ""))?.[1] ?? "jpg").toLowerCase();
  const width = Math.max(2, String(Math.max(0, ...results.map((r) => r.slide))).length);
  return [...results].sort((a, b) => a.slide - b.slide).map((r) => ({ url: r.url, name: `slide-${String(r.slide).padStart(width, "0")}.${ext(r.url)}` }));
}

// ── the hand-offs ──
/** a Trending carousel's id handed over (`?carousel=`): its id, without a picture's "#n"; null = not one */
export function handedCarousel(raw: string | null | undefined): string | null {
  const id = (raw ?? "").trim().split("#")[0];
  return id && ITEM_ID_RE.test(id) ? id : null;
}
/** /studio/images?engine=carousel&carousel=<Trending id>&for=<character> — the Image Studio on the Carousel engine with that
 *  carousel's slides in the place, in order (Trending's "make it with her", the old /studio/carousel links) */
export function carouselHandoffHref(trendingId: string | null, forId?: string | null): string {
  const q = new URLSearchParams({ engine: "carousel" });
  const id = handedCarousel(trendingId);
  if (id) q.set("carousel", id);
  // `for` as given (the Studio takes it only when it is a character's id)
  if (forId?.trim()) q.set("for", forId.trim());
  return `/studio/images?${q}`;
}
/** /studio/carousel (removed; the owner chose Drop it, 12-01 15:15Z) → the Image Studio's Carousel engine: a Trending post
 *  (`photo=trending:<id>[#n]`) is handed over as the carousel, `for` comes along; anything else lands on the empty engine */
export function carouselRedirectOf(q: Record<string, string | string[] | undefined>): string {
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const photo = one("photo").trim();
  const trending = /^trending:/i.test(photo) ? photo.slice("trending:".length) : null;
  return carouselHandoffHref(trending, one("for").trim());
}
/** the slides a copy of the whole post brought over (POST /api/trending/copy { id, media: "all" } → files in the post's
 *  order): its pictures, in order, at most `max`, each tagged by its place ("Slide 2/7"). Pure. */
export function slidesOfCopy(files: readonly { url?: unknown; kind?: unknown }[], max: number, from = "Trending"): { pics: StudioPic[]; left: number } {
  const imgs = files.filter((f) => typeof f.url === "string" && f.url && f.kind !== "video").map((f) => f.url as string);
  const kept = imgs.slice(0, Math.max(0, max));
  return { pics: kept.map((url, i) => ({ url, kind: "image", label: placeSlideTag(i, kept.length), from })), left: imgs.length - kept.length };
}
