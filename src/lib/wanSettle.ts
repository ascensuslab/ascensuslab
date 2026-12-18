// THE settle path for a generations row that runs on Atlas (provider_job_id "atlas:<prediction id>"): Wan, upscale,
// carousel slides and generic model runs. Shared by reconcile (/api/reconcile and the cron) and the Atlas webhook.
// RunPod's machinery never sees these rows.
//   done    → mirror the output to OUR R2 FIRST, then flip the row: a completed row never points at Atlas's expiring
//             URL; a failed mirror stays in flight and the next tick tries again;
//   failed  → the row fails with Atlas's reason;
//   still processing past the limit (45 min; model runs 90) → fails.
// Every write is conditional on status pending/processing, so the webhook, a reconcile and the cron racing each other is
// a clean no-op. Only the one write that wins the transition stamps params.settledBy / settledAt, so a later retry never
// overwrites it. params is written once at the insert and never updated while the row is in flight, so merging onto
// the row's params loses nothing (except carousel retries — see below). Credits are never touched: BYOK (creditCost 0).
// Signed output URLs and keys are never logged.
// Per kind:
//   - upscale: mirror <r2_prefix>/upscaled_<res>_<fps>fps.mp4 (Atlas's file byte for byte), in the upscale row's own
//     folder; a row still uploading (no prediction yet) is still seen by the orphan rule.
//   - carousel slide: mirror <r2_prefix>/<style>_<n>.jpg; a content-filter decline on a slide not retried yet is sent
//     ONCE more (carousel/retry.ts) and the row stays in flight; a resent slide's clocks start at
//     params.resubmittedAt. A retry rewrites params while the row is in flight, so a slide's terminal writes are ALSO
//     conditional on the provider_job_id this settle read (ownWrite).
//   - video: its still (<key>.poster.jpg, posterServer.ensurePoster) is made AFTER the mirror and BEFORE the flip, so
//     the card's first paint finds it; a null never holds the flip. VL1: a heavy one's light playback copy
//     (<key>.play.mp4, playCopyServer) is made AFTER the answer — the original plays until it is there.
//   - model run (readWholeRun): the model's own result path; EVERY output mirrored to <r2_prefix>/output_<i>.<ext>, then
//     ONE terminal write (image_urls + params.run.outputs); any output that cannot be saved holds the row (past 2 h it
//     fails); the words never name the provider (runWords). SP1 (2026-12-17): N > 1 outputs → right after that write,
//     a row per picture (splitSettled, lib/models/splitRun.ts); the lead keeps output_0 and run.outputs = all N.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getPrediction, type AtlasPrediction } from "@/lib/atlas";
import { getActiveAtlasKey, getAtlasKeyById } from "@/lib/atlasKeyStore";
import { isDeclinedReason, readCarouselParams, slideName } from "@/lib/carousel/types";
import { readUpscaleParams } from "@/lib/jobs";
import { readWholeRun, type RunParams } from "@/lib/models/types";
import { mirrorVideoToR2, warmSettledThumbs } from "@/lib/faststart";
import { ensurePoster } from "@/lib/posterServer";
import { makePlayCopiesLater } from "@/lib/playCopyServer";
import { mirrorUrlToR2, streamUrlToR2 } from "@/lib/r2";
import { readWorkflowParams } from "@/lib/workflows/types";
import { splitRowsOf, type SplitRow } from "@/lib/models/splitRun";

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
/** `mirrorBudgetMs`: how long a video's copy to our storage may take in this call — what the caller's function leaves
 *  (the webhook ≈ 105 s; absent → mirrorVideoToR2's smallest default). Past it the copy stops and the row stays in flight. */
export type WanSettleOpts = { source: WanSettleSource; mirrorBudgetMs?: number };

/** VL1: what a playback copy may use when the caller gave no budget (the reconcile's 60 s function) */
const PLAY_COPY_DEFAULT_MS = 45_000;

/** the limit on a prediction (upscale rows too — the 60 s source cap keeps them well inside) */
export const ATLAS_TIMEOUT_MS = 45 * 60 * 1000;
/** A model run's limit: Kling 4K and Veo queue longer than Wan — the bespoke models keep ATLAS_TIMEOUT_MS. */
export const MODEL_RUN_TIMEOUT_MS = 90 * 60 * 1000;
/** /api/video and /api/upscale live ≤ 300 s: no prediction id by now means never */
export const ATLAS_ORPHAN_MS = 15 * 60 * 1000;
const GIVE_UP_MS = 2 * 60 * 60 * 1000; // Atlas cannot answer / the video cannot be saved for this long

/** A generations row for the Atlas path: a prediction id ("atlas:…" — Wan, upscale, a slide, a model run), or a
 *  row whose submit never got one (params.wan / params.upscale / params.carousel / params.run) — reconcile hands
 *  them all to settleWanGeneration. */
export function isWanRow(row: { provider_job_id?: string | null; params?: unknown }): boolean {
  if ((row.provider_job_id ?? "").startsWith(WAN_JOB_PREFIX)) return true;
  const p = row.params;
  if (!!p && typeof p === "object" && (p as { wan?: unknown }).wan === true) return true;
  return readUpscaleParams(p) !== null || readCarouselParams(p) !== null || readWholeRun(p) !== null;
}

/** A model run row's error words: the transport's own names for the provider rewritten (the rows' own data never names
 *  it). The provider's reason passes through otherwise. Pure. */
export function runWords(text: string): string {
  return text
    .replace(/\bAtlas Cloud\b/g, "the provider")
    .replace(/\bat Atlas\b/g, "at the provider")
    .replace(/\bAtlas\b/g, "the provider")
    .replace(/\batlas\b/g, "provider");
}

/** When a row's Atlas clock started (ms): created_at, or — a carousel slide sent again
 *  (retry.ts) — params.resubmittedAt when that is later. The orphan rule and the 45-min limit
 *  count from here. */
export function atlasClockStart(row: { created_at: string; params?: unknown }): number {
  const created = Date.parse(row.created_at);
  const p = row.params;
  const re = p && typeof p === "object" ? (p as { resubmittedAt?: unknown }).resubmittedAt : undefined;
  const at = typeof re === "string" ? Date.parse(re) : NaN;
  return Number.isFinite(at) && !(at <= created) ? at : created;
}

/** Where a finished Atlas row's output goes on OUR R2: <r2_prefix>/output_0.mp4 (Wan); an upscale row
 *  <r2_prefix>/upscaled_<res>_<fps>fps.mp4 (resolution / fps from params.upscale, taken only when they look right:
 *  720p|1080p, 15–120 — a key is never built from anything else); a carousel slide <r2_prefix>/<style>_<n>.jpg (style
 *  and n as readCarouselParams checked them). */
export function atlasMirrorKey(row: Pick<WanSettleRow, "id" | "user_id" | "r2_prefix" | "params">): string {
  const prefix = row.r2_prefix || `generations/${row.user_id}/${row.id}`;
  const slide = readCarouselParams(row.params);
  if (slide) return `${prefix}/${slideName(slide)}.jpg`;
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

/** A terminal write's conditions: the row still in flight — and, on a carousel slide (whose params
 *  and prediction a retry may have replaced since this settle read it), still on the prediction this
 *  settle read (none: still none). */
type Where = { eq(c: string, v: string): Where; in(c: string, v: string[]): Where; is(c: string, v: null): Where };
function ownWrite<Q extends Where>(q: Q, row: WanSettleRow): Q {
  let w = q.eq("id", row.id).in("status", ["pending", "processing"]);
  if (readCarouselParams(row.params)) w = row.provider_job_id ? w.eq("provider_job_id", row.provider_job_id) : w.is("provider_job_id", null);
  return w as Q;
}

async function fail(admin: SupabaseClient, row: WanSettleRow, source: WanSettleSource, reason: string): Promise<"failed"> {
  const at = new Date().toISOString();
  const { error } = await ownWrite(
    admin
      .from("generations")
      .update({ status: "failed", error: reason.slice(0, 600), completed_at: at, params: stamped(row, source, at) }),
    row,
  );
  if (error) throw new Error(`wan settle update: ${error.message}`);
  return "failed";
}

/** The key to poll a row's prediction on: the key it was SUBMITTED on (params.atlasKey.id) while that key still exists
 *  — another key cannot see the prediction; else the user's active key. */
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

/** Settle one Wan row. `pred` = what the webhook already carries; without it the prediction is polled (settleKey; no key
 *  → stays in flight, never fails the row: a re-saved key resumes it). `opts.source` → params.settledBy. Throws only
 *  when the database write fails (the webhook answers 5xx so Atlas retries; reconcile counts it as skipped). */
async function settleWanRow(
  admin: SupabaseClient,
  row: WanSettleRow,
  pred: AtlasPrediction | undefined,
  opts: WanSettleOpts,
): Promise<WanSettleResult> {
  const { source } = opts;
  if (row.status === "completed" || row.status === "failed") return row.status;
  const age = Date.now() - atlasClockStart(row);
  const slide = readCarouselParams(row.params);
  const run = readWholeRun(row.params); // a model run: its own result path, outputs, limit, words
  const ref = row.provider_job_id ?? "";
  if (!ref.startsWith(WAN_JOB_PREFIX)) {
    // inserted, but the function died before Atlas gave a prediction id
    if (age > ATLAS_ORPHAN_MS) {
      return fail(admin, row, source, run
        ? "The server stopped before the run was sent. Run it again."
        : "The server stopped before the job reached Atlas. Press Generate again.");
    }
    return "inflight";
  }
  const id = ref.slice(WAN_JOB_PREFIX.length);

  let key: string | null = null;
  if (!pred) {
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
    pred = await getPrediction(key, id, run?.resultPath ?? "prediction");
  }

  if (run) return settleRun(admin, row, run, pred, { source, age, id, mirrorBudgetMs: opts.mirrorBudgetMs });

  switch (pred.state) {
    case "done": {
      const t0 = Date.now();
      const mirrorKey = atlasMirrorKey(row);
      let mirrored: string;
      try {
        // a slide is stored as image/jpeg (Atlas's download URL can answer application/octet-stream on real JPEGs); a video
        // goes through mirrorVideoToR2 (faststart when it can, the provider's bytes streamed when it cannot — NE-5)
        if (!slide && mirrorKey.endsWith(".mp4")) {
          mirrored = (await mirrorVideoToR2(pred.url, { key: mirrorKey, contentType: "video/mp4" }, { budgetMs: opts.mirrorBudgetMs })).url;
        } else {
          mirrored = (await streamUrlToR2(pred.url, mirrorKey, slide ? "image/jpeg" : "video/mp4")).url;
        }
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        console.error(`wan settle ${row.id}: R2 mirror failed (will retry): ${why}`);
        if (age > GIVE_UP_MS) {
          return fail(admin, row, source, `The ${slide ? "slide" : "video"} finished at Atlas but could not be saved (${why}); prediction ${id}`);
        }
        return "inflight";
      }
      // the video's still before the flip (see the header); a null never holds it
      if (/\.(mp4|webm)$/i.test(mirrorKey)) await ensurePoster(mirrored);
      const at = new Date().toISOString();
      const { error } = await ownWrite(
        admin
          .from("generations")
          .update({ status: "completed", image_urls: [mirrored], completed_at: at, error: null, params: stamped(row, source, at) }),
        row,
      );
      if (error) throw new Error(`wan settle update: ${error.message}`);
      warmSettledThumbs([mirrored]);
      // VL1: a heavy video's light playback copy, after the answer (never holds the flip)
      if (/\.(mp4|webm)$/i.test(mirrorKey)) makePlayCopiesLater([mirrored], t0 + (opts.mirrorBudgetMs ?? PLAY_COPY_DEFAULT_MS));
      return "completed";
    }
    case "failed": {
      // a carousel slide the content filter blocked: sent once more, the row stays in flight
      if (slide && slide.retried < 1 && isDeclinedReason(pred.error)) {
        if (!key) key = await settleKey(admin, row).catch(() => null);
        if (key) {
          const { retryCarouselSlide } = await import("@/lib/carousel/retry");
          const r = await retryCarouselSlide(admin, row.user_id, row, { source: "auto", key, reason: pred.error });
          if (r.ok || r.outcome === "inflight") return "inflight";
          if (r.outcome === "failed" || r.outcome === "completed") return r.outcome;
          // "unchanged": nothing was written — fail it as any other row
        }
      }
      return fail(admin, row, source, pred.error);
    }
    case "error":
      // Atlas could not answer (network, 5xx, an id it does not know): the next tick asks again
      if (age > GIVE_UP_MS) return fail(admin, row, source, `Atlas could not report on prediction ${id}: ${pred.error}`);
      return "inflight";
    case "processing":
      if (age > ATLAS_TIMEOUT_MS) return fail(admin, row, source, `Atlas took more than 45 minutes; prediction ${id}`);
      return "inflight";
  }
}

/** settleWanRow + the workflow hook (docs/WORKFLOWS.md): a workflow step's row settled HERE → its step, its run. */
export async function settleWanGeneration(admin: SupabaseClient, row: WanSettleRow, pred: AtlasPrediction | undefined, opts: WanSettleOpts): Promise<WanSettleResult> {
  const out = await settleWanRow(admin, row, pred, opts);
  if (out === "inflight" || row.status === out || !readWorkflowParams(row.params)) return out;
  await import("@/lib/workflows/settleHook").then((h) => h.afterSettle(admin, row, out, { kind: "wan", source: opts.source })).catch((e) => console.error(`wan settle ${row.id}: workflow hook:`, e));
  return out;
}

/** SP1: a model run that made N > 1 outputs, just flipped completed with all N — read again whole: still completed with
 *  exactly these N files (this settle's flip, or a racing one's — not failed, not split yet), picture k ≥ 1 becomes a row
 *  of its own (its id fixed by the lead's: a second settle writes nothing new), then the lead keeps the first. Never
 *  throws: a sibling that cannot be written leaves the lead holding every output (as before SP1), so no picture is lost. */
async function splitSettled(admin: SupabaseClient, id: string, outputs: { url: string; contentType: string; bytes: number; nsfw: boolean }[], at: string): Promise<void> {
  try {
    const { data: whole, error: readErr } = await admin.from("generations").select("*").eq("id", id).maybeSingle();
    if (readErr || !whole) throw new Error(readErr?.message ?? "the row is gone");
    const w = whole as SplitRow & { status?: unknown; image_urls?: unknown };
    const files = Array.isArray(w.image_urls) ? w.image_urls : [];
    if (w.status !== "completed" || files.length !== outputs.length || !outputs.every((o, i) => files[i] === o.url)) return;
    const params = w.params && typeof w.params === "object" && !Array.isArray(w.params) ? (w.params as Record<string, unknown>) : {};
    const plan = splitRowsOf(w, params, outputs, at);
    if (!plan) return;
    const { error: insErr } = await admin.from("generations").upsert(plan.siblings, { onConflict: "id", ignoreDuplicates: true });
    if (insErr) throw new Error(`siblings: ${insErr.message}`);
    const { error: upErr } = await admin.from("generations").update(plan.lead).eq("id", id).eq("status", "completed");
    if (upErr) throw new Error(`lead: ${upErr.message}`);
  } catch (e) {
    console.error(`model run settle ${id}: split into one row per picture failed (the row keeps every output):`, e instanceof Error ? e.message : String(e));
  }
}

/** A model run row's outcome (settleWanGeneration's branch for params.run — see the header). The same rules as the
 *  switch above, with every output mirrored, the 90-min limit and words that never name the provider. */
async function settleRun(
  admin: SupabaseClient,
  row: WanSettleRow,
  run: RunParams,
  pred: AtlasPrediction,
  ctx: { source: WanSettleSource; age: number; id: string; mirrorBudgetMs?: number },
): Promise<WanSettleResult> {
  const { source, age, id } = ctx;
  switch (pred.state) {
    case "done": {
      const t0 = Date.now();
      const urls = pred.urls ?? [pred.url];
      const flags = pred.nsfwEach ?? [pred.nsfw];
      const prefix = row.r2_prefix || `generations/${row.user_id}/${row.id}`;
      // every output, side by side; ONE that cannot be saved holds the row (the next tick saves them all again,
      // to the same keys; a video may be stored remuxed for faststart, the same file each time)
      const mirrors = await Promise.allSettled(
        urls.map(async (url, i) => {
          const base = `${prefix}/output_${i}`;
          if (run.kind === "video") return mirrorVideoToR2(url, { keyBase: base, kind: run.kind }, { budgetMs: ctx.mirrorBudgetMs });
          return mirrorUrlToR2(url, base, run.kind);
        }),
      );
      const lost = mirrors.find((m): m is PromiseRejectedResult => m.status === "rejected");
      if (lost) {
        const why = lost.reason instanceof Error ? lost.reason.message : String(lost.reason);
        console.error(`model run settle ${row.id}: R2 mirror failed (will retry): ${why}`);
        if (age > GIVE_UP_MS) return fail(admin, row, source, runWords(`The run finished but its output could not be saved (${why}); prediction ${id}`));
        return "inflight";
      }
      const outputs = mirrors.map((m, i) => {
        const o = (m as PromiseFulfilledResult<Awaited<ReturnType<typeof mirrorUrlToR2>>>).value;
        return { url: o.url, contentType: o.contentType, bytes: o.bytes, nsfw: flags[i] === true };
      });
      // each video's still before the flip (the poster rule above); a null never holds it
      for (const o of outputs) if (/\.(mp4|webm)$/i.test(o.url)) await ensurePoster(o.url);
      const at = new Date().toISOString();
      const params = stamped(row, source, at);
      // readWholeRun vouched for params.run being an object: merged, so a key it does not read survives
      const runRaw = params.run as Record<string, unknown>;
      const done = { ...params, run: { ...runRaw, outputs } };
      const { error } = await ownWrite(
        admin.from("generations").update({
          status: "completed",
          image_urls: outputs.map((o) => o.url),
          completed_at: at,
          error: null,
          params: done,
        }),
        row,
      );
      if (error) throw new Error(`wan settle update: ${error.message}`);
      // SP1: N outputs → a row per picture (lib/models/splitRun.ts)
      if (outputs.length > 1) await splitSettled(admin, row.id, outputs, at);
      warmSettledThumbs(outputs.map((o) => o.url));
      // VL1: each heavy video's light playback copy, after the answer (never holds the flip)
      if (run.kind === "video") makePlayCopiesLater(outputs.map((o) => o.url), t0 + (ctx.mirrorBudgetMs ?? PLAY_COPY_DEFAULT_MS));
      return "completed";
    }
    case "failed":
      return fail(admin, row, source, runWords(pred.error));
    case "error":
      if (age > GIVE_UP_MS) return fail(admin, row, source, runWords(`The provider could not report on prediction ${id}: ${pred.error}`));
      return "inflight";
    case "processing":
      if (age > MODEL_RUN_TIMEOUT_MS) return fail(admin, row, source, `The model took more than ${MODEL_RUN_TIMEOUT_MS / 60_000} minutes; prediction ${id}`);
      return "inflight";
  }
}
