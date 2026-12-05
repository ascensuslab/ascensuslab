// Retouch (fx) — mouvement du sujet entre deux instants (V → V), pour recaler un masque
// vivant calculé sur une image plus ancienne (masks/live.ts) : similitude à deux points
// du torse (S, Hc) au niveau « body », ou milieu des iris + IOD + roulis au niveau
// « face » (ou quand le corps n'est pas vu). null = pas de sujet fiable à l'un des instants.

import type { Affine2x3, FxAnalysis, MaskMotion } from "../types";
import { faceFrame } from "./faceops";

type Pair = { ax: number; ay: number; bx: number; by: number };

/** Similitude qui envoie (a0 → a1, b0 → b1), en ordre setTransform. */
export function similarityFromPairs(p0: Pair, p1: Pair): Affine2x3 | null {
  const d0x = p0.bx - p0.ax, d0y = p0.by - p0.ay, d1x = p1.bx - p1.ax, d1y = p1.by - p1.ay;
  const n0 = d0x * d0x + d0y * d0y;
  if (!(n0 > 1e-9)) return null;
  // r = d1 / d0 (nombres complexes) : échelle × rotation.
  const re = (d1x * d0x + d1y * d0y) / n0, im = (d1y * d0x - d1x * d0y) / n0;
  if (!Number.isFinite(re + im)) return null;
  const a = re, b = im, c = -im, d = re;
  return [a, b, c, d, p1.ax - (a * p0.ax + c * p0.ay), p1.ay - (b * p0.ax + d * p0.ay)];
}

function bodyPair(an: FxAnalysis, t: number): Pair | null {
  if (an.level !== "body") return null;
  const ref = an.sampleAt(t);
  if (!ref) return null;
  const s0 = an.body(ref.k0), s1 = ref.k1 !== ref.k0 ? an.body(ref.k1) : s0;
  if (!s0 || !s1) return null;
  const a = ref.a, m = (x: number, y: number): number => x + (y - x) * a;
  if (m(s0.gate, s1.gate) < 0.5) return null;
  return { ax: m(s0.S[0], s1.S[0]), ay: m(s0.S[1], s1.S[1]), bx: m(s0.Hc[0], s1.Hc[0]), by: m(s0.Hc[1], s1.Hc[1]) };
}

function facePair(an: FxAnalysis, t: number): Pair | null {
  const f = an.faceAt(t);
  if (!f || !(f.gate >= 0.5)) return null;
  const F = faceFrame(f);
  if (!F) return null;
  // Deux points : milieu des iris, et ce point décalé d'un IOD le long de u (échelle + roulis).
  return { ax: F.c[0], ay: F.c[1], bx: F.c[0] + F.u[0] * F.iod, by: F.c[1] + F.u[1] * F.iod };
}

export function maskMotion(an: FxAnalysis): MaskMotion {
  return (tFrom: number, tTo: number): Affine2x3 | null => {
    const b0 = bodyPair(an, tFrom), b1 = b0 ? bodyPair(an, tTo) : null;
    if (b0 && b1) return similarityFromPairs(b0, b1);
    const f0 = facePair(an, tFrom), f1 = f0 ? facePair(an, tTo) : null;
    return f0 && f1 ? similarityFromPairs(f0, f1) : null;
  };
}
