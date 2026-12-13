// The first file a grid tile loads for its media (SP-W5 14, 2026-12-13). Pure, client- and server-safe: VideoStill draws
// its still chain from `stillSteps` (moved here from components/ui/VideoStill.tsx, unchanged), Trending's tiles
// (components/trending/TrendingReels.tsx) ask their pictures at TILE_THUMB_WIDTH, and the Trending view's answer
// (lib/trending/view.ts) names the first tiles' first file with `tileStillOf`, so the Trending tab's early boot
// (lib/early/trendingEarly.ts) can start exactly those requests as soon as the answer lands, before the page's code has
// drawn a tile. One function on both sides: the server and the tile cannot name different files.
// scripts/trending-view-golden.mts (j) renders the tiles and compares their <img> addresses with the answer's.

import { displayStillOf, inUserFolder, posterUrlOf, storeStillOf } from "@/lib/poster";
import { thumbUrl, type ThumbWidth } from "@/lib/thumb";

/** One step of a video still's chain (VideoStill's header). */
export type StillStep = { kind: "img"; url: string } | { kind: "ensure" } | { kind: "probe" };

/** The chain for a video: the poster (explicit, else displayStillOf: the store's still or ours by convention) resized, then bare; the ensure route
 *  when the video is ours and in someone's folder (the route refuses the rest); the probe last. Pure. */
export function stillSteps(src: string, poster: string | null | undefined, width: ThumbWidth): StillStep[] {
  const own = posterUrlOf(src);
  // a store file (trends/…) shows the store's `<name>.jpg`, never our `.mp4.poster.jpg` it has not got (lib/poster.ts)
  const still = poster || displayStillOf(src);
  const steps: StillStep[] = [];
  if (still) {
    const t = thumbUrl(still, width);
    steps.push({ kind: "img", url: t });
    if (t !== still) steps.push({ kind: "img", url: still });
  }
  // a store file with no carried poster: a few (15 of 323,874) have only our own `.mp4.poster.jpg` — one more step
  if (!poster && own && storeStillOf(src)) steps.push({ kind: "img", url: thumbUrl(own, width) });
  if (own && inUserFolder(src)) steps.push({ kind: "ensure" });
  steps.push({ kind: "probe" });
  return steps;
}

/** the width Trending's tiles ask for their media (a picture's thumb, a video's still) */
export const TILE_THUMB_WIDTH = 400 satisfies ThumbWidth;

/** a tile's media as the Trending page hands it to the tile (the item's first media) */
export type TileMedia = { kind: string; url: string; poster_url?: string | null };

/** The first file the tile's media loads: a picture → its thumb; a video → its still chain's first picture (the
 *  poster's or the store still's thumb); null = none (no media, or a video with no still: it probes the mp4). Pure. */
export function tileStillOf(media: TileMedia | null | undefined, width: ThumbWidth = TILE_THUMB_WIDTH): string | null {
  if (!media?.url) return null;
  if (media.kind === "image") return thumbUrl(media.url, width);
  const first = stillSteps(media.url, media.poster_url, width)[0];
  return first?.kind === "img" ? first.url : null;
}

/** how many of the first tiles the view answer names (the early boot warms at most a screenful of them) */
export const TILE_STILLS_MAX = 12;

/** the first TILE_STILLS_MAX tiles' first files, one entry per tile in the tiles' order (null = that tile loads none) —
 *  an item's tile shows its first media (TrendingPage builtTiles). Pure. */
export const tileStillsOf = (items: readonly { media: readonly TileMedia[] }[]): (string | null)[] =>
  items.slice(0, TILE_STILLS_MAX).map((i) => tileStillOf(i.media[0]));
