// The room-only depth map (CSW6, 2026-12-01 — template B "Body match", step 2): the picture's depth map with the woman
// taken out, so Seedream places HER body in the room instead of following the other woman's outline. On raw pixels,
// pure (no sharp, no I/O — the worker's media node decodes and encodes: roomDepthFile.ts):
//   1. her area = SAM 3's mask (white = her), widened by ROOM.dilate of the long side (≈ 2.5 %) — an exact Euclidean
//      distance to the mask (Felzenszwalb–Huttenlocher), so the widening is round, not square;
//   2. the room's depth everywhere, from the pixels outside her area only: a push-pull fill — the known pixels averaged
//      down a pyramid (2 × 2 → 1, each level's weight = twice the share of known pixels under it, at most 1), then pulled back up with
//      bilinear upsampling, a level's own value kept where it is known and the coarser one filling in where it is not
//      (smooth, no streaks);
//   3. her area takes the fill; a band ROOM.feather of the long side (≈ 1 %) outside it blends from the fill to the
//      depth map, so no edge is left where she stood; everything beyond keeps the depth map's own pixels.
// An empty mask gives the depth map back unchanged; a mask over everything gives 0 (far).

export const ROOM = {
  /** her area widened by this share of the long side */
  dilate: 0.025,
  /** the blend band outside it, as a share of the long side */
  feather: 0.01,
  /** a mask pixel at or above this is her */
  threshold: 128,
  /** the worker makes the map at most this long side (Seedream 5.5 Edit's longest output side) */
  maxEdge: 3136,
} as const;

const FAR = 1e20;
/** a coarser pixel's weight = the share of known pixels under it × this, at most 1 */
const PUSH_TRUST = 2;

/** 1-D squared distance transform of f (Felzenszwalb & Huttenlocher, 2012), into d. v / z are scratch. */
function dt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/** the squared Euclidean distance of every pixel to the nearest pixel of `on` (≥ 1e20 when there is none). Pure. */
export function distanceSquared(on: Uint8Array, w: number, h: number): Float32Array {
  const n = Math.max(w, h);
  const f = new Float64Array(n), d = new Float64Array(n), z = new Float64Array(n + 1);
  const v = new Int32Array(n);
  const out = new Float32Array(w * h);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = on[y * w + x] ? 0 : FAR;
    dt1(f, h, d, v, z);
    for (let y = 0; y < h; y++) out[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) f[x] = out[row + x];
    dt1(f, w, d, v, z);
    for (let x = 0; x < w; x++) out[row + x] = d[x];
  }
  return out;
}

type Level = { w: number; h: number; c: Float32Array; a: Float32Array };

/** bilinear sample of a level's values at the position of a pixel of the level below it (half its size). */
function upsample(L: Level, x: number, y: number): number {
  const fx = Math.min(L.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
  const fy = Math.min(L.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(L.w - 1, x0 + 1), y1 = Math.min(L.h - 1, y0 + 1);
  const tx = fx - x0, ty = fy - y0;
  const c = L.c;
  const top = c[y0 * L.w + x0] * (1 - tx) + c[y0 * L.w + x1] * tx;
  const bot = c[y1 * L.w + x0] * (1 - tx) + c[y1 * L.w + x1] * tx;
  return top * (1 - ty) + bot * ty;
}

/** one level down: each pixel the weighted mean of the (up to) 2 × 2 under it; its weight the mean of theirs */
function down(w: number, h: number, value: (i: number) => number, weight: (i: number) => number): Level {
  const W = Math.ceil(w / 2), H = Math.ceil(h / 2);
  const c = new Float32Array(W * H), a = new Float32Array(W * H);
  for (let Y = 0; Y < H; Y++) {
    for (let X = 0; X < W; X++) {
      let s = 0, sa = 0, n = 0;
      for (let dy = 0; dy < 2; dy++) {
        const y = 2 * Y + dy;
        if (y >= h) continue;
        for (let dx = 0; dx < 2; dx++) {
          const x = 2 * X + dx;
          if (x >= w) continue;
          const i = y * w + x;
          const wt = weight(i);
          s += wt * value(i);
          sa += wt;
          n++;
        }
      }
      const j = Y * W + X;
      c[j] = sa > 0 ? s / sa : 0;
      // trusted fully from half covered up: with the plain mean the fill drifts from the room at her edge (an outline
      // shows); trusting only fully covered pixels leaves streaks — measured on a sample, PUSH_TRUST 2 keeps the edge
      // step under one grey level with a smooth inside
      a[j] = n ? Math.min(1, (sa / n) * PUSH_TRUST) : 0;
    }
  }
  return { w: W, h: H, c, a };
}

/** The push-pull fill of `values` from the pixels where `known(i)`: the filled field at half size (level 1 of the
 *  pyramid, every pixel filled), sampled back to full size with `fillAt(x, y)`. Pure. */
export function pushPull(values: ArrayLike<number>, known: (i: number) => boolean, w: number, h: number): { fillAt: (x: number, y: number) => number } {
  const levels: Level[] = [down(w, h, (i) => values[i], (i) => (known(i) ? 1 : 0))];
  while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
    const L = levels[levels.length - 1];
    levels.push(down(L.w, L.h, (i) => L.c[i], (i) => L.a[i]));
  }
  // pull back up: a level keeps its value by its weight, the coarser one fills the rest
  for (let k = levels.length - 2; k >= 0; k--) {
    const L = levels[k], C = levels[k + 1];
    for (let y = 0; y < L.h; y++) {
      for (let x = 0; x < L.w; x++) {
        const i = y * L.w + x;
        const a = L.a[i];
        if (a < 1) L.c[i] = a * L.c[i] + (1 - a) * upsample(C, x, y);
      }
    }
  }
  const top = levels[0];
  return { fillAt: (x, y) => upsample(top, x, y) };
}

/** The room-only depth map: `depth` (one byte per pixel, w × h) with the area of `mask` (one byte per pixel, the same
 *  size; ≥ ROOM.threshold = her) widened, filled from the room around it, the edge blended. Pure. */
export function roomDepth(depth: Uint8Array, mask: Uint8Array, w: number, h: number, o: { dilate?: number; feather?: number; threshold?: number } = {}): Uint8Array {
  const N = w * h;
  if (depth.length !== N || mask.length !== N) throw new Error(`roomDepth: ${w}×${h} needs ${N} pixels (depth ${depth.length}, mask ${mask.length})`);
  const long = Math.max(w, h);
  const r = (o.dilate ?? ROOM.dilate) * long;
  const f = Math.max(1, (o.feather ?? ROOM.feather) * long);
  const th = o.threshold ?? ROOM.threshold;
  const on = new Uint8Array(N);
  let any = false;
  for (let i = 0; i < N; i++) {
    if (mask[i] < th) continue;
    on[i] = 1;
    any = true;
  }
  if (!any) return Uint8Array.from(depth);
  const d2 = distanceSquared(on, w, h);
  const r2 = r * r, rf2 = (r + f) * (r + f);
  const { fillAt } = pushPull(depth, (i) => d2[i] > r2, w, h);
  const out = new Uint8Array(N);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const dd = d2[i];
      if (dd >= rf2) {
        out[i] = depth[i];
        continue;
      }
      const fill = fillAt(x, y);
      const t = dd <= r2 ? 0 : (Math.sqrt(dd) - r) / f;
      const t2 = t * t * (3 - 2 * t); // smoothstep: no crease at either side of the band
      out[i] = Math.max(0, Math.min(255, Math.round(fill * (1 - t2) + depth[i] * t2)));
    }
  }
  return out;
}
