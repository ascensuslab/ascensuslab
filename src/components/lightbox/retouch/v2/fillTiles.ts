/**
 * Which squares of a picture the background fill reads (BP5, 2026-12-22). LaMa takes 512 × 512, so the hole she leaves is
 * covered by squares cut from the picture at the finest scale that needs at most `most` of them, from the top (her head)
 * down. Neighbours overlap: a later square sees the earlier one's fill as background, so the fills join without a seam.
 *
 * Pure (no DOM): the golden runs it as it is.
 */
export type Tile = { x: number; y: number; side: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };

/** how much two neighbours share, as a part of the square */
export const OVERLAP = 0.25;

/** the smallest box round every marked pixel, null when nothing is marked */
export function boxOf(mark: Uint8Array, w: number, h: number): Box | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mark[y * w + x]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

/** the starts of the squares along one side of the picture that cover from..to */
function starts(from: number, to: number, side: number, full: number): number[] {
  const need = to - from;
  const n = need <= side ? 1 : Math.ceil((need - side) / (side * (1 - OVERLAP))) + 1;
  const clamp = (v: number) => Math.max(0, Math.min(full - side, Math.round(v)));
  if (n === 1) return [clamp((from + to - side) / 2)];
  return Array.from({ length: n }, (_, i) => clamp(from + ((need - side) * i) / (n - 1)));
}

export function fillTiles(hole: Box, w: number, h: number, most = 3): Tile[] {
  const short = Math.min(w, h);
  // room round her: a square needs real background on both sides to continue it
  const pad = short * 0.12;
  const x0 = Math.max(0, hole.x0 - pad);
  const y0 = Math.max(0, hole.y0 - pad);
  const x1 = Math.min(w, hole.x1 + pad);
  const y1 = Math.min(h, hole.y1 + pad);
  let tiles: Tile[] = [];
  for (let k = 0.55; ; k += 0.05) {
    const side = Math.round(Math.min(short, Math.max(short * k, Math.min(x1 - x0, y1 - y0))));
    tiles = starts(y0, y1, side, h).flatMap((y) => starts(x0, x1, side, w).map((x) => ({ x, y, side })));
    if (tiles.length <= most || side >= short) return tiles;
  }
}
