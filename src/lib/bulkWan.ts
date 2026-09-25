// Bulk · Wan 3.0 clips mode (docs/CHARACTERS_BULK_WAN.md §8): clips × one character, each clip
// one Wan 3.0 video on the user's own Atlas key. This file holds what the three routes
// (/api/bulk/batch-wan, analyze-wan, generate-wan), the engine (batchEngineCore.ts) and the Bulk
// UI share: the batch and item params (§8.1), the length rule, the plain job a clip makes, and
// the item lookup the two per-item routes start with. Client-safe: types, pure helpers, and one
// loader that runs on the caller's (service-role) Supabase client.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isWanBatch } from "@/lib/bulkKind";
import type { WanFile } from "@/lib/wan/request";
import type { WanAnalyzeResult, WanCharacter, WanJob, WanProp, WanRatio, WanResolution } from "@/lib/wan/types";

/** bulk_batches.params of a Wan batch (kind "wan"). Written once by /api/bulk/batch-wan and
 *  never changed: the character is a SNAPSHOT, so editing or deleting the character — or the
 *  wardrobe pictures — later never changes a running batch.
 *  Batches made before the wardrobe library (2026-09-25b) carry `outfitAssetId` /
 *  `backgroundAssetId` (character_assets ids) instead of `outfitId` / `backgroundId`: LEGACY — no
 *  reader uses them (a batch runs with its snapshot's `character.outfit` and `background`). */
export type WanBatchParams = {
  kind: "wan";
  characterId: string;
  characterName: string;
  /** {name, gender, face:{url,name}, body?, expressions?, outfit?} — characterToWan at creation */
  character: WanCharacter;
  /** the wardrobe outfit (wardrobe_items.id) in the snapshot — the picked one, else the
   *  character's default outfit; null = none (the clips keep their own clothes) */
  outfitId: string | null;
  background: WanFile | null;
  /** the wardrobe background (wardrobe_items.id) in the snapshot; null = none */
  backgroundId: string | null;
  /** the labelled references (props, 2026-09-25d) every clip gets, after the background — a
   *  snapshot like it (readWanProps: ≤ MAX_PROPS, own-storage, label 1–120 on one line, no @).
   *  Batches made before 2026-09-25d have no `props`: readers treat that as []. */
  props: WanProp[];
  /** Notes for Gemini / the extra instruction for every clip (a clip may override them) */
  notes: string;
  extra: string;
  describe: boolean;
  /** the batch-wide Gemini toggle: analyze every clip before it is submitted */
  analyze: boolean;
  settings: { resolution: WanResolution; ratio: WanRatio; duration: number | "auto" };
  costPerItem: 0;
  clips: number;
};

/** bulk_items.params of a Wan item (source_url = the clip's R2 URL; inserted "captioned"). */
export type WanItemParams = {
  /** the client's probe; the server measures the clip again at analyze / submit */
  name?: string;
  seconds?: number;
  /** per-clip overrides; absent = the batch's value */
  notes?: string;
  extra?: string;
  duration?: number | "auto";
  /** written by /api/bulk/analyze-wan */
  analysis?: WanAnalyzeResult;
  analysisUsd?: number;
  analyzedAt?: string;
  /** the analysis cost rode on a generations row already (generate-wan bills it once) */
  analysisBilled?: boolean;
  /** the merged job (after analysis: clip {url, name, seconds} + the snapshot) generate-wan submits */
  job?: WanJob;
};

export const BULK_WAN_MIGRATION = "run supabase/phase-ac-bulk-wan.sql";
/** bulk_items.params missing: Postgres 42703 (a read) / PostgREST PGRST204 (a write). */
export const isMissingColumn = (code: string | null | undefined): boolean => code === "42703" || code === "PGRST204";

/** The notes for Gemini / the extra instruction: readWanJob's limit. */
export const WAN_TEXT_MAX = 10_000;
export const WAN_LENGTH_ERROR = "The length must be auto or a whole number of seconds from 2 to 30.";

/** A Wan length as a batch or a clip gives it: "auto", or a whole number of seconds from 2 to 30
 *  → that value; anything else → null. */
export function readWanLength(v: unknown): number | "auto" | null {
  if (v === "auto") return "auto";
  return typeof v === "number" && Number.isInteger(v) && v >= 2 && v <= 30 ? v : null;
}

/** The job a clip item makes before any analysis (§8.3): the clip, the batch's character
 *  snapshot, background and labelled references, the clip's own notes / extra instruction when
 *  it has them (else the batch's), and describe. */
export function wanItemJob(
  item: { source_url: string; params?: WanItemParams | null },
  batch: Pick<WanBatchParams, "character" | "background" | "notes" | "extra" | "describe"> & { props?: WanProp[] | null },
): WanJob {
  const p = item.params ?? {};
  const job: WanJob = {
    clip: p.name ? { url: item.source_url, name: p.name } : { url: item.source_url },
    characters: [batch.character],
    goal: p.notes ?? batch.notes,
    user: p.extra ?? batch.extra,
    describe: batch.describe,
  };
  if (batch.background) job.background = batch.background;
  if (batch.props?.length) job.props = batch.props.map((p) => ({ ...p }));
  return job;
}

// ── the per-item routes' lookup ─────────────────────────────────────────────
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What the per-item routes read — never the SKY columns (max_seconds / fps / pair_url). */
const WAN_ITEM_COLS = "id, batch_id, idx, source_url, status, error, prompt, generation_id, params";

export type WanItemRow = {
  id: string;
  batch_id: string;
  idx: number;
  source_url: string;
  status: string;
  error: string | null;
  prompt: string | null;
  generation_id: string | null;
  params: WanItemParams | null;
};
export type WanBatchRow = { id: string; status: string; params: WanBatchParams };
export type WanItemLookup =
  | { ok: true; item: WanItemRow; batch: WanBatchRow }
  | { ok: false; status: 400 | 404 | 409 | 500; error: string };

/** The user's Wan item and its batch: 400 for an id that is not a UUID, 404 when it is not the
 *  user's or not in a Wan batch, 409 when the batch was cancelled, 500 "run
 *  supabase/phase-ac-bulk-wan.sql" when bulk_items.params is missing. */
export async function loadWanItem(admin: SupabaseClient, userId: string, itemId: unknown): Promise<WanItemLookup> {
  if (typeof itemId !== "string" || !UUID_RE.test(itemId)) return { ok: false, status: 400, error: "bad itemId" };
  const { data: item, error } = await admin
    .from("bulk_items")
    .select(WAN_ITEM_COLS)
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
    .eq("id", item.batch_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (batchErr) return { ok: false, status: 500, error: `bulk_batches read: ${batchErr.message}` };
  if (!batch || !isWanBatch(batch.params)) return { ok: false, status: 404, error: "not a Wan batch item" };
  if (batch.status === "cancelled") return { ok: false, status: 409, error: "batch cancelled" };
  return { ok: true, item: item as WanItemRow, batch: batch as WanBatchRow };
}
