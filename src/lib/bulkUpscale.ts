// Bulk › Upscale (docs/BULK_UPSCALE.md, 2026-09-30 — Daniel: "make it so I can also bulk generate
// upscale"): clips, each ONE BytePlus upscale on the user's own Atlas key at the batch's resolution —
// the Studio's Upscale (docs/UPSCALE.md, startUpscaleJob) run once per clip. What the two routes
// (/api/bulk/batch-upscale, /api/bulk/generate-upscale), the engine (batchEngineCore.ts runUpscale),
// the derive / data helpers and the Bulk UI share: the batch and item params, the batch cap, the cost
// line before the run, and the item lookup generate-upscale starts with.
// Client-safe: types, pure helpers, and one loader that runs on the caller's (service-role) Supabase
// client. The seed the staging takes (BulkUpscaleSeed) lives in src/lib/bulk-handoff.ts.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isUpscaleBatch } from "@/lib/bulkKind";
import { BULK_WAN_MIGRATION, isMissingColumn } from "@/lib/bulkWan";
import { UPSCALE_USD_PER_SECOND, type UpscaleResolution } from "@/lib/pricing";

/** bulk_batches.params of a Bulk › Upscale batch (kind "upscale"). Written once by
 *  /api/bulk/batch-upscale and never changed. v1's fixed choices (atlas.ts UPSCALE_FIXED) are frozen
 *  with the batch so the monitor reads what ran; the one choice is the resolution. */
export type UpscaleBatchParams = {
  kind: "upscale";
  /** the output's SHORT side, for every clip */
  resolution: UpscaleResolution;
  fps: 60;
  engine: "byteplus";
  toolVersion: "standard";
  bitrate: "high";
  scene: "common";
  /** Atlas's price per output second at create (pricing.ts UPSCALE_USD_PER_SECOND) */
  usdPerSecond: number;
  /** BYOK: Atlas bills the user's key, the app charges nothing (like Wan's batches) */
  costPerItem: 0;
  clips: number;
  /** the batch's identity for the double-Queue guard: sha256 of the resolution + the clip URLs in
   *  order (createUpscaleBatch — two identical batches made within a minute are one batch) */
  fingerprint?: string;
};

/** bulk_items.params of a clip (source_url = the clip on our storage; inserted "captioned" = ready). */
export type UpscaleItemParams = {
  /** the staged file's name (≤ 200) */
  name?: string;
  /** the clip's length (s): the client's measure at create, the server's (ffmpeg's) once a submit
   *  went through — the cost basis before the row exists */
  seconds?: number;
  /** the client's measure (also in the item's width / height columns) */
  width?: number;
  height?: number;
  /** generate-upscale's submit claim: an ISO time while one request is submitting this clip;
   *  dropped by the link / the failure write; older than the route's maxDuration = stale
   *  (generate-wan's rule, 2026-09-26) */
  submitClaim?: string;
};

/** An upscale batch takes at most this many clips (the staging cuts, the server answers 400). */
export const MAX_UPSCALE_CLIPS = 50;

/** The cost line before the run ("≈ $0.42 · n clips · on your Atlas key"): Σ seconds × the rate over
 *  the clips whose length is known; `unknown` = how many are not measured yet (they add nothing, so
 *  the line should say "≈" / "+ n unmeasured"). Pure. */
export function estUpscaleBatch(
  clips: readonly { seconds?: number | null }[],
  usdPerSecond: number = UPSCALE_USD_PER_SECOND,
): { usd: number; seconds: number; unknown: number } {
  let seconds = 0;
  let unknown = 0;
  for (const c of clips) {
    const s = typeof c.seconds === "number" && Number.isFinite(c.seconds) && c.seconds > 0 ? c.seconds : 0;
    if (s) seconds += s;
    else unknown++;
  }
  return { usd: seconds * usdPerSecond, seconds, unknown };
}

// ── the per-item route's lookup ─────────────────────────────────────────────
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What generate-upscale reads — never the SKY columns (max_seconds / fps / pair_url). */
const UPSCALE_ITEM_COLS = "id, batch_id, idx, source_url, status, error, generation_id, params";

export type UpscaleItemRow = {
  id: string;
  batch_id: string;
  idx: number;
  source_url: string;
  status: string;
  error: string | null;
  generation_id: string | null;
  params: UpscaleItemParams | null;
};
export type UpscaleBatchRow = { id: string; status: string; params: UpscaleBatchParams };
export type UpscaleItemLookup =
  | { ok: true; item: UpscaleItemRow; batch: UpscaleBatchRow }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string };

/** The user's upscale item and its batch: 400 for an id that is not a UUID (or a `batchId` that is
 *  given and not one), 404 when it is not the user's, not in an upscale batch, or not in `batchId`,
 *  409 when the batch was cancelled, 500 "run supabase/phase-ac-bulk-wan.sql" when bulk_items.params
 *  is missing (loadSwapItem's rules). */
export async function loadUpscaleItem(
  admin: SupabaseClient,
  userId: string,
  itemId: unknown,
  batchId?: unknown,
): Promise<UpscaleItemLookup> {
  if (typeof itemId !== "string" || !UUID_RE.test(itemId)) return { ok: false, status: 400, error: "bad itemId" };
  if (batchId !== undefined && batchId !== null && (typeof batchId !== "string" || !UUID_RE.test(batchId))) {
    return { ok: false, status: 400, error: "bad batchId" };
  }
  const { data: item, error } = await admin
    .from("bulk_items")
    .select(UPSCALE_ITEM_COLS)
    .eq("id", itemId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    return { ok: false, status: 500, error: isMissingColumn(error.code) ? BULK_WAN_MIGRATION : `bulk_items read: ${error.message}` };
  }
  if (!item) return { ok: false, status: 404, error: "item not found" };
  const row = item as UpscaleItemRow;
  if (typeof batchId === "string" && batchId.toLowerCase() !== String(row.batch_id).toLowerCase()) {
    return { ok: false, status: 404, error: "item not found" };
  }
  const { data: batch, error: batchErr } = await admin
    .from("bulk_batches")
    .select("id, status, params")
    .eq("id", row.batch_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (batchErr) return { ok: false, status: 500, error: `bulk_batches read: ${batchErr.message}` };
  if (!batch || !isUpscaleBatch(batch.params)) return { ok: false, status: 404, error: "not an upscale batch item" };
  if (batch.status === "cancelled") return { ok: false, status: 409, error: "batch cancelled" };
  return { ok: true, item: row, batch: batch as UpscaleBatchRow };
}
