// The Studio's Trending source (ST1, 2026-12-01), PURE: an item or one of its slides as the bar takes it (CSW2's
// contract, lib/studio/source.ts — moved here from SourcePane.tsx; Saved's tiles use it too), the picture a tile lifts,
// and the Hub's first query in each Studio.

import { defaultTrendingKind, type TrendingDrop } from "@/lib/studio/source";
import type { StudioKind } from "@/lib/studio/play";
import type { TrendingItem } from "@/lib/trending/types";

/** the Hub's first query in this Studio: as left (`kept`), else Carousels (Image) / Reels (Video) — or CSW2's kind for
 *  that Studio (`old`, read once from its key) */
export function firstTrq(studio: StudioKind, kept: string | null | undefined, old: string | null = null): string {
  if (kept) return kept;
  const kind = old === "reel" || old === "carousel" ? old : defaultTrendingKind(studio);
  return kind === "carousel" ? "type=carousels" : "";
}

/** a Trending item (or one of its slides) as the bar takes it; null = no file there */
export function dropOfItem(it: TrendingItem, slide = 0): TrendingDrop | null {
  const m = it.media[slide];
  if (!m?.url) return null;
  return {
    id: it.id,
    slide,
    kind: m.kind === "video" ? "video" : "image",
    handle: it.author_handle.replace(/^@/, ""),
    poster: m.poster_url || null,
    seconds: m.duration_seconds && m.duration_seconds > 0 ? m.duration_seconds : null,
    slides: it.type === "carousel" ? it.media.length : null,
  };
}

/** the picture a tile shows and lifts for that slide (a reel's poster) */
export function stillOf(it: TrendingItem, slide = 0): string | null {
  const m = it.media[slide];
  if (!m?.url) return null;
  return m.kind === "video" ? m.poster_url || null : m.url;
}
