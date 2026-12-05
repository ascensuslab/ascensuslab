// RV1a (2026-12-05, docs/VOICE.md): the voice store on Lab's R2 — SERVER ONLY. VOICE_STORE=r2 (the default in
// production). Not used by the preview (it runs on the local store); written for the release.
//   • Audio (MP3) → the public bucket through putBytesToR2 (immutable: every audio key is new), read back with GetObject;
//     `locate(key)` = its public URL on our own storage host (own-storage URLs only reach ffmpeg).
//   • JSON documents (the history, the ambience manifest, the voice-list snapshot) → the PRIVATE bucket
//     (R2_BACKUP_BUCKET, no public domain): a history is the account's own text, never served by the public host, and a
//     rewritten document must not carry the public bucket's year-long cache.
//   • updateJson = optimistic: read with its ETag, write with If-Match (If-None-Match "*" when absent), again on a
//     conflict (R2 honours both on PutObject) — atomic against a concurrent writer, never a blind overwrite.
//   • delete refuses: nothing in the app deletes from the buckets (originals are sacred).
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import type { FileStore } from "@/lib/voice-engine/ports";
import { putBytesToR2, r2Client, R2_BACKUP_BUCKET, R2_BUCKET, R2_PUBLIC } from "@/lib/r2";

const UPDATE_TRIES = 6;

const isMissing = (e: unknown): boolean => {
  const x = e as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } } | null;
  return x?.name === "NoSuchKey" || x?.Code === "NoSuchKey" || x?.$metadata?.httpStatusCode === 404;
};
const isConflict = (e: unknown): boolean => {
  const x = e as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
  const s = x?.$metadata?.httpStatusCode;
  return s === 412 || s === 409 || x?.name === "PreconditionFailed" || x?.name === "ConditionalRequestConflict";
};

/** A key as the store takes it: relative, no "..", no leading "/". */
function checkKey(key: string): string {
  if (!key || key.startsWith("/") || key.includes("..") || key.includes("\\")) throw new Error(`Invalid key: ${key}`);
  return key;
}

export class R2VoiceStore implements FileStore {
  private readonly jsonBucket: string;
  private readonly mediaBucket: string;
  constructor(opts: { jsonBucket?: string; mediaBucket?: string } = {}) {
    this.jsonBucket = opts.jsonBucket ?? R2_BACKUP_BUCKET();
    this.mediaBucket = opts.mediaBucket ?? R2_BUCKET();
  }

  locate(key: string): string {
    return `${R2_PUBLIC()}/${checkKey(key)}`;
  }

  private async readObject(bucket: string, key: string): Promise<{ body: Uint8Array; etag: string | null } | null> {
    try {
      const out = await r2Client().send(new GetObjectCommand({ Bucket: bucket, Key: checkKey(key) }));
      const body = out.Body ? await out.Body.transformToByteArray() : new Uint8Array();
      return { body, etag: out.ETag ?? null };
    } catch (e) {
      if (isMissing(e)) return null;
      throw e;
    }
  }

  async getJson<T>(key: string, opts: { strict?: boolean } = {}): Promise<T | null> {
    try {
      const o = await this.readObject(this.jsonBucket, key);
      return o ? (JSON.parse(new TextDecoder().decode(o.body)) as T) : null;
    } catch (e) {
      if (opts.strict) throw e;
      return null;
    }
  }

  private async writeJson(key: string, value: unknown, cond: { IfMatch?: string; IfNoneMatch?: string } = {}): Promise<void> {
    await r2Client().send(
      new PutObjectCommand({
        Bucket: this.jsonBucket,
        Key: checkKey(key),
        Body: JSON.stringify(value),
        ContentType: "application/json",
        CacheControl: "no-store",
        ...cond,
      }),
    );
  }

  async putJson(key: string, value: unknown): Promise<void> {
    await this.writeJson(key, value);
  }

  async createJson(key: string, value: unknown): Promise<boolean> {
    try {
      await this.writeJson(key, value, { IfNoneMatch: "*" });
      return true;
    } catch (e) {
      if (isConflict(e)) return false;
      throw e;
    }
  }

  async updateJson<T>(key: string, fn: (cur: T | null) => T | undefined): Promise<T | null> {
    for (let i = 0; i < UPDATE_TRIES; i++) {
      const o = await this.readObject(this.jsonBucket, key); // throws on an outage: never "empty"
      const cur = o ? (JSON.parse(new TextDecoder().decode(o.body)) as T) : null;
      const next = fn(cur);
      if (next === undefined) return cur;
      try {
        await this.writeJson(key, next, o?.etag ? { IfMatch: o.etag } : { IfNoneMatch: "*" });
        return next;
      } catch (e) {
        if (!isConflict(e)) throw e;
        await new Promise((r) => setTimeout(r, 50 * 2 ** i + Math.floor(Math.random() * 50)));
      }
    }
    throw new Error(`The voice store was busy (${key}) — try again.`);
  }

  async putBytes(key: string, data: Uint8Array | ArrayBuffer, contentType = "audio/mpeg"): Promise<void> {
    const bytes = Buffer.from(data instanceof Uint8Array ? data : new Uint8Array(data));
    if (this.mediaBucket === R2_BUCKET()) await putBytesToR2(checkKey(key), bytes, contentType);
    else
      await r2Client().send(
        new PutObjectCommand({ Bucket: this.mediaBucket, Key: checkKey(key), Body: bytes, ContentType: contentType }),
      );
  }

  async getBytes(key: string): Promise<Uint8Array | null> {
    return (await this.readObject(this.mediaBucket, key))?.body ?? null;
  }

  async delete(key: string): Promise<void> {
    throw new Error(`The voice store never deletes (${checkKey(key)}): originals are sacred.`);
  }
}
