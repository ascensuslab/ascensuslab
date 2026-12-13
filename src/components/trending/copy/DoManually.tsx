"use client";

// "Do manually in the Studio" — the lightbox's making row, Trending only (CR1, 2026-12-12: Copy this reel… is gone; on the
// phone this is the reel's bottom bar's black button). It opens
// /studio?mode=video&reel={id}&for={character} (no For character: the Studio opens with her picker open); a post opens
// the Image Studio's Character swap with the post's slides in its place, in order (CB2, 2026-12-01 — the owner: "if you
// don't have it, you first do a swap … after the swap, you put that picture in the carousel":
// /studio/images?engine=character-swap&carousel=<id>&for=<character>, lib/studio/carouselEngine.ts). Nothing is spent here.

// OP12: no prefetch. This row sits in the Lightbox, so each step to a new reel prefetched its Studio address (twice).
import Link from "next/link";
// OP8 D5: the words and the address without studioView.ts (the Studio's whole view model)
import { MANUAL_COPY as STUDIO_COPY } from "@/components/studio/manualCopy";
import { swapHandoffHref } from "@/lib/characterSwap/video";
import { swapCarouselHref } from "@/lib/studio/swapHref";

/** the sliders glyph (Lightbox-Trending.dc.html) */
export function SlidersGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 4.5v5 M9 14.5v5" />
    </svg>
  );
}

/** a photo's `index` = the post's picture (0-based); absent = the post's first (a highlight's story) */
export type ManualTarget = { kind: "reel"; id: string } | { kind: "photo"; id: string; index?: number };
/** the row's address and hint (pure; the golden reads it) */
export function manualRowOf(t: ManualTarget, forChar: { id: string; name: string } | null): { href: string; hint: string } {
  // CB2: the whole post, its slides in order, whichever one is on show — swapped first (then a result goes to the Carousel)
  if (t.kind === "photo")
    return {
      href: swapCarouselHref(t.id, forChar?.id ?? null),
      hint: `Opens the Image Studio's Character swap with this post's slides, one swap each${forChar?.name ? `, for ${forChar.name}` : ""}; then put a result in the Carousel for her positions. It asks nothing here, and nothing is spent until you press Generate there.`,
    };
  return { href: swapHandoffHref([t.id], forChar?.id ?? null), hint: STUDIO_COPY.dmHint(forChar?.name ?? null) };
}

/** the lightbox item → what the row opens: a reel (its id), a trending post's picture (the item's `post`), else nothing */
export function manualTargetOf(item: { key: string; video?: boolean; post?: { id: string; index: number } } | undefined, reelId: string | null): ManualTarget | null {
  if (reelId) return { kind: "reel", id: reelId };
  if (!item || item.video) return null;
  // a post's picture (lbItemOf's `post` — every slide, the first and a single photo too)
  if (item.post) return { kind: "photo", id: item.post.id, index: item.post.index };
  // without `post`: a carousel slide's key is "<item id>#<n>" (TrendingMaking.reelIdOf); a picture without one (a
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
      <Link href={r.href} prefetch={false} className="dl ol mk-man" data-do-manually>
        <SlidersGlyph size={13} />
        {STUDIO_COPY.doManually}
      </Link>
      <span className="mk-man-hint">{r.hint}</span>
    </>
  );
}

/** phone: the details sheet's row; `bar` = the reel's bottom bar, its black button (CR1, 2026-12-12: in the place of
 *  Copy this reel…, which left the Lightbox) */
export function DoManuallyPhone({ target, forChar, bar = false }: { target: ManualTarget; forChar: { id: string; name: string } | null; bar?: boolean }) {
  const r = manualRowOf(target, forChar);
  if (bar)
    return (
      <Link href={r.href} prefetch={false} className="mk-pcopy mk-man" title={r.hint} data-do-manually>
        <SlidersGlyph size={16} />
        <span className="t">{STUDIO_COPY.doManually}</span>
      </Link>
    );
  return (
    <Link href={r.href} prefetch={false} className="ol big mk-man" title={r.hint} data-do-manually>
      <SlidersGlyph size={16} />
      {STUDIO_COPY.doManually}
    </Link>
  );
}
