/**
 * HT1 (2026-12-22, Bartolic: "there must also be a way to make her shorter … maybe even we like cut the image dimensions … select a
 * zone and just kinda shorten it"): the Height slider. It makes one band of the picture (her legs, or the band he drags) shorter or
 * taller, evenly, with soft ends; the picture gets that much shorter or taller with it. Everything above and below the band stays
 * exactly as it is: her face, chest and waist keep their size, her hands stay on what they hold, and nothing has to be filled in
 * behind her. (Tried first: only she moves, over the locked background. Her hands left the fence and the whole of her old outline
 * had to be filled.)
 *
 * It is the last thing done to the picture: every other edit, zone, mesh point and spot keeps its place on the untouched rows, and
 * `seen` / `from` lead between those and the rows on the screen.
 *
 * Pure: numbers in, numbers out (scripts/edit-tool-golden.mts).
 */

import type { BodyAnalysis, V2Recipe } from "./types";

/** how much of the band goes or comes at ±100 */
const REACH = 0.4;
const N = 512;

export type HeightMap = {
  /** the picture's new height, 1 = as it was; a whole number of the picture's pixels */
  size: number;
  /** where a row is seen (both 0..1 from the top, of the untouched and of the new picture; past them it goes on evenly) */
  seen: (v: number) => number;
  /** which row is seen there */
  from: (v: number) => number;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** the smallest band that can be dragged */
export const BAND_MIN = 0.08;

/** The band until he drags his own: her legs from just under the hips to her feet (or the picture's end); without legs in the
 *  picture, everything under her waist. */
export function heightBand(a: BodyAnalysis): [number, number] {
  const lg = a.legsBand;
  if (lg) {
    const end = lg.footY >= 0.975 ? 1 : lg.footY;
    return [clamp(lg.hipY + (end - lg.hipY) * 0.08, 0, end - BAND_MIN), end];
  }
  const top = a.waist ? a.waist.cy : a.chest ? a.chest.cy + a.chest.ry : 0.6;
  return [clamp(top, 0, 0.8), 1];
}

/** The rows of a picture `imgH` high with the Height slider on it, or null while it rests. */
export function heightMap(recipe: V2Recipe, a: BodyAnalysis | null, imgH: number): HeightMap | null {
  const amount = recipe.body.height;
  if (!amount || !a?.hasPose) return null;
  const [y0, y1] = recipe.heightBand ?? heightBand(a);
  // soft ends, so nothing bends where the band starts; none at the picture's own edges
  const soft = (y1 - y0) * 0.2;
  const inBand = (v: number) => (v < y0 || v > y1 ? 0 : (y0 <= 0.005 ? 1 : smooth(y0, y0 + soft, v)) * (y1 >= 0.995 ? 1 : smooth(y1, y1 - soft, v)));
  const sum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) sum[i + 1] = sum[i] + inBand((i + 0.5) / N) / N;
  // whole pixels, so the rows outside the band are the picture's own, not in between two of them
  const change = Math.round((clamp(amount, -100, 100) / 100) * REACH * sum[N] * imgH) / imgH;
  if (!change) return null;
  const size = 1 + change;
  const at = Float64Array.from(sum, (s, i) => (i / N + (change * s) / sum[N]) / size);
  const seen = (v: number) => {
    if (v <= 0) return v / size;
    if (v >= 1) return 1 + (v - 1) / size;
    const i = Math.min(N - 1, Math.floor(v * N));
    return at[i] + (at[i + 1] - at[i]) * (v * N - i);
  };
  const from = (v: number) => {
    if (v <= 0) return v * size;
    if (v >= 1) return 1 + (v - 1) * size;
    let lo = 0;
    let hi = N;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (at[mid] <= v) lo = mid;
      else hi = mid;
    }
    return (lo + (v - at[lo]) / (at[hi] - at[lo])) / N;
  };
  return { size, seen, from };
}

/** the band with one end (0 = the top one) dragged to a row of the untouched picture, or the whole band moved by `by` */
export function dragBand(band: readonly [number, number], end: 0 | 1, v: number): [number, number] {
  // the picture's own edge is easy to reach
  const y = v > 0.985 ? 1 : v < 0.015 ? 0 : v;
  return end === 0 ? [clamp(y, 0, band[1] - BAND_MIN), band[1]] : [band[0], clamp(y, band[0] + BAND_MIN, 1)];
}

export function moveBand(band: readonly [number, number], by: number): [number, number] {
  const d = clamp(by, -band[0], 1 - band[1]);
  return [band[0] + d, band[1] + d];
}

export type Zones = Pick<BodyAnalysis, "head" | "chest" | "waist" | "hips" | "thighs" | "arms" | "shoulders" | "legsBand" | "neckBand">;

/** Zones with their rows put through `go`: to where they are seen (`seen`), or back onto the untouched picture (`from`). */
export function zonesThrough<T extends Partial<Zones>>(z: T, go: (v: number) => number): T {
  const oval = <O extends { cy: number; ry: number }>(o: O): O => ({ ...o, cy: go(o.cy), ry: (go(o.cy + o.ry) - go(o.cy - o.ry)) / 2 });
  const out: Partial<Zones> = { ...z };
  if (z.head) {
    const h = z.head;
    out.head = { ...oval(h), chinY: go(h.chinY), boxTop: go(h.boxTop), neckEnd: go(h.neckEnd), hairMinY: go(h.hairMinY), hairMaxY: go(h.hairMaxY) };
  }
  if (z.chest) out.chest = oval(z.chest);
  if (z.waist) out.waist = oval(z.waist);
  if (z.hips) out.hips = oval(z.hips);
  if (z.thighs) out.thighs = { left: z.thighs.left && oval(z.thighs.left), right: z.thighs.right && oval(z.thighs.right) };
  if (z.arms) {
    const arm = (r: BodyAnalysis["arms"]["left"]) => r && { ...r, y0: go(r.y0), y1: go(r.y1) };
    out.arms = { left: arm(z.arms.left), right: arm(z.arms.right) };
  }
  if (z.shoulders) out.shoulders = { ...z.shoulders, y: go(z.shoulders.y) };
  if (z.legsBand) out.legsBand = { hipY: go(z.legsBand.hipY), footY: go(z.legsBand.footY) };
  if (z.neckBand) out.neckBand = { ...z.neckBand, chinY: go(z.neckBand.chinY), shoulderY: go(z.neckBand.shoulderY) };
  return out as T;
}
