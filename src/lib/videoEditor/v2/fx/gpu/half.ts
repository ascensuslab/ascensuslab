// Retouch (fx) — demi-flottants IEEE 754 (binary16) convertis sur le CPU.
//
// Les champs de déformation, la table des lignes, la LUT et la tuile de grain partent
// au GPU en HALF_FLOAT déjà convertis ici : les octets envoyés ne dépendent donc pas du
// pilote (spec §1, §10.4 ; les empreintes du banc en dépendent). Conversion depuis un
// float32 (la valeur est d'abord arrondie en float32, comme un Float32Array), arrondi au
// plus proche pair, sous-normaux, ±0, ±Inf et NaN (bit de NaN silencieux gardé).
// Pur, déterministe, sans DOM.

const F32 = new Float32Array(1);
const U32 = new Uint32Array(F32.buffer);

/** float32 (ou nombre JS arrondi en float32) → motif binary16 (0..0xffff). */
export function toHalf(x: number): number {
  F32[0] = x;
  const b = U32[0];
  const sign = (b >>> 16) & 0x8000;
  const exp = (b >>> 23) & 0xff;
  const mant = b & 0x7fffff;
  if (exp === 0xff) return mant ? sign | 0x7e00 | (mant >>> 13) : sign | 0x7c00;
  const e = exp - 112; // exposant binary16 (biais 15) = exp − 127 + 15
  if (e >= 0x1f) return sign | 0x7c00; // dépassement → ±Inf
  if (e <= 0) {
    // Sous-normal (ou zéro) en binary16 : m = valeur / 2^-24, arrondi au plus proche pair.
    if (e < -10) return sign; // |x| < 2^-25 : s'arrondit à ±0
    const full = mant | 0x800000;
    const shift = 14 - e; // 14..24
    const m = full >>> shift;
    const rem = full & ((1 << shift) - 1);
    const halfway = 1 << (shift - 1);
    return sign | (rem > halfway || (rem === halfway && (m & 1)) ? m + 1 : m);
  }
  let h = sign | (e << 10) | (mant >>> 13);
  const rem = mant & 0x1fff;
  // La retenue passe naturellement dans l'exposant (et jusqu'à Inf, comme IEEE).
  if (rem > 0x1000 || (rem === 0x1000 && (h & 1))) h++;
  return h;
}

/** Motif binary16 → nombre. */
export function fromHalf(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const e = (h >>> 10) & 0x1f;
  const m = h & 0x3ff;
  if (e === 0) return sign * m * 5.9604644775390625e-8; // 2^-24
  if (e === 0x1f) return m ? NaN : sign * Infinity;
  return sign * (1 + m / 1024) * 2 ** (e - 15);
}

/** Tableau → demi-flottants (Uint16Array, même ordre). */
export function toHalfArray(src: ArrayLike<number>, out?: Uint16Array): Uint16Array {
  const n = src.length;
  const o = out && out.length >= n ? out : new Uint16Array(n);
  for (let i = 0; i < n; i++) o[i] = toHalf(src[i]);
  return o;
}

/** Demi-flottants → Float32Array. */
export function fromHalfArray(src: ArrayLike<number>, out?: Float32Array): Float32Array {
  const n = src.length;
  const o = out && out.length >= n ? out : new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = fromHalf(src[i]);
  return o;
}

/** Valeur finie représentable (ni NaN ni Inf) ? */
export function halfIsFinite(h: number): boolean {
  return ((h >>> 10) & 0x1f) !== 0x1f;
}

export const HALF_MAX = 65504;
