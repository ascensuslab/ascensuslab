// Batch → Bulk staging hand-off via localStorage (survives navigation,
// cleared on read) — "Reuse these inputs in Bulk" seeds Bulk › Clips with a Wan
// batch's frozen inputs and its clip URLs, so nothing re-uploads. The image /
// video-frames seed (sources, template, sampler overrides) went with the image
// pipeline on 2026-09-26: a stored seed without `wan`, `swap`, `upscale` or `carousel` is dropped on read.
// Bulk › Photos (2026-09-29, docs/BULK_SWAP.md): a `swap` seed opens Bulk in photos mode with
// its photos (our storage URLs) and the Image form's fields pre-filled.
// Bulk › Upscale (2026-09-30, docs/BULK_UPSCALE.md): an `upscale` seed opens Bulk in upscale mode with
// its clips (our storage URLs) and the resolution.
// Bulk › Carousels (2026-10-04, docs/BULK_CAROUSELS.md): a `carousel` seed opens Bulk in carousels mode
// with its photos (our storage URLs), the character, the face version and the slide plan.

import type { BulkCarouselSeed } from "@/lib/bulkCarousel";
import type { UpscaleResolution } from "@/lib/pricing";
import type { WanProp, WanRatio, WanResolution } from "@/lib/wan/types";

const BULK_SEED_KEY = "realstagram.bulk.seed";

/** A Bulk · Wan 3.0 batch takes at most this many clips (docs/CHARACTERS_BULK_WAN.md §8.2): the
 *  Board refuses more (never truncates), Bulk cuts to it with a toast, /api/bulk/batch-wan
 *  answers 400. */
export const MAX_WAN_CLIPS = 50;

/** Bulk · Wan 3.0 clips mode (§8.2; producers: the Board's "Send to Bulk · Wan clips", a Wan
 *  batch's "Reuse these inputs in Bulk", Describe's notes-only "Send to Bulk"). */
export type BulkWanSeed = {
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
      /** per-clip Misc (2026-09-30): the clip's own references INSTEAD of the batch's `props` — a list
       *  (possibly empty) = those, absent = the batch's (seeds from before: always absent) */
      props?: WanProp[];
    }
  >;
  /** the batch-wide labelled references (props, 2026-09-25d): {url, name?, label} — our files */
  props?: WanProp[];
  /** refpick (2026-09-30): the batch snapshot's character pictures (Reuse in Bulk) — Bulk matches
   *  them to the character's versions on apply; absent (older seeds) = its picks stay as they are */
  refUrls?: { face?: string; body?: string; expressions?: string };
};

/** Bulk › Photos · Qwen 2.1 (2026-09-29): every photo becomes a swap of ONE saved character —
 *  the Studio Image form's fields, batch-wide. Every URL is a file on our storage (anything else is
 *  dropped on apply). Typed here, locally, until the server's src/lib/bulkSwap.ts lands. */
export type BulkSwapSeedBody = {
  /** `overrides` (bulk-l): the photo's own clothing / notes — `outfitId` null = none, an id = that
   *  wardrobe outfit (`outfitUrl` = its picture, shown before the wardrobe is read), `task` = its
   *  own notes; a key left out = the batch's */
  photos?: {
    url: string;
    name?: string;
    width?: number;
    height?: number;
    overrides?: { outfitId?: string | null; outfitUrl?: string; task?: string };
  }[];
  characterId?: string | null;
  /** the character's pictures picked away from the ★ default, per role (character_assets ids) */
  refAssets?: Partial<Record<"face" | "body" | "expressions", string>>;
  /** a wardrobe outfit used as the clothing reference · null / absent = none (each photo's own) */
  outfitId?: string | null;
  /** that outfit's picture (shown before the wardrobe is read) */
  outfitUrl?: string | null;
  /** extra reference pictures (≤ 5) */
  extraUrls?: string[];
  /** the Notes every photo's prompt is written from */
  task?: string;
  steps?: number;
  batch?: number;
  /** null / absent = random each run */
  seed?: number | null;
};

/** Bulk › Upscale · BytePlus (2026-09-30, docs/BULK_UPSCALE.md): every clip one upscale at ONE
 *  resolution — an upscale batch's "Reuse" (upscaleSeedOf, batchData.ts). Every URL is a file on our
 *  storage (the staging drops anything else, and a clip that no longer exists, on apply). `seconds` /
 *  `width` / `height` = the clip's measure (the server's, once a clip was sent; else the client's). */
export type BulkUpscaleSeed = {
  clips: { url: string; name?: string; seconds?: number; width?: number; height?: number }[];
  /** absent = the staging's own choice */
  resolution?: UpscaleResolution;
};

export type { BulkCarouselSeed };

/** What a seed carries: clips mode (`wan`), photos mode (`swap`), upscale mode (`upscale`) or carousels
 *  mode (`carousel`) — one only. */
export type BulkSeed =
  | { wan: BulkWanSeed; swap?: never; upscale?: never; carousel?: never }
  | { swap: BulkSwapSeedBody; wan?: never; upscale?: never; carousel?: never }
  | { upscale: BulkUpscaleSeed; wan?: never; swap?: never; carousel?: never }
  | { carousel: BulkCarouselSeed; wan?: never; swap?: never; upscale?: never };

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
    const seed = v ? (JSON.parse(v) as { wan?: unknown; swap?: unknown; upscale?: unknown; carousel?: unknown } | null) : null;
    // a Wan seed (clips), a swap seed (photos) or an upscale seed (clips + a resolution) applies; an
    // image seed left over from before 2026-09-26 is dropped
    if (seed && seed.wan && typeof seed.wan === "object") return { wan: seed.wan as BulkWanSeed };
    if (seed && seed.swap && typeof seed.swap === "object" && !Array.isArray(seed.swap)) return { swap: seed.swap as BulkSwapSeedBody };
    if (seed && seed.upscale && typeof seed.upscale === "object" && !Array.isArray(seed.upscale)) {
      const up = seed.upscale as { clips?: unknown };
      if (Array.isArray(up.clips)) return { upscale: seed.upscale as BulkUpscaleSeed };
    }
    if (seed && seed.carousel && typeof seed.carousel === "object" && !Array.isArray(seed.carousel)) {
      const ca = seed.carousel as { photos?: unknown };
      if (Array.isArray(ca.photos)) return { carousel: seed.carousel as BulkCarouselSeed };
    }
    return null;
  } catch {
    return null;
  }
}
