// Shared with the client so the /bulk setup UI and the server agree on the
// starting value. The rest of the §1 recipe stays server-side in
// /api/bulk/generate — denoise is the one knob exposed per run.
//
// 0.46 calibrated 2026-07-24: blind 2-rater ranking (elena+anna, 42 imgs ×
// 6 values) — high denoise wins, no correlation to subject size, so a single
// fixed value beats auto-denoise.
export const BULK_DEFAULT_DENOISE = 0.46;

// A batch stores whatever the user picked; anything outside [0,1] (or absent)
// falls back to the calibrated default.
export function normalizeBulkDenoise(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 1) return BULK_DEFAULT_DENOISE;
  return Math.round(n * 100) / 100;
}
