// Bulk › Upscale (docs/BULK_UPSCALE.md) — the two routes' cores, SERVER ONLY: createUpscaleBatch
// (POST /api/bulk/batch-upscale) and submitUpscaleItem (POST /api/bulk/generate-upscale). The route
// files only authenticate and answer; everything else is here, on the caller's service-role client,
// so scripts/upscale-bulk-golden.mts runs it against a fake database. Each returns { status, body } —
// the route answers exactly that. Nothing here is paid: the only paid step is startUpscaleJob's submit
// (the Studio's core, docs/UPSCALE.md), one per clip, on the user's own Atlas key.
//
// createUpscaleBatch — nothing is spent here. Checks before any write, each a refusal in the words the
// user reads: the resolution (720p | 1080p) · 1–50 clips · every clip a file in the user's own folders
// on our storage (ownStoragePathError, /api/upscale's rule) · a clip the client measured over 60 s,
// named · the same clip twice, named · the user's active Atlas key (428 no_atlas_key, /api/upscale's
// answer) · one HEAD per clip (10 at a time, ≤ 5 s each): gone (404 / 403 / 410), over 200 MB, or a picture / text
// file → 400 naming the clip; a HEAD that cannot be made passes (the submit measures every clip again,
// downloaded, with ffmpeg). Then the batch row (status "preparing", params = UpscaleBatchParams with
// v1's fixed settings frozen) and one bulk_items row per clip (status "captioned" = ready, prompt null,
// params = UpscaleItemParams). No items → no batch.
// The double Queue (a double click, two tabs, a replayed POST): the batch carries a fingerprint (the
// resolution + the clip URLs in order); right after the write, of the user's identical batches made in
// the last DOUBLE_QUEUE_MS and still preparing / running, the OLDEST goes on (created_at, then id — the
// upscaleWinner rule) and a later one deletes itself (its items go with it: on delete cascade) and
// answers the older one's id with `existing: true` — so a double click is one batch, never a second
// batch whose every clip would be refused by the per-source claim.
//
// submitUpscaleItem — one clip → one upscale, through startUpscaleJob with the batch link. generate-
// swap's structure and its CLAIM (generate-wan's, 2026-09-26): the user's upscale item (400 / 404) ·
// batch not cancelled (409) · an item whose generation is pending / processing / completed →
// { generationId, skipped: true } · the user's active Atlas key (428 before the claim: the engine
// stops and no clip is blamed — the key dies mid-batch = the clips after it wait) · the second belt: a
// live generation of this item not linked yet (live by the settle's clock, wanSettle) → skipped; one
// older than a request's lifetime (CLAIM_TTL) is a dead request's, and is ADOPTED (linked, so the
// batch settles on it — the per-source claim would refuse a resend anyway) · ONE conditional UPDATE
// claims the item; the loser answers { skipped: true, claimed: true } · startUpscaleJob(url =
// source_url, the batch's resolution, bulk { batchId, itemId, idx }). Its answers:
//   ok → the item links the row, stores the measured length (params.seconds), batch preparing →
//        running → { generationId, jobRef, usd, seconds };
//   428 (the key went between the two reads) → claim released, nothing blamed → 428;
//   a key Atlas refuses at the submit (the row failed "Atlas refused the key …") → claim released,
//        the item NOT blamed and NOT linked → 502 { error, keyRefused: true, generationId } (the engine
//        stops with the words; after a new key, Resume sends the clip again);
//   409 (the same clip at the same resolution already being upscaled — the Studio, another batch; or
//        a racing identical row) → 502 with the words (409 means "batch cancelled" to the engine);
//   anything else → bulk_items.error "submit: <error>" (+ the row it wrote, if any) and its status.
// Every exit after the claim drops params.submitClaim; a throw releases it and rethrows.

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
import { BULK_WAN_MIGRATION, isMissingColumn } from "@/lib/bulkWan";
import { MAX_UPSCALE_CLIPS, loadUpscaleItem, type UpscaleBatchParams, type UpscaleItemParams } from "@/lib/bulkUpscale";
import { parallel } from "@/lib/parallel";
import { UPSCALE_USD_PER_SECOND, isUpscaleResolution, type UpscaleResolution } from "@/lib/pricing";
import {
  UPSCALE_MAX_BYTES,
  UPSCALE_MAX_SECONDS,
  UPSCALE_WORDS,
  ownStoragePathError,
  readUpscaleBody,
  startUpscaleJob,
} from "@/lib/upscaleStart";
import { ATLAS_ORPHAN_MS, ATLAS_TIMEOUT_MS, WAN_JOB_PREFIX } from "@/lib/wanSettle";

/** What a route answers: NextResponse.json(body, { status }). */
export type RouteAnswer = { status: number; body: Record<string, unknown> };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const answer = (status: number, body: Record<string, unknown>): RouteAnswer => ({ status, body });
const bad = (error: string): RouteAnswer => answer(400, { error });
const MAX_NAME = 200; // a clip's display name (batch-wan's clip-name cap)
const mb = (n: number) => (n / 1024 / 1024).toFixed(1);

/** generate-upscale's maxDuration (= /api/upscale's: the clip is downloaded and measured, then submitted) */
export const GENERATE_UPSCALE_MAX_DURATION_S = 300;
/** a claim (and an unlinked live generation) older than one function lifetime is a dead request's */
const CLAIM_TTL_MS = GENERATE_UPSCALE_MAX_DURATION_S * 1000;
/** two identical batches made this close together are one (a double click, two tabs, a replay) */
export const DOUBLE_QUEUE_MS = 60_000;
/** the create's HEADs: this many at a time, each at most this long — 50 clips stalling every HEAD
 *  take ≤ 5 waves × 5 s = 25 s, inside batch-upscale's maxDuration (BATCH_UPSCALE_MAX_DURATION_S) */
const HEAD_PARALLEL = 10;
const HEAD_TIMEOUT_MS = 5_000;
/** batch-upscale's maxDuration: the HEADs above + a few reads and writes */
export const BATCH_UPSCALE_MAX_DURATION_S = 60;

// ── the clips (pure) ────────────────────────────────────────────────────────
/** One clip as the batch takes it (the body's, checked). */
export type UpscaleClipIn = { url: string; name?: string; seconds?: number; width?: number; height?: number };

/** A clip's label in the words: its name in quotes, else "Clip n" (batch-wan's). */
export const clipLabel = (clips: readonly { name?: string }[], i: number): string =>
  clips[i]?.name ? `"${clips[i].name}"` : `Clip ${i + 1}`;

const tooLongWords = (label: string, s: number) =>
  `${label} is ${s.toFixed(1)} s. Upscale takes at most ${UPSCALE_MAX_SECONDS} s — trim it first.`;

/** `clips` of /api/bulk/batch-upscale → the checked clips, or the 400's words: 1–50 · every clip a
 *  file in THIS user's own folders on our storage · a length the client measured over 60 s (named) ·
 *  the same URL twice (named: one upscale per clip). Unknown / bad `seconds` / sizes are dropped (the
 *  submit measures). Pure. */
export function readUpscaleClips(raw: unknown, userId: string): { ok: true; clips: UpscaleClipIn[] } | { ok: false; error: string } {
  const list: Obj[] = Array.isArray(raw) ? raw.map((c) => (isObj(c) ? c : {})) : [];
  if (!list.length) return { ok: false, error: "An upscale batch needs at least one clip." };
  if (list.length > MAX_UPSCALE_CLIPS) return { ok: false, error: `Upscale batches take at most ${MAX_UPSCALE_CLIPS} clips.` };
  const pos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
  const clips: UpscaleClipIn[] = list.map((c) => {
    const name = typeof c.name === "string" && c.name.trim() ? c.name.slice(0, MAX_NAME) : undefined;
    const seconds = pos(c.seconds);
    const width = pos(c.width);
    const height = pos(c.height);
    return {
      url: typeof c.url === "string" ? c.url.trim() : "",
      ...(name !== undefined ? { name } : {}),
      ...(seconds !== undefined ? { seconds } : {}),
      ...(width !== undefined ? { width: Math.round(width) } : {}),
      ...(height !== undefined ? { height: Math.round(height) } : {}),
    };
  });
  const seen = new Map<string, number>();
  for (const [i, c] of clips.entries()) {
    const label = clipLabel(clips, i);
    if (!c.url || ownStoragePathError(c.url, userId)) return { ok: false, error: `${label} must be one of your own files.` };
    // the client's measure (the server measures again, downloaded, at submit)
    if (c.seconds !== undefined && c.seconds > UPSCALE_MAX_SECONDS + 0.05) return { ok: false, error: tooLongWords(label, c.seconds) };
    const first = seen.get(c.url);
    if (first !== undefined) {
      return { ok: false, error: `${label} is in the batch twice (clips ${first + 1} and ${i + 1}) — each clip is upscaled once.` };
    }
    seen.set(c.url, i);
  }
  return { ok: true, clips };
}

/** What a HEAD of a clip said (null = it could not be made: a network error, a timeout). */
export type ClipHead = { status: number; bytes: number | null; type: string } | null;

/** A HEAD's verdict on one clip: the 400's words, or null (go on — the submit measures it whole).
 *  Gone (404 / 403 / 410) · over 200 MB · a picture or a text file. Pure. */
export function clipHeadRefusal(label: string, head: ClipHead): string | null {
  if (!head) return null;
  if (head.status === 404 || head.status === 403 || head.status === 410) {
    return `${label} could not be found (HTTP ${head.status}) — upload it again.`;
  }
  if (head.status < 200 || head.status > 299) return null;
  if (head.bytes !== null && head.bytes > UPSCALE_MAX_BYTES) return `${label} is more than ${mb(UPSCALE_MAX_BYTES)} MB.`;
  if (head.type.startsWith("image/") || head.type.startsWith("text/")) return `${label} isn't a video — only videos can be upscaled.`;
  return null;
}

/** HEAD one of our storage files (the caller checked it is ours). Redirects are not followed. */
async function headClip(url: string): Promise<ClipHead> {
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(HEAD_TIMEOUT_MS) });
    const len = Number(res.headers.get("content-length"));
    return {
      status: res.status,
      bytes: Number.isFinite(len) && len > 0 ? len : null,
      type: (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase(),
    };
  } catch {
    return null;
  }
}

/** A batch's identity for the double-Queue guard: the resolution + the clip URLs, in order. Pure. */
export function upscaleFingerprint(resolution: string, urls: readonly string[]): string {
  return createHash("sha256").update(["upscale", resolution, ...urls].join("\n")).digest("hex");
}

/** Of identical batches, the one that goes on: the oldest (created_at, then id). Pure. */
export function oldestBatch(rows: readonly { id: string; created_at: string }[]): string | null {
  const sorted = [...rows].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return sorted[0]?.id ?? null;
}

// ── POST /api/bulk/batch-upscale ─────────────────────────────────────────────
/** POST /api/bulk/batch-upscale's core (see the header). */
export async function createUpscaleBatch(admin: SupabaseClient, userId: string, raw: unknown): Promise<RouteAnswer> {
  const body: Obj = isObj(raw) ? raw : {};

  // ── the body: the resolution, then the clips (pure) ──────────────────────
  if (!isUpscaleResolution(body.resolution)) return bad(UPSCALE_WORDS.resolution);
  const resolution: UpscaleResolution = body.resolution;
  const read = readUpscaleClips(body.clips, userId);
  if (!read.ok) return bad(read.error);
  const { clips } = read;

  // ── the key: a batch that cannot run is never created ────────────────────
  if (!(await getActiveAtlasKey(admin, userId))) return answer(428, { error: UPSCALE_WORDS.noKey });

  // ── every clip still there, not too big, not a picture (one HEAD each) ───
  const heads: ClipHead[] = new Array(clips.length).fill(null);
  await parallel(clips, HEAD_PARALLEL, async (c, i) => {
    heads[i] = await headClip(c.url);
  });
  for (const [i, h] of heads.entries()) {
    const refusal = clipHeadRefusal(clipLabel(clips, i), h);
    if (refusal) return bad(refusal);
  }

  // ── write: the batch, then its items (no items → no batch) ───────────────
  const n = clips.length;
  const fingerprint = upscaleFingerprint(resolution, clips.map((c) => c.url));
  const params: UpscaleBatchParams = {
    kind: "upscale",
    resolution,
    fps: 60,
    engine: "byteplus",
    toolVersion: "standard",
    bitrate: "high",
    scene: "common",
    usdPerSecond: UPSCALE_USD_PER_SECOND,
    costPerItem: 0,
    clips: n,
    fingerprint,
  };
  const { data: row, error: batchErr } = await admin
    .from("bulk_batches")
    .insert({
      user_id: userId,
      name: n === 1 && clips[0].name ? `${clips[0].name} · ${resolution}` : `${n} clips · ${resolution}`,
      total: n,
      status: "preparing",
      params,
    })
    .select("id, created_at")
    .single();
  if (batchErr || !row) throw new Error(`bulk_batches insert: ${batchErr?.message ?? "no row"}`);
  const batchId = (row as { id: string }).id;

  const { error: itemsErr } = await admin.from("bulk_items").insert(
    clips.map((c, i) => {
      const ip: UpscaleItemParams = {
        ...(c.name !== undefined ? { name: c.name } : {}),
        ...(c.seconds !== undefined ? { seconds: c.seconds } : {}),
        ...(c.width !== undefined ? { width: c.width } : {}),
        ...(c.height !== undefined ? { height: c.height } : {}),
      };
      return {
        batch_id: batchId,
        user_id: userId,
        idx: i,
        source_url: c.url,
        width: c.width ?? null,
        height: c.height ?? null,
        status: "captioned",
        prompt: null,
        params: ip,
      };
    }),
  );
  if (itemsErr) {
    await admin.from("bulk_batches").delete().eq("id", batchId);
    if (isMissingColumn(itemsErr.code)) return answer(500, { error: BULK_WAN_MIGRATION });
    throw new Error(`bulk_items insert: ${itemsErr.message}`);
  }

  // ── the double Queue, settled: the oldest identical batch goes on ────────
  const since = new Date(Date.now() - DOUBLE_QUEUE_MS).toISOString();
  const { data: twins, error: twinsErr } = await admin
    .from("bulk_batches")
    .select("id, created_at")
    .eq("user_id", userId)
    .eq("params->>kind", "upscale")
    .eq("params->>fingerprint", fingerprint)
    .in("status", ["preparing", "running"])
    .gte("created_at", since);
  // a failed read keeps this batch (worst case two batches: the per-source claim still sends each clip once)
  if (twinsErr) console.error(`batch-upscale: the double-Queue check could not read: ${twinsErr.message}`);
  const winner = twinsErr ? null : oldestBatch((twins ?? []) as { id: string; created_at: string }[]);
  if (winner && winner !== batchId) {
    const { error: delErr } = await admin.from("bulk_batches").delete().eq("id", batchId).eq("status", "preparing");
    if (delErr) console.error(`batch-upscale: the second batch ${batchId} could not be removed: ${delErr.message}`);
    else return answer(200, { batchId: winner, total: n, existing: true });
  }
  return answer(200, { batchId, total: n });
}

// ── POST /api/bulk/generate-upscale ──────────────────────────────────────────
/** A generations row of this item as the belt reads it. */
export type ItemLiveRow = { id: string; created_at: string; provider_job_id: string | null };

/** The newest of `rows` (the item's pending / processing rows) that is still live by the settle's
 *  clock — a prediction and ≤ 45 min old, or no prediction yet and ≤ 15 min old (wanSettle fails the
 *  rest on its next sweep; upscaleStart's liveIdentical rule). Pure. */
export function liveItemRow(rows: readonly ItemLiveRow[], now: number): ItemLiveRow | null {
  const live = rows.filter((r) => {
    const age = now - Date.parse(r.created_at);
    if (!(age <= ATLAS_TIMEOUT_MS)) return false;
    return (r.provider_job_id ?? "").startsWith(WAN_JOB_PREFIX) || age <= ATLAS_ORPHAN_MS;
  });
  live.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return live[0] ?? null;
}

/** startUpscaleJob's words for a key refused at the submit (401 / 403) — the batch stops, no clip
 *  is blamed. Pinned by scripts/upscale-bulk-golden.mts against the real startUpscaleJob. Pure.
 *  2026-10-06 (docs/MODELS.md §3 E): the words are `The key "<name>" was refused (HTTP …)`; rows failed before
 *  keep the older `Atlas refused the key "<name>"`, so both match. */
export const isKeyRefusal = (error: string): boolean => /^(?:The key ".*" was refused \(HTTP |Atlas refused the key ")/.test(error);

/** POST /api/bulk/generate-upscale's core (see the header). `deadlineMs` = the epoch ms by which
 *  startUpscaleJob must be done (the route's maxDuration less a margin). */
export async function submitUpscaleItem(
  admin: SupabaseClient,
  userId: string,
  raw: unknown,
  opts: { deadlineMs: number },
): Promise<RouteAnswer> {
  const body: Obj = isObj(raw) ? raw : {};
  const found = await loadUpscaleItem(admin, userId, body.itemId, body.batchId);
  if (!found.ok) return answer(found.status, { error: found.error });
  const { item, batch } = found;
  const p: UpscaleItemParams = item.params ?? {};
  // what every write after the claim stores: the params as read, minus any claim (ours, or a dead
  // request's stale one)
  const base: UpscaleItemParams = { ...p };
  delete base.submitClaim;
  const bp = batch.params;

  // idempotent re-run: a live or finished generation is never sent again
  if (item.generation_id) {
    const { data: gen } = await admin
      .from("generations")
      .select("id, status")
      .eq("id", item.generation_id)
      .maybeSingle();
    if (gen && ["pending", "processing", "completed"].includes((gen as { status: string }).status)) {
      return answer(200, { generationId: (gen as { id: string }).id, skipped: true });
    }
    // failed → fall through and submit again
  }

  // the key — before the claim: every clip would be refused the same way, so none is blamed
  if (!(await getActiveAtlasKey(admin, userId))) return answer(428, { error: UPSCALE_WORDS.noKey });

  // what startUpscaleJob is sent: /api/upscale's own body reader (a batch whose resolution was
  // changed by hand since would be refused here, before anything is written)
  const upBody = readUpscaleBody({ url: item.source_url, resolution: bp.resolution });

  let claimed = false;
  const failed = async (status: number, error: string, generationId?: string) => {
    const { error: writeErr } = await admin
      .from("bulk_items")
      .update({
        error: `submit: ${error}`,
        ...(generationId ? { generation_id: generationId } : {}),
        // the claim goes with the failure, so an immediate Retry can take the clip again
        ...(claimed ? { params: base } : {}),
      })
      .eq("id", item.id);
    if (writeErr) console.error(`generate-upscale: item ${item.id} could not record its failure: ${writeErr.message}`);
    return answer(status, { error, ...(generationId ? { generationId } : {}) });
  };
  const release = async () => {
    const { error: releaseErr } = await admin.from("bulk_items").update({ params: base }).eq("id", item.id);
    if (releaseErr) console.error(`generate-upscale: item ${item.id} could not release its claim: ${releaseErr.message}`);
  };
  if (!upBody.ok) return failed(400, upBody.error);

  const now = Date.now();
  const claimIso = new Date(now).toISOString();
  const staleIso = new Date(now - CLAIM_TTL_MS).toISOString();

  // second belt: a live generation of this clip the item does not link yet = another request is
  // submitting it (it links when it returns), or submitted it and died before the link
  const { data: liveRows, error: liveErr } = await admin
    .from("generations")
    .select("id, created_at, provider_job_id")
    .eq("batch_id", batch.id)
    .eq("params->bulk->>itemId", item.id)
    .in("status", ["pending", "processing"])
    .order("created_at", { ascending: false })
    .limit(5);
  if (liveErr) return answer(500, { error: `generations read: ${liveErr.message}` });
  const live = liveItemRow((liveRows ?? []) as ItemLiveRow[], now);
  if (live) {
    if (live.id !== item.generation_id && Date.parse(live.created_at) < now - CLAIM_TTL_MS) {
      // its request is gone (a function lives ≤ CLAIM_TTL): adopt the row — linked only while the
      // item still links what was read
      const adopt = admin.from("bulk_items").update({ generation_id: live.id, error: null, params: base }).eq("id", item.id);
      const { error: adoptErr } = await (item.generation_id ? adopt.eq("generation_id", item.generation_id) : adopt.is("generation_id", null));
      if (adoptErr) console.error(`generate-upscale: item ${item.id} could not adopt generation ${live.id}: ${adoptErr.message}`);
      else await admin.from("bulk_batches").update({ status: "running" }).eq("id", batch.id).eq("status", "preparing");
      return answer(200, { generationId: live.id, skipped: true, ...(adoptErr ? {} : { adopted: true }) });
    }
    return answer(200, { generationId: live.id, skipped: true });
  }

  // the claim: one conditional UPDATE — the link unchanged since the read and no fresh claim.
  // ISO strings from toISOString compare correctly as text.
  const claim = admin
    .from("bulk_items")
    .update({ params: { ...base, submitClaim: claimIso } })
    .eq("id", item.id)
    .or(`params->>submitClaim.is.null,params->>submitClaim.lt."${staleIso}"`);
  const { data: won, error: claimErr } = await (item.generation_id
    ? claim.eq("generation_id", item.generation_id)
    : claim.is("generation_id", null)
  ).select("id");
  if (claimErr) return answer(500, { error: `bulk_items claim: ${claimErr.message}` });
  if (!won || won.length === 0) return answer(200, { skipped: true, claimed: true });
  claimed = true;

  let started: Awaited<ReturnType<typeof startUpscaleJob>>;
  try {
    started = await startUpscaleJob(admin, userId, {
      body: upBody.body,
      deadlineMs: opts.deadlineMs,
      bulk: { batchId: batch.id, itemId: item.id, idx: item.idx },
    });
  } catch (err) {
    // a throw past startUpscaleJob's own handling: release the clip, then answer as before
    await release();
    throw err;
  }
  if (!started.ok) {
    if (started.status === 428) {
      // the key went between the two reads: nothing written, nothing blamed
      await release();
      return answer(428, { error: UPSCALE_WORDS.noKey });
    }
    if (isKeyRefusal(started.error)) {
      // the key is dead at Atlas: the row failed, but the clip is not to blame — it waits for a new key
      await release();
      return answer(502, { error: started.error, keyRefused: true, ...(started.generationId ? { generationId: started.generationId } : {}) });
    }
    // startUpscaleJob's 409 (this clip already being upscaled at this resolution) must never read as
    // "batch cancelled"
    return failed(started.status === 409 ? 502 : started.status, started.error, started.generationId);
  }
  const { generationId, jobRef, usd, seconds } = started;

  // the link drops the claim (base, never p) and stores the length ffmpeg measured
  const link = () =>
    admin
      .from("bulk_items")
      .update({ generation_id: generationId, error: null, params: { ...base, seconds } })
      .eq("id", item.id);
  let { error: linkErr } = await link();
  if (linkErr) ({ error: linkErr } = await link());
  if (linkErr) console.error(`generate-upscale: item ${item.id} could not link generation ${generationId}: ${linkErr.message}`);

  // the first submit flips the batch out of "preparing" (idempotent)
  await admin.from("bulk_batches").update({ status: "running" }).eq("id", batch.id).eq("status", "preparing");

  return answer(200, { generationId, jobRef, usd, seconds });
}
