// Retouch (fx) — miroir CPU des mathématiques de la couleur (spec §10.7, §10.6, §10.8).
//
// Mêmes formules, dans le même ordre, que les shaders (shaders/common.ts, main.ts,
// final.ts) : sert aux tests (neutre = identité, Bradford, courbe de contraste monotone,
// OKLab, bandes de teinte, LUT tétraédrique) et de documentation exécutable. Les
// matrices (balance des blancs) et les tables (courbes) sont calculées ICI puis envoyées
// au GPU telles quelles : le shader ne fait que les appliquer.
// Pur, sans DOM.

import { HUE_BAND_CENTERS, type FxLutData } from "../types";
import { fromHalfArray } from "./half";

export type Vec3 = [number, number, number];

/* ─────────────── Petits outils ─────────────── */

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** smoothstep GLSL (bornes dans l'ordre du shader). */
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Luminance BT.709 (linéaire) et luma Y′ BT.709 (gamma) : mêmes coefficients. */
export const LUM709: Vec3 = [0.2126, 0.7152, 0.0722];
export const luma = (c: Vec3): number => LUM709[0] * c[0] + LUM709[1] * c[1] + LUM709[2] * c[2];

/** EOTF sRGB exacte (par morceaux). */
export function srgbToLinear(x: number): number {
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}
export function linearToSrgb(x: number): number {
  return x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
}

/** Y′CbCr BT.709 sur des valeurs gamma (Cb, Cr centrés sur 0). */
export function ycc(c: Vec3): Vec3 {
  const y = luma(c);
  return [y, (c[2] - y) / 1.8556, (c[0] - y) / 1.5748];
}
export function rgbFromYcc(v: Vec3): Vec3 {
  const r = v[0] + 1.5748 * v[2];
  const b = v[0] + 1.8556 * v[1];
  const g = (v[0] - 0.2126 * r - 0.0722 * b) / 0.7152;
  return [r, g, b];
}

/* ─────────────── Matrices 3×3 (rangées par colonnes, comme mat3.ts / GLSL) ─────────────── */

export type M3 = Float64Array;
/** Construit une matrice par colonnes à partir de ses lignes. */
export function m3FromRows(r0: Vec3, r1: Vec3, r2: Vec3): M3 {
  return new Float64Array([r0[0], r1[0], r2[0], r0[1], r1[1], r2[1], r0[2], r1[2], r2[2]]);
}
export function m3Mul(A: ArrayLike<number>, B: ArrayLike<number>): M3 {
  const r = new Float64Array(9);
  for (let c = 0; c < 3; c++) for (let rr = 0; rr < 3; rr++) {
    r[c * 3 + rr] = A[rr] * B[c * 3] + A[3 + rr] * B[c * 3 + 1] + A[6 + rr] * B[c * 3 + 2];
  }
  return r;
}
export function m3Apply(m: ArrayLike<number>, v: Vec3): Vec3 {
  return [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
}
export function m3Inverse(m: ArrayLike<number>): M3 {
  const a = m[0], b = m[3], c = m[6], d = m[1], e = m[4], f = m[7], g = m[2], h = m[5], i = m[8];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const inv = 1 / det;
  return m3FromRows(
    [A * inv, -(b * i - c * h) * inv, (b * f - c * e) * inv],
    [B * inv, (a * i - c * g) * inv, -(a * f - c * d) * inv],
    [C * inv, -(a * h - b * g) * inv, (a * e - b * d) * inv],
  );
}
export const M3_IDENTITY: M3 = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

/** sRGB linéaire (D65) → XYZ, et retour. */
export const SRGB_TO_XYZ = m3FromRows([0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]);
export const XYZ_TO_SRGB = m3Inverse(SRGB_TO_XYZ);
/** Espace de cônes de Bradford. */
export const BRADFORD = m3FromRows([0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]);
export const BRADFORD_INV = m3Inverse(BRADFORD);

/* ─────────────── Balance des blancs (Bradford) ─────────────── */

/** Température proximale → chromaticité xy (Kim et al. 2002, cubiques ; 1667..25000 K). */
export function kimCctToXy(T: number): [number, number] {
  const t = Math.max(1667, Math.min(25000, T));
  const t2 = t * t, t3 = t2 * t;
  const x = t <= 4000
    ? -0.2661239e9 / t3 - 0.2343589e6 / t2 + 0.8776956e3 / t + 0.17991
    : -3.0258469e9 / t3 + 2.1070379e6 / t2 + 0.2226347e3 / t + 0.24039;
  const x2 = x * x, x3 = x2 * x;
  const y = t <= 2222
    ? -1.1063814 * x3 - 1.3481102 * x2 + 2.18555832 * x - 0.20219683
    : t <= 4000
      ? -0.9549476 * x3 - 1.37418593 * x2 + 2.09137015 * x - 0.16748867
      : 3.081758 * x3 - 5.8733867 * x2 + 3.75112997 * x - 0.37001483;
  return [x, y];
}

/** Blanc source de la correction : CCT = 6504·2^(0.6·temp/100), puis Δv′ = 0.012·tint/100. XYZ (Y = 1). */
export function wbSourceWhite(temperature: number, tint: number): Vec3 {
  const [x, y] = kimCctToXy(6504 * 2 ** ((0.6 * temperature) / 100));
  const den = -2 * x + 12 * y + 3;
  const u = (4 * x) / den, v = (9 * y) / den + (0.012 * tint) / 100;
  const d2 = 6 * u - 16 * v + 12;
  const xx = (9 * u) / d2, yy = (4 * v) / d2;
  return [xx / yy, 1, (1 - xx - yy) / yy];
}

/** Matrice de balance des blancs (sRGB linéaire → sRGB linéaire, par colonnes).
 *  M = XYZ→sRGB · Bradford⁻¹ · diag(ρ_réf/ρ_src) · Bradford · sRGB→XYZ, le blanc de référence
 *  étant celui de (0, 0) : (0, 0) donne exactement l'identité. « + » = plus chaud / plus magenta.
 *  Normalisée pour que le blanc garde sa luminance (la balance ne change pas la luminosité). */
export function bradfordWB(temperature: number, tint: number): M3 {
  if (!temperature && !tint) return new Float64Array(M3_IDENTITY);
  const ref = m3Apply(BRADFORD, wbSourceWhite(0, 0));
  const src = m3Apply(BRADFORD, wbSourceWhite(temperature, tint));
  const D = m3FromRows([ref[0] / src[0], 0, 0], [0, ref[1] / src[1], 0], [0, 0, ref[2] / src[2]]);
  const M = m3Mul(XYZ_TO_SRGB, m3Mul(BRADFORD_INV, m3Mul(D, m3Mul(BRADFORD, SRGB_TO_XYZ))));
  const w = m3Apply(M, [1, 1, 1]);
  const k = 1 / luma(w);
  for (let i = 0; i < 9; i++) M[i] *= k;
  return M;
}

/* ─────────────── Tonalité (sur y = Y^(1/2.2)) ─────────────── */

export interface ToneParams {
  /** k du contraste : (v ≥ 0 ? 0.6 : 0.5)·v/100. */
  contrast: number;
  /** -1..1 chacun. */
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
}
export const TONE_PIVOT = 0.46;
/** Fin de la zone des ombres (PE : 0.55 ; 0.6 garde la courbe monotone à +100). */
export const SHADOW_EDGE = 0.6;

export function contrastK(v: number): number {
  return ((v >= 0 ? 0.6 : 0.5) * v) / 100;
}

/** Courbe de contraste : monotone, extrémités fixes, C1 au pivot. */
export function contrastCurve(y: number, k: number): number {
  const p = TONE_PIVOT;
  if (!k) return y;
  const t = clamp01(y);
  return t < p ? p * (t / p) ** (1 + k) : 1 - (1 - p) * ((1 - t) / (1 - p)) ** (1 + k);
}

/** Courbe de tonalité complète sur y (contraste, hautes lumières, ombres, blancs, noirs) ;
 *  chaque étape est monotone sur [0, 1] (toutes les combinaisons à ±100 aussi). */
export function toneCurve(y0: number, t: ToneParams): number {
  let y = contrastCurve(y0, t.contrast);
  if (t.highlights) y += t.highlights * 0.32 * smoothstep(0.35, 1, y) * (t.highlights > 0 ? 1 - y : y);
  // Ombres : formule de PE, transition élargie à 0.6 (au lieu de 0.55) pour rester monotone à +100.
  if (t.shadows) y += t.shadows * 0.38 * (1 - smoothstep(0, SHADOW_EDGE, y)) * (t.shadows > 0 ? 1 - y : y);
  if (t.whites) y += t.whites * 0.25 * smoothstep(0.6, 1, y) * (t.whites > 0 ? 1 - y : y);
  if (t.blacks) y += t.blacks * 0.2 * (1 - smoothstep(0, 0.3, y)) * (t.blacks > 0 ? 1 - y : y);
  return clamp01(y);
}

/** Ramène une couleur linéaire dans [0,1]³ en la désaturant vers sa luminance (teinte gardée). */
export function gamutFit(c: Vec3): Vec3 {
  const Y = clamp01(luma(c));
  let t = 1;
  for (let i = 0; i < 3; i++) {
    const v = c[i];
    if (v > 1 && v - Y > 1e-9) t = Math.min(t, (1 - Y) / (v - Y));
    else if (v < 0 && Y - v > 1e-9) t = Math.min(t, Y / (Y - v));
  }
  return [Y + (c[0] - Y) * t, Y + (c[1] - Y) * t, Y + (c[2] - Y) * t];
}

/** Tonalité appliquée à une couleur linéaire : rapport y′^2.2 / Y (au plus ×8), le reste de
 *  l'éclaircissement en gris neutre (noirs relevés sans bruit coloré), puis gamutFit. */
export function toneApply(lin: Vec3, t: ToneParams): Vec3 {
  const Y = Math.max(0, luma(lin));
  const y = Y ** (1 / 2.2);
  const Yp = toneCurve(y, t) ** 2.2;
  const r = Math.min(Yp / Math.max(Y, 1e-5), 8);
  const o: Vec3 = [lin[0] * r, lin[1] * r, lin[2] * r];
  const rest = Math.max(Yp - luma(o), 0);
  return gamutFit([o[0] + rest, o[1] + rest, o[2] + rest]);
}

/* ─────────────── OKLab (Ottosson), sur du sRGB linéaire ─────────────── */

const cbrt = (x: number): number => (x < 0 ? -((-x) ** (1 / 3)) : x ** (1 / 3));

export function linearToOklab(c: Vec3): Vec3 {
  const l = 0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2];
  const m = 0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2];
  const s = 0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2];
  const l_ = cbrt(l), m_ = cbrt(m), s_ = cbrt(s);
  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}
export function oklabToLinear(L: Vec3): Vec3 {
  const l_ = L[0] + 0.3963377774 * L[1] + 0.2158037573 * L[2];
  const m_ = L[0] - 0.1055613458 * L[1] - 0.0638541728 * L[2];
  const s_ = L[0] - 0.0894841775 * L[1] - 1.291485548 * L[2];
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Poids des 8 bandes de teinte pour une teinte h (degrés) et une chroma C : cos² sur ±45°,
 *  normalisés (Σ ≤ 1), × smoothstep(.02, .08, C). */
export function hueBandWeights(hDeg: number, C: number, out = new Float64Array(8)): Float64Array {
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const d = ((((hDeg - HUE_BAND_CENTERS[i]) % 360) + 540) % 360) - 180;
    const w = Math.abs(d) < 45 ? Math.cos((Math.PI * d) / 90) ** 2 : 0;
    out[i] = w;
    sum += w;
  }
  const g = smoothstep(0.02, 0.08, C) / Math.max(1, sum);
  for (let i = 0; i < 8; i++) out[i] *= g;
  return out;
}

export interface OkParams {
  /** Par bande : décalage de teinte (degrés), facteur de chroma (s/100), luminance (l/100). */
  hsl: Float32Array | Float64Array | null;
  saturation: number;
  vibrance: number;
  /** Décalages ab des ombres et des hautes lumières (0.06·amount/100·(cos h, sin h)). */
  splitSh: [number, number];
  splitHi: [number, number];
  balance: number;
}

/** Étape OKLCh : bandes, saturation, vibrance (peau protégée par S), virage partiel. */
export function okGrade(lin: Vec3, p: OkParams, S = 0): Vec3 {
  const lab = linearToOklab(lin);
  let L = lab[0], a = lab[1], b = lab[2];
  let C = Math.hypot(a, b);
  let h = Math.atan2(b, a);
  if (p.hsl) {
    const w = hueBandWeights((h * 180) / Math.PI, C);
    let dh = 0, ds = 0, dl = 0;
    for (let i = 0; i < 8; i++) { dh += w[i] * p.hsl[i * 4]; ds += w[i] * p.hsl[i * 4 + 1]; dl += w[i] * p.hsl[i * 4 + 2]; }
    h += (dh * Math.PI) / 180;
    C *= 1 + ds;
    L += dl * 0.12 * smoothstep(0.02, 0.1, C);
  }
  C *= 1 + p.saturation;
  C *= 1 + p.vibrance * (1 - smoothstep(0, 0.22, C)) * (1 - 0.5 * S);
  C = Math.max(0, C);
  a = C * Math.cos(h);
  b = C * Math.sin(h);
  const Lc = clamp01(L);
  const ws = (1 - Lc) * (1 - Lc) * (1 + p.balance), wh = Lc * Lc * (1 - p.balance);
  a += ws * p.splitSh[0] + wh * p.splitHi[0];
  b += ws * p.splitSh[1] + wh * p.splitHi[1];
  return oklabToLinear([L, a, b]);
}

/* ─────────────── Courbes (PCHIP monotone par morceaux) ─────────────── */

/** Pentes PCHIP (Fritsch–Carlson, extrémités à 3 points préservant la forme). */
export function pchipSlopes(X: readonly number[], Y: readonly number[]): Float64Array {
  const n = X.length, m = new Float64Array(n);
  const h = new Float64Array(n - 1), d = new Float64Array(n - 1);
  for (let k = 0; k < n - 1; k++) { h[k] = X[k + 1] - X[k]; d[k] = (Y[k + 1] - Y[k]) / h[k]; }
  if (n === 2) { m[0] = m[1] = d[0]; return m; }
  for (let k = 1; k < n - 1; k++) {
    if (d[k - 1] * d[k] <= 0) { m[k] = 0; continue; }
    const w1 = 2 * h[k] + h[k - 1], w2 = h[k] + 2 * h[k - 1];
    m[k] = (w1 + w2) / (w1 / d[k - 1] + w2 / d[k]);
  }
  const end = (h0: number, h1: number, d0: number, d1: number): number => {
    let s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (Math.sign(s) !== Math.sign(d0)) s = 0;
    else if (Math.sign(d0) !== Math.sign(d1) && Math.abs(s) > Math.abs(3 * d0)) s = 3 * d0;
    return s;
  };
  m[0] = end(h[0], h[1], d[0], d[1]);
  m[n - 1] = end(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  return m;
}

/** Courbe par ses points [x, y] (x croissants) ; plate au-delà des extrémités. */
export function curveEval(pts: readonly (readonly [number, number])[], x: number, slopes?: Float64Array): number {
  const n = pts.length;
  if (n < 2) return x;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  const X = pts.map((p) => p[0]), Y = pts.map((p) => p[1]);
  const m = slopes ?? pchipSlopes(X, Y);
  let i = 0;
  while (i < n - 2 && x > X[i + 1]) i++;
  const hh = X[i + 1] - X[i], t = (x - X[i]) / hh, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * hh * m[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * hh * m[i + 1];
}

export const CURVE_LUT_SIZE = 256;

/** Table 256 × RGBA des courbes : R, G, B = courbes par canal, A = courbe maîtresse.
 *  null si aucune courbe (identité). Échantillon i en x = i/255. */
export function buildCurveLut(curves: { master?: [number, number][]; r?: [number, number][]; g?: [number, number][]; b?: [number, number][] } | null | undefined): Float32Array | null {
  if (!curves) return null;
  const chans = [curves.r, curves.g, curves.b, curves.master];
  if (!chans.some((c) => c && c.length >= 2)) return null;
  const out = new Float32Array(CURVE_LUT_SIZE * 4);
  for (let c = 0; c < 4; c++) {
    const pts = chans[c];
    const ok = pts && pts.length >= 2;
    const slopes = ok ? pchipSlopes(pts!.map((p) => p[0]), pts!.map((p) => p[1])) : undefined;
    for (let i = 0; i < CURVE_LUT_SIZE; i++) {
      const x = i / (CURVE_LUT_SIZE - 1);
      out[i * 4 + c] = ok ? clamp01(curveEval(pts!, x, slopes)) : x;
    }
  }
  return out;
}

/** Lecture linéaire de la table (comme texture() au centre des texels). */
export function curveLutAt(lut: Float32Array, ch: number, x: number): number {
  const p = clamp01(x) * (CURVE_LUT_SIZE - 1);
  const i = Math.min(CURVE_LUT_SIZE - 2, Math.floor(p)), f = p - i;
  return lut[i * 4 + ch] * (1 - f) + lut[(i + 1) * 4 + ch] * f;
}
export function applyCurves(c: Vec3, lut: Float32Array): Vec3 {
  return [0, 1, 2].map((ch) => curveLutAt(lut, ch, curveLutAt(lut, 3, c[ch]))) as Vec3;
}

/* ─────────────── LUT 3D, interpolation tétraédrique ─────────────── */

export interface LutFloat { size: number; domainMin: Vec3; domainMax: Vec3; rgb: Float32Array }
export function lutToFloat(d: FxLutData): LutFloat {
  return { size: d.size, domainMin: [...d.domainMin] as Vec3, domainMax: [...d.domainMax] as Vec3, rgb: fromHalfArray(d.data) };
}

/** Échantillon tétraédrique (6 cas), domaine remappé ; même arithmétique que le shader. */
export function lutSampleTetra(L: LutFloat, c: Vec3): Vec3 {
  const N = L.size;
  const T = (r: number, g: number, b: number): Vec3 => {
    const i = ((b * N + g) * N + r) * 3;
    return [L.rgb[i], L.rgb[i + 1], L.rgb[i + 2]];
  };
  const p = [0, 1, 2].map((k) => clamp01((c[k] - L.domainMin[k]) / (L.domainMax[k] - L.domainMin[k])) * (N - 1));
  const i = p.map((v) => Math.min(N - 2, Math.floor(v)));
  const [fr, fg, fb] = p.map((v, k) => v - i[k]);
  const [r, g, b] = i;
  const c000 = T(r, g, b), c111 = T(r + 1, g + 1, b + 1);
  const add = (base: Vec3, ...terms: [number, Vec3, Vec3][]): Vec3 => {
    const o: Vec3 = [base[0], base[1], base[2]];
    for (const [f, hi, lo] of terms) for (let k = 0; k < 3; k++) o[k] += f * (hi[k] - lo[k]);
    return o;
  };
  if (fr > fg) {
    if (fg > fb) { const c100 = T(r + 1, g, b), c110 = T(r + 1, g + 1, b); return add(c000, [fr, c100, c000], [fg, c110, c100], [fb, c111, c110]); }
    if (fr > fb) { const c100 = T(r + 1, g, b), c101 = T(r + 1, g, b + 1); return add(c000, [fr, c100, c000], [fb, c101, c100], [fg, c111, c101]); }
    const c001 = T(r, g, b + 1), c101 = T(r + 1, g, b + 1); return add(c000, [fb, c001, c000], [fr, c101, c001], [fg, c111, c101]);
  }
  if (fb > fg) { const c001 = T(r, g, b + 1), c011 = T(r, g + 1, b + 1); return add(c000, [fb, c001, c000], [fg, c011, c001], [fr, c111, c011]); }
  if (fb > fr) { const c010 = T(r, g + 1, b), c011 = T(r, g + 1, b + 1); return add(c000, [fg, c010, c000], [fb, c011, c010], [fr, c111, c011]); }
  const c010 = T(r, g + 1, b), c110 = T(r + 1, g + 1, b); return add(c000, [fg, c010, c000], [fr, c110, c010], [fb, c111, c110]);
}

/* ─────────────── Vignette (espace du cadre) ─────────────── */

/** Poids v de la vignette au point pf (px du cadre F). */
export function vignetteWeight(pfx: number, pfy: number, Fw: number, Fh: number, feather01: number, round01: number): number {
  const qx = (pfx - Fw / 2) / (Fw / 2), qy = (pfy - Fh / 2) / (Fh / 2);
  const a = Fw / Fh, k = Math.max(a, 1);
  const sx = mix(1, a / k, round01), sy = mix(1, 1 / k, round01);
  const d = Math.hypot(qx * sx, qy * sy) / Math.hypot(sx, sy);
  return smoothstep(1 - 0.9 * feather01 - 0.05, 1, d);
}

/* ─────────────── Note de référence : le grade complet (hors peau / clarté) ─────────────── */

export interface GradeRef {
  expMul: number;
  wb: ArrayLike<number> | null;
  tone: ToneParams | null;
  ok: OkParams | null;
  curves: Float32Array | null;
  lut: { lut: LutFloat; mix: number } | null;
  fade: number;
}

/** Étapes 2 à 7 de §10.7 sur une couleur gamma (0..1), dans l'ordre du shader principal. */
export function gradeRef(c0: Vec3, g: GradeRef, S = 0): Vec3 {
  let c: Vec3 = [c0[0], c0[1], c0[2]];
  if (g.expMul !== 1 || g.wb || g.tone || g.ok) {
    let lin: Vec3 = [srgbToLinear(c[0]) * g.expMul, srgbToLinear(c[1]) * g.expMul, srgbToLinear(c[2]) * g.expMul];
    if (g.wb) lin = m3Apply(g.wb, lin);
    if (g.tone) lin = toneApply(lin, g.tone);
    if (g.ok) lin = gamutFit(okGrade(lin, g.ok, S));
    lin = gamutFit(lin);
    c = [linearToSrgb(clamp01(lin[0])), linearToSrgb(clamp01(lin[1])), linearToSrgb(clamp01(lin[2]))];
  }
  if (g.curves) c = applyCurves(c, g.curves);
  if (g.lut && g.lut.mix > 0) {
    const l = lutSampleTetra(g.lut.lut, c);
    c = [mix(c[0], l[0], g.lut.mix), mix(c[1], l[1], g.lut.mix), mix(c[2], l[2], g.lut.mix)];
  }
  if (g.fade) c = c.map((v) => v * (1 - 0.28 * g.fade) + 0.11 * g.fade) as Vec3;
  return c;
}
