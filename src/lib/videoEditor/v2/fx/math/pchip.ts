// Retouch (fx) — courbes monotones et petits outils numériques de la géométrie.
//
// Portage 1:1 de l'éditeur photo (PE = ascensus-content-app/firebase/public/
// photo-editor.js, L1000-1050) : monoEval (PCHIP monotone), sliceCtl / sliceSrc
// (remappage 1-D d'une tranche du corps), bsplineW (poids B-spline uniformes),
// plus clamp / ramp / win / smooth1 de PE. Seuls changements (spec §11.2,
// « règle de continuité ») : sliceCtl reçoit le plafond de protection du fond
// (0.45 − 0.25·p au lieu de 0.45) et les sorties anticipées sur une mesure
// deviennent des poids smoothstep, pour qu'aucune image ne « saute » d'un coup.
// Pur, sans DOM : tourne pareil dans le Worker et sur le fil principal.

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** Rampe douce 0 → 1 entre a et b (smoothstep), argument d'abord comme dans PE. */
export function ramp(x: number, a: number, b: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
/** Fenêtre en cosinus surélevé : 1 en c, 0 au-delà de c ± h. */
export function win(t: number, c: number, h: number): number {
  const x = Math.abs(t - c) / h;
  return x >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * x);
}
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Lissage gaussien 1-D sur place, bords recopiés (PE smooth1, rayon ceil(2.5σ)). */
export function smooth1(a: Float64Array | number[], sigma: number): void {
  const n = a.length, out = new Float64Array(n), R = Math.ceil(2.5 * sigma);
  for (let i = 0; i < n; i++) {
    let s = 0, ws = 0;
    for (let k = -R; k <= R; k++) {
      const j = clamp(i + k, 0, n - 1), w = Math.exp(-k * k / (2 * sigma * sigma));
      s += a[j] * w; ws += w;
    }
    out[i] = s / ws;
  }
  for (let i = 0; i < n; i++) a[i] = out[i];
}

/* ─────────────── PCHIP monotone (PE monoEval, verbatim) ─────────────── */

const MT = new Float64Array(8);
/** Pentes PCHIP des n points (exactement celles de PE monoEval) dans M. */
export function monoSlopes(X: ArrayLike<number>, Y: ArrayLike<number>, n: number, M: Float64Array): void {
  M[0] = (Y[1] - Y[0]) / (X[1] - X[0]);
  for (let k = 1; k < n; k++) {
    const d0 = (Y[k] - Y[k - 1]) / (X[k] - X[k - 1]);
    if (k === n - 1) { M[k] = Math.min(1, 3 * d0); break; }
    const d1 = (Y[k + 1] - Y[k]) / (X[k + 1] - X[k]);
    if (d0 <= 0 || d1 <= 0) { M[k] = 0; continue; }
    const h0 = X[k] - X[k - 1], h1 = X[k + 1] - X[k], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    M[k] = (w1 + w2) / (w1 / d0 + w2 / d1);
  }
  M[0] = Math.min(M[0], 3 * (Y[1] - Y[0]) / (X[1] - X[0]));
}
/** Évaluation avec des pentes déjà calculées (monoSlopes) : mêmes opérations que monoEval. */
export function monoHermite(X: ArrayLike<number>, Y: ArrayLike<number>, M: ArrayLike<number>, n: number, x: number): number {
  if (x >= X[n - 1]) return Y[n - 1] + (x - X[n - 1]);
  if (x <= X[0]) return Y[0] + (x - X[0]) * (Y[1] - Y[0]) / (X[1] - X[0]);
  let i = 0;
  while (i < n - 2 && x > X[i + 1]) i++;
  const h = X[i + 1] - X[i], t = (x - X[i]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * M[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h * M[i + 1];
}
/** Cubique monotone (PCHIP) par n points, X et Y strictement croissants.
 *  Pente en X[0] = première sécante (échelle uniforme près de l'axe), pente ≤ 1 en
 *  X[n−1] pour rejoindre l'identité au-delà. Monotone ⇒ jamais de pli. */
export function monoEval(X: ArrayLike<number>, Y: ArrayLike<number>, n: number, x: number): number {
  if (x >= X[n - 1]) return Y[n - 1] + (x - X[n - 1]);
  if (x <= X[0]) return Y[0] + (x - X[0]) * (Y[1] - Y[0]) / (X[1] - X[0]);
  monoSlopes(X, Y, n, MT);
  return monoHermite(X, Y, MT, n, x);
}

/* ─────────────── Tranche : points de contrôle (PE sliceCtl) ─────────────── */

/** Points de contrôle de la dernière tranche construite (sortie → source). */
export const CX = new Float64Array(6);
export const CY = new Float64Array(6);
/** Plafond PE du déplacement vers l'extérieur (fraction de la marge libre). */
export const CAP_PE = 0.45;

/** Points de contrôle d'un côté d'une tranche : centre fixe, bord e déplacé de d (V, + vers
 *  l'extérieur), ce qui est attaché au-delà (bras g..o, poids a) déplacé de a·d, identité à m.
 *  `attached` choisit la variante « objet attaché » (PE : a > 0.02 && o > e) ; `cap` est le
 *  plafond (0.45 − 0.25·protect). Remplit CX (sortie) / CY (source), renvoie le nombre (0 = rien). */
export function sliceCtl(e: number, g: number, o: number, a: number, m: number, d: number, attached: boolean, cap: number): number {
  if (!(e > 1)) return 0;
  // Jamais plus que la place disponible : le bord ne croise ni le centre ni la marge.
  const top = attached ? Math.max(o, e) : e;
  // Continuité (spec §11.2) : au lieu de « rien si m ≤ e + 1 » / « rien si m colle au
  // dernier point », le déplacement s'éteint en douceur quand la marge libre se ferme.
  d *= ramp(m - top, 1, 3);
  if (Math.abs(d) < 0.05) return 0;
  d = clamp(d, -0.45 * e, cap * (m - top));
  let n = 0;
  CX[n] = 0; CY[n] = 0; n++;
  CX[n] = e + d; CY[n] = e; n++;
  if (attached) {
    const dd = a * d;
    if (g > e + 1 && g + dd > CX[n - 1] + 0.5) { CX[n] = g + dd; CY[n] = g; n++; }
    if (o + dd > CX[n - 1] + 0.5 && o > CY[n - 1] + 0.5) { CX[n] = o + dd; CY[n] = o; n++; }
  }
  if (m <= CX[n - 1] + 0.5 || m <= CY[n - 1] + 0.5) return 0;
  CX[n] = m; CY[n] = m; n++;
  return n;
}

/** Poids de la variante « attachée » : PE bascule d'un coup à a = 0.02 ; ici un fondu
 *  0.02 → 0.1 (a ≥ 0.1 : exactement PE attaché, a ≤ 0.02 : exactement PE libre). */
export const attachW = (a: number): number => ramp(a, 0.02, 0.1);

/** Où le point à la distance av de l'axe regarde dans la source, pour une tranche
 *  [e, g, o, a, m, d] (PE sliceSrc). Les deux variantes (libre / attachée) sont
 *  mélangées par attachW(a) : deux remappages monotones → mélange monotone. */
export function sliceSrc(e: number, g: number, o: number, a: number, m: number, d: number, av: number, cap: number): number {
  if (!(e > 0) || av >= m) return av;
  const wa = attachW(a);
  let r0 = 0, r1 = 0;
  if (wa < 1) { const n = sliceCtl(e, g, o, a, m, d, false, cap); r0 = n ? monoEval(CX, CY, n, av) : av; }
  if (wa > 0) { const n = sliceCtl(e, g, o, a, m, d, true, cap); r1 = n ? monoEval(CX, CY, n, av) : av; }
  return wa <= 0 ? r0 : wa >= 1 ? r1 : r0 + (r1 - r0) * wa;
}

/** Une tranche préparée : ses deux remappages (libre / attaché) calculés une fois, puis
 *  évalués en de nombreux points (le torse évalue 4 tranches par nœud). Mêmes nombres que
 *  sliceSrc, sans refaire les points de contrôle ni les pentes à chaque nœud. */
export class SlicePrep {
  e = 0;
  m = 0;
  wa = 0;
  n0 = 0;
  n1 = 0;
  readonly X0 = new Float64Array(6); readonly Y0 = new Float64Array(6); readonly M0 = new Float64Array(6);
  readonly X1 = new Float64Array(6); readonly Y1 = new Float64Array(6); readonly M1 = new Float64Array(6);
  set(e: number, g: number, o: number, a: number, m: number, d: number, cap: number): this {
    this.e = e; this.m = m; this.n0 = 0; this.n1 = 0;
    const wa = attachW(a);
    this.wa = wa;
    if (!(e > 0)) return this;
    if (wa < 1) {
      const n = sliceCtl(e, g, o, a, m, d, false, cap);
      if (n) { this.X0.set(CX.subarray(0, n)); this.Y0.set(CY.subarray(0, n)); monoSlopes(this.X0, this.Y0, n, this.M0); }
      this.n0 = n;
    }
    if (wa > 0) {
      const n = sliceCtl(e, g, o, a, m, d, true, cap);
      if (n) { this.X1.set(CX.subarray(0, n)); this.Y1.set(CY.subarray(0, n)); monoSlopes(this.X1, this.Y1, n, this.M1); }
      this.n1 = n;
    }
    return this;
  }
  /** = sliceSrc(e, g, o, a, m, d, av, cap). */
  src(av: number): number {
    if (!(this.e > 0) || av >= this.m) return av;
    const wa = this.wa;
    const r0 = wa < 1 ? (this.n0 ? monoHermite(this.X0, this.Y0, this.M0, this.n0, av) : av) : 0;
    const r1 = wa > 0 ? (this.n1 ? monoHermite(this.X1, this.Y1, this.M1, this.n1, av) : av) : 0;
    return wa <= 0 ? r0 : wa >= 1 ? r1 : r0 + (r1 - r0) * wa;
  }
}

/** sliceSrc(e, 0, 0, 0, m, d, av, cap) spécialisé (membres : tranche libre, 3 points de
 *  contrôle) — mêmes opérations, dans le même ordre, que sliceCtl + monoEval. */
export function sliceSrcFree(e: number, m: number, d: number, av: number, cap: number): number {
  if (!(e > 0) || av >= m) return av;
  if (!(e > 1)) return av;
  d *= ramp(m - e, 1, 3);
  if (Math.abs(d) < 0.05) return av;
  d = clamp(d, -0.45 * e, cap * (m - e));
  const X1 = e + d, Y1 = e;
  if (m <= X1 + 0.5 || m <= Y1 + 0.5) return av;
  // monoEval(X = [0, e + d, m], Y = [0, e, m], 3, av).
  if (av >= m) return m + (av - m);
  if (av <= 0) return 0 + (av - 0) * (Y1 - 0) / (X1 - 0);
  let M0 = (Y1 - 0) / (X1 - 0);
  const d0 = (Y1 - 0) / (X1 - 0), d1 = (m - Y1) / (m - X1);
  let M1: number;
  if (d0 <= 0 || d1 <= 0) M1 = 0;
  else { const h0 = X1 - 0, h1 = m - X1, w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; M1 = (w1 + w2) / (w1 / d0 + w2 / d1); }
  const M2 = Math.min(1, 3 * ((m - Y1) / (m - X1)));
  M0 = Math.min(M0, 3 * (Y1 - 0) / (X1 - 0));
  let xa: number, xb: number, ya: number, yb: number, ma: number, mb: number;
  if (av > X1) { xa = X1; xb = m; ya = Y1; yb = m; ma = M1; mb = M2; } else { xa = 0; xb = X1; ya = 0; yb = Y1; ma = M0; mb = M1; }
  const h = xb - xa, t = (av - xa) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * ya + (t3 - 2 * t2 + t) * h * ma + (-2 * t3 + 3 * t2) * yb + (t3 - t2) * h * mb;
}

/* ─────────────── B-spline cubique uniforme (PE bsplineW) ─────────────── */

/** Poids des 4 échantillons autour d'une fraction w (≥ 0, somme 1). */
export const BW = new Float64Array(4);
export function bsplineW(w: number): Float64Array {
  const w2 = w * w, w3 = w2 * w;
  BW[0] = (1 - 3 * w + 3 * w2 - w3) / 6; BW[1] = (4 - 6 * w2 + 3 * w3) / 6; BW[2] = (1 + 3 * w + 3 * w2 - 3 * w3) / 6; BW[3] = w3 / 6;
  return BW;
}
