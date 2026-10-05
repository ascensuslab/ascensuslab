// Carousels on the client (Studio, History, the character page — opus5-changes/2026-10-04-carousel/PLAN.md
// Slice B; the design: design/handoff-image 4/CAROUSEL.md). Pure, no React. What the gallery group, its
// tiles and the lightbox read off a slide row (or its optimistic card):
//   carouselOf / isCarouselJob — params.carousel (readCarouselParams, the frozen contract); a Job A2's
//     rowToJob already dressed with `carousel` reads the same thing.
//   carouselKeyOf — the group key: the Studio card's own key (set at the Generate click, kept through every
//     merge — the server mints the carousel id, the cards exist before it answers) else params.carousel.id.
//   groupCarousels — a newest-first list with the slides of one carousel collapsed into ONE entry (the
//     first one met — the newest row's place — stands for the group; its slides by idx).
//   slideStateOf / slideTooltip — the tile's state and its words (CAROUSEL.md "Copy (exact)").
//   slidesUsd / fmtSlidesNote — the price line ("8 slides ≈ $0.23"): ceil(slides × $0.028) to the cent.
//   zip names — 00-original.<ext>, 01-now_1.jpg … by idx.

import {
  CAROUSEL_MODE,
  CAROUSEL_USD_PER_SLIDE,
  isDeclinedReason,
  readCarouselParams,
  slideLabel,
  slideName,
  type CarouselParams,
} from "@/lib/carousel/types";
import type { Job } from "@/lib/jobs";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

/** A slide row's (or card's) params.carousel, or null. Takes a feed Job, a card, or a raw row. */
export function carouselOf(j: { params?: unknown; carousel?: unknown } | null | undefined): CarouselParams | null {
  if (!j) return null;
  return readCarouselParams(j.params) ?? readCarouselParams({ carousel: j.carousel });
}

/** A carousel slide: mode "carousel", or params.carousel (a card / row heard without its mode). */
export const isCarouselJob = (j: { mode?: string | null; params?: unknown; carousel?: unknown }): boolean =>
  j.mode === CAROUSEL_MODE || carouselOf(j) !== null;

/** The Studio card's group key (StudioJob.carouselKey — the optimistic cards' own, kept through merges). */
const ownKeyOf = (j: unknown): string | undefined => {
  const k = obj(j).carouselKey;
  return typeof k === "string" && k ? k : undefined;
};
/** The group a slide belongs to: the card's own key, else its carousel's id; null = not a slide. */
export function carouselKeyOf(j: { params?: unknown; carousel?: unknown }): string | null {
  return ownKeyOf(j) ?? carouselOf(j)?.id ?? null;
}

export type CarouselGroup<T> = {
  /** the group key (carouselKeyOf) */
  key: string;
  /** the entry that stands for the group in the list (the first met: the newest row's place) */
  lead: T;
  /** every slide, by idx (then id) */
  slides: T[];
};

/** Collapse each carousel's slides into ONE entry of a newest-first list. → `list` (the slides after the
 *  first of each carousel left out) and `groups` by the lead's id. Every other entry passes through. */
export function groupCarousels<T extends { id: string; params?: unknown }>(
  list: readonly T[],
): { list: T[]; groups: Map<string, CarouselGroup<T>> } {
  const byKey = new Map<string, CarouselGroup<T>>();
  const groups = new Map<string, CarouselGroup<T>>();
  const out: T[] = [];
  for (const it of list) {
    const key = carouselKeyOf(it);
    if (!key) {
      out.push(it);
      continue;
    }
    const g = byKey.get(key);
    if (g) {
      g.slides.push(it);
      continue;
    }
    const fresh: CarouselGroup<T> = { key, lead: it, slides: [it] };
    byKey.set(key, fresh);
    groups.set(it.id, fresh);
    out.push(it);
  }
  for (const g of groups.values()) {
    g.slides.sort((a, b) => (carouselOf(a)?.idx ?? 0) - (carouselOf(b)?.idx ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  return { list: out, groups };
}

/** The tile's state (CAROUSEL.md "Gallery tile"): reading the photo · queued · generating share one look;
 *  done; declined (Atlas's content filter, after the server's own retry); failed (anything else). */
export type SlideState = "reading" | "queued" | "generating" | "done" | "declined" | "failed";

/** params.progress.phase ("reading photo" until the slide is submitted). */
const phaseOf = (j: Pick<Job, "params">): string => {
  const p = obj(j.params?.progress).phase;
  return typeof p === "string" ? p : "";
};

/** The whole carousel failed at the reading (nothing was sent): the server's "Couldn't read the photo: …". */
export const readingFailed = (error: string | null | undefined): boolean => /^couldn['’]?t read the photo/i.test((error ?? "").trim());

export function slideStateOf(j: Pick<Job, "status" | "error" | "params" | "jobRef">): SlideState {
  if (j.status === "done") return "done";
  if (j.status === "error") return !readingFailed(j.error) && isDeclinedReason(j.error) ? "declined" : "failed";
  if (phaseOf(j) === "reading photo" || j.status === "submitting") return "reading";
  // a row in flight with no Atlas prediction yet = between the reading and the submit
  if (j.status === "queued" || !(j.jobRef ?? "").startsWith("atlas:")) return "queued";
  return "generating";
}

/** "moment 1" */
export const slideLabelOf = (c: Pick<CarouselParams, "style" | "n"> | null | undefined): string =>
  c ? slideLabel({ style: c.style, n: c.n }) : "slide";

/** 72 → "1:12" */
export const fmtElapsed = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The failed tile's reason: the reading's own words for the whole carousel, else the row's verbatim. */
export const slideFailReason = (error: string | null | undefined): string =>
  readingFailed(error) ? "Couldn't read the photo · nothing sent" : (error ?? "").trim() || "the slide could not be made";

/** The tile's `title` (CAROUSEL.md "Tooltips"). */
export function slideTooltip(j: Pick<Job, "status" | "error" | "params" | "jobRef" | "startedAt">, now = Date.now()): string {
  const c = carouselOf(j);
  const label = slideLabelOf(c);
  switch (slideStateOf(j)) {
    case "reading":
      return "reading the photo";
    case "queued":
      return "queued";
    case "generating":
      return `generating · ${label} · ${fmtElapsed((now - j.startedAt) / 1000)}`;
    case "done":
      return `done · ${label}`;
    case "declined":
      return `declined · ${label}`;
    default:
      return `failed · ${label} · ${(j.error ?? "").trim() || "the slide could not be made"}`;
  }
}

/** The total for `slides` slides, rounded UP to the cent (CAROUSEL.md "Price"): 8 → 0.23. */
export function slidesUsd(slides: number): number {
  const cents = Math.ceil(Number((Math.max(0, slides) * CAROUSEL_USD_PER_SLIDE * 100).toFixed(6)));
  return cents / 100;
}
/** "$0.23" */
export const fmtSlidesUsd = (slides: number): string => `$${slidesUsd(slides).toFixed(2)}`;
/** "8 slides ≈ $0.23 · on your Atlas key" */
export const fmtSlidesNote = (slides: number): string =>
  `${slides} slide${slides === 1 ? "" : "s"} ≈ ${fmtSlidesUsd(slides)} · on your Atlas key`;

/** The phone sheet's plan summary: "now · big · moment · pro × 2", or "now 2 · big 1 · moment 4 · pro 3" when
 *  the styles' counts differ — types.ts's planSummary, re-exported for the Studio bar. */
export { planSummary } from "@/lib/carousel/types";

/** a URL's extension, lower case ("jpg"; "" when it has none) */
export const extOfUrl = (url: string): string =>
  (/\.([a-z0-9]{2,4})$/i.exec(decodeURIComponent(url.split("?")[0].split("/").pop() ?? ""))?.[1] ?? "").toLowerCase();

/** The zip's files, the original first, untouched (CAROUSEL.md "Download all"): 00-original.<ext>, then
 *  01-now_1.jpg … by idx (the slide's own extension). Slides without a picture are left out. */
export function carouselZipFiles(photoUrl: string, slides: readonly { url?: string; c: CarouselParams | null }[]): { url: string; name: string }[] {
  const out: { url: string; name: string }[] = [];
  if (photoUrl) out.push({ url: photoUrl, name: `00-original.${extOfUrl(photoUrl) || "jpg"}` });
  for (const s of slides) {
    if (!s.url || !s.c) continue;
    out.push({ url: s.url, name: `${String(s.c.idx).padStart(2, "0")}-${slideName({ style: s.c.style, n: s.c.n })}.${extOfUrl(s.url) || "jpg"}` });
  }
  return out;
}
