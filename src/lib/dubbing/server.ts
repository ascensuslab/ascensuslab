// DB1 → DB2 (2026-12-12, docs/changes/2026-12-12-dubbing.md): the dubbing routes' work — SERVER ONLY.
//   start   → (From / To set: the part cut into a new file, media.ts cutPart) → ElevenLabs POST /v1/dubbing/project
//             (Dubbing v2, paid) [+ POST …/language when the similarity isn't ElevenLabs' own 7 — the Lab's default 10
//             included] → the dub goes in front of
//             the account's history, with its price estimate
//   refresh → GET the project and its language target; once "completed", the dubbed FLAC (a signed URL) is laid on the
//             dubbed video (media.ts layDubbedTrack: the video stream copied, the FLAC as its sound) and the MP4 put in
//             the voice store (`generations/<owner>/dubbing/<id>.mp4|mp3`) so the browser plays and downloads OUR copy.
//             One refresh lays it (a claim on the history entry, wave 4 A4); a dub ElevenLabs answers 404 for is failed
//             in words (A8).
//             A Dubbing v1 dub of the history (DB1, no `engine`) is still followed through the v1 endpoints.
//   remove  → DELETE at ElevenLabs (the project, or the v1 dub), the entry out of the history, and the local copy deleted
//             (the R2 copy is kept: the app never deletes from the buckets — originals are sacred, CLAUDE.md)
// The store is RealVoice's (lib/voice/store.ts): local `.voice-store/` outside production, R2 in production (the file in
// the public bucket, streamed in without holding it whole; the history in the private one). Every id is checked against
// the SESSION account's own history before ElevenLabs is asked anything, so another account's dub is never reachable.
import { createReadStream } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Upload } from "@aws-sdk/lib-storage";
import type { FileStore } from "@/lib/voice-engine/ports";
import { IMMUTABLE_CACHE, R2_BUCKET, r2Client, storableTypeOrThrow } from "@/lib/r2";
import { voiceStoreMode } from "@/lib/voice/store";
import { ElevenDubbing, isElNotFound, type ElLanguage, type ElProject } from "@/lib/dubbing/eleven";
import { cutPart, layDubbedTrack } from "@/lib/dubbing/media";
import { dubPartSeconds, dubPriceOf } from "@/lib/dubbing/price";
import {
  DUB_WORDS,
  dubContentTypeOf,
  dubErrorWords,
  dubFailureOf,
  dubExtOf,
  dubFileKey,
  dubIndexKey,
  dubLanguageBodyOf,
  dubProjectFormOf,
  dubStateOf,
  dubV2StateOf,
  findDub,
  isWholeVideo,
  patchDub,
  readDubs,
  withDub,
  withoutDub,
  type DubItem,
  type DubRequest,
} from "@/lib/dubbing/model";

/** the video work, swappable in the golden (no ffmpeg, no R2 there) */
export type DubMedia = { cutPart: typeof cutPart; layDubbedTrack: typeof layDubbedTrack };
const MEDIA: DubMedia = { cutPart, layDubbedTrack };

export class DubNotFound extends Error {
  constructor() {
    super("That dub isn't in your list any more.");
  }
}

/** The account's dubs, newest first (a strict read: an outage is an error, never an empty list). */
export async function listDubs(store: FileStore, ownerId: string): Promise<DubItem[]> {
  return readDubs(await store.getJson<unknown>(dubIndexKey(ownerId), { strict: true }));
}

/** Start one dub at ElevenLabs (Dubbing v2) and file it in the account's history. */
export async function startDub(o: { store: FileStore; ownerId: string; actorId: string; req: DubRequest; el?: ElevenDubbing; media?: DubMedia; now?: () => Date }): Promise<DubItem> {
  const el = o.el ?? new ElevenDubbing();
  const r = o.req;
  // the part: ElevenLabs reads the upload itself for the whole video, else a cut of it (Dubbing v2 has no start / end)
  let partUrl = r.source.url;
  let partSec = dubPartSeconds(r.durationSec, r.start, r.end);
  if (!isWholeVideo(r)) {
    if (!el.configured) throw new Error("ELEVENLABS_API_KEY is not configured."); // never cut for nothing
    const cut = await (o.media ?? MEDIA).cutPart({ ownerId: o.ownerId, url: r.source.url, start: r.start ?? 0, end: r.end });
    partUrl = cut.url;
    if (cut.seconds) partSec = cut.seconds;
  }
  const made = await el.createProject(dubProjectFormOf(r, partUrl));
  let languageId: string | null = made.language_ids[0] ?? null;
  let error: string | null = null;
  const langBody = dubLanguageBodyOf(r);
  if (langBody) {
    // the project exists (and its minimum charge is taken): a refused language is filed as a failed dub, deletable
    try {
      languageId = (await el.addLanguage(made.project_id, langBody)).language_id || null;
    } catch (e) {
      error = dubFailureOf(e).error;
    }
  }
  const now = (o.now?.() ?? new Date()).toISOString();
  const item: DubItem = {
    id: made.project_id,
    engine: "v2",
    languageId,
    name: r.name,
    source: r.source,
    partUrl,
    sourceLang: r.sourceLang,
    detectedLang: null,
    target: r.target,
    options: { similarity: r.similarity, start: r.start, end: r.end },
    state: error ? "failed" : "working",
    status: made.status || "queued",
    error,
    expectedSec: null,
    durationSec: partSec,
    price: partSec ? { ...dubPriceOf(partSec), estimated: true } : null,
    ext: null,
    created_at: now,
    finished_at: error ? now : null,
    by: o.actorId,
  };
  await o.store.updateJson<unknown>(dubIndexKey(o.ownerId), (cur) => withDub(cur, item));
  return item;
}

/** Put a finished file into the store (R2: streamed in from the temp file; local: its bytes). */
async function putFile(store: FileStore, key: string, path: string, ext: "mp4" | "mp3"): Promise<void> {
  const type = dubContentTypeOf(ext);
  if (voiceStoreMode() === "r2") {
    await new Upload({ client: r2Client(), params: { Bucket: R2_BUCKET(), Key: key, Body: createReadStream(path), ContentType: storableTypeOrThrow(type, key), CacheControl: IMMUTABLE_CACHE } }).done();
  } else {
    const b = await readFile(path);
    await store.putBytes(key, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, type);
  }
}

/** v2: the dubbed FLAC + the dubbed video → the MP4 (or MP3) in the store → its extension. */
async function layAndStore(el: ElevenDubbing, media: DubMedia, store: FileStore, ownerId: string, item: DubItem, trackUrl: string, hasVideo: boolean): Promise<"mp4" | "mp3"> {
  const res = await el.output(trackUrl);
  const track = join(tmpdir(), `dub-track-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.flac`);
  let laid: { path: string; ext: "mp4" | "mp3" } | null = null;
  try {
    await writeFile(track, Buffer.from(await res.arrayBuffer()));
    laid = await media.layDubbedTrack({ videoUrl: item.partUrl ?? item.source.url, trackPath: track, hasVideo });
    await putFile(store, dubFileKey(ownerId, item.id, laid.ext), laid.path, laid.ext);
    return laid.ext;
  } finally {
    // awaited (never thrown): the temp files are gone when the refresh answers
    await unlink(track).catch(() => {});
    if (laid) await unlink(laid.path).catch(() => {});
  }
}

/** v1 (a DB1 dub of the history): copy the dubbed file from ElevenLabs into the store → its extension. */
async function copyV1File(el: ElevenDubbing, store: FileStore, ownerId: string, id: string, lang: string): Promise<"mp4" | "mp3"> {
  const res = await el.file(id, lang);
  const ext = dubExtOf(res.headers.get("content-type"));
  const key = dubFileKey(ownerId, id, ext);
  const type = dubContentTypeOf(ext);
  if (voiceStoreMode() === "r2") {
    if (!res.body) throw new Error("ElevenLabs 502: the dubbed file came back empty.");
    await new Upload({ client: r2Client(), params: { Bucket: R2_BUCKET(), Key: key, Body: res.body, ContentType: storableTypeOrThrow(type, key), CacheControl: IMMUTABLE_CACHE } }).done();
  } else {
    await store.putBytes(key, await res.arrayBuffer(), type);
  }
  return ext;
}

/** a lay's claim (wave 4 A4, 12-12): the refresh route's maxDuration (300 s) and a margin — a function killed mid-lay
 *  frees it then, and the next poll lays */
export const DUB_LAY_CLAIM_MS = 330_000;

/** Claim the lay: the store's atomic update (R2 If-Match, the local store per key) writes this refresh's token unless the
 *  dub is stored already or another live claim is on it → the token, or null (another refresh lays it). */
async function claimLay(store: FileStore, ownerId: string, id: string, nowMs: number): Promise<string | null> {
  const token = crypto.randomUUID();
  const next = await store.updateJson<unknown>(dubIndexKey(ownerId), (cur) => {
    const d = findDub(cur, id);
    if (!d || d.ext || (d.lay && Date.parse(d.lay.until) > nowMs)) return undefined;
    return patchDub(cur, id, { lay: { until: new Date(nowMs + DUB_LAY_CLAIM_MS).toISOString(), token } });
  });
  return findDub(next, id)?.lay?.token === token ? token : null;
}
/** a failed lay frees its claim (only its own): the next poll lays again */
async function releaseLay(store: FileStore, ownerId: string, id: string, token: string): Promise<void> {
  await store.updateJson<unknown>(dubIndexKey(ownerId), (cur) => (findDub(cur, id)?.lay?.token === token ? patchDub(cur, id, { lay: null }) : undefined)).catch(() => {});
}

/** ElevenLabs no longer has the dub (its 404 on the project, the language or a v1 dub — deleted there): failed in words,
 *  never asked again (wave 4 A8, 12-12: it stayed "working", the page polling it every 5 s for good) */
const goneOf = (now: string): Partial<DubItem> => ({ state: "failed", error: DUB_WORDS.gone, finished_at: now, lay: null });

/** a 404 this soon after the dub was made can be ElevenLabs not having it readable yet (the audit's read of PR 337):
 *  "gone" only once the dub is this old; younger, it stays working and the page asks again */
const DUB_GONE_AFTER_MS = 120_000;
/** a 404's patch: gone when the dub is old enough (or its age can't be read), else nothing (still working) */
const notFoundOf = (item: DubItem, now: string): Partial<DubItem> => (Date.parse(now) - Date.parse(item.created_at) < DUB_GONE_AFTER_MS ? {} : goneOf(now));

/** v2: ElevenLabs' project + language → the history's patch (the file laid and stored once completed). */
async function refreshV2(el: ElevenDubbing, media: DubMedia, store: FileStore, ownerId: string, item: DubItem, now: string): Promise<Partial<DubItem>> {
  let p: ElProject;
  let languageId: string | null;
  let l: ElLanguage | null;
  try {
    p = await el.getProject(item.id);
    languageId = item.languageId ?? p.language_ids[0] ?? null;
    l = languageId && p.status !== "failed" ? await el.getLanguage(item.id, languageId) : null;
  } catch (e) {
    if (isElNotFound(e)) return notFoundOf(item, now);
    throw e;
  }
  const state = dubV2StateOf(p.status, l?.status);
  const sec = p.media?.duration_s ?? item.durationSec;
  // auto-detect: the project answers source_language null (OpenAPI), the source transcript carries the language once
  // the project is ready — read once, and a refusal there never stops the dub
  let detected = p.source_language ?? item.detectedLang;
  if (!detected && item.sourceLang === "auto" && p.status === "ready") detected = await el.getSourceLanguage(item.id).catch(() => null);
  const patch: Partial<DubItem> = {
    languageId,
    status: l?.status || p.status || item.status,
    detectedLang: detected,
    durationSec: sec,
    price: sec ? { ...dubPriceOf(sec), estimated: true } : (item.price ?? null),
  };
  if (state === "failed") Object.assign(patch, { state, error: dubErrorWords((p.status === "failed" ? p.error?.message : l?.error?.message) ?? null), finished_at: now });
  if (state === "done") {
    if (!l?.lossless_audio) return patch; // completed but the signed URL isn't there yet: the next poll
    // one refresh lays and uploads it (a reload or a second tab meanwhile answers "working" until it is stored)
    const token = await claimLay(store, ownerId, item.id, Date.parse(now));
    if (!token) return patch;
    let ext: "mp4" | "mp3";
    try {
      ext = await layAndStore(el, media, store, ownerId, item, l.lossless_audio, p.media?.has_video !== false);
    } catch (e) {
      await releaseLay(store, ownerId, item.id, token);
      throw e;
    }
    Object.assign(patch, { state, ext, finished_at: now, lay: null });
  }
  return patch;
}

/** v1: the DB1 path, unchanged. */
async function refreshV1(el: ElevenDubbing, store: FileStore, ownerId: string, item: DubItem, now: string): Promise<Partial<DubItem>> {
  let d: Awaited<ReturnType<ElevenDubbing["get"]>>;
  try {
    d = await el.get(item.id);
  } catch (e) {
    if (isElNotFound(e)) return notFoundOf(item, now);
    throw e;
  }
  const state = dubStateOf(d.status, d.error);
  const patch: Partial<DubItem> = {
    status: d.status || item.status,
    detectedLang: d.source_language ?? item.detectedLang,
    durationSec: d.media_metadata?.duration ?? item.durationSec,
  };
  if (state === "failed") Object.assign(patch, { state, error: dubErrorWords(d.error), finished_at: now });
  if (state === "done") {
    const lang = d.target_languages.includes(item.target) ? item.target : (d.target_languages[0] ?? item.target);
    const ext = await copyV1File(el, store, ownerId, item.id, lang);
    Object.assign(patch, { state, ext, finished_at: now });
  }
  return patch;
}

/** Bring one dub up to date (ElevenLabs' status; the file made once it is dubbed). A dub already done and stored, or
 *  failed, is answered from the history without asking ElevenLabs. */
export async function refreshDub(o: { store: FileStore; ownerId: string; id: string; el?: ElevenDubbing; media?: DubMedia; now?: () => Date }): Promise<DubItem> {
  const key = dubIndexKey(o.ownerId);
  const item = findDub(await o.store.getJson<unknown>(key, { strict: true }), o.id);
  if (!item) throw new DubNotFound();
  if (item.state === "failed" || (item.state === "done" && item.ext)) return item;
  const el = o.el ?? new ElevenDubbing();
  const now = (o.now?.() ?? new Date()).toISOString();
  const patch = item.engine === "v2" ? await refreshV2(el, o.media ?? MEDIA, o.store, o.ownerId, item, now) : await refreshV1(el, o.store, o.ownerId, item, now);
  const next = await o.store.updateJson<unknown>(key, (cur) => (findDub(cur, o.id) ? patchDub(cur, o.id, patch) : undefined));
  const out = findDub(next, o.id);
  if (!out) throw new DubNotFound(); // deleted meanwhile
  return out;
}

/** Delete one dub: at ElevenLabs (a v2 project or a v1 dub), from the history, and its local copy. */
export async function removeDub(o: { store: FileStore; ownerId: string; id: string; el?: ElevenDubbing }): Promise<void> {
  const key = dubIndexKey(o.ownerId);
  const item = findDub(await o.store.getJson<unknown>(key, { strict: true }), o.id);
  if (!item) throw new DubNotFound();
  const el = o.el ?? new ElevenDubbing();
  await (item.engine === "v2" ? el.removeProject(o.id) : el.remove(o.id));
  await o.store.updateJson<unknown>(key, (cur) => withoutDub(cur, o.id));
  if (item.ext && voiceStoreMode() === "local") await o.store.delete(dubFileKey(o.ownerId, o.id, item.ext)).catch(() => {});
}
