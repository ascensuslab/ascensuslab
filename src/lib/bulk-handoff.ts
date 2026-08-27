// Batch → Bulk staging hand-off via localStorage (survives navigation,
// cleared on read) — "Reuse these inputs in Bulk" seeds the staging screen
// with the batch's frozen params plus its unique source URLs, so nothing
// re-uploads.

export const BULK_SEED_KEY = "realstagram.bulk.seed";

/** Videos-mode staging cap — the seed consumer slices pairs to this, so
 *  producers (MotionBoard bundle sends) must respect it too. */
export const MAX_PAIRS = 50;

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
  /** Frames provenance carried through a REUSE (captured-frame url → the
   *  original video's url). A reuse re-stages a frames batch as plain image
   *  sources — the videos aren't part of the batch record — so without this
   *  passthrough the rerun loses the mapping and Send-to-Board falls back to
   *  showing frame stills as inputs. Keyed by source url, so it survives the
   *  frames→images mode change unchanged. */
  frameOrigins?: Record<string, string>;
  /** R2-hosted videos → bulk's video-frames mode (no producer since the
   *  Library was removed 2026-08-18; MotionBoard becomes the producer in
   *  Phase Z7) */
  videoSources?: { url: string; name?: string }[];
  /** R2-hosted video+image PAIRS → bulk's Videos mode (Phase Z6). Settings
   *  are PER PAIR (MotionBoard bundles carry their own res/fps). */
  pairs?: {
    videoUrl: string;
    imageUrl: string;
    width: number;
    height: number;
    fps: number;
    maxSeconds?: number;
    name?: string;
    prompt?: string; // per-pair generation prompt (video pairs)
  }[];
  /** Videos-mode batch-globals. MotionBoard NEVER sets wanLora* (LoRA is
   *  bulk-only, per Daniel) — but bulk's own reuse seeds carry the batch's
   *  LoRA through here so re-staging restores it. */
  videoParams?: {
    wanLoraUrl?: string;
    wanLoraStrength?: number;
    capSeconds?: number;
    poseStrength?: number;
    poseEnd?: number;
  };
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
