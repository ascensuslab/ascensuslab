// Retouch (fx) — filtres temporels de l'analyse (spec §6.5), purs et déterministes.
//
// Tout travaille sur une plage [a, b] (un plan : jamais à cheval sur une coupe) d'un
// tableau d'échantillons horodatés `ts` (s, strictement croissants). Les rayons sont en
// SECONDES : le même réglage donne le même lissage à 15 Hz, à 30 Hz ou en VFR.
//   - gaussSmooth   gaussienne pondérée NORMALISÉE, zéro-phase (noyau symétrique),
//                   réflexion impaire (positions : une rampe est gardée) ou paire (poids) ;
//   - hampel        valeurs aberrantes → poids 0 (médiane ± 3·1.4826·MAD + plancher) ;
//   - fillGaps      trous ≤ maxGap comblés en PCHIP (Fritsch–Carlson : jamais de
//                   dépassement), trous plus longs tenus à la dernière valeur (marqués) ;
//   - savgol        Savitzky-Golay (fenêtre décalée aux bords du plan) ;
//   - runMin/runMax érosion / dilatation temporelles ; medianFilter ;
//   - schmitt, dwellMerge, crossfade : décision discrète → poids continu (bascule avec
//                   confirmation, durée minimale, fondu en cosinus surélevé).
// Pur : aucun DOM, mêmes nombres dans le Worker et sur le fil principal.

export type Arr = ArrayLike<number>;

/** Pas médian entre échantillons de [a, b] (s) ; 1/30 si indéfini. */
export function medianStep(ts: Arr, a = 0, b = ts.length - 1): number {
  const n = b - a;
  if (n < 1) return 1 / 30;
  const d: number[] = [];
  for (let k = a + 1; k <= b; k++) d.push(ts[k] - ts[k - 1]);
  d.sort((x, y) => x - y);
  const m = d[d.length >> 1];
  return m > 0 && Number.isFinite(m) ? m : 1 / 30;
}

/** Nombre d'échantillons couvrant `sec` secondes (au moins 1). */
export function samplesFor(sec: number, ts: Arr, a = 0, b = ts.length - 1): number {
  return Math.max(1, Math.round(sec / medianStep(ts, a, b)));
}

/* ─────────────── Gaussienne pondérée normalisée (zéro-phase) ─────────────── */

export interface GaussOptions {
  /** Poids de chaque échantillon (0 = ignoré) ; absent = 1. */
  w?: Arr | null;
  /** Réflexion aux bouts du plan : "odd" pour les positions (rampe gardée), "even" pour poids et enveloppes. */
  reflect?: "odd" | "even";
  a?: number;
  b?: number;
  /** Tableau de sortie (sinon un nouveau Float64Array de la taille de x). */
  out?: Float64Array;
}

/** y_k = Σ w_j·c(t_j − t_k)·x_j / Σ w_j·c(t_j − t_k), c gaussienne de σ secondes, rayon 3σ.
 *  Les bouts sont prolongés par réflexion (dans le temps) autour du premier / dernier échantillon.
 *  Sans poids dans la fenêtre, la valeur d'entrée est gardée. */
export function gaussSmooth(x: Arr, ts: Arr, sigma: number, o: GaussOptions = {}): Float64Array {
  const a = o.a ?? 0, b = o.b ?? x.length - 1;
  const out = o.out ?? Float64Array.from(x as ArrayLike<number>);
  if (b < a) return out;
  if (!(sigma > 0) || b === a) {
    for (let k = a; k <= b; k++) out[k] = x[k];
    return out;
  }
  const w = o.w ?? null, odd = (o.reflect ?? "odd") === "odd";
  // Rayon un peu élargi : les deux côtés d'une grille régulière restent symétriques malgré les arrondis.
  const R = 3 * sigma * (1 + 1e-9) + 1e-12, inv = 1 / (2 * sigma * sigma);
  const ta = ts[a], tb = ts[b], xa = x[a], xb = x[b];
  // Résultats d'abord dans un tampon (out peut être x).
  const tmp = new Float64Array(b - a + 1);
  let lo = a;
  for (let k = a; k <= b; k++) {
    const tk = ts[k];
    while (lo < k && tk - ts[lo] > R) lo++;
    let s = 0, ws = 0;
    for (let j = lo; j <= b; j++) {
      const d = ts[j] - tk;
      if (d > R) break;
      const wj = w ? w[j] : 1;
      if (!(wj > 0)) continue;
      const c = wj * Math.exp(-d * d * inv);
      s += c * x[j]; ws += c;
    }
    // Miroir gauche : t' = 2·t_a − t_j (j > a), seulement si la fenêtre déborde du début.
    if (tk - ta < R) {
      for (let j = a + 1; j <= b; j++) {
        const tm = 2 * ta - ts[j], d = tm - tk;
        if (-d > R) break;
        const wj = w ? w[j] : 1;
        if (!(wj > 0)) continue;
        const c = wj * Math.exp(-d * d * inv);
        s += c * (odd ? 2 * xa - x[j] : x[j]); ws += c;
      }
    }
    // Miroir droit : t' = 2·t_b − t_j (j < b).
    if (tb - tk < R) {
      for (let j = b - 1; j >= a; j--) {
        const tm = 2 * tb - ts[j], d = tm - tk;
        if (d > R) break;
        const wj = w ? w[j] : 1;
        if (!(wj > 0)) continue;
        const c = wj * Math.exp(-d * d * inv);
        s += c * (odd ? 2 * xb - x[j] : x[j]); ws += c;
      }
    }
    tmp[k - a] = ws > 0 ? s / ws : x[k];
  }
  for (let k = a; k <= b; k++) out[k] = tmp[k - a];
  return out;
}

/* ─────────────── Médianes ─────────────── */

function medianOf(v: number[]): number {
  v.sort((p, q) => p - q);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Filtre de Hampel sur [a, b] : renvoie les poids, mis à 0 là où |x − médiane| > 3·1.4826·MAD + plancher
 *  (fenêtre ± halfWin secondes, valeurs de poids > 0 seulement ; moins de 3 voisines : rien n'est retiré). */
export function hampel(x: Arr, ts: Arr, w: Arr | null, halfWin: number, floor: number, a = 0, b = x.length - 1): Float64Array {
  const out = new Float64Array(x.length);
  for (let k = 0; k < x.length; k++) out[k] = w ? w[k] : 1;
  const vals: number[] = [];
  let lo = a;
  for (let k = a; k <= b; k++) {
    if (!(out[k] > 0)) continue;
    while (lo < k && ts[k] - ts[lo] > halfWin + 1e-9) lo++;
    vals.length = 0;
    for (let j = lo; j <= b && ts[j] - ts[k] <= halfWin + 1e-9; j++) {
      const wj = w ? w[j] : 1;
      if (wj > 0 && Number.isFinite(x[j])) vals.push(x[j]);
    }
    if (vals.length < 3) continue;
    const med = medianOf(vals.slice());
    for (let i = 0; i < vals.length; i++) vals[i] = Math.abs(vals[i] - med);
    const mad = medianOf(vals);
    if (!Number.isFinite(x[k]) || Math.abs(x[k] - med) > 3 * 1.4826 * mad + floor) out[k] = 0;
  }
  return out;
}

/** Médiane glissante de rayon `r` échantillons sur [a, b] (bords : fenêtre tronquée). */
export function medianFilter(x: Arr, r: number, a = 0, b = x.length - 1): Float64Array {
  const out = Float64Array.from(x as ArrayLike<number>);
  const v: number[] = [];
  for (let k = a; k <= b; k++) {
    v.length = 0;
    for (let j = Math.max(a, k - r); j <= Math.min(b, k + r); j++) v.push(x[j]);
    out[k] = medianOf(v);
  }
  return out;
}

/** Médiane pondérée (poids > 0) des valeurs de [a, b] ; NaN si aucune. */
export function weightedMedian(x: Arr, w: Arr | null, a = 0, b = x.length - 1): number {
  const pairs: [number, number][] = [];
  let tot = 0;
  for (let k = a; k <= b; k++) {
    const wk = w ? w[k] : 1;
    if (wk > 0 && Number.isFinite(x[k])) { pairs.push([x[k], wk]); tot += wk; }
  }
  if (!pairs.length) return NaN;
  pairs.sort((p, q) => p[0] - q[0]);
  let acc = 0;
  for (let i = 0; i < pairs.length; i++) {
    acc += pairs[i][1];
    if (acc >= tot / 2 - 1e-12) {
      // Exactement la moitié : moyenne avec la suivante (médiane classique pour des poids égaux).
      if (Math.abs(acc - tot / 2) < 1e-12 && i + 1 < pairs.length) return (pairs[i][0] + pairs[i + 1][0]) / 2;
      return pairs[i][0];
    }
  }
  return pairs[pairs.length - 1][0];
}

/* ─────────────── Érosion / dilatation temporelles ─────────────── */

function runExt(x: Arr, ts: Arr, halfWin: number, a: number, b: number, isMin: boolean): Float64Array {
  const out = Float64Array.from(x as ArrayLike<number>);
  let lo = a;
  for (let k = a; k <= b; k++) {
    while (lo < k && ts[k] - ts[lo] > halfWin + 1e-9) lo++;
    let m = x[k];
    for (let j = lo; j <= b && ts[j] - ts[k] <= halfWin + 1e-9; j++) {
      const v = x[j];
      if (isMin ? v < m : v > m) m = v;
    }
    out[k] = m;
  }
  return out;
}
/** Minimum glissant ± halfWin secondes (marges : un recul bref d'un objet voisin fait foi). */
export const runMin = (x: Arr, ts: Arr, halfWin: number, a = 0, b = x.length - 1): Float64Array => runExt(x, ts, halfWin, a, b, true);
/** Maximum glissant ± halfWin secondes. */
export const runMax = (x: Arr, ts: Arr, halfWin: number, a = 0, b = x.length - 1): Float64Array => runExt(x, ts, halfWin, a, b, false);

/* ─────────────── PCHIP (Fritsch–Carlson) et comblement des trous ─────────────── */

/** Pentes PCHIP (Fritsch–Carlson) aux points (X, Y), X strictement croissants : jamais de
 *  dépassement entre deux points, monotone là où les données le sont. */
export function pchipSlopes(X: Arr, Y: Arr): Float64Array {
  const n = X.length, m = new Float64Array(n);
  if (n < 2) return m;
  const h = new Float64Array(n - 1), d = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) { h[i] = X[i + 1] - X[i]; d[i] = (Y[i + 1] - Y[i]) / h[i]; }
  if (n === 2) { m[0] = d[0]; m[1] = d[0]; return m; }
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) { m[i] = 0; continue; }
    const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  // Bouts : formule à trois points, bornée pour garder la forme.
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

/** Valeur de la cubique de Hermite entre (x0, y0, m0) et (x1, y1, m1) en x. */
export function hermite(x0: number, y0: number, m0: number, x1: number, y1: number, m1: number, x: number): number {
  const h = x1 - x0;
  if (!(h > 0)) return y0;
  const t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1;
}

/** Interpolation PCHIP de (X, Y) aux abscisses `xs` (bords : valeur du bout tenue). */
export function pchipResample(X: Arr, Y: Arr, xs: Arr, out = new Float64Array(xs.length)): Float64Array {
  const n = X.length;
  if (!n) { out.fill(NaN); return out; }
  if (n === 1) { out.fill(Y[0]); return out; }
  const m = pchipSlopes(X, Y);
  let i = 0;
  for (let q = 0; q < xs.length; q++) {
    const x = xs[q];
    if (x <= X[0]) { out[q] = Y[0]; continue; }
    if (x >= X[n - 1]) { out[q] = Y[n - 1]; continue; }
    if (x < X[i]) i = 0;
    while (i < n - 2 && x > X[i + 1]) i++;
    out[q] = hermite(X[i], Y[i], m[i], X[i + 1], Y[i + 1], m[i + 1], x);
  }
  return out;
}

export interface GapFill {
  /** Valeurs comblées. */
  x: Float64Array;
  /** 1 = valeur comblée (PCHIP ou tenue). */
  filled: Uint8Array;
  /** 1 = dans un trou plus long que maxGap (tenu à la dernière valeur : le gate y tombe à 0). */
  long: Uint8Array;
  /** Aucune valeur valide sur [a, b]. */
  empty: boolean;
}

/** Comble les échantillons invalides (poids < minW) de [a, b] : trous ≤ maxGap secondes en PCHIP
 *  sur les valeurs valides voisines, sinon dernière valeur tenue (première valide au début). */
export function fillGaps(x: Arr, ts: Arr, w: Arr | null, maxGap: number, a = 0, b = x.length - 1, minW = 1e-9): GapFill {
  const n = x.length;
  const out = Float64Array.from(x as ArrayLike<number>), filled = new Uint8Array(n), long = new Uint8Array(n);
  const ok = (k: number): boolean => (w ? w[k] >= minW && w[k] > 0 : true) && Number.isFinite(x[k]);
  const vi: number[] = [];
  for (let k = a; k <= b; k++) if (ok(k)) vi.push(k);
  if (!vi.length) {
    for (let k = a; k <= b; k++) { filled[k] = 1; long[k] = 1; }
    return { x: out, filled, long, empty: true };
  }
  const step = medianStep(ts, a, b);
  const X = vi.map((k) => ts[k]), Y = vi.map((k) => x[k]);
  const m = pchipSlopes(X, Y);
  // Début : première valeur valide tenue.
  for (let k = a; k < vi[0]; k++) { out[k] = Y[0]; filled[k] = 1; if (ts[vi[0] - 1] - ts[a] + step > maxGap + 1e-9) long[k] = 1; }
  for (let q = 0; q + 1 < vi.length; q++) {
    const k0 = vi[q], k1 = vi[q + 1];
    if (k1 === k0 + 1) continue;
    const dur = ts[k1 - 1] - ts[k0 + 1] + step;
    const isLong = dur > maxGap + 1e-9;
    for (let k = k0 + 1; k < k1; k++) {
      out[k] = isLong ? Y[q] : hermite(X[q], Y[q], m[q], X[q + 1], Y[q + 1], m[q + 1], ts[k]);
      filled[k] = 1;
      if (isLong) long[k] = 1;
    }
  }
  const last = vi[vi.length - 1];
  for (let k = last + 1; k <= b; k++) { out[k] = Y[Y.length - 1]; filled[k] = 1; if (ts[b] - ts[last + 1] + step > maxGap + 1e-9) long[k] = 1; }
  return { x: out, filled, long, empty: false };
}

/* ─────────────── Savitzky-Golay ─────────────── */

/** Coefficients SG (ordre `order`, fenêtre `win`) pour évaluer le polynôme ajusté en position `pos`
 *  (0..win−1) de la fenêtre : y = Σ c_i·x_i. Somme des coefficients = 1 ; reproduit tout polynôme
 *  de degré ≤ order. */
export function savgolCoeffs(win: number, order: number, pos: number): Float64Array {
  const p = Math.min(order, win - 1) + 1;
  // Moindres carrés : c = e_pos(V)·(VᵀV)⁻¹Vᵀ, V[i][j] = (i − pos)^j (centré sur pos : c = ligne 0).
  const V: number[][] = [];
  for (let i = 0; i < win; i++) { const r: number[] = []; let v = 1; for (let j = 0; j < p; j++) { r.push(v); v *= i - pos; } V.push(r); }
  const A: number[][] = [];
  for (let r = 0; r < p; r++) { A.push([]); for (let c = 0; c < p; c++) { let s = 0; for (let i = 0; i < win; i++) s += V[i][r] * V[i][c]; A[r].push(s); } }
  // Inverse de A (petite matrice, Gauss-Jordan avec pivot partiel).
  const I: number[][] = A.map((_, r) => A.map((__, c) => (r === c ? 1 : 0)));
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let r = c + 1; r < p; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]]; [I[c], I[piv]] = [I[piv], I[c]];
    const d = A[c][c];
    for (let k = 0; k < p; k++) { A[c][k] /= d; I[c][k] /= d; }
    for (let r = 0; r < p; r++) {
      if (r === c) continue;
      const f = A[r][c];
      if (!f) continue;
      for (let k = 0; k < p; k++) { A[r][k] -= f * A[c][k]; I[r][k] -= f * I[c][k]; }
    }
  }
  const out = new Float64Array(win);
  for (let i = 0; i < win; i++) { let s = 0; for (let j = 0; j < p; j++) s += I[0][j] * V[i][j]; out[i] = s; }
  return out;
}

const SG_CACHE = new Map<string, Float64Array[]>();
function sgTable(win: number, order: number): Float64Array[] {
  const key = `${win}:${order}`;
  let t = SG_CACHE.get(key);
  if (!t) { t = []; for (let pos = 0; pos < win; pos++) t.push(savgolCoeffs(win, order, pos)); SG_CACHE.set(key, t); }
  return t;
}

/** Savitzky-Golay sur [a, b] (indices, grille supposée régulière), fenêtre impaire `win` ramenée à la
 *  longueur du plan ; aux bords, la fenêtre est décalée pour rester dans le plan. */
export function savgol(x: Arr, win: number, order: number, a = 0, b = x.length - 1, out = Float64Array.from(x as ArrayLike<number>)): Float64Array {
  const len = b - a + 1;
  let W = Math.min(win, len);
  if (W % 2 === 0) W--;
  if (W < order + 2 || W < 3) { for (let k = a; k <= b; k++) out[k] = x[k]; return out; }
  const tab = sgTable(W, order), half = (W - 1) >> 1, tmp = new Float64Array(len);
  for (let k = a; k <= b; k++) {
    const s = Math.min(Math.max(k - half, a), b - W + 1), c = tab[k - s];
    let y = 0;
    for (let i = 0; i < W; i++) y += c[i] * x[s + i];
    tmp[k - a] = y;
  }
  for (let k = a; k <= b; k++) out[k] = tmp[k - a];
  return out;
}

/* ─────────────── Décisions discrètes → poids continus ─────────────── */

export interface SchmittSpec {
  /** Seuil d'entrée et de sortie ; "below" : on entre quand score < enter, on sort quand score > exit. */
  enter: number;
  exit: number;
  dir: "above" | "below";
  /** Échantillons consécutifs requis pour basculer (≥ 1). */
  confirmIn: number;
  confirmOut: number;
}

/** Bascule de Schmitt avec confirmation, de gauche à droite sur [a, b]. Le changement d'état est
 *  daté du DÉBUT de la série qui l'a confirmé (pas de retard). Score NaN = pas d'indice (état gardé).
 *  État initial : le score du premier échantillon défini comparé au milieu des deux seuils. */
export function schmitt(score: Arr, spec: SchmittSpec, a = 0, b = score.length - 1, out: Uint8Array = new Uint8Array(score.length)): Uint8Array {
  const into = (v: number): boolean => (spec.dir === "above" ? v > spec.enter : v < spec.enter);
  const outof = (v: number): boolean => (spec.dir === "above" ? v < spec.exit : v > spec.exit);
  const mid = (spec.enter + spec.exit) / 2;
  let state = 0;
  for (let k = a; k <= b; k++) if (Number.isFinite(score[k])) { state = (spec.dir === "above" ? score[k] > mid : score[k] < mid) ? 1 : 0; break; }
  let runStart = -1, run = 0;
  for (let k = a; k <= b; k++) {
    out[k] = state;
    const v = score[k];
    if (!Number.isFinite(v)) continue;
    const flip = state ? outof(v) : into(v);
    if (flip) {
      if (run === 0) runStart = k;
      run++;
      if (run >= (state ? spec.confirmOut : spec.confirmIn)) {
        state = state ? 0 : 1;
        for (let j = runStart; j <= k; j++) out[j] = state;
        run = 0;
      }
    } else run = 0;
  }
  return out;
}

/** Fusion des séries trop courtes (durée < minDwell s), passe déterministe de gauche à droite : une série
 *  courte prend la valeur de la précédente (la première, celle de la suivante). Modifie `bits`. */
export function dwellMerge(bits: Uint8Array, ts: Arr, minDwell: number, a = 0, b = bits.length - 1): Uint8Array {
  if (b <= a) return bits;
  const step = medianStep(ts, a, b);
  // Sans plafond : chaque fusion retire au moins une série, donc au plus (nombre de séries) fusions.
  // Après une fusion, on reprend au début de la série agrandie : les séries à sa gauche sont toutes
  // assez longues (même résultat qu'un nouveau balayage depuis `a`).
  let s = a;
  while (s <= b) {
    let e = s;
    while (e + 1 <= b && bits[e + 1] === bits[s]) e++;
    const dur = ts[e] - ts[s] + step;
    const whole = s === a && e === b;
    if (!whole && dur < minDwell - 1e-9) {
      const v = s === a ? bits[e + 1] : bits[s - 1];
      for (let k = s; k <= e; k++) bits[k] = v;
      while (s > a && bits[s - 1] === v) s--;
      continue;
    }
    s = e + 1;
  }
  return bits;
}

/** Ferme les trous de valeur 0 d'au plus `maxRun` échantillons entourés de 1 (gate). Modifie `bits`. */
export function closeGaps(bits: Uint8Array, maxRun: number, a = 0, b = bits.length - 1): Uint8Array {
  let k = a;
  while (k <= b) {
    if (bits[k]) { k++; continue; }
    let e = k;
    while (e + 1 <= b && !bits[e + 1]) e++;
    if (k > a && e < b && e - k + 1 <= maxRun) for (let j = k; j <= e; j++) bits[j] = 1;
    k = e + 1;
  }
  return bits;
}

/** Fondu en cosinus surélevé (noyau de Hann de demi-largeur `half` s, normalisé, réflexion paire) d'un
 *  signal 0/1 (ou de valeurs) sur [a, b]. Pas maximal entre deux échantillons = plus grand coefficient
 *  normalisé (1/9 à 30 Hz pour 0.3 s). */
export function crossfade(bits: Arr, ts: Arr, half: number, a = 0, b = bits.length - 1, out = new Float64Array(bits.length)): Float64Array {
  if (b < a) return out;
  if (!(half > 0) || a === b) { for (let k = a; k <= b; k++) out[k] = bits[k]; return out; }
  const ta = ts[a], tb = ts[b], tmp = new Float64Array(b - a + 1);
  const ker = (d: number): number => (Math.abs(d) >= half ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d / half));
  let lo = a;
  for (let k = a; k <= b; k++) {
    const tk = ts[k];
    while (lo < k && tk - ts[lo] >= half) lo++;
    let s = 0, ws = 0;
    for (let j = lo; j <= b; j++) {
      const d = ts[j] - tk;
      if (d >= half) break;
      const c = ker(d);
      s += c * bits[j]; ws += c;
    }
    if (tk - ta < half) for (let j = a + 1; j <= b; j++) {
      const d = 2 * ta - ts[j] - tk;
      if (-d >= half) break;
      const c = ker(d);
      s += c * bits[j]; ws += c;
    }
    if (tb - tk < half) for (let j = b - 1; j >= a; j--) {
      const d = 2 * tb - ts[j] - tk;
      if (d >= half) break;
      const c = ker(d);
      s += c * bits[j]; ws += c;
    }
    tmp[k - a] = ws > 0 ? s / ws : bits[k];
  }
  for (let k = a; k <= b; k++) out[k] = tmp[k - a];
  return out;
}

/** smoothstep(e0, e1, x) (0 sous e0, 1 au-dessus de e1). */
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Déroule un angle (pas de saut de 2π) sur [a, b]. Modifie `x`. */
export function unwrapAngles(x: Float64Array, a = 0, b = x.length - 1): Float64Array {
  for (let k = a + 1; k <= b; k++) {
    let d = x[k] - x[k - 1];
    while (d > Math.PI) { x[k] -= 2 * Math.PI; d -= 2 * Math.PI; }
    while (d < -Math.PI) { x[k] += 2 * Math.PI; d += 2 * Math.PI; }
  }
  return x;
}
