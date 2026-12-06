// Krea 2 i2i client-safe defaults, limits & pricing (kept separate from graph.ts so krea2_i2i.json stays server-only). Pure.

export const KREA2_DEFAULTS = {
  denoise: 0.67,
  steps: 20,
  cfg: 1.2,
  megapixels: 1.4,
  batch: 1,
} as const;

export const KREA2_LIMITS = {
  steps: { min: 4, max: 60 },
  denoise: { min: 0.1, max: 1.0 },
  cfg: { min: 0.5, max: 10 },
  megapixels: { min: 0.25, max: 2.5 },
} as const;

/** Estimated GPU cost on RunPod RTX 5090 (≈ $0.00076/s, ~40s warm for 20 steps -> ≈ $0.030). Pure. */
export function estKrea2Usd(steps: number = KREA2_DEFAULTS.steps): number {
  const s = Number.isFinite(steps) && steps > 0 ? steps : KREA2_DEFAULTS.steps;
  return Math.round((0.007 + 0.023 * (s / KREA2_DEFAULTS.steps)) * 1e6) / 1e6;
}
