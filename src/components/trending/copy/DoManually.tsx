"use client";

// "Do manually in the Studio" — the lightbox's second making row, Trending only (slice ST1, 2026-10-17 — round 10
// CHANGES §8, Lightbox-DoManually.dc.html; it replaces M1's "Do manually…" popover: "Do manually asks nothing"). Under
// Copy this reel…: an outline row (30 high, radius 6, ring --m-edge-2, 12.5 px 500) with the sliders glyph; on hover a
// hint under it (11.5 px --m-mute). It opens /studio?mode=video&reel={id}&for={character} — the clip and the For
// character from the lightbox (no For character: the Studio opens with her picker open); a trending carousel post opens
// Carousel mode with the post's first photo (/studio?mode=carousel&photo=trending:{id} — ST2 draws it). Nothing is
// spent here. Phone: the same row (48 high) in the details sheet.

import Link from "next/link";
import { STUDIO_COPY, studioCarouselHref, studioVideoHref } from "@/components/studio/studioView";

/** the sliders glyph (Lightbox-Trending.dc.html) */
export function SlidersGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 4.5v5 M9 14.5v5" />
    </svg>
  );
}

export type ManualTarget = { kind: "reel"; id: string } | { kind: "photo"; id: string };
/** the row's address and hint (pure; the golden reads it) */
export function manualRowOf(t: ManualTarget, forChar: { id: string; name: string } | null): { href: string; hint: string } {
  if (t.kind === "photo") return { href: studioCarouselHref("trending", t.id, forChar?.id ?? null), hint: STUDIO_COPY.dmHintPhoto(forChar?.name ?? null) };
  return { href: studioVideoHref(t.id, forChar?.id ?? null), hint: STUDIO_COPY.dmHint(forChar?.name ?? null) };
}

/** the lightbox item → what the row opens: a reel (its id), a trending carousel post (its first photo — the item's id
 *  before the slide's "#n"), else nothing */
export function manualTargetOf(item: { key: string; video?: boolean } | undefined, reelId: string | null): ManualTarget | null {
  if (reelId) return { kind: "reel", id: reelId };
  // a carousel slide's key is "<item id>#<n>" (TrendingMaking.reelIdOf); a picture without one (a highlight story) has no
  // post to hand over
  if (!item || item.video || !item.key.includes("#")) return null;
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
