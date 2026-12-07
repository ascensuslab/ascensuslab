// RD5b (2026-12-07, Adam: « when a cleaned outfit is shown, I should also see its RAW version if one exists — in the
// right-hand bar; same in Raw: the clean version … both side by side » · « when you click a picture it must open the image
// bigger, like in the other sections ») — the PURE part (no React, no DOM, no fetch) of:
//   · the detail's pair block: a Clean outfit → « Raw photo » (the raw(s) it was extracted from); a Raw / Done photo →
//     « Clean outfit » (the outfit(s) extracted from it). Up to PAIR_SHOWN thumbnails, then « +n »; none → no block; the
//     read still running → a placeholder of the same size. All outfits reads the page's pair index (no request); a model's
//     folder reuses the page's existing reads (extracted-from) — pairPicsOfExtracted.
//   · « View larger »: the site Lightbox over the grid shown (same order, same filters) — one LbItem per picture; a picture
//     with a known pair carries it as its original (`sources`, Side by side) and the button says « Compare with raw photo »
//     / « Compare with clean outfit » (LbItem.compareLabel).
//   · the right-click menu's anchor when the keyboard's menu key opened it (no pointer position): the focused tile's rect.
// UI: LibraryDetail.tsx (PairBlock), LibraryPage.tsx (the viewer). Checked by scripts/pair-view-golden.mts.

import { plainLbItem } from "@/components/lightbox/compareModel";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { displayUrl } from "@/lib/thumb";
import type { ExtractedOutfit, WardrobeItem } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import type { OutfitStatus, PairIndex } from "@/lib/wardrobeAllOutfits";
import { libCompareSidesOf, linkPathWords } from "./libraryModel";

/** which block the detail draws: the RAW photo(s) of a clean outfit, or the CLEAN outfit(s) of a raw / done photo */
export type PairSide = "raw" | "clean";
/** one paired picture as the block and the viewer read it */
export type PairPic = { id: string; url: string; name: string; where: string; character: string | null; path: string | null };
type Named = { id: string; name: string };
type Pic = Pick<WardrobeItem, "id" | "url" | "name" | "characters" | "paths"> & Partial<Pick<WardrobeItem, "description" | "width" | "height">>;

/** thumbnails shown before « +n » */
export const PAIR_SHOWN = 3;

export const PAIR_WORDS = {
  raw: "Raw photo",
  raws: (n: number) => `Raw photos (${n})`,
  clean: "Clean outfit",
  cleans: (n: number) => `Clean outfits (${n})`,
  unassigned: "Unassigned",
  thumbTip: (name: string, where: string) => `${name} — ${where}. Click to compare side by side`,
  more: (n: number) => `+${n}`,
  moreTip: (n: number) => `${n} more — click to compare them side by side`,
  select: "Show in the panel",
  selectTip: (name: string) => `Show ${name} in this panel instead (the grid stays as it is)`,
  looking: "Looking for its pair…",
  viewLarger: "View larger",
  viewLargerTip: "Open this picture large (← → for the others in this view, Esc closes)",
  compareRaw: "Compare with raw photo",
  compareClean: "Compare with clean outfit",
} as const;

/** a Clean outfit shows its raw(s); a Raw or Done photo its clean outfit(s); anything else none. Pure. */
export function pairSideOf(status: OutfitStatus | null | undefined): PairSide | null {
  if (status === "clean") return "raw";
  if (status === "raw" || status === "done") return "clean";
  return null;
}

/** the block's state: undefined = the read runs (a placeholder); none found → no block; else the first PAIR_SHOWN and
 *  how many more. Pure. */
export function pairBlockOf(pics: readonly PairPic[] | undefined): { state: "loading" } | { state: "none" } | { state: "shown"; shown: PairPic[]; more: number } {
  if (pics === undefined) return { state: "loading" };
  if (!pics.length) return { state: "none" };
  return { state: "shown", shown: pics.slice(0, PAIR_SHOWN), more: Math.max(0, pics.length - PAIR_SHOWN) };
}

/** the block's title ("Raw photo", "Clean outfits (2)"). Pure. */
export const pairTitleOf = (side: PairSide, n: number): string => (side === "raw" ? (n > 1 ? PAIR_WORDS.raws(n) : PAIR_WORDS.raw) : n > 1 ? PAIR_WORDS.cleans(n) : PAIR_WORDS.clean);

/** where a picture lives: "Anna › Clean › gym girl" (the first model holding it, "+1" for each other), "Unassigned" when no
 *  model holds it. Pure. */
export function pairWhereOf(it: Pick<WardrobeItem, "characters" | "paths">, roster: readonly Named[]): string {
  const cs = it.characters ?? [];
  if (!cs.length) return PAIR_WORDS.unassigned;
  const first = cs[0];
  const name = roster.find((c) => c.id.toLowerCase() === first.toLowerCase())?.name ?? "A model";
  const words = [name, ...linkPathWords(it.paths?.[first] ?? "raw")].join(" › ");
  return cs.length > 1 ? `${words} +${cs.length - 1}` : words;
}

const nameOf = (it: Pick<Pic, "name" | "description">, side: PairSide): string => displayNameOf(it) || (side === "raw" ? PAIR_WORDS.raw : PAIR_WORDS.clean);

const picOf = (it: Pic, side: PairSide, roster: readonly Named[]): PairPic => {
  const c = it.characters?.[0] ?? null;
  return { id: it.id, url: it.url, name: nameOf(it, side), where: pairWhereOf(it, roster), character: c, path: c ? (it.paths?.[c] ?? "raw") : null };
};

/** All outfits: the open picture's pair from the page's pair index (a Clean outfit → its raws; Raw / Done → its outfits),
 *  each a picture of the Library read (one gone since is left out), in the index's order. Pure. */
export function pairPicsOfIndex(it: Pick<WardrobeItem, "id">, status: OutfitStatus | null, idx: PairIndex, byId: ReadonlyMap<string, Pic>, roster: readonly Named[]): PairPic[] {
  const side = pairSideOf(status);
  if (!side) return [];
  const ids = (side === "raw" ? idx.rawsOf : idx.outfitsOf).get(it.id.toLowerCase()) ?? [];
  const out: PairPic[] = [];
  for (const id of ids) {
    const p = byId.get(id) ?? byId.get(id.toLowerCase());
    if (p && !out.some((x) => x.id === p.id)) out.push(picOf(p, side, roster));
  }
  return out;
}

/** a model's folder: the page's extracted-from answer (undefined while it runs) as pair pictures — the Library's own row
 *  when it holds the picture (its name, every model), else the answer's model and path. Pure. */
export function pairPicsOfExtracted(list: readonly ExtractedOutfit[] | undefined, side: PairSide, byId: ReadonlyMap<string, Pic>, roster: readonly Named[]): PairPic[] | undefined {
  if (list === undefined) return undefined;
  return list.map((o) => {
    const it = byId.get(o.id) ?? byId.get(o.id.toLowerCase());
    if (it) return picOf(it, side, roster);
    const pseudo = { characters: o.character ? [o.character] : [], paths: o.character ? { [o.character]: o.path } : {} };
    return { id: o.id, url: o.url, name: side === "raw" ? PAIR_WORDS.raw : PAIR_WORDS.clean, where: pairWhereOf(pseudo, roster), character: o.character || null, path: o.character ? o.path : null };
  });
}

/** a pair picture as the side-by-side Lightbox's outfit (ExtractedOutfits.tsx): its model and path ("" = unassigned) */
export const asExtracted = (p: PairPic): ExtractedOutfit => ({ id: p.id, url: p.url, character: p.character ?? "", path: p.path ?? "clean" });

const VIDEO_RE = /\.(mp4|mov|webm|m4v)$/i;
/** the url is a video (the Library holds pictures; a video keeps the Lightbox's own video stage) */
export const isVideoUrl = (url: string): boolean => VIDEO_RE.test(url.split(/[?#]/)[0]);

/** « View larger »: the Lightbox's items — the grid shown, in its order, each picture once; `pairOf` = the pair known for
 *  a picture (All outfits: every one; a model's folder: the open one), carried as its original for Side by side with the
 *  button's words. Pure. */
export function viewerItemsOf(pics: readonly Pic[], pairOf: (it: Pic) => { side: PairSide; pics: readonly PairPic[] } | null): LbItem[] {
  const seen = new Set<string>();
  const out: LbItem[] = [];
  for (const it of pics) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    const video = isVideoUrl(it.url);
    const ar = it.width && it.height ? it.width / it.height : 0;
    const base: LbItem = { ...plainLbItem({ key: it.id, url: it.url, video, ar, name: displayNameOf(it) || PAIR_WORDS.viewLarger }), ...(video ? {} : { display: displayUrl(it.url) }) };
    const pair = pairOf(it);
    if (pair && pair.pics.length) {
      base.sources = pair.pics.map((p, i) => ({
        label: pair.side === "raw" ? PAIR_WORDS.raw : PAIR_WORDS.clean,
        meta: p.name,
        thumb: p.url,
        url: p.url,
        display: displayUrl(p.url),
        ...(i === 0 ? { original: true as const } : {}),
      }));
      base.compareLabel = pair.side === "raw" ? PAIR_WORDS.compareRaw : PAIR_WORDS.compareClean;
      // RD5c: raw photo left, clean outfit right, whichever this picture is (its pair's side is the other one)
      base.compareSides = libCompareSidesOf(pair.side === "raw" ? "clean" : "raw");
    }
    out.push(base);
  }
  return out;
}

/** the right-click menu's point: the pointer's when it lies on the tile; the keyboard's menu key (no pointer — 0, 0 or a
 *  point off the tile) → the tile's rect (its left edge + 12, its top + 12, kept inside the tile). Pure. */
export function menuPointOf(e: { clientX: number; clientY: number }, rect: { left: number; top: number; width: number; height: number }): { x: number; y: number } {
  const inside = e.clientX >= rect.left && e.clientX <= rect.left + rect.width && e.clientY >= rect.top && e.clientY <= rect.top + rect.height;
  if (inside && (e.clientX !== 0 || e.clientY !== 0)) return { x: e.clientX, y: e.clientY };
  return { x: Math.round(rect.left + Math.min(12, rect.width / 2)), y: Math.round(rect.top + Math.min(12, rect.height / 2)) };
}
