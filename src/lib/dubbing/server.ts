// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): the dubbing routes' work — SERVER ONLY.
//   start   → ElevenLabs POST /v1/dubbing (paid), then the dub goes in front of the account's history
//   refresh → GET /v1/dubbing/{id}; once "dubbed", the file (GET …/audio/{lang}) is copied into the voice store
//             (`generations/<owner>/dubbing/<id>.mp4|mp3`) so the browser plays and downloads OUR copy
//   remove  → DELETE at ElevenLabs, the entry out of the history, and the local copy deleted (the R2 copy is kept:
//             the app never deletes from the buckets — originals are sacred, CLAUDE.md)
// The store is RealVoice's (lib/voice/store.ts): local `.voice-store/` outside production, R2 in production (the file in
// the public bucket, streamed in without holding it whole; the history in the private one). Every id is checked against
// the SESSION account's own history before ElevenLabs is asked anything, so another account's dub is never reachable.
import { Upload } from "@aws-sdk/lib-storage";
import type { FileStore } from "@/lib/voice-engine/ports";
import { IMMUTABLE_CACHE, R2_BUCKET, r2Client, storableTypeOrThrow } from "@/lib/r2";
import { voiceStoreMode } from "@/lib/voice/store";
import { ElevenDubbing } from "@/lib/dubbing/eleven";
import { dubContentTypeOf, dubErrorWords, dubExtOf, dubFileKey, dubFormOf, dubIndexKey, dubStateOf, findDub, patchDub, readDubs, withDub, withoutDub, type DubItem, type DubRequest } from "@/lib/dubbing/model";

export class DubNotFound extends Error {
  constructor() {
    super("That dub isn't in your list any more.");
  }
}

/** The account's dubs, newest first (a strict read: an outage is an error, never an empty list). */
export async function listDubs(store: FileStore, ownerId: string): Promise<DubItem[]> {
  return readDubs(await store.getJson<unknown>(dubIndexKey(ownerId), { strict: true }));
}

/** Start one dub at ElevenLabs and file it in the account's history. */
export async function startDub(o: { store: FileStore; ownerId: string; actorId: string; req: DubRequest; el?: ElevenDubbing; now?: () => Date }): Promise<DubItem> {
  const el = o.el ?? new ElevenDubbing();
  const made = await el.create(dubFormOf(o.req));
  const r = o.req;
  const item: DubItem = {
    id: made.dubbing_id,
    name: r.name,
    source: r.source,
    sourceLang: r.sourceLang,
    detectedLang: null,
    target: r.target,
    options: { speakers: r.speakers, keepBackground: r.keepBackground, highestResolution: r.highestResolution, watermark: r.watermark, start: r.start, end: r.end },
    state: "working",
    status: "dubbing",
    error: null,
    expectedSec: made.expected_duration_sec,
    durationSec: null,
    ext: null,
    created_at: (o.now?.() ?? new Date()).toISOString(),
    finished_at: null,
    by: o.actorId,
  };
  await o.store.updateJson<unknown>(dubIndexKey(o.ownerId), (cur) => withDub(cur, item));
  return item;
}

/** Copy the dubbed file from ElevenLabs into the store → its extension. */
async function copyFile(el: ElevenDubbing, store: FileStore, ownerId: string, id: string, lang: string): Promise<"mp4" | "mp3"> {
  const res = await el.file(id, lang);
  const ext = dubExtOf(res.headers.get("content-type"));
  const key = dubFileKey(ownerId, id, ext);
  const type = dubContentTypeOf(ext);
  if (voiceStoreMode() === "r2") {
    if (!res.body) throw new Error("ElevenLabs 502: the dubbed file came back empty.");
    // streamed into the public bucket (multipart under the hood): a long video is never held whole in memory
    await new Upload({ client: r2Client(), params: { Bucket: R2_BUCKET(), Key: key, Body: res.body, ContentType: storableTypeOrThrow(type, key), CacheControl: IMMUTABLE_CACHE } }).done();
  } else {
    await store.putBytes(key, await res.arrayBuffer(), type);
  }
  return ext;
}

/** Bring one dub up to date (ElevenLabs' status; the file copied once it is dubbed). A dub already done and copied,
 *  or failed, is answered from the history without asking ElevenLabs. */
export async function refreshDub(o: { store: FileStore; ownerId: string; id: string; el?: ElevenDubbing; now?: () => Date }): Promise<DubItem> {
  const key = dubIndexKey(o.ownerId);
  const item = findDub(await o.store.getJson<unknown>(key, { strict: true }), o.id);
  if (!item) throw new DubNotFound();
  if (item.state === "failed" || (item.state === "done" && item.ext)) return item;
  const el = o.el ?? new ElevenDubbing();
  const d = await el.get(o.id);
  const state = dubStateOf(d.status, d.error);
  const now = (o.now?.() ?? new Date()).toISOString();
  const patch: Partial<DubItem> = {
    status: d.status || item.status,
    detectedLang: d.source_language ?? item.detectedLang,
    durationSec: d.media_metadata?.duration ?? item.durationSec,
  };
  if (state === "failed") Object.assign(patch, { state, error: dubErrorWords(d.error), finished_at: now });
  if (state === "done") {
    const lang = d.target_languages.includes(item.target) ? item.target : (d.target_languages[0] ?? item.target);
    const ext = await copyFile(el, o.store, o.ownerId, o.id, lang);
    Object.assign(patch, { state, ext, finished_at: now });
  }
  const next = await o.store.updateJson<unknown>(key, (cur) => (findDub(cur, o.id) ? patchDub(cur, o.id, patch) : undefined));
  const out = findDub(next, o.id);
  if (!out) throw new DubNotFound(); // deleted meanwhile
  return out;
}

/** Delete one dub: at ElevenLabs, from the history, and its local copy. */
export async function removeDub(o: { store: FileStore; ownerId: string; id: string; el?: ElevenDubbing }): Promise<void> {
  const key = dubIndexKey(o.ownerId);
  const item = findDub(await o.store.getJson<unknown>(key, { strict: true }), o.id);
  if (!item) throw new DubNotFound();
  await (o.el ?? new ElevenDubbing()).remove(o.id);
  await o.store.updateJson<unknown>(key, (cur) => withoutDub(cur, o.id));
  if (item.ext && voiceStoreMode() === "local") await o.store.delete(dubFileKey(o.ownerId, o.id, item.ext)).catch(() => {});
}
