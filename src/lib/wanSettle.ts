// Wan 3.0 — THE settle path for a generations row that runs on Atlas (provider_job_id
// "atlas:<prediction id>", params.wan). Shared by reconcile (/api/reconcile and the cron, via
// reconcileUserGenerations) and the Atlas webhook (/api/webhooks/atlas). RunPod's machinery —
// fetchStatus, compute pools, the 2 h artifact rescue, applyTerminalStatus/applyOrphanFailure and
// their refunds — never sees these rows.
//   done    → mirror the video to OUR R2 FIRST (<r2_prefix>/output_0.mp4), then flip the row: a
//             completed row never points at Atlas's expiring URL; a failed mirror stays in flight
//             and the next tick (webhook retry, reconcile, cron) tries again;
//   failed  → the row fails with Atlas's reason;
//   still processing 45 min after the row was created → fails (atlas.py's limit).
// Every write is conditional on status pending/processing, so the webhook, a reconcile and the
// cron racing each other is a clean no-op. The terminal write also stamps params.settledBy
// ("webhook" | "reconcile") + params.settledAt (2026-09-26): only the one write that wins the
// pending/processing → completed/failed transition carries it, so a later retry (0 rows matched)
// never overwrites the first stamp. params is written once at the insert (wanStart) and never
// updated while the row is in flight, so merging onto the row's params loses nothing.
// Credits are never touched: Wan is BYOK (params.creditCost 0) — the user's own Atlas key pays Atlas, nothing was deducted, nothing is
// refunded. Signed output URLs are never logged; keys are never logged.
// Upscale rows (2026-09-30, docs/UPSCALE.md — BytePlus's upscaler, mode "upscale", params.upscale)
// settle HERE, the same way: the same "atlas:" prefix (so the webhook's provider_job_id lookup and
// reconcile's isWanRow find them with no change there), the same key rule, stamps, timeouts and
// orphan rule. Two differences only: isWanRow also takes a params.upscale row still uploading (no
// prediction yet — the orphan rule needs to see it), and the mirror's name (atlasMirrorKey):
// <r2_prefix>/upscaled_<res>_<fps>fps.mp4 — Atlas's file byte for byte (streamUrlToR2 copies, never
// re-encodes), under the UPSCALE row's own folder: the source video is never touched.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getPrediction, type AtlasPrediction } from "@/lib/atlas";
import { getActiveAtlasKey, getAtlasKeyById } from "@/lib/atlasKeyStore";
import { readUpscaleParams } from "@/lib/jobs";
import { streamUrlToR2 } from "@/lib/r2";

export const WAN_JOB_PREFIX = "atlas:";

export type WanSettleRow = {
  id: string;
  user_id: string;
  provider_job_id: string | null;
  status: string;
  r2_prefix: string | null;
  created_at: string;
  params: unknown;
};
export type WanSettleResult = "completed" | "failed" | "inflight";
/** Who settled a row — stamped as params.settledBy on the terminal write. */
export type WanSettleSource = "webhook" | "reconcile";

/** atlas.py gives up on a prediction after 45 min (upscale rows: the same — the 60 s source cap keeps them well inside) */
export const ATLAS_TIMEOUT_MS = 45 * 60 * 1000;
/** /api/video and /api/upscale live ≤ 300 s: no prediction id by now means never */
export const ATLAS_ORPHAN_MS = 15 * 60 * 1000;
const GIVE_UP_MS = 2 * 60 * 60 * 1000; // Atlas cannot answer / the video cannot be saved for this long

/** A generations row for the Atlas path: a prediction id ("atlas:…" — Wan or upscale), or a row
 *  whose submit never got one (params.wan / params.upscale) — reconcile hands them all to
 *  settleWanGeneration. */
export function isWanRow(row: { provider_job_id?: string | null; params?: unknown }): boolean {
  if ((row.provider_job_id ?? "").startsWith(WAN_JOB_PREFIX)) return true;
  const p = row.params;
  if (!!p && typeof p === "object" && (p as { wan?: unknown }).wan === true) return true;
  return readUpscaleParams(p) !== null;
}

/** Where a finished Atlas row's video goes on OUR R2: <r2_prefix>/output_0.mp4 (Wan), or for an
 *  upscale row <r2_prefix>/upscaled_<res>_<fps>fps.mp4 ("upscaled_720p_60fps.mp4", the recipe's
 *  name). The resolution / fps come from params.upscale (written by upscaleStart) and are only
 *  taken when they look right (720p|1080p, 15–120) — a key is never built from anything else. */
export function atlasMirrorKey(row: Pick<WanSettleRow, "id" | "user_id" | "r2_prefix" | "params">): string {
  const prefix = row.r2_prefix || `generations/${row.user_id}/${row.id}`;
  const up = readUpscaleParams(row.params);
  if (!up) return `${prefix}/output_0.mp4`;
  const res = up.resolution === "720p" || up.resolution === "1080p" ? up.resolution : "";
  const fps = Number.isInteger(up.fps) && up.fps >= 15 && up.fps <= 120 ? up.fps : 60;
  return res ? `${prefix}/upscaled_${res}_${fps}fps.mp4` : `${prefix}/upscaled_${fps}fps.mp4`;
}

/** row.params + the settle stamp (a non-object params → just the stamp) */
function stamped(row: WanSettleRow, source: WanSettleSource, at: string): Record<string, unknown> {
  const p = row.params && typeof row.params === "object" && !Array.isArray(row.params) ? (row.params as Record<string, unknown>) : {};
  return { ...p, settledBy: source, settledAt: at };
}

async function fail(admin: SupabaseClient, row: WanSettleRow, source: WanSettleSource, reason: string): Promise<"failed"> {
  const at = new Date().toISOString();
  const { error } = await admin
    .from("generations")
    .update({ status: "failed", error: reason.slice(0, 600), completed_at: at, params: stamped(row, source, at) })
    .eq("id", row.id)
    .in("status", ["pending", "processing"]);
  if (error) throw new Error(`wan settle update: ${error.message}`);
  return "failed";
}

/** The key to poll a row's prediction on (2026-09-26, several keys per account): the key it was
 *  SUBMITTED on (params.atlasKey.id) while that key still exists — another key cannot see the
 *  prediction; else (an older row, or that key deleted) the user's active key, as before. */
async function settleKey(admin: SupabaseClient, row: WanSettleRow): Promise<string | null> {
  const p = row.params;
  const snap = p && typeof p === "object" ? (p as { atlasKey?: unknown }).atlasKey : undefined;
  const keyId = snap && typeof snap === "object" ? (snap as { id?: unknown }).id : undefined;
  if (typeof keyId === "string") {
    const own = await getAtlasKeyById(admin, row.user_id, keyId);
    if (own) return own;
  }
  return (await getActiveAtlasKey(admin, row.user_id))?.key ?? null;
}

/** Settle one Wan row. `pred` = what the webhook already carries; without it the prediction is
 *  polled on the key it ran on, else the user's active Atlas key (settleKey; no key → stays in
 *  flight, never fails the row: a re-saved key resumes it). `opts.source` = who is settling
 *  (params.settledBy on the terminal write). Throws only when the database write fails (the webhook answers 5xx so Atlas
 *  retries; reconcile counts it as skipped). */
export async function settleWanGeneration(
  admin: SupabaseClient,
  row: WanSettleRow,
  pred: AtlasPrediction | undefined,
  opts: { source: WanSettleSource },
): Promise<WanSettleResult> {
  const { source } = opts;
  if (row.status === "completed" || row.status === "failed") return row.status;
  const age = Date.now() - Date.parse(row.created_at);
  const ref = row.provider_job_id ?? "";
  if (!ref.startsWith(WAN_JOB_PREFIX)) {
    // inserted, but the function died before Atlas gave a prediction id (serve.py's words)
    if (age > ATLAS_ORPHAN_MS) return fail(admin, row, source, "The server stopped before the job reached Atlas. Press Generate again.");
    return "inflight";
  }
  const id = ref.slice(WAN_JOB_PREFIX.length);

  if (!pred) {
    let key: string | null;
    try {
      key = await settleKey(admin, row);
    } catch (e) {
      console.error(`wan settle ${row.id}: the Atlas key could not be read:`, e instanceof Error ? e.message : e);
      return "inflight";
    }
    if (!key) {
      console.error(`wan settle ${row.id}: the user has no Atlas key saved; prediction ${id} waits`);
      return "inflight";
    }
    pred = await getPrediction(key, id);
  }

  switch (pred.state) {
    case "done": {
      let mirrored: string;
      try {
        mirrored = (await streamUrlToR2(pred.url, atlasMirrorKey(row), "video/mp4")).url;
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        console.error(`wan settle ${row.id}: R2 mirror failed (will retry): ${why}`);
        if (age > GIVE_UP_MS) {
          return fail(admin, row, source, `The video finished at Atlas but could not be saved (${why}); prediction ${id}`);
        }
        return "inflight";
      }
      const at = new Date().toISOString();
      const { error } = await admin
        .from("generations")
        .update({ status: "completed", image_urls: [mirrored], completed_at: at, error: null, params: stamped(row, source, at) })
        .eq("id", row.id)
        .in("status", ["pending", "processing"]);
      if (error) throw new Error(`wan settle update: ${error.message}`);
      return "completed";
    }
    case "failed":
      return fail(admin, row, source, pred.error);
    case "error":
      // Atlas could not answer (network, 5xx, an id it does not know): the next tick asks again
      if (age > GIVE_UP_MS) return fail(admin, row, source, `Atlas could not report on prediction ${id}: ${pred.error}`);
      return "inflight";
    case "processing":
      if (age > ATLAS_TIMEOUT_MS) return fail(admin, row, source, `Atlas took more than 45 minutes; prediction ${id}`);
      return "inflight";
  }
}
