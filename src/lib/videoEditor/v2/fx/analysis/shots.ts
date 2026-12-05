// Retouch (fx) — découpage en plans (spec §6.4 « Shots ») : le lissage, l'interpolation,
// la stabilisation et les enveloppes ne traversent jamais une coupe.
//   d_k = χ²(histogramme de luminance 32 classes d'une vignette 64×36, k−1 → k) ;
//   coupe en k si d_k > max(0.35, 4·médiane(d sur ±15 échantillons)) ET un saut du sujet
//   (corps : centre du torse > 0.25·T, ou pose perdue / trouvée ; visage : centre > 1·IOD,
//   ou visage perdu / trouvé) ;
//   changement d'identité (torse > 0.3·T ou visage > 1.5·IOD en un échantillon) = coupe,
//   à condition que le saut tienne à l'échantillon suivant (un raté isolé de la pose n'en
//   est pas une). Un plan fait au moins MIN_SHOT échantillons. Pur, sans DOM.

export const HIST_BINS = 32;
export const THUMB_W = 64;
export const THUMB_H = 36;
const MIN_SHOT = 3;

/** Histogramme de luminance normalisé (32 classes) d'une vignette RGBA. */
export function lumaHist(rgba: ArrayLike<number>): Float32Array {
  const h = new Float32Array(HIST_BINS), n = rgba.length >> 2;
  if (!n) return h;
  for (let i = 0; i < n; i++) {
    const y = 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2];
    h[Math.min(HIST_BINS - 1, Math.floor(y / 256 * HIST_BINS))]++;
  }
  for (let b = 0; b < HIST_BINS; b++) h[b] /= n;
  return h;
}

/** Distance du χ² entre deux histogrammes normalisés (0 = identiques, 1 = disjoints). */
export function chiSquare(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) { const t = a[i] + b[i]; if (t > 0) s += (a[i] - b[i]) * (a[i] - b[i]) / t; }
  return 0.5 * s;
}

export interface ShotInput {
  n: number;
  /** Histogramme par échantillon (null = image non lue). */
  hist: (Float32Array | null)[];
  /** Centre du sujet (V) et échelle (T pour le torse, IOD pour le visage) ; null = sujet absent. */
  center: (k: number) => { x: number; y: number; s: number } | null;
  /** Seuils : jump = saut confirmant une coupe d'histogramme ; ident = changement d'identité (× s). */
  jump: number;
  ident: number;
}

/** Débuts des plans (k0), 0 compris, croissants. */
export function detectCuts(inp: ShotInput): number[] {
  const n = inp.n;
  const d = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    const a = inp.hist[k - 1], b = inp.hist[k];
    d[k] = a && b ? chiSquare(a, b) : 0;
  }
  const cuts: number[] = [0];
  const tmp: number[] = [];
  const far = (p: { x: number; y: number; s: number } | null, q: { x: number; y: number; s: number } | null, f: number): boolean =>
    !!p && !!q && Math.hypot(q.x - p.x, q.y - p.y) > f * Math.max(1e-6, p.s);
  for (let k = 1; k < n; k++) {
    if (k - cuts[cuts.length - 1] < MIN_SHOT || n - k < MIN_SHOT) continue;
    const p = inp.center(k - 1), q = inp.center(k), q2 = k + 1 < n ? inp.center(k + 1) : q;
    // Changement d'identité : saut énorme en un échantillon, qui tient à l'échantillon suivant.
    if (far(p, q, inp.ident) && far(p, q2, inp.ident)) { cuts.push(k); continue; }
    tmp.length = 0;
    for (let j = Math.max(1, k - 15); j <= Math.min(n - 1, k + 15); j++) if (j !== k) tmp.push(d[j]);
    tmp.sort((x, y) => x - y);
    const med = tmp.length ? tmp[tmp.length >> 1] : 0;
    if (!(d[k] > Math.max(0.35, 4 * med))) continue;
    const lostFound = !p !== !q;
    if (lostFound || far(p, q, inp.jump)) cuts.push(k);
  }
  return cuts;
}

/** Plans [k0, k1] depuis les débuts. */
export function shotSpans(cuts: number[], n: number): { k0: number; k1: number }[] {
  const s = cuts.filter((k, i) => k >= 0 && k < n && (i === 0 || k > cuts[i - 1]));
  if (!s.length || s[0] !== 0) s.unshift(0);
  return s.map((k0, i) => ({ k0, k1: (i + 1 < s.length ? s[i + 1] : n) - 1 }));
}
