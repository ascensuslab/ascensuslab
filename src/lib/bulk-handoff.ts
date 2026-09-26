// Batch → Bulk staging hand-off via localStorage (survives navigation,
// cleared on read) — "Reuse these inputs in Bulk" seeds Bulk › Clips with a Wan
// batch's frozen inputs and its clip URLs, so nothing re-uploads. The image /
// video-frames seed (sources, template, sampler overrides) went with the image
// pipeline on 2026-09-26: a stored seed without `wan` is dropped on read.

import type { WanProp, WanRatio, WanResolution } from "@/lib/wan/types";

const BULK_SEED_KEY = "realstagram.bulk.seed";

/** A Bulk · Wan 3.0 batch takes at most this many clips (docs/CHARACTERS_BULK_WAN.md §8.2): the
 *  Board refuses more (never truncates), Bulk cuts to it with a toast, /api/bulk/batch-wan
 *  answers 400. */
export const MAX_WAN_CLIPS = 50;

export type BulkSeed = {
  /** Bulk · Wan 3.0 clips mode (§8.2; producers: the Board's "Send to Bulk · Wan clips", a Wan
   *  batch's "Reuse these inputs in Bulk", Describe's notes-only "Send to Bulk"). */
  wan: {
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
    /** audio: false = Sound off; absent = on */
    settings?: { resolution?: WanResolution; ratio?: WanRatio; duration?: number | "auto"; audio?: boolean };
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
export type BulkWanSeed = BulkSeed["wan"];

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
  sendBulkSeed({ wan: { clips: [], notes } });
}

export function takeBulkSeed(): BulkSeed | null {
  try {
    const v = localStorage.getItem(BULK_SEED_KEY);
    if (v) localStorage.removeItem(BULK_SEED_KEY);
    const seed = v ? (JSON.parse(v) as Partial<BulkSeed> | null) : null;
    // only a Wan seed applies (an image seed left over from before 2026-09-26 is dropped)
    return seed && seed.wan && typeof seed.wan === "object" ? (seed as BulkSeed) : null;
  } catch {
    return null;
  }
}
