// SA1 (2026-12-13): the References sheet lines her figures up whatever the framing of each picture. Pure: no React, no DOM.
//
// Before, a filled tile drew its picture `object-fit: contain` at the bottom of the tile's lower 92 %: a picture wider than
// the tile's own shape came out shorter (Aria's 08 and 11, cut at the thighs, stood lower than 10 and 09), and transparent
// margins around the person counted as her. Now each picture is placed by the person in it (lib/subjectBox.ts — the opaque
// box of her no-background copy; the whole picture until it is known):
//   - a GROUP of tiles (the full-body views 08–13; the face row's heads and expressions 01–05, 14–18) shares one height
//     for the person: her top on one line, her bottom on the tile's floor (her feet on the floor line for the bodies);
//   - that height is the tallest that keeps EVERY person of the group whole inside her tile (never more than the 92 % the
//     tile always gave) — so a wide pose makes the row a little smaller, never cut;
//   - a picture whose person would shrink the group below 75 % of that height (a stray landscape picture) is left out of
//     the shared height and fitted alone, so one odd picture cannot shrink the whole row;
//   - she is centred across the tile, moved only as needed to stay whole.
// The picture itself is never cropped or changed: the tile only places it (its transparent margins may fall outside the
// tile). Bust-up (06) and half body (07) keep the plain fit.
// The numbers are in the tile's own units (height 1), so the result is percentages of the tile.

import { slotDef, type SlotSize } from "@/lib/characterSlots";
import type { SubjectBox } from "@/lib/subjectBox";

/** the person's tallest height in a tile (the tile's lower 92 %: what the plain fit gave) */
export const FIT_MAX = 0.92;
/** below this share of FIT_MAX a picture is fitted alone (it does not set the group's height) */
export const FIT_FLOOR = 0.75;

/** each tile's width / height, as characters.css draws it: 1440 (.ch-slot.sz-head 87×116, .sz-full 92×250) and 390
 *  (.ch-sgrid: head 3/4, full 1/2) */
export const TILE_AR: Readonly<Record<"desktop" | "phone", Partial<Record<SlotSize, number>>>> = {
  desktop: { head: 87 / 116, full: 92 / 250 },
  phone: { head: 3 / 4, full: 1 / 2 },
};

/** the groups that share a height: the tiles of one size among these */
export const FIT_SIZES: readonly SlotSize[] = ["head", "full"];

/** where the picture goes in its tile, in % of the tile (left/width of its width, top/height of its height) */
export type SlotFit = { left: number; top: number; width: number; height: number };

const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/** the person's tallest height alone in a tile of width `k` (height 1) */
function aloneMax(b: SubjectBox, k: number): number {
  const [x0, y0, x1, y1] = b.box;
  const aspect = ((x1 - x0) * b.ar) / (y1 - y0); // her width / her height, on screen
  return Math.min(FIT_MAX, aspect > 0 ? k / aspect : FIT_MAX);
}

/** one tile's placement for the person's height `s` */
function place(b: SubjectBox, k: number, s: number): SlotFit {
  const [x0, y0, x1, y1] = b.box;
  const h = s / (y1 - y0); // the picture's height
  const w = h * b.ar; // its width
  const top = 1 - y1 * h; // her bottom on the floor
  let left = k / 2 - ((x0 + x1) / 2) * w; // her middle in the middle
  if (left + x0 * w < 0) left = -x0 * w;
  if (left + x1 * w > k) left = k - x1 * w;
  return { left: r3((left / k) * 100), top: r3(top * 100), width: r3((w / k) * 100), height: r3(h * 100) };
}

/** The placements of the filled tiles that line up: slot → SlotFit. `boxes`: slot → her box (only the known ones; a
 *  tile without one keeps the plain fit). Bust-up and half body are not here. */
export function sheetFits(boxes: Readonly<Record<number, SubjectBox | null | undefined>>, layout: "desktop" | "phone"): Record<number, SlotFit> {
  const out: Record<number, SlotFit> = {};
  for (const size of FIT_SIZES) {
    const k = TILE_AR[layout][size];
    if (!k) continue;
    const tiles = Object.entries(boxes).flatMap(([n, b]) => (b && slotDef(Number(n))?.size === size ? [{ n: Number(n), b, max: aloneMax(b, k) }] : []));
    const shared = tiles.filter((t) => t.max >= FIT_FLOOR * FIT_MAX);
    const s = shared.length ? Math.min(...shared.map((t) => t.max)) : FIT_MAX;
    for (const t of tiles) out[t.n] = place(t.b, k, Math.min(s, t.max));
  }
  return out;
}

/** a SlotFit as the picture box's inline style */
export const fitStyle = (f: SlotFit): { left: string; top: string; width: string; height: string } => ({
  left: `${f.left}%`,
  top: `${f.top}%`,
  width: `${f.width}%`,
  height: `${f.height}%`,
});

// C3 (2026-12-13, the audit's GO on b-results/character-page-after.md): a group re-lines ONCE. Before, every box answer
// re-lined its whole group (the shared height is the group's), so on www her pictures moved inside their tiles in 9-16
// separate frames per load (38-63 moves for 16 lined-up pictures, each moved 2-3 times) from the sheet's draw to the
// last box. Now a group keeps the plain fit until EVERY one of its tiles' boxes is settled (known, or failed: the box
// read's own fallback decides what a failed box is, as before), then lines up once — or, at SHEET_FIT_CAP_MS after it
// started waiting, with the boxes settled by then (a slow or hanging box never holds its group; that tile keeps the plain
// fit, as a tile without its box did before). A group lined up at the cap lines up ONCE more, when the rest of its boxes
// are settled — so the end is today's in every case: one move per group normally, two when it hit the cap (the audit's
// read of PR 396, (a)). The pictures still show at once (the plain fit). For the same boxes the line-up is the one
// sheetFits always gave.
// A group whose tiles change (a picture added, replaced, removed) lines up once again for its new tiles; while it waits
// it keeps its last line-up for the pictures still there.

/** a group still waiting after this long lines up with the boxes settled so far */
export const SHEET_FIT_CAP_MS = 3_000;
/** one tile that lines up: its slot and its picture's URL */
export type FitTile = { n: number; url: string };
/** the tiles that line up, by group (FIT_SIZES), each in slot order */
export type FitGroups = Partial<Record<SlotSize, readonly FitTile[]>>;
/** a group's line-up: whose boxes it uses (`urls`), made for its tiles as they were (`key`) */
export type LineUp = { key: string; urls: readonly string[] };
export type LineUps = Partial<Record<SlotSize, LineUp>>;

/** the tiles that line up (slot → its picture's URL), by group. Pure. */
export function fitGroupsOf(tiles: Readonly<Record<number, string>>): FitGroups {
  const out: FitGroups = {};
  for (const size of FIT_SIZES) {
    const g = Object.entries(tiles)
      .flatMap(([n, url]) => (url && slotDef(Number(n))?.size === size ? [{ n: Number(n), url }] : []))
      .sort((a, b) => a.n - b.n);
    if (g.length) out[size] = g;
  }
  return out;
}

/** a group's tiles as one key (slot = URL, slot order) */
export const groupKeyOf = (g: readonly FitTile[] | undefined): string => (g ?? []).map((t) => `${t.n}=${t.url}`).join("\n");

/** the next line-ups (see the header): a group lines up once for its tiles — every box settled, or `capped` names it —
 *  else it keeps its last line-up; one lined up at the cap lines up once more when every box is settled (never at a
 *  second cap). The same object when nothing changed. Pure. */
export function nextLineUps(prev: LineUps, groups: FitGroups, settled: (url: string) => boolean, capped: SlotSize | null = null): LineUps {
  let next: LineUps | null = null;
  for (const size of FIT_SIZES) {
    const g = groups[size];
    if (!g?.length) continue;
    const key = groupKeyOf(g);
    const urls = g.map((t) => t.url);
    const all = urls.every((u) => settled(u));
    const had = prev[size];
    if (had?.key === key) {
      // lined up for these tiles: with all their boxes → done; at the cap → once more, only when all are settled
      if (had.urls.length === urls.length || !all) continue;
    } else if (!all && capped !== size) continue;
    next ??= { ...prev };
    next[size] = { key, urls: all ? urls : urls.filter((u) => settled(u)) };
  }
  return next ?? prev;
}

/** the groups still waiting for their line-up (their tiles changed since it, or they never had one) */
export const waitingGroups = (groups: FitGroups, lineUps: LineUps): SlotSize[] =>
  FIT_SIZES.filter((s) => !!groups[s]?.length && lineUps[s]?.key !== groupKeyOf(groups[s]));

/** the boxes the sheet uses now: slot → box, a tile's only when its group's line-up names its picture (and its box is
 *  one: a failed box is none). Pure. */
export function lineUpBoxes(groups: FitGroups, lineUps: LineUps, boxOf: (url: string) => SubjectBox | null | undefined): Record<number, SubjectBox> {
  const out: Record<number, SubjectBox> = {};
  for (const size of FIT_SIZES) {
    const used = new Set(lineUps[size]?.urls ?? []);
    for (const t of groups[size] ?? []) {
      const b = used.has(t.url) ? boxOf(t.url) : null;
      if (b) out[t.n] = b;
    }
  }
  return out;
}
