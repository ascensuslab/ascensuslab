// Standalone URL helpers for Studio Character swap & Carousel hand-offs (zero heavy imports so Lightbox / Trending
// stay free of carouselEngine / characterSwap / krea2 client bundles). Pure.

import { studioHref } from "./studioHref";

const ITEM_ID_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200}$/;

export function handedCarousel(raw: string | null | undefined): string | null {
  const id = (raw ?? "").trim().split("#")[0];
  return id && ITEM_ID_RE.test(id) ? id : null;
}

/** CB2: a Trending carousel's "make it with her" → Character swap with the post's slides in its place, in order. */
export function swapCarouselHref(trendingId: string | null, forId?: string | null): string {
  const q = new URLSearchParams({ engine: "character-swap" });
  const id = handedCarousel(trendingId);
  if (id) q.set("carousel", id);
  if (forId?.trim()) q.set("for", forId.trim());
  return studioHref("image", q);
}

/** The Carousel engine, maybe with her picture (our own file) and her: /studio/images?engine=carousel[&photo=][&for=] */
export function carouselEngineHref(photo?: string | null, forId?: string | null): string {
  const q = new URLSearchParams({ engine: "carousel" });
  if (photo) q.set("photo", photo);
  if (forId?.trim()) q.set("for", forId.trim());
  return studioHref("image", q);
}
