// Batch → Bulk staging hand-off via localStorage (survives navigation,
// cleared on read) — "Reuse these inputs in Bulk" seeds the staging screen
// with the batch's frozen params plus its unique source URLs, so nothing
// re-uploads.

import type { WanProp, WanRatio, WanResolution } from "@/lib/wan/types";

export const BULK_SEED_KEY = "realstagram.bulk.seed";

/** A Bulk · Wan 3.0 batch takes at most this many clips (docs/CHARACTERS_BULK_WAN.md §8.2): the
 *  Board refuses more (never truncates), Bulk cuts to it with a toast, /api/bulk/batch-wan
 *  answers 400. */
export const MAX_WAN_CLIPS = 50;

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
  /** Bulk · Wan 3.0 clips mode (§8.2; producers: the Board's "Send to Bulk · Wan clips" and a
   *  Wan batch's "Reuse these inputs in Bulk"). A seed with `wan` opens Bulk in clips mode and
   *  everything else in it is ignored. */
  wan?: {
    clips: { url: string; name?: string; seconds?: number }[];
    characterId?: string | null;
    /** a wardrobe outfit id · null = no outfit · absent = the character's default outfit.
     *  (Seeds written before the wardrobe library carried outfitAssetId / backgroundAssetId —
     *  legacy, ignored: such a seed opens with the default outfit and no background.) */
    outfitId?: string | null;
    /** a wardrobe background id · null / absent = none (the clips' own backgrounds) */
    backgroundId?: string | null;
    notes?: string;
    extra?: string;
    describe?: boolean;
    analyze?: boolean;
    settings?: { resolution?: WanResolution; ratio?: WanRatio; duration?: number | "auto" };
    /** per-clip overrides, keyed by the clip's url ("auto" = the clip's own auto length) */
    overrides?: Record<
      string,
      {
        notes?: string;
        extra?: string;
        duration?: number | "auto";
        /** R8: the clip's own outfit / background — a wardrobe id, null = none, absent = the batch's */
        outfitId?: string | null;
        backgroundId?: string | null;
      }
    >;
    /** the batch-wide labelled references (props, 2026-09-25d): {url, name?, label} — our files */
    props?: WanProp[];
  };
};

/** The `wan` part of a seed. */
export type BulkWanSeed = NonNullable<BulkSeed["wan"]>;

export function sendBulkSeed(seed: BulkSeed) {
  try {
    localStorage.setItem(BULK_SEED_KEY, JSON.stringify(seed));
  } catch {
    // storage unavailable — the button just navigates
  }
}

/** Describe › "Send to Bulk" (redesign 2026-09 §0.3): the text becomes the batch's shared
 *  "Notes for Gemini · every clip". A notes-only Wan seed: Bulk keeps whatever else it has. */
export function sendBulkNotes(notes: string) {
  sendBulkSeed({ sources: [], wan: { clips: [], notes } });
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
