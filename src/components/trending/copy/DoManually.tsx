"use client";

// "Do manually in the Studio" — the lightbox's second making row, Trending only (slice ST1, 2026-10-17 — round 10
// CHANGES §8, Lightbox-DoManually.dc.html; it replaces M1's "Do manually…" popover: "Do manually asks nothing"). Under
// Copy this reel…: an outline row (30 high, radius 6, ring --m-edge-2, 12.5 px 500) with the sliders glyph; on hover a
// hint under it (11.5 px --m-mute). It opens /studio?mode=video&reel={id}&for={character} — the clip and the For
// character from the lightbox (no For character: the Studio opens with her picker open); a trending carousel post opens
// Carousel mode with the post's first photo (/studio?mode=carousel&photo=trending:{id} — ST2 draws it). Nothing is
// spent here. Phone: the same row (48 high) in the details sheet.
// PI1 (2026-10-28 — opus5-changes/2026-10-28-saved-pictures/BRIEF.md §E; Daniel: "done manually in studio by themselves"):
// a post's row opens the picture you look at — the item's `post` ({ id, index }) → photo=trending:<id>#<n> (n 1-based, the
// address every surface shows; the Studio reads media[n − 1]); the first slide (and a single photo) gets the row too.

import Link from "next/link";
import { STUDIO_COPY, studioCarouselHref, studioVideoHref } from "@/components/studio/studioView";
import { pictureRef } from "@/lib/saved/model";

/** the sliders glyph (Lightbox-Trending.dc.html) */
export function SlidersGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 4.5v5 M9 14.5v5" />
    </svg>
  );
}

/** PI1: a photo's `index` = the post's picture (0-based); absent = the post's first, as before (a highlight's story) */
export type ManualTarget = { kind: "reel"; id: string } | { kind: "photo"; id: string; index?: number };
/** the row's address and hint (pure; the golden reads it) */
export function manualRowOf(t: ManualTarget, forChar: { id: string; name: string } | null): { href: string; hint: string } {
  if (t.kind === "photo")
    return {
      href: studioCarouselHref("trending", t.index === undefined ? t.id : pictureRef(t.id, t.index), forChar?.id ?? null),
      hint: STUDIO_COPY.dmHintPhoto(forChar?.name ?? null, t.index === undefined ? undefined : t.index + 1),
    };
  return { href: studioVideoHref(t.id, forChar?.id ?? null), hint: STUDIO_COPY.dmHint(forChar?.name ?? null) };
}

/** the lightbox item → what the row opens: a reel (its id), a trending post's picture (PI1: the slide you look at — the
 *  item's `post`), else nothing */
export function manualTargetOf(item: { key: string; video?: boolean; post?: { id: string; index: number } } | undefined, reelId: string | null): ManualTarget | null {
  if (reelId) return { kind: "reel", id: reelId };
  if (!item || item.video) return null;
  // PI1: a post's picture (lbItemOf's `post` — every slide, the first and a single photo too)
  if (item.post) return { kind: "photo", id: item.post.id, index: item.post.index };
  // before PI1's `post`: a carousel slide's key is "<item id>#<n>" (TrendingMaking.reelIdOf); a picture without one (a
  // highlight story) has no post to hand over
  if (!item.key.includes("#")) return null;
  const id = item.key.split("#")[0];
  return id ? { kind: "photo", id } : null;
}

/** desktop: the rail's row + its hover hint */
export function DoManuallyRow({ target, forChar }: { target: ManualTarget; forChar: { id: string; name: string } | null }) {
  const r = manualRowOf(target, forChar);
  return (
    <>
      <Link href={r.href} className="dl ol mk-man" data-do-manually>
        <SlidersGlyph size={13} />
        {STUDIO_COPY.doManually}
      </Link>
      <span className="mk-man-hint">{r.hint}</span>
    </>
  );
}

/** phone: the details sheet's row */
export function DoManuallyPhone({ target, forChar }: { target: ManualTarget; forChar: { id: string; name: string } | null }) {
  const r = manualRowOf(target, forChar);
  return (
    <Link href={r.href} className="ol big mk-man" title={r.hint} data-do-manually>
      <SlidersGlyph size={16} />
      {STUDIO_COPY.doManually}
    </Link>
  );
}
