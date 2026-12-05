// Retouch (fx) — garde-fous anti-plis (spec §11.4, must-fix) : au lieu de « détordre »
// le champ image par image (untangle, qui saute), chaque groupe (corps, visage, lignes)
// reçoit un GAIN g ∈ [0, 1] qui garantit l'absence de pli, puis un gain composé commun.
//
//   - Groupe (forme fermée) : pour chaque cellule, G = ∇D par différences avant ;
//     det(I + gG) = 1 + g·tr(G) + g²·det(G) ; la borne est la plus petite racine
//     positive de det = DET_MIN, avec |g·G_xy|, |g·G_yx| ≤ SHEAR et g ≤ 1. Entre 0 et
//     cette racine, det reste ≥ DET_MIN : tout gain plus petit est sûr aussi.
//   - Lignes : g_r = min(1, (1 − rowDerivMin)/max(1e-9, −min(row′))) ⇒ 1 + g_r·row′ ≥ 0.8.
//   - Composé : jacobien numérique de la recherche complète (lignes, puis corps, puis
//     visage) sur la grille ; g_c = la plus grande valeur de {1, 0.9, …, 0} qui tient
//     minDet ≥ 0.5 et |cisaillement| ≤ 0.45.
//   - Enveloppe temporelle : m = runMin(g, R), puis gaussienne tronquée de même rayon
//     R = ceil(3σ), renormalisée, par plan (jamais à cheval sur une coupe) : comme le
//     noyau ne dépasse pas la fenêtre du minimum, g̃ ≤ g PARTOUT — la force baisse en
//     douceur jusqu'à 0.3 s avant un pli et ne saute jamais.
// Pur et déterministe (mêmes octets dans le Worker et sur le fil principal).

import { FOLD, ROW_N, type FieldMetrics } from "../types";
import { clamp } from "../math/pchip";

/** Plus petite racine positive de 1 + g·tr + g²·det = detMin (∞ si det n'y descend jamais). */
export function detGainBound(tr: number, det: number, detMin: number): number {
  const C = 1 - detMin;
  if (C <= 0) return 0;
  const A = det, B = tr;
  if (Math.abs(A) < 1e-12) return B < 0 ? C / -B : Infinity;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return Infinity;
  const sq = Math.sqrt(disc);
  // Formules stables : q = −(B + sign(B)·√disc)/2, racines q/A et C/q.
  const q = -0.5 * (B + (B >= 0 ? sq : -sq));
  let best = Infinity;
  const r1 = q / A, r2 = q !== 0 ? C / q : Infinity;
  if (r1 > 0 && r1 < best) best = r1;
  if (r2 > 0 && r2 < best) best = r2;
  return best;
}

/** Borne du gain d'un champ (V, grille gw × gh, pas cell) : min sur les cellules, ≤ 1. */
export function fieldGainBound(dx: ArrayLike<number>, dy: ArrayLike<number>, gw: number, gh: number, cell: number, detMin: number, shearMax: number): number {
  let g = 1;
  for (let j = 0; j < gh - 1; j++) {
    for (let i = 0; i < gw - 1; i++) {
      const k = j * gw + i;
      const a = (dx[k + 1] - dx[k]) / cell, b = (dx[k + gw] - dx[k]) / cell, c = (dy[k + 1] - dy[k]) / cell, d = (dy[k + gw] - dy[k]) / cell;
      if (a === 0 && b === 0 && c === 0 && d === 0) continue;
      const gd = detGainBound(a + d, a * d - b * c, detMin);
      if (gd < g) g = gd;
      const ab = Math.abs(b), ac = Math.abs(c);
      if (ab * g > shearMax) g = shearMax / ab;
      if (ac * g > shearMax) g = shearMax / ac;
    }
  }
  return clamp(g, 0, 1);
}

/** Dérivée minimale du décalage des lignes (V par V) d'une table (centres « gpu »). */
export function minRowSlope(lut: ArrayLike<number> | null): number {
  if (!lut) return 0;
  let m = 0;
  for (let o = 0; o + 1 < lut.length; o++) {
    const s = (lut[o + 1] - lut[o]) * (ROW_N - 1);
    if (s < m) m = s;
  }
  return m;
}
/** Borne du gain des lignes : 1 + g·row′ ≥ FOLD.rowDerivMin. */
export function rowGainBound(lut: ArrayLike<number> | null, minDeriv: number = FOLD.rowDerivMin): number {
  const m = minRowSlope(lut);
  return Math.min(1, (1 - minDeriv) / Math.max(1e-9, -m));
}

/** Métriques de la recherche composée q → s = (x, y + row(y)·H) → p = s + F(s), sur la grille
 *  (nœuds (i·cell, j·cell), V) : det et cisaillement du jacobien par différences avant,
 *  déplacement maximal, dérivée minimale des lignes. `fdx/fdy` (V) ou null ; `row` en fraction
 *  de H (centres « gpu ») ou null. */
export function compositeMetrics(fdx: Float32Array | null, fdy: Float32Array | null, row: ArrayLike<number> | null, gw: number, gh: number, cell: number, H: number): FieldMetrics {
  let minRowDeriv = 1;
  if (row) minRowDeriv = 1 + minRowSlope(row);
  if (!row) {
    if (!fdx || !fdy) return { minDet: 1, maxShear: 0, maxDispV: 0, minRowDeriv };
    return { ...nodeMetrics(null, null, fdx, fdy, gw, gh, cell), minRowDeriv };
  }
  // Positions composées par nœud.
  const n = gw * gh, PX = new Float64Array(n), PY = new Float64Array(n);
  const rowAtV = (y: number): number => {
    const f = clamp(y / H, 0, 1) * (ROW_N - 1), i = Math.min(ROW_N - 2, Math.floor(f)), w = f - i;
    return (row[i] + (row[i + 1] - row[i]) * w) * H;
  };
  for (let j = 0; j < gh; j++) {
    const y = j * cell, sy = y + rowAtV(y);
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i, x = i * cell;
      let fx = 0, fy = 0;
      if (fdx && fdy) {
        const gx = clamp(x / cell, 0, gw - 1.0001), gy = clamp(sy / cell, 0, gh - 1.0001);
        const i0 = Math.floor(gx), j0 = Math.floor(gy), ax = gx - i0, ay = gy - j0, k0 = j0 * gw + i0;
        fx = (fdx[k0] * (1 - ax) + fdx[k0 + 1] * ax) * (1 - ay) + (fdx[k0 + gw] * (1 - ax) + fdx[k0 + gw + 1] * ax) * ay;
        fy = (fdy[k0] * (1 - ax) + fdy[k0 + 1] * ax) * (1 - ay) + (fdy[k0 + gw] * (1 - ax) + fdy[k0 + gw + 1] * ax) * ay;
      }
      PX[k] = x + fx; PY[k] = sy + fy;
    }
  }
  return { ...nodeMetrics(PX, PY, null, null, gw, gh, cell), minRowDeriv };
}

/** Jacobien par différences avant, soit des positions P, soit des déplacements D aux nœuds. */
function nodeMetrics(PX: Float64Array | null, PY: Float64Array | null, DX: Float32Array | null, DY: Float32Array | null, gw: number, gh: number, cell: number): Omit<FieldMetrics, "minRowDeriv"> {
  let minDet = 1, maxShear = 0, maxDisp2 = 0;
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i;
      let ddx: number, ddy: number;
      if (PX && PY) { ddx = PX[k] - i * cell; ddy = PY[k] - j * cell; } else { ddx = DX![k]; ddy = DY![k]; }
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 > maxDisp2) maxDisp2 = d2;
      if (i >= gw - 1 || j >= gh - 1) continue;
      let a: number, b: number, c: number, d: number;
      if (PX && PY) {
        a = (PX[k + 1] - PX[k]) / cell - 1; b = (PX[k + gw] - PX[k]) / cell;
        c = (PY[k + 1] - PY[k]) / cell; d = (PY[k + gw] - PY[k]) / cell - 1;
      } else {
        a = (DX![k + 1] - DX![k]) / cell; b = (DX![k + gw] - DX![k]) / cell;
        c = (DY![k + 1] - DY![k]) / cell; d = (DY![k + gw] - DY![k]) / cell;
      }
      if (a === 0 && b === 0 && c === 0 && d === 0) continue;
      const det = (1 + a) * (1 + d) - b * c;
      if (det < minDet) minDet = det;
      const sh = Math.max(Math.abs(b), Math.abs(c));
      if (sh > maxShear) maxShear = sh;
    }
  }
  return { minDet, maxShear, maxDispV: Math.sqrt(maxDisp2) };
}

/** Le composé respecte-t-il les bornes FOLD ? */
export function compositeOk(m: FieldMetrics): boolean {
  return m.minDet >= FOLD.detMinComposite && m.maxShear <= FOLD.shearMaxComposite;
}

/** Valeurs essayées pour le gain composé, de la plus forte à 0 (arrondies en float32 : ce sont
 *  exactement les valeurs que le plan stocke). */
export const COMPOSITE_STEPS: readonly number[] = Array.from({ length: 11 }, (_, i) => Math.fround((10 - i) / 10));

/* ─────────────── Enveloppe temporelle ─────────────── */

/** Découpe [0, n) en plans à partir des débuts k0 (quelle que soit la convention de k1). */
export function shotRanges(shots: ReadonlyArray<{ k0: number }> | undefined, n: number): [number, number][] {
  if (n <= 0) return [];
  const starts = Array.from(new Set((shots ?? []).map((s) => Math.round(s.k0)).filter((k) => k > 0 && k < n))).sort((a, b) => a - b);
  const out: [number, number][] = [];
  let a = 0;
  for (const s of starts) { out.push([a, s - 1]); a = s; }
  out.push([a, n - 1]);
  return out;
}

/** Minimum glissant de rayon R, fenêtre tronquée au plan [a, b]. */
export function runMinRange(g: ArrayLike<number>, a: number, b: number, R: number, out: Float64Array): void {
  for (let k = a; k <= b; k++) {
    let m = g[k];
    const j0 = Math.max(a, k - R), j1 = Math.min(b, k + R);
    for (let j = j0; j <= j1; j++) if (g[j] < m) m = g[j];
    out[k] = m;
  }
}

/** Enveloppe g̃ ≤ g : runMin(R) puis gaussienne tronquée de même rayon, renormalisée, par plan.
 *  R = ceil(3σ), σ = FOLD.gainSigma échantillons. Résultat en float32 (ce que stocke le plan). */
export function gainEnvelope(g: ArrayLike<number>, shots: ReadonlyArray<{ k0: number }> | undefined, sigma: number = FOLD.gainSigma): Float32Array {
  const n = g.length, out = new Float32Array(n);
  if (!n) return out;
  const R = Math.max(0, Math.ceil(3 * sigma)), m = new Float64Array(n);
  const wts = new Float64Array(R + 1);
  for (let j = 0; j <= R; j++) wts[j] = sigma > 0 ? Math.exp(-(j * j) / (2 * sigma * sigma)) : j === 0 ? 1 : 0;
  for (const [a, b] of shotRanges(shots, n)) {
    runMinRange(g, a, b, R, m);
    for (let k = a; k <= b; k++) {
      let s = 0, ws = 0;
      const j0 = Math.max(a, k - R), j1 = Math.min(b, k + R);
      for (let j = j0; j <= j1; j++) { const w = wts[Math.abs(j - k)]; s += m[j] * w; ws += w; }
      // La moyenne pondérée de minima qui incluent tous g[k] ne peut dépasser g[k] ; le min
      // final protège seulement contre l'arrondi.
      out[k] = Math.fround(Math.min(s / ws, g[k]));
    }
  }
  return out;
}
