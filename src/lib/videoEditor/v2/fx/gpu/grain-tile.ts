// Retouch (fx) — grain argentique : tuile de bruit déterministe + échantillonneur de référence.
//
// Tuile 512² RGBA (spec §10.9), graine 0x5EEDF1A1, mulberry32 + Box-Muller :
//   R = luminance fine   (flou gaussien périodique σt = 0.55 texel)
//   G = luminance grosse (σt = 1.25)
//   B, A = Cb, Cr        (σt = 1.0)
// Chaque canal est ramené à moyenne 0, écart-type 1 ; sa corrélation entre voisins ρ1 est
// MESURÉE ici et passée au shader (correction de variance du filtrage bilinéaire : pas de
// réseau ni de moiré, σ constant quelle que soit la phase dans la cellule).
// Le logarithme, le cosinus et l'exponentielle sont calculés ici avec les seules
// opérations IEEE exactes (+ − × ÷ √) : la tuile est identique au bit près dans tous les
// moteurs JS (Chrome, Safari, Node), donc le même grain en aperçu, à l'export et sur un
// autre appareil.
// `grainSampleRef` est le miroir CPU exact de l'échantillonnage du shader final (tests).
// Pur, sans DOM ; calculé une fois (≈ 0,1 s) et mémorisé.

import { mulberry32, type GrainCadence, type GrainResponse } from "../types";
import { toHalfArray } from "./half";

export const GRAIN_TILE_SIZE = 512;
export const GRAIN_SEED = 0x5eedf1a1;
/** Côté d'un bloc de pavage stochastique, en cellules. */
export const GRAIN_BLOCK = 64;
/** σ (texels) du flou de chaque canal R, G, B, A. */
export const GRAIN_SIGMAS: readonly [number, number, number, number] = [0.55, 1.25, 1.0, 1.0];
/** Décalage des indices de bloc (toujours positifs avant la conversion en entier non signé). */
export const GRAIN_BLOCK_BIAS = 4096;

/** Réponse du grain à la luminance Y′ : 8 nœuds en Y = k/7, interpolation linéaire. */
export const GRAIN_RESPONSE_CURVES: Readonly<Record<GrainResponse, readonly number[]>> = {
  film: [0.35, 0.75, 1, 1, 0.9, 0.7, 0.45, 0.25],
  flat: [1, 1, 1, 1, 1, 1, 1, 1],
  shadows: [1, 1, 0.9, 0.7, 0.5, 0.35, 0.25, 0.15],
};

/* ─────────────── Mathématiques déterministes (bit à bit entre moteurs) ─────────────── */

const LN2 = 0.6931471805599453;
const SQRT2 = 1.4142135623730951;
const HALF_PI = 1.5707963267948966;
const INV_ODD = Array.from({ length: 16 }, (_, k) => 1 / (2 * k + 1));
const INV_FACT = (() => {
  const f = [1];
  for (let i = 1; i <= 24; i++) f.push(f[i - 1] / i);
  return f;
})();

/** ln(x), x > 0 fini : réduction exacte par puissances de 2 puis série d'atanh. */
export function detLog(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) return NaN;
  let m = x, e = 0;
  while (m >= SQRT2) { m *= 0.5; e++; }
  while (m < SQRT2 * 0.5) { m *= 2; e--; }
  const z = (m - 1) / (m + 1), z2 = z * z;
  let s = INV_ODD[15];
  for (let k = 14; k >= 0; k--) s = INV_ODD[k] + z2 * s;
  return 2 * z * s + e * LN2;
}

/** 2^k exact (k entier). */
function pow2(k: number): number {
  let r = 1;
  if (k >= 0) for (let i = 0; i < k; i++) r *= 2;
  else for (let i = 0; i < -k; i++) r *= 0.5;
  return r;
}

/** e^x (|x| < 700) : x = k·ln2 + r, |r| ≤ ln2/2, série de Taylor. */
export function detExp(x: number): number {
  if (!Number.isFinite(x)) return x > 0 ? Infinity : 0;
  if (x < -700) return 0;
  const k = Math.round(x / LN2);
  const r = x - k * LN2;
  let s = INV_FACT[20];
  for (let i = 19; i >= 0; i--) s = INV_FACT[i] + r * s;
  return s * pow2(k);
}

function sinTaylor(t: number): number {
  const t2 = t * t;
  let s = INV_FACT[21];
  for (let i = 19; i >= 1; i -= 2) s = INV_FACT[i] - t2 * s;
  return t * s;
}
function cosTaylor(t: number): number {
  const t2 = t * t;
  let s = INV_FACT[20];
  for (let i = 18; i >= 0; i -= 2) s = INV_FACT[i] - t2 * s;
  return s;
}

/** [cos(2πu), sin(2πu)] pour u ∈ [0, 1), par quadrants et symétrie (|θ| ≤ π/4). */
export function detCosSin2Pi(u: number): [number, number] {
  const r = u * 4;
  const q = Math.floor(r);
  const f = r - q; // [0, 1) : angle f·π/2 dans le quadrant q
  let c: number, s: number;
  if (f <= 0.5) { const t = f * HALF_PI; c = cosTaylor(t); s = sinTaylor(t); }
  else { const t = (1 - f) * HALF_PI; c = sinTaylor(t); s = cosTaylor(t); }
  switch (((q % 4) + 4) % 4) {
    case 0: return [c, s];
    case 1: return [-s, c];
    case 2: return [-c, -s];
    default: return [s, -c];
  }
}

/* ─────────────── Hachage (miroir exact du shader) ─────────────── */

/** pcg2d (Jarzynski & Olano 2020) sur deux entiers 32 bits non signés. */
export function pcg2d(x: number, y: number): [number, number] {
  let vx = (Math.imul(x >>> 0, 1664525) + 1013904223) >>> 0;
  let vy = (Math.imul(y >>> 0, 1664525) + 1013904223) >>> 0;
  vx = (vx + Math.imul(vy, 1664525)) >>> 0;
  vy = (vy + Math.imul(vx, 1664525)) >>> 0;
  vx = (vx ^ (vx >>> 16)) >>> 0;
  vy = (vy ^ (vy >>> 16)) >>> 0;
  vx = (vx + Math.imul(vy, 1664525)) >>> 0;
  vy = (vy + Math.imul(vx, 1664525)) >>> 0;
  vx = (vx ^ (vx >>> 16)) >>> 0;
  vy = (vy ^ (vy >>> 16)) >>> 0;
  return [vx, vy];
}

/** Indice d'image du grain (et des graines du tramage) : ne dépend pas des i/s de sortie. */
export function grainFrameIndex(timelineTime: number, cadence: GrainCadence | number): number {
  const c = cadence > 0 ? cadence : 30;
  const fi = Math.floor((Number.isFinite(timelineTime) ? timelineTime : 0) * c + 1e-4);
  return fi < 0 ? 0 : fi;
}

/** Taille de cellule (px du cadre) : (1.5 + 2.5·size/100) px à 1080 de petit côté. */
export function grainCellPx(size: number, frameMin: number): number {
  const s = Math.max(0, Math.min(100, Number.isFinite(size) ? size : 35));
  return (1.5 + (2.5 * s) / 100) * (frameMin / 1080);
}

/** Courbe de réponse à Y′ (0..1). */
export function grainResponseAt(curve: readonly number[], y: number): number {
  const x = Math.max(0, Math.min(1, y)) * 7;
  const i = Math.min(6, Math.floor(x));
  return curve[i] + (curve[i + 1] - curve[i]) * (x - i);
}

/* ─────────────── Tuile ─────────────── */

export interface GrainTile {
  size: number;
  /** RGBA entrelacé, float32 (moyenne 0, écart-type 1 par canal). */
  data: Float32Array;
  /** Les mêmes valeurs en demi-flottants (envoi RGBA16F). */
  half: Uint16Array;
  /** Corrélation entre voisins (moyenne horizontale / verticale) par canal R, G, B, A. */
  rho1: [number, number, number, number];
}

function gaussKernel(sigma: number): Float64Array {
  const R = Math.ceil(4 * sigma), w = new Float64Array(2 * R + 1);
  let s = 0;
  for (let j = -R; j <= R; j++) { w[j + R] = detExp(-(j * j) / (2 * sigma * sigma)); s += w[j + R]; }
  for (let j = 0; j < w.length; j++) w[j] /= s;
  return w;
}

/** Flou gaussien séparable PÉRIODIQUE (la tuile se raccorde sans couture). */
function blurPeriodic(x: Float64Array, N: number, sigma: number): Float64Array {
  const w = gaussKernel(sigma), R = (w.length - 1) / 2;
  const tmp = new Float64Array(N * N), out = new Float64Array(N * N);
  for (let y = 0; y < N; y++) {
    const row = y * N;
    for (let xx = 0; xx < N; xx++) {
      let s = 0;
      for (let j = -R; j <= R; j++) s += w[j + R] * x[row + ((xx + j + N) & (N - 1))];
      tmp[row + xx] = s;
    }
  }
  for (let y = 0; y < N; y++) {
    for (let xx = 0; xx < N; xx++) {
      let s = 0;
      for (let j = -R; j <= R; j++) s += w[j + R] * tmp[((y + j + N) & (N - 1)) * N + xx];
      out[y * N + xx] = s;
    }
  }
  return out;
}

let TILE: GrainTile | null = null;

/** La tuile (calculée au premier appel, puis mémorisée). */
export function grainTile(): GrainTile {
  if (TILE) return TILE;
  const N = GRAIN_TILE_SIZE, NN = N * N;
  const rng = mulberry32(GRAIN_SEED);
  const data = new Float32Array(NN * 4);
  const rho1: [number, number, number, number] = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const white = new Float64Array(NN);
    for (let i = 0; i < NN; i += 2) {
      const u1 = 1 - rng(), u2 = rng(); // u1 ∈ (0, 1]
      const r = Math.sqrt(-2 * detLog(u1));
      const [co, si] = detCosSin2Pi(u2);
      white[i] = r * co;
      white[i + 1] = r * si;
    }
    const b = blurPeriodic(white, N, GRAIN_SIGMAS[c]);
    let mean = 0;
    for (let i = 0; i < NN; i++) mean += b[i];
    mean /= NN;
    let v = 0;
    for (let i = 0; i < NN; i++) { b[i] -= mean; v += b[i] * b[i]; }
    const sd = Math.sqrt(v / NN);
    for (let i = 0; i < NN; i++) b[i] /= sd;
    let ch = 0, cv = 0, s2 = 0;
    for (let y = 0; y < N; y++) {
      for (let xx = 0; xx < N; xx++) {
        const i = y * N + xx;
        ch += b[i] * b[y * N + ((xx + 1) & (N - 1))];
        cv += b[i] * b[((y + 1) & (N - 1)) * N + xx];
        s2 += b[i] * b[i];
      }
    }
    rho1[c] = (ch + cv) / (2 * s2);
    for (let i = 0; i < NN; i++) data[i * 4 + c] = b[i];
  }
  TILE = { size: N, data, half: toHalfArray(data), rho1 };
  return TILE;
}

/* ─────────────── Échantillonnage (miroir CPU du shader final) ─────────────── */

/** Variance relative d'un mélange bilinéaire de deux texels de corrélation ρ, fraction f. */
export function bilinearVariance(f: number, rho: number): number {
  return (1 - f) * (1 - f) + f * f + 2 * f * (1 - f) * rho;
}

/** Décalage entier (texels) du bloc (bx, by) à l'image fi. */
export function grainBlockOffset(bx: number, by: number, fi: number): [number, number] {
  const [hx, hy] = pcg2d((bx + GRAIN_BLOCK_BIAS) ^ (Math.imul(fi, 1664525) >>> 0), (by + GRAIN_BLOCK_BIAS) ^ 0x9e37);
  return [Math.floor((hx / 4294967296) * GRAIN_TILE_SIZE), Math.floor((hy / 4294967296) * GRAIN_TILE_SIZE)];
}

function fetchBilinear(t: GrainTile, x: number, y: number, out: Float64Array): void {
  const N = t.size;
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const xa = ((x0 % N) + N) % N, xb = (xa + 1) % N, ya = ((y0 % N) + N) % N, yb = (ya + 1) % N;
  for (let c = 0; c < 4; c++) {
    const v00 = t.data[(ya * N + xa) * 4 + c], v10 = t.data[(ya * N + xb) * 4 + c];
    const v01 = t.data[(yb * N + xa) * 4 + c], v11 = t.data[(yb * N + xb) * 4 + c];
    out[c] = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
  }
}

const SMOOTH = (x: number): number => x * x * (3 - 2 * x);

/** Grain au point q (en cellules, espace du cadre) pour l'image fi : 4 canaux corrigés,
 *  variance 1. `correct = false` : sans correction de variance (tests). */
export function grainSampleRef(qx: number, qy: number, fi: number, correct = true, tile: GrainTile = grainTile()): [number, number, number, number] {
  const bqx = qx / GRAIN_BLOCK - 0.5, bqy = qy / GRAIN_BLOCK - 0.5;
  const ix = Math.floor(bqx), iy = Math.floor(bqy);
  const wx1 = SMOOTH(bqx - ix), wy1 = SMOOTH(bqy - iy);
  const wx = [1 - wx1, wx1], wy = [1 - wy1, wy1];
  const acc = [0, 0, 0, 0];
  const tap = new Float64Array(4);
  let w2 = 0;
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      const w = wx[i] * wy[j];
      const [ox, oy] = grainBlockOffset(ix + i, iy + j, fi);
      fetchBilinear(tile, qx + ox, qy + oy, tap);
      for (let c = 0; c < 4; c++) acc[c] += w * tap[c];
      w2 += w * w;
    }
  }
  const norm = 1 / Math.sqrt(w2);
  const fx = qx - Math.floor(qx), fy = qy - Math.floor(qy);
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const k = correct ? 1 / Math.sqrt(bilinearVariance(fx, tile.rho1[c]) * bilinearVariance(fy, tile.rho1[c])) : 1;
    out[c] = acc[c] * norm * k;
  }
  return out;
}

/** Luminance du grain : mélange fin / gros selon la rugosité, variance 1. */
export function grainLuma(fine: number, coarse: number, roughness01: number): number {
  const r = Math.max(0, Math.min(1, roughness01));
  return ((1 - r) * fine + r * coarse) / Math.sqrt((1 - r) * (1 - r) + r * r);
}
