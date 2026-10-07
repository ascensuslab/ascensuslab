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
// Carousel slides (2026-10-04, docs/CAROUSELS.md — Nano Banana 2 edit, mode "carousel", params.carousel,
// one row per slide) settle HERE too, the same way, with four differences: isWanRow also takes a slide
// still waiting for its reading (no prediction yet — the orphan rule needs to see it); the mirror is
// <r2_prefix>/<style>_<n>.jpg with the fetched content type (Atlas's file as it is — not "video/mp4");
// Atlas's "failed" with the content filter's wording (isDeclinedReason) on a slide not retried yet is
// sent ONCE more (src/lib/carousel/retry.ts — its claim is conditional on the row still being on
// THIS prediction, so the webhook, reconcile and the cron racing send it once) and the row stays in
// flight; and the clock (atlasClockStart): a slide sent again counts its 15-min orphan rule and its
// 45-min limit from params.resubmittedAt, not from the carousel's creation. A retry rewrites params
// while the row is in flight (its claim takes the row off the old prediction), so on a slide row the
// terminal writes below are ALSO conditional on the provider_job_id this settle read (ownWrite): a
// settle still holding the old prediction (and the old params) can no longer match the row.
// The poster (2026-10-06, docs/INSTANT.md — "everything instant"): a mirrored VIDEO (.mp4 / .webm — never
// a slide) gets its still, <key>.poster.jpg (posterServer.ensurePoster: ffmpeg reads the mirror by URL),
// AFTER the mirror and BEFORE the flip, so the card's first paint finds it. It never throws and a null
// (logged) never holds the flip — the grid's on-demand route makes a missing one later.
// Model runs (2026-10-06, docs/MODELS.md — any model, for the agent: mode "model", params.run, one row per run,
// started by src/lib/models/run.ts) settle HERE too, through the same machinery (the "atlas:" prefix, the key rule,
// the conditional writes, the stamps, the orphan rule, the 2-h give-up) with these differences, all keyed on
// readRunParams(params) — a Wan / upscale / carousel row never takes them:
//   - isWanRow takes a run row still uploading its inputs (no prediction yet — the orphan rule needs to see it);
//   - the poll reads the model's own result path (params.run.resultPath: /model/result/{id} for some models);
//   - done mirrors EVERY output, in the provider's order, to <r2_prefix>/output_<i>.<ext> (r2.mirrorUrlToR2: the
//     extension from the file's content type, else its URL, else the kind's default), a still for each mp4 / webm,
//     then ONE terminal write: image_urls = every mirror in order, params.run.outputs [{ url, contentType, bytes,
//     nsfw }]. Any output that cannot be saved keeps the whole row in flight (the next tick mirrors them all again
//     to the same keys); past 2 h it fails with words;
//   - the limit is MODEL_RUN_TIMEOUT_MS (90 min — Kling 4K and Veo queue longer than Wan) instead of 45;
//   - the words a run row's error gets never name the provider (docs/MODELS.md: "the provider is never named in
//     the product … the rows' own data") — runWords().

import type { SupabaseClient } from "@supabase/supabase-js";
import { getPrediction, type AtlasPrediction } from "@/lib/atlas";
import { getActiveAtlasKey, getAtlasKeyById } from "@/lib/atlasKeyStore";
import { isDeclinedReason, readCarouselParams, slideName } from "@/lib/carousel/types";
import { readUpscaleParams } from "@/lib/jobs";
import { readRunParams, type RunParams } from "@/lib/models/types";
import { ensurePoster } from "@/lib/posterServer";
import { mirrorUrlToR2, streamUrlToR2 } from "@/lib/r2";
import { readWorkflowParams } from "@/lib/workflows/types";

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
/** A model run's limit (docs/MODELS.md, 2026-10-06): Kling 4K and Veo queue longer than Wan — the three bespoke
 *  models keep ATLAS_TIMEOUT_MS. Daniel can change the number. */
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
  return readUpscaleParams(p) !== null || readCarouselParams(p) !== null || readRunParams(p) !== null;
}

/** A model run row's error words: the transport's own names for the provider rewritten (docs/MODELS.md — the
 *  rows' own data never names it). The provider's reason itself passes through otherwise as it came. Pure. */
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

/** Where a finished Atlas row's video goes on OUR R2: <r2_prefix>/output_0.mp4 (Wan), or for an
 *  upscale row <r2_prefix>/upscaled_<res>_<fps>fps.mp4 ("upscaled_720p_60fps.mp4", the recipe's
 *  name). The resolution / fps come from params.upscale (written by upscaleStart) and are only
 *  taken when they look right (720p|1080p, 15–120) — a key is never built from anything else.
 *  A carousel slide: <r2_prefix>/<style>_<n>.jpg ("moment_1.jpg", the script's file name) — style
 *  and n as readCarouselParams checked them (a known style, a positive integer). */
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
async function settleWanRow(
  admin: SupabaseClient,
  row: WanSettleRow,
  pred: AtlasPrediction | undefined,
  opts: { source: WanSettleSource },
): Promise<WanSettleResult> {
  const { source } = opts;
  if (row.status === "completed" || row.status === "failed") return row.status;
  const age = Date.now() - atlasClockStart(row);
  const slide = readCarouselParams(row.params);
  const run = readRunParams(row.params); // a model run (docs/MODELS.md): its own result path, outputs, limit, words
  const ref = row.provider_job_id ?? "";
  if (!ref.startsWith(WAN_JOB_PREFIX)) {
    // inserted, but the function died before Atlas gave a prediction id (serve.py's words)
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

  if (run) return settleRun(admin, row, run, pred, { source, age, id });

  switch (pred.state) {
    case "done": {
      const mirrorKey = atlasMirrorKey(row);
      let mirrored: string;
      try {
        // a slide is stored as image/jpeg (Daniel's first run, 2026-10-05: Atlas's download URL answered
        // application/octet-stream on 7 of 8 real JPEGs — the bytes are FFD8, the key is .jpg); a video is mp4
        mirrored = (await streamUrlToR2(pred.url, mirrorKey, slide ? "image/jpeg" : "video/mp4")).url;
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

/** settleWanRow + the workflow hook (docs/WORKFLOWS.md EC, 2026-10-07): a workflow step's row settled HERE → its step, its run. */
export async function settleWanGeneration(admin: SupabaseClient, row: WanSettleRow, pred: AtlasPrediction | undefined, opts: { source: WanSettleSource; hookBudgetMs?: number }): Promise<WanSettleResult> {
  const startedAt = Date.now();
  const out = await settleWanRow(admin, row, pred, opts);
  if (out === "inflight" || row.status === out || !readWorkflowParams(row.params)) return out;
  await import("@/lib/workflows/settleHook").then((h) => h.afterSettle(admin, row, out, { kind: "wan", source: opts.source, startedAt, budgetMs: opts.hookBudgetMs })).catch((e) => console.error(`wan settle ${row.id}: workflow hook:`, e));
  return out;
}

/** A model run row's outcome (settleWanGeneration's branch for params.run — see the header). The same rules as the
 *  switch above, with every output mirrored, the 90-min limit and words that never name the provider. */
async function settleRun(
  admin: SupabaseClient,
  row: WanSettleRow,
  run: RunParams,
  pred: AtlasPrediction,
  ctx: { source: WanSettleSource; age: number; id: string },
): Promise<WanSettleResult> {
  const { source, age, id } = ctx;
  switch (pred.state) {
    case "done": {
      const urls = pred.urls ?? [pred.url];
      const flags = pred.nsfwEach ?? [pred.nsfw];
      const prefix = row.r2_prefix || `generations/${row.user_id}/${row.id}`;
      // every output, side by side; ONE that cannot be saved holds the row (the next tick saves them all again,
      // to the same keys — a mirror is the provider's file byte for byte, so a second copy is the same object)
      const mirrors = await Promise.allSettled(urls.map((url, i) => mirrorUrlToR2(url, `${prefix}/output_${i}`, run.kind)));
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
      // readRunParams vouched for params.run being an object: merged, so a key it does not read survives
      const runRaw = params.run as Record<string, unknown>;
      const { error } = await ownWrite(
        admin.from("generations").update({
          status: "completed",
          image_urls: outputs.map((o) => o.url),
          completed_at: at,
          error: null,
          params: { ...params, run: { ...runRaw, outputs } },
        }),
        row,
      );
      if (error) throw new Error(`wan settle update: ${error.message}`);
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
