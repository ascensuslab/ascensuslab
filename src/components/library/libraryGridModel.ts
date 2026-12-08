// OP10 / LIB-2 (2026-12-08): the Library page's grid draws only the tiles near the screen — Trending's "load on scroll" (OP6)
// over a list that is already read whole. The view's order, Select all, the paint's set, the Lightbox's order and every count
// stay on the WHOLE list (body.shown); only the tiles drawn are a prefix of it. Pure (scripts/library-grid-golden.mts).
//   - a view (folder · kind chip · search) opens with GRID_FIRST tiles; the end of the grid coming within GRID_AHEAD_PX of the
//     scroller's edge draws GRID_STEP more (LibraryBody.tsx DrawMore);
//   - the tiles that must be on screen are always drawn, with GRID_MARGIN more after them: the picture whose detail is open
//     (a step in the Lightbox, Open in Library) and the one being renamed;
//   - what was drawn stays drawn for the view (a scroll back up, a closed Lightbox, a write that re-reads the list keep the
//     tiles and so the scroll position); a new view starts again at GRID_FIRST.

export const GRID_FIRST = 120;
export const GRID_STEP = 180;
export const GRID_MARGIN = 60;
export const GRID_AHEAD_PX = 1200;

/** the drawn count kept for one view */
export type GridDrawn = { key: string; n: number };

/** the view's key: a change of folder, kind chip or search starts the grid again */
export const gridKeyOf = (folder: string | null, kind: string | null, q: string): string => JSON.stringify([folder ?? "", kind ?? "", q.trim().toLowerCase()]);

/** the count to keep for this view: the kept one (a new view → GRID_FIRST), raised so that each index in `mustShow` (-1 = not in
 *  the view) is drawn with GRID_MARGIN tiles after it. Never below 0; may pass `total` (the list can grow back). */
export function gridKeptOf(kept: GridDrawn | null, key: string, mustShow: readonly number[]): GridDrawn {
  let n = kept && kept.key === key ? kept.n : GRID_FIRST;
  for (const i of mustShow) if (Number.isInteger(i) && i >= 0 && i >= n) n = i + 1 + GRID_MARGIN;
  return kept && kept.key === key && kept.n === n ? kept : { key, n: Math.max(0, n) };
}

/** the tiles drawn now: the kept count, never past the view */
export const gridDrawnOf = (total: number, kept: GridDrawn): number => Math.max(0, Math.min(total, kept.n));

/** the end of the grid came near: GRID_STEP more (a full list stays as it is) */
export const gridMoreOf = (total: number, kept: GridDrawn): GridDrawn => (kept.n >= total ? kept : { key: kept.key, n: kept.n + GRID_STEP });
