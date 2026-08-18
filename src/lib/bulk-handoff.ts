// Batch → Bulk staging hand-off via localStorage (survives navigation,
// cleared on read) — "Reuse these inputs in Bulk" seeds the staging screen
// with the batch's frozen params plus its unique source URLs, so nothing
// re-uploads.

export const BULK_SEED_KEY = "realstagram.bulk.seed";

export type BulkSeed = {
  templateId?: string;
  aspect?: string; // "3:4" (fixed) | "source"
  mp?: number;
  width?: number;
  height?: number;
  denoise?: number;
  repeats?: number;
  // per-batch overrides (Phase V)
  features?: string;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  turboLoraStrength?: number;
  sources: { url: string; width?: number; height?: number }[];
  /** R2-hosted videos → bulk's video-frames mode (no producer since the
   *  Library was removed 2026-08-18; kept for future URL seeds) */
  videoSources?: { url: string; name?: string }[];
};

export function sendBulkSeed(seed: BulkSeed) {
  try {
    localStorage.setItem(BULK_SEED_KEY, JSON.stringify(seed));
  } catch {
    // storage unavailable — the button just navigates
  }
}

export function takeBulkSeed(): BulkSeed | null {
  try {
    const v = localStorage.getItem(BULK_SEED_KEY);
    if (v) localStorage.removeItem(BULK_SEED_KEY);
    return v ? (JSON.parse(v) as BulkSeed) : null;
  } catch {
    return null;
  }
}
