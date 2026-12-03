// Compare (CP1): the Lightbox's grid of a page's selected items, side by side. Pure: the grid's layout (how many per
// row, how tall a tile is), the tile's picture source and the words. The view is CompareLightbox.tsx.

import type { LbItem } from "@/components/lightbox/lightboxModel";

/** the gap between tiles, px */
export const CMP_GAP = 8;
/** the most per row the size control offers */
export const CMP_MAX_COLS = 10;

/** the tiles' common shape (width / height): the median of the items' known shapes; none known → 9:16 */
export function boxArOf(items: readonly Pick<LbItem, "ar">[]): number {
  const ars = items.map((x) => x.ar).filter((a) => a > 0).sort((a, b) => a - b);
  if (!ars.length) return 9 / 16;
  return ars[Math.floor(ars.length / 2)];
}

/** "Fit": the number per row that shows every item on one screen at the biggest size (`w` × `h` = the grid's space) */
export function fitColsOf(n: number, w: number, h: number, ar: number, gap = CMP_GAP): number {
  if (n <= 1 || w <= 0 || h <= 0) return 1;
  let best = 1;
  let bestW = 0;
  for (let c = 1; c <= Math.min(n, CMP_MAX_COLS); c++) {
    const rows = Math.ceil(n / c);
    const cellW = (w - (c - 1) * gap) / c;
    const cellH = (h - (rows - 1) * gap) / rows;
    const tileW = Math.min(cellW, cellH * ar);
    if (tileW > bestW + 0.5) {
      bestW = tileW;
      best = c;
    }
  }
  return best;
}

/** one tile's height: the column's width at the common shape; "Fit" also keeps every row on the screen */
export function tileHeightOf(cols: number, rows: number, w: number, h: number, ar: number, fit: boolean, gap = CMP_GAP): number {
  const cellW = Math.max(40, (w - (cols - 1) * gap) / cols);
  const natural = cellW / (ar > 0 ? ar : 9 / 16);
  if (!fit || rows <= 0 || h <= 0) return Math.round(natural);
  return Math.max(40, Math.floor(Math.min(natural, (h - (rows - 1) * gap) / rows)));
}

/** the per-row count a page opens on: Fit until the viewer picks a size */
export const clampCols = (c: number, n: number): number => Math.max(1, Math.min(c, Math.max(1, Math.min(n, CMP_MAX_COLS))));

/** a minimal LbItem for a page that has no lightbox items of its own (the Library, the Trash) — the file and its kind */
export function plainLbItem(x: { key: string; url: string; video: boolean; ar?: number; name?: string; id?: string }): LbItem {
  const ext = (x.url.split("?")[0].split(".").pop() ?? "").toUpperCase();
  return {
    key: x.key,
    url: x.url,
    video: x.video,
    ar: x.ar && x.ar > 0 ? x.ar : 0,
    ratio: "",
    id: x.id ?? x.name ?? "",
    name: x.name ?? "",
    seconds: 0,
    sources: [],
    info: [],
    file: { type: ext.length <= 4 ? ext : x.video ? "MP4" : "PNG" },
    thumb: x.url,
  };
}

export const CMP_COPY = {
  title: "Compare",
  count: (n: number) => (n === 1 ? "1 item" : `${n} items`),
  size: "Size",
  perRow: (c: number) => (c === 1 ? "1 per row" : `${c} per row`),
  fit: "Fit",
  fitTip: "Fit every item on one screen",
  smaller: "Smaller (−)",
  bigger: "Bigger (+)",
  playAll: "Play all",
  pauseAll: "Pause all",
  restart: "From the start",
  restartTip: "Start every video again, together",
  keys: "← → · − + · g · space · esc",
  close: "Close compare",
  backTip: "Back to compare (g)",
  openCurrent: "Open the current one alone (g)",
  openTip: "Open this one alone (esc comes back here)",
  /** the set bar's button */
  button: "Compare",
  buttonTip: "Open the selected items side by side in the Lightbox",
  buttonTipFew: "Pick 2 or more to compare them",
} as const;

/** the compare glyph (24-unit path): four tiles */
export const I_COMPARE = "M4 5.5A1.5 1.5 0 0 1 5.5 4h4A1.5 1.5 0 0 1 11 5.5v4A1.5 1.5 0 0 1 9.5 11h-4A1.5 1.5 0 0 1 4 9.5z M13 5.5A1.5 1.5 0 0 1 14.5 4h4A1.5 1.5 0 0 1 20 5.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 13 9.5z M4 14.5A1.5 1.5 0 0 1 5.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9.5 20h-4A1.5 1.5 0 0 1 4 18.5z M13 14.5a1.5 1.5 0 0 1 1.5-1.5h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5z";
