// Upscale — starting ONE paid upscale of a video with BytePlus's upscaler on Atlas Cloud (byteplus/video/upscaler), on
// the user's own Atlas key (BYOK: creditCost 0). SERVER ONLY; the core of POST /api/upscale (docs/UPSCALE.md). Fixed:
// standard engine · high bitrate · scene common · 60 fps (atlas.ts UPSCALE_FIXED); the one choice is the resolution.
//
// Refusals before anything is written (the body already read — readUpscaleBody):
//   1. the source (resolveUpscaleSource): `sourceId` = one of the user's own generations rows — not archived (404),
//      completed (400), its output a video on our storage — or `url` = a file in one of the account's own folders
//      (ownStoragePathError; "own" includes its owner-id set, storageOwners.ts);
//   2. an identical upscale already in flight (same source URL + resolution, still live by the settle's clock) → 409;
//   3. the user's ACTIVE Atlas key → 428 "no_atlas_key";
//   4. the video, downloaded to a temp file (≤ 200 MB) and measured by ffmpeg (an MP4 / MOV / WebM with a picture,
//      ≤ 60 s) → 400. Its length is the cost basis: Atlas bills per OUTPUT second and the output is as long as the source.
// Then, in this order (nothing is lost if the page closes):
//   5. the row: pending, mode "upscale", params.upscale + atlasUsd / atlasKey / creditCost 0 — under the caller's `id`
//      when it is a UUID (taken → 409). character_id = the source row's; R2 folder = the character's videos/{id}, else
//      generations/{user}/{id} — the upscale's OWN folder (the source is never touched);
//   6. the claim, settled: of the identical upscales now in flight the OLDEST goes on (upscaleWinner); a later one
//      deletes its own row and answers 409 (two clicks racing both pass step 2; exactly one reaches Atlas);
//   7. the submit (submitUpscale; the video as its own storage URL, or uploaded first with UPSCALE_VIA_ATLAS_UPLOAD);
//   8. the stamp: provider_job_id "atlas:<prediction>" + processing.
// A failure after 5. marks the row failed (502); when only the stamp failed, the prediction is running (and billed):
// the row is left alone and the answer is a 500 naming the prediction. Settling is wanSettle.ts. `bulk` links the row
// to a batch (batch_id + params.bulk). Keys and Atlas's output URLs are never logged.

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UPSCALE_FIXED, UPSCALE_MODEL, submitUpscale, uploadMedia } from "@/lib/atlas";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { atlasWebhookUrl } from "@/lib/atlasWebhook";
import { CHARACTERS_MIGRATION, characterPrefix, isMissingRelation } from "@/lib/charactersServer";
import { ROW_COLUMNS, UPSCALE_MODE, readUpscaleParams, rowToJob, type GenRow, type Job, type UpscaleParams } from "@/lib/jobs";
import { R2_PUBLIC } from "@/lib/r2";
import { VIDEO_URL_RE, isOwnStorageUrl } from "@/lib/media";
import { isOwnStorageFile } from "@/lib/storagePath";
import { UPSCALE_USD_PER_SECOND, estUpscaleUsd, isUpscaleResolution, type UpscaleResolution } from "@/lib/pricing";
import { MAX_CLIP_BYTES, WanMediaError, downloadOwnMedia, dropTempDir, makeTempDir, probeClip } from "@/lib/wan/media";
import { ATLAS_ORPHAN_MS, ATLAS_TIMEOUT_MS, WAN_JOB_PREFIX } from "@/lib/wanSettle";

// ── UPSCALE_VIA_ATLAS_UPLOAD — false = the video goes to Atlas as its own storage URL (BytePlus fetches it itself; it
// must be publicly accessible). If BytePlus cannot fetch our storage (the row fails at Atlas with a fetch / source
// error), flip this to true — the temp copy is uploaded to Atlas first (uploadMedia) and that URL is sent instead.
const UPSCALE_VIA_ATLAS_UPLOAD: boolean = false;

/** The longest source taken (s): 60 s ≈ $0.18, ≈ 140 MB at 1080p60 (measured ≈ 17–19 Mbps), and well
 *  inside the settle's 45-minute limit (a 10 s clip took a few minutes). */
export const UPSCALE_MAX_SECONDS = 60;
/** The biggest source taken: the Wan clip cap (the download is measured whole before anything is written). */
export const UPSCALE_MAX_BYTES = MAX_CLIP_BYTES;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHORT_SIDE: Record<UpscaleResolution, number> = { "720p": 720, "1080p": 1080 };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const UPSCALE_WORDS = {
  body: "Send the video to upscale as { sourceId or url, resolution }.",
  resolution: "Resolution must be 720p or 1080p.",
  oneSource: "Send exactly one source: sourceId (a finished video) or url (an uploaded clip).",
  sourceId: "sourceId must be a generation id.",
  notFound: "That video was not found.",
  notDone: "That video hasn't finished yet — upscale it once it's done.",
  failedSource: "That generation failed; there is no video to upscale.",
  notVideo: "That result isn't a video — only videos can be upscaled.",
  notOwn: "The video must be one of your own files.",
  noPicture: "That file has no picture track — only videos can be upscaled.",
  noKey: "no_atlas_key",
} as const;
const tooLong = (s: number) =>
  `The video is ${s.toFixed(1)} s. Upscale takes at most ${UPSCALE_MAX_SECONDS} s — trim it first.`;
const inFlightWords = (res: string) => `This video is already being upscaled to ${res}. Wait for that one to finish.`;

// ── the body (pure) ──
export type UpscaleBody = {
  /** the optimistic card's UUID; anything else → a fresh one */
  id?: string;
  resolution: UpscaleResolution;
  sourceId?: string;
  url?: string;
};

/** An upscale's body (the MCP's / the workflows') → what to run, or its refusal in words (a 400). */
export function readUpscaleBody(body: unknown): { ok: true; body: UpscaleBody } | { ok: false; error: string } {
  if (!isObj(body)) return { ok: false, error: UPSCALE_WORDS.body };
  if (!isUpscaleResolution(body.resolution)) return { ok: false, error: UPSCALE_WORDS.resolution };
  const has = (v: unknown) => v !== undefined && v !== null && v !== "";
  if (has(body.sourceId) === has(body.url)) return { ok: false, error: UPSCALE_WORDS.oneSource };
  const out: UpscaleBody = { resolution: body.resolution };
  if (typeof body.id === "string" && UUID_RE.test(body.id)) out.id = body.id.toLowerCase();
  if (has(body.sourceId)) {
    if (typeof body.sourceId !== "string" || !UUID_RE.test(body.sourceId)) return { ok: false, error: UPSCALE_WORDS.sourceId };
    out.sourceId = body.sourceId.toLowerCase();
  } else {
    if (typeof body.url !== "string") return { ok: false, error: UPSCALE_WORDS.notOwn };
    out.url = body.url.trim();
  }
  return { ok: true, body: out };
}

/** null when `url` is a file in one of THIS account's folders on our storage (<root>/<owner id>/…, root ∈ uploads |
 *  generations | characters | wardrobe), else the refusal. On top of isOwnStorageUrl: no query or fragment, no empty /
 *  dot segment, no percent-encoded slash — every RAW segment is checked before a parser could fold it ("%2e%2e" = "..").
 *  The agency feed's stored copies (trending/…) are shared, read-only inputs every signed-in user may run on. `owner` =
 *  one id, or the account's OWNER-ID SET (storageOwners.ts: a moved file keeps its former account's id in its key). An
 *  empty set refuses. */
export function ownStoragePathError(url: string, owner: string | readonly string[]): string | null {
  if (!isOwnStorageUrl(url) || !url.startsWith(R2_PUBLIC() + "/")) return UPSCALE_WORDS.notOwn;
  return isOwnStorageFile(url, owner) ? null : UPSCALE_WORDS.notOwn;
}

// ── the source ──
export type UpscaleSource = { sourceId: string | null; sourceUrl: string; characterId: string | null };
type Refusal = { ok: false; status: 400 | 404 | 409 | 428 | 500 | 502; error: string; generationId?: string };

/** The body's source → the video URL on our storage (+ the row it came from and its character). `ownerIds` = the
 *  account's owner-id set (the file checks; the row read stays the account's); absent = [userId]. */
export async function resolveUpscaleSource(
  admin: SupabaseClient,
  userId: string,
  body: UpscaleBody,
  ownerIds: readonly string[] = [userId],
): Promise<{ ok: true; source: UpscaleSource } | Refusal> {
  if (body.url !== undefined) {
    const bad = ownStoragePathError(body.url, ownerIds);
    if (bad) return { ok: false, status: 400, error: bad };
    return { ok: true, source: { sourceId: null, sourceUrl: body.url, characterId: null } };
  }
  const { data, error } = await admin
    .from("generations")
    .select("id, status, mode, image_urls, character_id, archived_at")
    .eq("id", body.sourceId!)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`generations read: ${error.message}`);
  const row = data as { id: string; status: string; image_urls: unknown; character_id: string | null; archived_at: string | null } | null;
  if (!row || row.archived_at) return { ok: false, status: 404, error: UPSCALE_WORDS.notFound };
  if (row.status === "failed") return { ok: false, status: 400, error: UPSCALE_WORDS.failedSource };
  if (row.status !== "completed") return { ok: false, status: 400, error: UPSCALE_WORDS.notDone };
  const url = Array.isArray(row.image_urls) ? row.image_urls.find((u): u is string => typeof u === "string" && !!u) : undefined;
  if (!url || !VIDEO_URL_RE.test(url)) return { ok: false, status: 400, error: UPSCALE_WORDS.notVideo };
  const bad = ownStoragePathError(url, ownerIds);
  if (bad) return { ok: false, status: 400, error: bad };
  return { ok: true, source: { sourceId: row.id, sourceUrl: url, characterId: row.character_id ?? null } };
}

// ── the claim: one upscale per source + resolution in flight ──
export type InFlightRow = { id: string; created_at: string; provider_job_id: string | null; params: unknown };

/** Of `rows` (the user's upscale rows pending / processing), the ones that are THIS upscale (same
 *  source URL, same resolution) and still live by the settle's clock — a row the settle is about to
 *  fail (no prediction after 15 min, or past 45 min) no longer holds the source. Oldest first
 *  (created_at, then id). Pure. */
export function liveIdentical(rows: readonly InFlightRow[], sourceUrl: string, resolution: string, now: number): InFlightRow[] {
  return rows
    .filter((r) => {
      const up = readUpscaleParams(r.params);
      if (!up || up.sourceUrl !== sourceUrl || up.resolution !== resolution) return false;
      const age = now - Date.parse(r.created_at);
      if (!(age <= ATLAS_TIMEOUT_MS)) return false;
      return (r.provider_job_id ?? "").startsWith(WAN_JOB_PREFIX) || age <= ATLAS_ORPHAN_MS;
    })
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The one that goes on: the oldest live identical row's id (null = none). Pure. */
export const upscaleWinner = (rows: readonly InFlightRow[], sourceUrl: string, resolution: string, now: number): string | null =>
  liveIdentical(rows, sourceUrl, resolution, now)[0]?.id ?? null;

/** The user's upscale rows in flight — archived ones included (a hidden row still runs and bills). */
async function readInFlight(admin: SupabaseClient, userId: string): Promise<InFlightRow[]> {
  const { data, error } = await admin
    .from("generations")
    .select("id, created_at, provider_job_id, params")
    .eq("user_id", userId)
    .eq("mode", UPSCALE_MODE)
    .in("status", ["pending", "processing"])
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error(`generations read (upscales in flight): ${error.message}`);
  return (data ?? []) as InFlightRow[];
}

// ── the start ──
export type StartUpscaleResult =
  | { ok: true; generationId: string; jobRef: string; usd: number; seconds: number; job: Job }
  | Refusal;

/** The upscale's nominal size for the gallery: the resolution is the SHORT side (a 480×854 source → 720×1278 at 720p,
 *  1080×1918 at 1080p), the long side from the source's shape. Absent when the source's size is unknown. */
export function upscaleSize(resolution: UpscaleResolution, w: number | null, h: number | null): { width?: number; height?: number } {
  if (!w || !h || w <= 0 || h <= 0) return {};
  const short = SHORT_SIDE[resolution];
  const even = (n: number) => Math.round(n / 2) * 2;
  return w >= h ? { width: even((short * w) / h), height: short } : { width: short, height: even((short * h) / w) };
}

/** Start one upscale (see the header). Every outcome, a refusal included, is a StartUpscaleResult. */
export async function startUpscaleJob(
  admin: SupabaseClient,
  userId: string,
  input: {
    body: UpscaleBody;
    deadlineMs?: number;
    /** the batch link → the row's batch_id + params.bulk { batchId, itemId, idx } */
    bulk?: { batchId: string; itemId: string; idx: number };
    /** extra keys merged into params first (the MCP server's `via` stamp); the core's own keys win */
    extraParams?: Record<string, unknown>;
    /** the account's owner-id set the source is checked against (storageOwners); absent = [userId] */
    ownerIds?: readonly string[];
  },
): Promise<StartUpscaleResult> {
  const deadline = input.deadlineMs ?? Date.now() + 280_000;
  const left = () => deadline - Date.now();
  const { body } = input;
  const resolution = body.resolution;
  let rowId: string | null = null;
  let tmp: string | null = null;
  try {
    if (!UUID_RE.test(userId)) throw new Error("unexpected non-UUID user id");

    // ── 1. the source ──
    const src = await resolveUpscaleSource(admin, userId, body, input.ownerIds ?? [userId]);
    if (!src.ok) return src;
    const { sourceId, sourceUrl, characterId } = src.source;

    // ── 2. the same upscale already running ──
    if (upscaleWinner(await readInFlight(admin, userId), sourceUrl, resolution, Date.now())) {
      return { ok: false, status: 409, error: inFlightWords(resolution) };
    }

    // ── 3. the key ──
    const active = await getActiveAtlasKey(admin, userId);
    if (!active) return { ok: false, status: 428, error: UPSCALE_WORDS.noKey };
    const { key, ...keyInfo } = active;

    // ── 4. the video, measured ──
    tmp = await makeTempDir();
    const path = join(tmp, "source");
    const file = await downloadOwnMedia(sourceUrl, path, UPSCALE_MAX_BYTES, "The video");
    const probe = await probeClip(path);
    if (probe.width === null || probe.height === null) return { ok: false, status: 400, error: UPSCALE_WORDS.noPicture };
    if (probe.seconds > UPSCALE_MAX_SECONDS + 0.05) return { ok: false, status: 400, error: tooLong(probe.seconds) };
    const seconds = Math.round(probe.seconds * 100) / 100;
    const usd = estUpscaleUsd(seconds, resolution);

    // ── 5. the row ──
    const id = body.id ?? randomUUID();
    const upscale: UpscaleParams = {
      engine: UPSCALE_FIXED.engine,
      toolVersion: UPSCALE_FIXED.toolVersion,
      resolution,
      fps: UPSCALE_FIXED.fps,
      bitrate: UPSCALE_FIXED.bitrate,
      scene: UPSCALE_FIXED.scene,
      sourceId,
      sourceUrl,
      sourceSeconds: seconds,
      usdPerSecond: UPSCALE_USD_PER_SECOND,
    };
    const params = {
      ...(input.extraParams ?? {}),
      upscale,
      atlasUsd: usd, // Atlas's price × the output's length; Atlas bills the user's key (Costs reads it like a Wan row's)
      atlasKey: { id: keyInfo.id, name: keyInfo.name, last4: keyInfo.last4 }, // attribution snapshot (never the key)
      creditCost: 0,
      ...upscaleSize(resolution, probe.width, probe.height),
      ...(characterId ? { characterId } : {}),
      ...(input.bulk ? { bulk: { batchId: input.bulk.batchId, itemId: input.bulk.itemId, idx: input.bulk.idx } } : {}),
    };
    const { data: inserted, error: insertErr } = await admin
      .from("generations")
      .insert({
        id,
        user_id: userId,
        status: "pending",
        endpoint: "atlas",
        model: UPSCALE_MODEL,
        mode: UPSCALE_MODE,
        sampler_backend: "atlas",
        prompt: "",
        params,
        r2_prefix: characterId ? `${characterPrefix(userId, characterId)}/videos/${id}` : `generations/${userId}/${id}`,
        atlas_key_id: keyInfo.id,
        ...(characterId ? { character_id: characterId } : {}),
        ...(input.bulk ? { batch_id: input.bulk.batchId } : {}),
      })
      .select(ROW_COLUMNS)
      .single();
    // the id is the primary key: taken = this same upscale was sent already (a replayed POST) — the
    // first one owns the row, so nothing is written here and nothing is marked failed
    if (insertErr?.code === "23505") return { ok: false, status: 409, error: "that upscale was already sent" };
    if (insertErr && characterId && isMissingRelation(insertErr.code)) return { ok: false, status: 500, error: CHARACTERS_MIGRATION };
    if (insertErr || !inserted) throw new Error(`generations insert: ${insertErr?.message ?? "no row came back"}`);
    rowId = id;

    // ── 6. the claim, settled: the oldest identical row goes on ──
    const winner = upscaleWinner(await readInFlight(admin, userId), sourceUrl, resolution, Date.now());
    if (winner !== null && winner !== id) {
      rowId = null;
      const { data: gone, error: delErr } = await admin
        .from("generations")
        .delete()
        .eq("id", id)
        .eq("status", "pending")
        .is("provider_job_id", null)
        .select("id");
      if (delErr || !gone?.length) {
        // could not take it back: fail it with the same words (never left pending)
        await failRow(admin, id, inFlightWords(resolution));
        return { ok: false, status: 409, error: inFlightWords(resolution), generationId: id };
      }
      return { ok: false, status: 409, error: inFlightWords(resolution) };
    }

    // ── 7. the submit ──
    let videoUrl = sourceUrl;
    if (UPSCALE_VIA_ATLAS_UPLOAD) {
      if (left() < 60_000) throw new Error("Ran out of time uploading the video; nothing was generated. Try again.");
      const ext = /\.([a-z0-9]{1,5})$/i.exec(new URL(sourceUrl).pathname)?.[0]?.toLowerCase() ?? ".mp4";
      const type = file.contentType || "video/mp4";
      const up = await uploadMedia(key, await readFile(path), `upscale-source${ext}`, type, { timeoutMs: Math.min(180_000, left() - 30_000) });
      if (!up.ok) throw new Error(`Uploading the video failed: ${up.error}`);
      videoUrl = up.url;
    }
    if (left() < 15_000) throw new Error("Ran out of time before submitting; nothing was generated. Try again.");
    const sub = await submitUpscale(key, { videoUrl, resolution, webhookUrl: atlasWebhookUrl(), timeoutMs: Math.min(60_000, left()) });
    if (!sub.ok) {
      throw new Error(
        sub.httpStatus === 401 || sub.httpStatus === 403
          ? `The key "${keyInfo.name}" was refused (HTTP ${sub.httpStatus}); nothing was generated. Check it under Settings › Keys.`
          : sub.error,
      );
    }

    // ── 8. the stamp ──
    const jobRef = WAN_JOB_PREFIX + sub.id;
    const stamp = () => admin.from("generations").update({ provider_job_id: jobRef, status: "processing" }).eq("id", id);
    let { error: stampErr } = await stamp();
    if (stampErr) ({ error: stampErr } = await stamp());
    if (stampErr) {
      // the prediction IS running (and billed): never mark this row failed
      rowId = null;
      console.error(`upscale: prediction ${sub.id} submitted, but row ${id} could not record it: ${stampErr.message}`);
      return {
        ok: false,
        status: 500,
        error: `The upscale was submitted (prediction ${sub.id}) but could not be recorded: ${stampErr.message}`,
        generationId: id,
      };
    }
    const job = rowToJob({ ...(inserted as unknown as GenRow), provider_job_id: jobRef, status: "processing" });
    return { ok: true, generationId: id, jobRef, usd, seconds, job };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (rowId) {
      await failRow(admin, rowId, message);
      return { ok: false, status: 502, error: message, generationId: rowId };
    }
    if (err instanceof WanMediaError) return { ok: false, status: 400, error: message };
    return { ok: false, status: 500, error: message };
  } finally {
    await dropTempDir(tmp);
  }
}

async function failRow(admin: SupabaseClient, id: string, message: string): Promise<void> {
  const { error } = await admin
    .from("generations")
    .update({ status: "failed", error: message.slice(0, 600), completed_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", ["pending", "processing"]);
  if (error) console.error(`upscale: row ${id} could not be marked failed: ${error.message}`);
}
