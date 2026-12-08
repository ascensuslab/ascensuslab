// VT1 (2026-12-03, the owner: "In the prompt box, you can see the video doesn't have a nice picture. Can we easily get a
// frame from the video and put it there, or would that take extra seconds to load? If that's not possible, we can just add
// an icon for video."): the stills a prompt chip and the @ menu draw for a picture or a reel — files that are already
// there, best first; one that does not load is remembered for the visit and the next is tried, then none (a reel's chip
// then shows the video icon, composer.css). Nothing is made and no video is read for a tag.

import { thumbUrl } from "@/lib/thumb";
import { displayStillOf } from "@/lib/poster";

/** a picture's stills: its small variant, then the file; a reel's: its still (a Trending reel's own, as brought over,
 *  else `<file>.poster.jpg`) small, then whole; none for a reel off our storage. Pure. */
export function stillsOfPic(p: { url: string; kind: "image" | "video"; poster?: string }): string[] {
  const still = p.kind === "video" ? (p.poster ?? displayStillOf(p.url)) : p.url;
  if (!still) return [];
  const small = thumbUrl(still, 200);
  return small === still ? [still] : [small, still];
}

/** stills that did not load this visit (a reel whose still was never made, a file gone) */
const dead = new Set<string>();
/** the first still not known to fail; null = none left (the icon) */
export const liveStill = (stills: readonly string[]): string | null => stills.find((u) => !dead.has(u)) ?? null;
/** a still failed to load: the next one is tried from now on */
export const markDeadStill = (url: string): void => {
  dead.add(url);
};
/** a chip's or a menu item's stills, as given: one, several in turn, or none */
export const stillList = (thumb: string | readonly string[] | null | undefined): readonly string[] => (thumb == null ? [] : typeof thumb === "string" ? [thumb] : thumb);
