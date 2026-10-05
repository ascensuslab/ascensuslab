// Bulk › Carousels (docs/BULK_CAROUSELS.md, 2026-10-04 — Daniel: "make sure to make the bulk too, don't
// forget about bulk"): photos × ONE character, each photo ONE carousel — the Studio's Carousel mode
// (docs/CAROUSELS.md "In the app", startCarousel) run once per photo: one Gemini reading of the photo,
// then one Nano Banana edit per planned slide on the user's own Atlas key (BYOK). What the two routes
// (/api/bulk/batch-carousel, /api/bulk/generate-carousel), the engine (batchEngineCore.ts runCarousel),
// the derive / data helpers and the Bulk UI share: the batch and item params, the seed the staging
// takes, and the item lookup generate-carousel starts with.
// Client-safe: types, pure helpers, and one loader that runs on the caller's (service-role) Supabase
// client.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isCarouselBatch } from "@/lib/bulkKind";
import { BULK_WAN_MIGRATION, isMissingColumn } from "@/lib/bulkWan";
import { MAX_CAROUSEL_PHOTOS, type CarouselPlan } from "@/lib/carousel/types";

export { MAX_CAROUSEL_PHOTOS };

/** bulk_batches.params of a Bulk › Carousels batch (kind "carousel"). Written once by
 *  /api/bulk/batch-carousel and never changed: the character's face asset is resolved ONCE at create
 *  (the pick, else the ★ face) — a later ★ change never changes a running batch. */
export type CarouselBatchParams = {
  kind: "carousel";
  characterId: string;
  characterName: string;
  /** the face asset every carousel sends as image 2 (when the photo's face shows) */
  faceAssetId: string | null;
  /** its picture at create (the monitor's avatar, the rail's face) */
  faceUrl: string | null;
  /** the slide plan every photo runs (styles × poses per style, or each style's own count; `now` ≤ 2) */
  plan: CarouselPlan;
  /** BYOK: Atlas bills the user's key, the app charges nothing (like Wan's / upscale's batches) */
  costPerItem: 0;
  photos: number;
};

/** bulk_items.params of a photo (source_url = the photo on our storage; inserted "captioned" = ready). */
export type CarouselItemParams = {
  /** the staged file's name (≤ 200) */
  name?: string;
  /** the client's measure (also in the item's width / height columns) */
  width?: number;
  height?: number;
  /** generate-carousel's submit claim: an ISO time while one request is submitting this photo;
   *  dropped by the link / the failure write; older than the route's maxDuration = stale
   *  (generate-wan's rule, 2026-09-26) */
  submitClaim?: string;
  /** the reading's cost, once a submit answered with it (app spend; the row's params.analysisUsd on
   *  slide 1 is the truth — this is the estimate's replacement before the rows are read) */
  analysisUsd?: number;
};

/** The seed a carousels batch hands to Bulk's staging ("Reuse these inputs") — bulk-handoff's
 *  `{ carousel }`. Every URL is a file on our storage (the staging drops anything else). */
export type BulkCarouselSeed = {
  characterId: string | null;
  /** the face version the batch ran (absent / null = the ★ default) */
  faceAssetId?: string | null;
  plan: CarouselPlan;
  photos: { url: string; name?: string; width?: number; height?: number }[];
};

// ── the per-item route's lookup ─────────────────────────────────────────────
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What generate-carousel reads — never the SKY columns (max_seconds / fps / pair_url). */
const CAROUSEL_ITEM_COLS = "id, batch_id, idx, source_url, status, error, generation_id, params";

export type CarouselItemRow = {
  id: string;
  batch_id: string;
  idx: number;
  source_url: string;
  status: string;
  error: string | null;
  generation_id: string | null;
  params: CarouselItemParams | null;
};
export type CarouselBatchRow = { id: string; status: string; params: CarouselBatchParams };
export type CarouselItemLookup =
  | { ok: true; item: CarouselItemRow; batch: CarouselBatchRow }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string };

/** The user's carousel item and its batch: 400 for an id that is not a UUID, 404 when it is not the
 *  user's or not in a carousels batch, 409 when the batch was cancelled, 500 "run
 *  supabase/phase-ac-bulk-wan.sql" when bulk_items.params is missing (loadSwapItem's rules). */
export async function loadCarouselItem(admin: SupabaseClient, userId: string, itemId: unknown): Promise<CarouselItemLookup> {
  if (typeof itemId !== "string" || !UUID_RE.test(itemId)) return { ok: false, status: 400, error: "bad itemId" };
  const { data: item, error } = await admin
    .from("bulk_items")
    .select(CAROUSEL_ITEM_COLS)
    .eq("id", itemId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    return { ok: false, status: 500, error: isMissingColumn(error.code) ? BULK_WAN_MIGRATION : `bulk_items read: ${error.message}` };
  }
  if (!item) return { ok: false, status: 404, error: "item not found" };
  const row = item as CarouselItemRow;
  const { data: batch, error: batchErr } = await admin
    .from("bulk_batches")
    .select("id, status, params")
    .eq("id", row.batch_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (batchErr) return { ok: false, status: 500, error: `bulk_batches read: ${batchErr.message}` };
  if (!batch || !isCarouselBatch(batch.params)) return { ok: false, status: 404, error: "not a carousels batch item" };
  if (batch.status === "cancelled") return { ok: false, status: 409, error: "batch cancelled" };
  return { ok: true, item: row, batch: batch as CarouselBatchRow };
}
