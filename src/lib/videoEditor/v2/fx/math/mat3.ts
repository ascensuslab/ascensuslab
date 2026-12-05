// Retouch (fx) — petites matrices 3×3 (transformations 2-D homogènes).
//
// Stockage COLONNE par colonne (ordre attendu par uniformMatrix3fv de WebGL) :
//   | m[0] m[3] m[6] |
//   | m[1] m[4] m[7] |      x' = m[0]·x + m[3]·y + m[6]
//   | m[2] m[5] m[8] |      y' = m[1]·x + m[4]·y + m[7]
// Pur, sans DOM.

export type Mat3 = Float32Array | Float64Array | number[];

export function mat3Identity(out: Float32Array = new Float32Array(9)): Float32Array {
  out.fill(0);
  out[0] = 1; out[4] = 1; out[8] = 1;
  return out;
}

/** Matrice affine depuis x' = a·x + c·y + e, y' = b·x + d·y + f (ordre de setTransform). */
export function mat3FromAffine(a: number, b: number, c: number, d: number, e: number, f: number, out: Float32Array = new Float32Array(9)): Float32Array {
  out[0] = a; out[1] = b; out[2] = 0;
  out[3] = c; out[4] = d; out[5] = 0;
  out[6] = e; out[7] = f; out[8] = 1;
  return out;
}

/** out = A·B (B appliquée d'abord). Calcul en double, rangé dans `out`. */
export function mat3Mul(A: ArrayLike<number>, B: ArrayLike<number>, out: Float32Array = new Float32Array(9)): Float32Array {
  const r = new Float64Array(9);
  for (let c = 0; c < 3; c++) for (let rr = 0; rr < 3; rr++) {
    r[c * 3 + rr] = A[rr] * B[c * 3] + A[3 + rr] * B[c * 3 + 1] + A[6 + rr] * B[c * 3 + 2];
  }
  for (let i = 0; i < 9; i++) out[i] = r[i];
  return out;
}

/** Applique la matrice à un point (x, y). */
export function mat3Apply(m: ArrayLike<number>, x: number, y: number): [number, number] {
  const w = m[2] * x + m[5] * y + m[8] || 1;
  return [(m[0] * x + m[3] * y + m[6]) / w, (m[1] * x + m[4] * y + m[7]) / w];
}

/** Inverse d'une matrice affine (dernière ligne 0 0 1) ; null si singulière. */
export function mat3InvertAffine(m: ArrayLike<number>, out: Float32Array = new Float32Array(9)): Float32Array | null {
  const a = m[0], b = m[1], c = m[3], d = m[4], e = m[6], f = m[7];
  const det = a * d - b * c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const ia = d / det, ib = -b / det, ic = -c / det, id = a / det;
  return mat3FromAffine(ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f), out);
}

/** Écart maximal entre deux matrices (tests, comparaisons). */
export function mat3MaxDiff(A: ArrayLike<number>, B: ArrayLike<number>): number {
  let m = 0;
  for (let i = 0; i < 9; i++) m = Math.max(m, Math.abs(A[i] - B[i]));
  return m;
}
