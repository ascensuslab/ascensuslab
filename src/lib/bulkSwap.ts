// Bulk › Photos (docs/BULK_SWAP.md): photos × ONE character, each photo one Qwen 2.1 BFS swap on
// the app's RunPod account — the Studio's one-click path (docs/SWAP_QWEN21.md): Gemini writes the
// prompt from the batch's Notes on the server, then the graph goes to RunPod. This file holds what
// the two routes (/api/bulk/batch-swap, /api/bulk/generate-swap), the engine (batchEngineCore.ts
// runSwap), the derive / data helpers and the Bulk UI share: the batch and item params, the seed
// the staging takes, the graded-image rule, and the item lookup generate-swap starts with.
// Client-safe: types, pure helpers, and one loader that runs on the caller's (service-role)
// Supabase client.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isSwapBatch } from "@/lib/bulkKind";
import { BULK_WAN_MIGRATION, isMissingColumn } from "@/lib/bulkWan";

/** The pictures every photo of a batch uses, by URL (= params.swap.refs of each row): head / body
 *  / expressions = the character's pictures, clothing = the wardrobe outfit's picture, extras =
 *  the extra references, in <imageN> order after the clothing. */
export type SwapBatchRefs = { head: string; body: string; expressions: string; clothing?: string; extras?: string[] };
/** The character_assets id each of the three character slots used (picked or ★ default). */
export type SwapBatchRefAssets = { face: string; body: string; expressions: string };

/** bulk_batches.params of a Bulk › Photos batch (kind "swap"). Written once by
 *  /api/bulk/batch-swap and never changed: the pictures are a SNAPSHOT (resolveSwapSlots ran once,
 *  at create), so editing the character — another ★ default, a removed picture, a removed outfit —
 *  never changes a running batch. */
export type SwapBatchParams = {
  kind: "swap";
  characterId: string;
  characterName: string;
  /** SNAPSHOT at create: the pictures every photo uses */
  refs: SwapBatchRefs;
  /** the asset ids that ran (generate-swap sends them as refAssets; a removed one falls back to
   *  its URL in `refs` — startSwapJob's refsOverride) */
  refAssets: SwapBatchRefAssets;
  /** the wardrobe outfit whose picture is refs.clothing; null = none */
  outfitId: string | null;
  /** the Notes, ≤ 2 000, may be "" — Gemini writes each photo's prompt from them */
  task: string;
  /** the steps every photo runs (the staging's slider: 20–80 by 5; the server takes /api/swap's 4–200) */
  steps: number;
  /** images PER PHOTO: 1–3 (cap3, 2026-09-29 — ×4 ran past the worker's 900 s; createSwapBatch refuses
   *  it). A batch made before the cap may still hold 4: its photos are refused at submit with that reason. */
  batch: 1 | 2 | 3;
  /** one seed for every photo; null = a random seed per photo, rolled at submit (startSwapJob)
   *  and stored on the item (params.seed) */
  seed: number | null;
  /** the template's defaults today (0.3 / 1.4 MP) — frozen with the batch */
  lutStrength: number;
  megapixels: number;
  /** no credits: RunPod and Gemini are the app's spend (like Wan's BYOK batches, costPerItem 0) */
  costPerItem: 0;
  photos: number;
};

/** A photo's own clothing / notes (per-photo overrides, bulk-l 2026-09-29 — R8's per-clip looks
 *  for photos). Written once by /api/bulk/batch-swap, a SNAPSHOT like the batch's refs:
 *    outfitId    — absent = the batch's clothing; null = none for this photo (its own clothes
 *                  stay); an id = that wardrobe outfit of the user's, whose picture is clothingUrl;
 *    clothingUrl — the outfit's picture at create (present exactly when outfitId is an id), so a
 *                  wardrobe edit or delete later never changes the batch;
 *    task        — absent = the batch's notes; a string (≤ 2 000) = this photo's own notes. */
export type SwapItemOverrides = { outfitId?: string | null; clothingUrl?: string; task?: string };

/** bulk_items.params of a swap item (source_url = the photo's R2 URL; inserted "captioned"). */
export type SwapItemParams = {
  /** the staged file's name and the client's measure (also in the width / height columns) */
  name?: string;
  width?: number;
  height?: number;
  /** this photo's own clothing / notes (absent = none: the batch's for both) */
  overrides?: SwapItemOverrides;
  /** the seed the linked generation ran (the batch's, or the random one rolled at its submit) */
  seed?: number;
  /** generate-swap's submit claim: an ISO time while one request is submitting this photo;
   *  dropped by the link / the failure write; older than the route's maxDuration = stale
   *  (generate-wan's rule, 2026-09-26) */
  submitClaim?: string;
};

/** A photos batch takes at most this many photos (the staging cuts, the server answers 400). */
export const MAX_SWAP_PHOTOS = 50;
/** Gemini's prompt write before each swap reaches RunPod (≈ 20 s; docs/SWAP_QWEN21.md) — the ETA
 *  fallback adds it to estSwapSeconds, since a row's elapsed time starts at its insert. */
export const SWAP_PROMPT_SEC = 20;

/** The seed a photos batch hands to Bulk's staging ("Reuse these inputs in Bulk") — the `swap`
 *  part of bulk-handoff's BulkSeed (the staging slice adds it to that union). `refAssets` carries
 *  every role's id as it ran; the staging drops an id whose picture is gone and treats an id equal
 *  to the current ★ default as no pick (the Image tab's rule). */
export type BulkSwapSeed = {
  characterId: string | null;
  /** `overrides` = the photo's own clothing / notes as it ran (only the keys it had): `outfitId`
   *  null = none, an id = that outfit (`outfitUrl` = its picture as the batch ran it) · `task` */
  photos: { url: string; name?: string; width?: number; height?: number; overrides?: SwapSeedOverrides }[];
  task: string;
  steps: number;
  batch: number;
  seed: number | null;
  outfitId: string | null;
  /** that outfit's picture as the batch ran it (refs.clothing) — shown before the wardrobe is
   *  read, and still there when the outfit was removed since */
  outfitUrl: string | null;
  extraUrls: string[];
  refAssets: Partial<SwapBatchRefAssets>;
};

/** A photo's overrides in a seed (BulkSwapSeed.photos[i].overrides). */
export type SwapSeedOverrides = { outfitId?: string | null; outfitUrl?: string; task?: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** An item's own clothing / notes, read defensively from its params (null = none of either).
 *  `outfitId` a string without its picture is dropped (the batch's clothing then runs). Pure. */
export function swapItemOverrides(params: unknown): SwapItemOverrides | null {
  const o = isObj(params) && isObj(params.overrides) ? params.overrides : null;
  if (!o) return null;
  const out: SwapItemOverrides = {};
  if (o.outfitId === null) out.outfitId = null;
  else if (typeof o.outfitId === "string" && o.outfitId && typeof o.clothingUrl === "string" && o.clothingUrl) {
    out.outfitId = o.outfitId;
    out.clothingUrl = o.clothingUrl;
  }
  if (typeof o.task === "string") out.task = o.task;
  return Object.keys(out).length ? out : null;
}

/** What a photo runs with: its own notes when it has them (else the batch's), its own clothing
 *  when it has one — a picture, or none — (else the batch's). `taskOwn` / `clothingOwn` say which.
 *  Pure: the server (submitSwapItem), the monitor and the golden agree through it. */
export function swapItemEffective(
  params: unknown,
  batch: { task: string; clothing: string | null; outfitId: string | null },
): { task: string; taskOwn: boolean; clothing: string | null; outfitId: string | null; clothingOwn: boolean } {
  const o = swapItemOverrides(params);
  const taskOwn = typeof o?.task === "string";
  const clothingOwn = o?.outfitId !== undefined;
  return {
    task: taskOwn ? (o!.task as string) : batch.task,
    taskOwn,
    clothing: clothingOwn ? (o!.clothingUrl ?? null) : batch.clothing,
    outfitId: clothingOwn ? (o!.outfitId ?? null) : batch.outfitId,
    clothingOwn,
  };
}

/** A generations row's graded images (the LUT stage's `output_<i>`), in order: the worker's
 *  outputs with prefix "output" (v2 workers), else the first params.swap.batch of image_urls (the
 *  worker orders them graded first, then raw), else the first half of them. Pure. */
export function swapGradedUrls(gen: { image_urls?: readonly string[] | null; params?: unknown }): string[] {
  const urls = (gen.image_urls ?? []).filter((u): u is string => typeof u === "string" && !!u);
  const p = isObj(gen.params) ? gen.params : {};
  const outputs = Array.isArray(p.swapOutputs) ? p.swapOutputs.filter(isObj) : [];
  const graded = outputs.filter((o) => o.prefix === "output" && typeof o.url === "string" && o.url).map((o) => o.url as string);
  if (graded.length) return graded;
  const n = isObj(p.swap) ? Number(p.swap.batch) : NaN;
  if (Number.isInteger(n) && n > 0) return urls.slice(0, n);
  return urls.slice(0, Math.ceil(urls.length / 2));
}

// ── the per-item route's lookup ─────────────────────────────────────────────
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What generate-swap reads — never the SKY columns (max_seconds / fps / pair_url). */
const SWAP_ITEM_COLS = "id, batch_id, idx, source_url, status, error, prompt, generation_id, params";

type SwapItemRow = {
  id: string;
  batch_id: string;
  idx: number;
  source_url: string;
  status: string;
  error: string | null;
  prompt: string | null;
  generation_id: string | null;
  params: SwapItemParams | null;
};
type SwapBatchRow = { id: string; status: string; params: SwapBatchParams };
export type SwapItemLookup =
  | { ok: true; item: SwapItemRow; batch: SwapBatchRow }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string };

/** The user's swap item and its batch: 400 for an id that is not a UUID, 404 when it is not the
 *  user's or not in a photos batch, 409 when the batch was cancelled, 500 "run
 *  supabase/phase-ac-bulk-wan.sql" when bulk_items.params is missing (loadWanItem's rules). */
export async function loadSwapItem(admin: SupabaseClient, userId: string, itemId: unknown): Promise<SwapItemLookup> {
  if (typeof itemId !== "string" || !UUID_RE.test(itemId)) return { ok: false, status: 400, error: "bad itemId" };
  const { data: item, error } = await admin
    .from("bulk_items")
    .select(SWAP_ITEM_COLS)
    .eq("id", itemId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    return { ok: false, status: 500, error: isMissingColumn(error.code) ? BULK_WAN_MIGRATION : `bulk_items read: ${error.message}` };
  }
  if (!item) return { ok: false, status: 404, error: "item not found" };
  const { data: batch, error: batchErr } = await admin
    .from("bulk_batches")
    .select("id, status, params")
    .eq("id", (item as SwapItemRow).batch_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (batchErr) return { ok: false, status: 500, error: `bulk_batches read: ${batchErr.message}` };
  if (!batch || !isSwapBatch(batch.params)) return { ok: false, status: 404, error: "not a photos batch item" };
  if (batch.status === "cancelled") return { ok: false, status: 409, error: "batch cancelled" };
  return { ok: true, item: item as SwapItemRow, batch: batch as SwapBatchRow };
}
