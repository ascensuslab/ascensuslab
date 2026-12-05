// Retouch (fx) — filtres des masques sur le processeur, portés 1:1 de l'éditeur photo
// (PE = ascensus-content-app/firebase/public/photo-editor.js, L1371-1523) : moyenne en
// boîte (image intégrale), filtre guidé (gris et couleur), réduction par blocs, lecture
// bilinéaire, porte « personne » par le masque de la pose, blob du torse, rééchantillonnage,
// et les petits outils 1-D des profils (comblement, lissage, médiane 5, minimum glissant).
// Les rayons sont en PIXELS DU MASQUE (720 px en vidéo, 1280 px pour une photo) ; les
// constantes de PE (calculées pour son DET_RES de 1280) sont reprises telles quelles par
// rapport au grand côté du masque (dL). Pur : aucun DOM.

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export function ramp(x: number, a: number, b: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Moyenne en boîte (rayon r, bornée aux bords) par image intégrale (PE boxMean). */
export function boxMean(src: ArrayLike<number>, w: number, h: number, r: number): Float32Array {
  const W1 = w + 1, S = new Float64Array(W1 * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let rs = 0;
    const o = (y + 1) * W1, u = y * W1;
    for (let x = 0; x < w; x++) { rs += src[y * w + x]; S[o + x + 1] = S[u + x + 1] + rs; }
  }
  for (let y2 = 0; y2 < h; y2++) {
    const y0 = Math.max(0, y2 - r), y1 = Math.min(h, y2 + r + 1);
    for (let x2 = 0; x2 < w; x2++) {
      const x0 = Math.max(0, x2 - r), x1 = Math.min(w, x2 + r + 1);
      out[y2 * w + x2] = (S[y1 * W1 + x1] - S[y0 * W1 + x1] - S[y1 * W1 + x0] + S[y0 * W1 + x0]) / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

/** Filtre guidé (He et al.) : le masque p calé sur les bords du guide I (PE guidedFilter). */
export function guidedFilter(I: Float32Array, p: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const n = w * h, Ip = new Float32Array(n), II = new Float32Array(n);
  for (let i = 0; i < n; i++) { Ip[i] = I[i] * p[i]; II[i] = I[i] * I[i]; }
  const mI = boxMean(I, w, h, r), mp = boxMean(p, w, h, r), mIp = boxMean(Ip, w, h, r), mII = boxMean(II, w, h, r);
  const A = Ip, B = II;
  for (let j = 0; j < n; j++) { const va = mII[j] - mI[j] * mI[j], cv = mIp[j] - mI[j] * mp[j]; A[j] = cv / (va + eps); B[j] = mp[j] - A[j] * mI[j]; }
  const mA = boxMean(A, w, h, r), mB = boxMean(B, w, h, r), q = new Float32Array(n);
  for (let k = 0; k < n; k++) q[k] = clamp(mA[k] * I[k] + mB[k], 0, 1);
  return q;
}

/** Moyenne de blocs s×s (PE downBlocks) : w×h → ceil(w/s)×ceil(h/s). */
export function downBlocks(a: ArrayLike<number>, w: number, h: number, s: number): Float32Array {
  const lw = Math.ceil(w / s), lh = Math.ceil(h / s), o = new Float32Array(lw * lh);
  for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) {
    let sum = 0, c = 0;
    for (let y = j * s; y < Math.min(h, j * s + s); y++) for (let x = i * s; x < Math.min(w, i * s + s); x++) { sum += a[y * w + x]; c++; }
    o[j * lw + i] = sum / c;
  }
  return o;
}

/** Valeur bilinéaire d'un plan lw×lh au pixel (x, y) d'une grille w×h (centres de blocs alignés, PE upAt). */
export function upAt(C: ArrayLike<number>, lw: number, lh: number, sx: number, sy: number, x: number, y: number): number {
  const fx = clamp((x + 0.5) * sx - 0.5, 0, lw - 1), fy = clamp((y + 0.5) * sy - 0.5, 0, lh - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(lw - 1, x0 + 1), y1 = Math.min(lh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
  return (C[y0 * lw + x0] * (1 - tx) + C[y0 * lw + x1] * tx) * (1 - ty) + (C[y1 * lw + x0] * (1 - tx) + C[y1 * lw + x1] * tx) * ty;
}

/** Filtre guidé COULEUR (He & Sun, forme rapide : coefficients à 1/s, appliqués à pleine taille) du
 *  masque p contre les pixels RGBA, sur le rectangle autour de la personne (PE refineMaskRGB). Garde les
 *  bords entre deux couleurs de même luminosité (peau contre un canapé gris). Contour net à 0.5. */
export function refineMaskRGB(p: Float32Array, px: ArrayLike<number>, w: number, h: number, r: number, eps: number, s: number): Float32Array {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (p[j * w + i] > 0.05) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  const q = new Float32Array(w * h);
  if (x1 < 0) return q;
  const pad = 2 * r + 2 * s;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, n = cw * ch;
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), P = new Float32Array(n);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const k = j * cw + i, o = (y0 + j) * w + x0 + i;
    R[k] = px[o * 4] / 255; G[k] = px[o * 4 + 1] / 255; B[k] = px[o * 4 + 2] / 255; P[k] = p[o];
  }
  const lw = Math.ceil(cw / s), lh = Math.ceil(ch / s), ln = lw * lh, lr = Math.max(1, Math.round(r / s));
  const lR = downBlocks(R, cw, ch, s), lG = downBlocks(G, cw, ch, s), lB = downBlocks(B, cw, ch, s), lP = downBlocks(P, cw, ch, s);
  const bm = (a: Float32Array): Float32Array => boxMean(a, lw, lh, lr);
  const prod = (a: Float32Array, b: Float32Array): Float32Array => { const o2 = new Float32Array(ln); for (let t = 0; t < ln; t++) o2[t] = a[t] * b[t]; return o2; };
  const mR = bm(lR), mG = bm(lG), mB = bm(lB), mP = bm(lP), mRp = bm(prod(lR, lP)), mGp = bm(prod(lG, lP)), mBp = bm(prod(lB, lP));
  const vRR = bm(prod(lR, lR)), vRG = bm(prod(lR, lG)), vRB = bm(prod(lR, lB)), vGG = bm(prod(lG, lG)), vGB = bm(prod(lG, lB)), vBB = bm(prod(lB, lB));
  for (let t = 0; t < ln; t++) {
    const cR = mRp[t] - mR[t] * mP[t], cG = mGp[t] - mG[t] * mP[t], cB = mBp[t] - mB[t] * mP[t];
    const rr = vRR[t] - mR[t] * mR[t] + eps, rg = vRG[t] - mR[t] * mG[t], rb = vRB[t] - mR[t] * mB[t];
    const gg = vGG[t] - mG[t] * mG[t] + eps, gb = vGB[t] - mG[t] * mB[t], b2 = vBB[t] - mB[t] * mB[t] + eps;
    // Inverse de la covariance symétrique 3×3 [rr rg rb; rg gg gb; rb gb b2].
    const i00 = gg * b2 - gb * gb, i01 = gb * rb - rg * b2, i02 = rg * gb - gg * rb, i11 = rr * b2 - rb * rb, i12 = rb * rg - rr * gb, i22 = rr * gg - rg * rg;
    const det = rr * i00 + rg * i01 + rb * i02;
    const ax = (i00 * cR + i01 * cG + i02 * cB) / det, ay = (i01 * cR + i11 * cG + i12 * cB) / det, az = (i02 * cR + i12 * cG + i22 * cB) / det;
    mRp[t] = ax; mGp[t] = ay; mBp[t] = az; mP[t] = mP[t] - ax * mR[t] - ay * mG[t] - az * mB[t];
  }
  const aR = bm(mRp), aG = bm(mGp), aB = bm(mBp), bb = bm(mP), sx = lw / cw, sy = lh / ch;
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const k2 = j * cw + i;
    const v = upAt(aR, lw, lh, sx, sy, i, j) * R[k2] + upAt(aG, lw, lh, sx, sy, i, j) * G[k2] + upAt(aB, lw, lh, sx, sy, i, j) * B[k2] + upAt(bb, lw, lh, sx, sy, i, j);
    // Contour net à 0.5 : smoothstep 0.25…0.75.
    const u = clamp((v - 0.25) / 0.5, 0, 1);
    q[(y0 + j) * w + x0 + i] = u * u * (3 - 2 * u);
  }
  return q;
}

/** La « personne » du segmenteur prend aussi canapés, couvertures, autres personnes ; le masque du
 *  modèle de pose jamais (calculé dans la boîte de la personne) mais son bord est lâche. On garde le
 *  premier là où le second (dilaté de ~0.75·r) est d'accord (PE gatePerson). */
export function gatePerson(mask: Float32Array, gate: Float32Array, w: number, h: number, r: number): Float32Array {
  const s = Math.max(1, Math.min(4, Math.floor(r / 3))), b = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) b[i] = gate[i] > 0.1 ? 1 : 0;
  const lw = Math.ceil(w / s), lh = Math.ceil(h / s), d = boxMean(downBlocks(b, w, h, s), lw, lh, Math.max(1, Math.round(r / s)));
  for (let i = 0; i < d.length; i++) d[i] = Math.min(1, d[i] * 4);
  const out = new Float32Array(w * h), sx = lw / w, sy = lh / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = mask[y * w + x] * upAt(d, lw, lh, sx, sy, x, y);
  return out;
}

/** Landmark normalisé (x, y dans [0, 1] de l'image). */
export interface NormLm { x: number; y: number; z?: number; visibility?: number; presence?: number }

/** Seul le blob qui touche le torse (repères 11/12/23/24, normalisés) : les taches et objets isolés
 *  passent à 0.25 (PE keepTorsoBlob). Modifie M. */
export function keepTorsoBlob(M: Float32Array, w: number, h: number, lm: readonly (NormLm | undefined)[]): Float32Array {
  const seen = new Uint8Array(w * h), st: number[] = [], ids = [11, 12, 23, 24];
  for (const a of ids) for (const b of ids) {
    const A = lm[a], B = lm[b];
    if (!A || !B) continue;
    const x = Math.round((A.x + B.x) / 2 * w), y = Math.round((A.y + B.y) / 2 * h);
    if (x >= 0 && y >= 0 && x < w && y < h && M[y * w + x] > 0.5 && !seen[y * w + x]) { seen[y * w + x] = 1; st.push(y * w + x); }
  }
  if (!st.length) return M;
  while (st.length) {
    const k = st.pop()!, i = k % w, j = (k - i) / w;
    if (i > 0 && !seen[k - 1] && M[k - 1] > 0.5) { seen[k - 1] = 1; st.push(k - 1); }
    if (i < w - 1 && !seen[k + 1] && M[k + 1] > 0.5) { seen[k + 1] = 1; st.push(k + 1); }
    if (j > 0 && !seen[k - w] && M[k - w] > 0.5) { seen[k - w] = 1; st.push(k - w); }
    if (j < h - 1 && !seen[k + w] && M[k + w] > 0.5) { seen[k + w] = 1; st.push(k + w); }
  }
  for (let q = 0; q < w * h; q++) if (!seen[q] && M[q] > 0.5) M[q] = 0.25;
  return M;
}

/** Rééchantillonnage bilinéaire d'un plan sw×sh vers w×h (PE resampleMask). */
export function resampleMask(src: ArrayLike<number>, sw: number, sh: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  if (sw === w && sh === h) { for (let i = 0; i < w * h; i++) out[i] = src[i]; return out; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (sw < 2 || sh < 2) { out[y * w + x] = src[0]; continue; }
    const fx = clamp((x + 0.5) / w * sw - 0.5, 0, sw - 1), fy = clamp((y + 0.5) / h * sh - 0.5, 0, sh - 1);
    const i = Math.min(sw - 2, Math.floor(fx)), j = Math.min(sh - 2, Math.floor(fy)), ax = fx - i, ay = fy - j;
    out[y * w + x] = (src[j * sw + i] * (1 - ax) + src[j * sw + i + 1] * ax) * (1 - ay) + (src[(j + 1) * sw + i] * (1 - ax) + src[(j + 1) * sw + i + 1] * ax) * ay;
  }
  return out;
}

/** Lecture bilinéaire d'un masque w×h en (x, y) px ; −1 hors du cadre (PE mAt). */
export function maskAt(M: ArrayLike<number>, w: number, h: number, x: number, y: number): number {
  if (x < 0 || y < 0 || x > w - 1 || y > h - 1) return -1;
  const i = Math.min(w - 2, Math.floor(x)), j = Math.min(h - 2, Math.floor(y)), fx = x - i, fy = y - j;
  return (M[j * w + i] * (1 - fx) + M[j * w + i + 1] * fx) * (1 - fy) + (M[(j + 1) * w + i] * (1 - fx) + M[(j + 1) * w + i + 1] * fx) * fy;
}

/* ─────────────── Profils 1-D (0 = inconnu, comblé par les voisins) ─────────────── */

/** PE fillGaps : les 0 sont comblés linéairement entre valeurs connues, bouts tenus. false si tout est 0. */
export function profFillGaps(a: number[] | Float64Array): boolean {
  const n = a.length;
  let last = -1;
  for (let i = 0; i < n; i++) if (a[i] > 0) {
    if (last < 0) for (let k = 0; k < i; k++) a[k] = a[i];
    else for (let k2 = last + 1; k2 < i; k2++) a[k2] = a[last] + (a[i] - a[last]) * (k2 - last) / (i - last);
    last = i;
  }
  if (last >= 0) for (let k3 = last + 1; k3 < n; k3++) a[k3] = a[last];
  return last >= 0;
}
/** PE smooth1 : gaussienne 1-D, bords recopiés, rayon ceil(2.5σ). */
export function profSmooth1(a: number[] | Float64Array, sigma: number): void {
  const n = a.length, out = new Float64Array(n), R = Math.ceil(2.5 * sigma);
  for (let i = 0; i < n; i++) {
    let s = 0, ws = 0;
    for (let k = -R; k <= R; k++) { const j = clamp(i + k, 0, n - 1), w = Math.exp(-k * k / (2 * sigma * sigma)); s += a[j] * w; ws += w; }
    out[i] = s / ws;
  }
  for (let i2 = 0; i2 < n; i2++) a[i2] = out[i2];
}
/** PE median5. */
export function profMedian5(a: number[] | Float64Array): void {
  const n = a.length, out = Array.from(a), b: number[] = [];
  for (let i = 0; i < n; i++) { b.length = 0; for (let k = -2; k <= 2; k++) b.push(a[clamp(i + k, 0, n - 1)]); b.sort((x, y) => x - y); out[i] = b[2]; }
  for (let i2 = 0; i2 < n; i2++) a[i2] = out[i2];
}
/** PE runMin (rayon R, bords recopiés). */
export function profRunMin(a: number[] | Float64Array, R: number): void {
  const n = a.length, out = Array.from(a);
  for (let i = 0; i < n; i++) { let m = a[i]; for (let k = -R; k <= R; k++) { const j = clamp(i + k, 0, n - 1); if (a[j] < m) m = a[j]; } out[i] = m; }
  for (let i2 = 0; i2 < n; i2++) a[i2] = out[i2];
}
