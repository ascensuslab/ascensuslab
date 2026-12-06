// The Studio's Trending source (ST1, 2026-12-01), PURE: an item or one of its slides as the bar takes it (CSW2's
// contract, lib/studio/source.ts — moved here from SourcePane.tsx; Saved's tiles use it too), the picture a tile lifts,
// and the Hub's first query in each Studio.

import { defaultTrendingKind, type TrendingDrop } from "@/lib/studio/source";
import type { StudioKind } from "@/lib/studio/play";
import type { TrendingItem } from "@/lib/trending/types";
import type { SavedEntryFile } from "@/lib/saved/model";
import { pinnedOf } from "@/lib/saved/pinned";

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

/** SV2b: a Saved entry as the bar takes it — a picture saved by itself with its own stored file → that file (`file`,
 *  brought over as it is; kept when the post lost that picture), its slide count the post's; without a file exactly
 *  dropOfItem's (a picture: with the post's slide count). null = nothing to show. */
export function dropOfEntry(e: { item: TrendingItem; slide: number | null; file?: SavedEntryFile | null }): TrendingDrop | null {
  const t = dropOfItem(e.item, e.slide ?? 0);
  const f = pinnedOf(e);
  if (!f || e.slide === null) return t && e.slide !== null ? { ...t, slides: e.item.media.length } : t;
  const m = e.item.media[e.slide];
  return {
    id: e.item.id,
    slide: e.slide,
    kind: f.kind,
    handle: e.item.author_handle.replace(/^@/, ""),
    poster: f.kind === "video" ? f.poster_url : null,
    // a video's length only from the same picture's kind (the post's slide may be another one now)
    seconds: f.kind === "video" && m?.kind === "video" && m.duration_seconds && m.duration_seconds > 0 ? m.duration_seconds : null,
    slides: e.item.media.length,
    file: { url: f.url, kind: f.kind, poster: f.kind === "video" ? f.poster_url : null },
  };
}

/** the picture a tile shows and lifts for that slide (a reel's poster) */
export function stillOf(it: TrendingItem, slide = 0): string | null {
  const m = it.media[slide];
  if (!m?.url) return null;
  return m.kind === "video" ? m.poster_url || null : m.url;
}
