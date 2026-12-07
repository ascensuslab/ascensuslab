import { CopyObjectCommand, DeleteObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { BRAND, storageBase } from "@/lib/brand";
import { bareType, isStorableType } from "@/lib/mediaTypes";
import { DEFAULT_EXT, EXT_BY_TYPE, type ModelKind } from "@/lib/models/types";

// Shared server-side R2 (S3) client. Lazy singleton like everywhere else.
// Every object a SERVER writer puts carries IMMUTABLE_CACHE — keys are unique (ids, timestamps) and never rewritten
// (originals are sacred), so the browser and the edge may keep them for a year. Not on presigned PUTs: the signer makes
// Cache-Control a signed header, so the browser / the MCP agent would have to send it byte for byte (and the bucket's
// CORS allow it) — the edge's Cache Rule covers those objects.
// The public bucket is served on the app's own site, so its writers here take only STORABLE types (lib/mediaTypes: the
// media allowlist + the app's zip / JSON / glb) — putBytesToR2 and streamUrlToR2 refuse anything else (nothing written);
// mirrorUrlToR2 never stores a provider's other type (mirrorFileType: an SVG / HTML / text answer is stored as its
// extension's media type).
// presignSigning(): the presigned PUT's Content-Type becomes a SIGNED header (the presigner leaves it unsigned by
// default, so a client could PUT text/html on a URL signed for image/png).

let _s3: S3Client | null = null;
export function r2Client(): S3Client {
  if (!_s3) {
    _s3 = new S3Client({
      region: "auto",
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY ?? "",
      },
    });
  }
  return _s3;
}

/** getSignedUrl's options that SIGN the Content-Type of a presigned PUT (see the header): the PUT must send exactly the
 *  type it was signed for. A fresh Set per call (the presigner mutates its option sets). */
export const presignSigning = (): { signableHeaders: Set<string> } => ({ signableHeaders: new Set(["content-type"]) });

/** The last guard (see the header): throws unless `contentType` may be stored in the public bucket. → the bare type */
export function storableTypeOrThrow(contentType: unknown, key: string): string {
  if (!isStorableType(contentType)) {
    throw new Error(`not stored: ${bareType(contentType) || "a file with no type"} is not taken on our storage (${key.split("/").pop()})`);
  }
  return bareType(contentType);
}

/** Cache-Control on every object a server writer puts (see the header). */
export const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";

// The bucket defaults follow the brand's slug (docs/BRAND.md); R2_PUBLIC is THE server source of the storage base
// (brand.ts storageBase: the env's, else BRAND.storageUrl) — code that also runs in the browser reads storageBase.
export const R2_BUCKET = () => process.env.R2_BUCKET ?? BRAND.slug;
export const R2_PUBLIC = (): string => storageBase();
/** The PRIVATE bucket (no public domain) — the nightly database dumps live here, never in R2_BUCKET(), which is served
 *  publicly (docs/BACKUP.md). Same account, same key. */
export const R2_BACKUP_BUCKET = () => process.env.R2_BACKUP_BUCKET ?? `${BRAND.slug}-internal`;

/**
 * Stream a remote URL into R2 (multipart under the hood — handles 100 MB+
 * TikTok videos without buffering the whole file). Returns the public URL
 * and byte count. Throws on non-2xx (expired CDN URLs surface as 403).
 * The object is immutable (IMMUTABLE_CACHE): every caller writes a key once.
 */
export async function streamUrlToR2(
  sourceUrl: string,
  key: string,
  contentType?: string,
): Promise<{ url: string; bytes: number }> {
  if (contentType !== undefined) storableTypeOrThrow(contentType, key);
  const res = await fetch(sourceUrl);
  if (!res.ok || !res.body) throw new Error(`fetch ${res.status}`);
  let type: string;
  try {
    type = storableTypeOrThrow(contentType ?? res.headers.get("content-type") ?? "", key);
  } catch (e) {
    await res.body.cancel().catch(() => {});
    throw e;
  }
  const upload = new Upload({
    client: r2Client(),
    params: {
      Bucket: R2_BUCKET(),
      Key: key,
      Body: res.body,
      ContentType: type,
      CacheControl: IMMUTABLE_CACHE,
    },
  });
  await upload.done();
  const len = Number(res.headers.get("content-length"));
  return { url: `${R2_PUBLIC()}/${key}`, bytes: Number.isFinite(len) && len > 0 ? len : 0 };
}

/** Put bytes this server already holds under `key` (a model run's `data:` input — docs/MODELS.md), immutable
 *  like every server writer. → the public URL and the byte count. Throws when the storage refuses, or when `signal`
 *  aborts first. */
export async function putBytesToR2(key: string, bytes: Buffer, contentType: string, signal?: AbortSignal): Promise<{ url: string; bytes: number }> {
  const type = storableTypeOrThrow(contentType, key);
  await r2Client().send(
    new PutObjectCommand({
      Bucket: R2_BUCKET(),
      Key: key,
      Body: bytes,
      ContentType: type,
      CacheControl: IMMUTABLE_CACHE,
    }),
    signal ? { abortSignal: signal } : undefined,
  );
  return { url: `${R2_PUBLIC()}/${key}`, bytes: bytes.length };
}

/** An object of the public bucket as a HEAD answers it, or null when there is none (404). Other failures throw. */
export type R2Head = { etag: string | null; size: number | null; lastModified: number | null; contentType: string | null };
export async function headR2(key: string): Promise<R2Head | null> {
  try {
    const h = await r2Client().send(new HeadObjectCommand({ Bucket: R2_BUCKET(), Key: key }));
    return {
      etag: h.ETag ? h.ETag.replace(/"/g, "") : null,
      size: typeof h.ContentLength === "number" ? h.ContentLength : null,
      lastModified: h.LastModified ? h.LastModified.getTime() : null,
      contentType: h.ContentType ?? null,
    };
  } catch (e) {
    const s = e as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (s?.name === "NotFound" || s?.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}

/** Server-side copy INSIDE the public bucket (S3 CopyObject — no byte passes through this server), immutable like every
 *  server writer. `ifMatch` (the source's ETag): the storage refuses when the source changed since it was read, so the
 *  bytes copied are the ones the caller named. The content type is the one given (storable only). Throws when refused. */
export async function copyInR2(srcKey: string, dstKey: string, opts: { contentType: string; ifMatch?: string | null }): Promise<{ url: string }> {
  const type = storableTypeOrThrow(opts.contentType, dstKey);
  await r2Client().send(
    new CopyObjectCommand({
      Bucket: R2_BUCKET(),
      Key: dstKey,
      CopySource: `${R2_BUCKET()}/${srcKey.split("/").map(encodeURIComponent).join("/")}`,
      ...(opts.ifMatch ? { CopySourceIfMatch: `"${opts.ifMatch}"` } : {}),
      MetadataDirective: "REPLACE",
      ContentType: type,
      CacheControl: IMMUTABLE_CACHE,
    }),
  );
  return { url: `${R2_PUBLIC()}/${dstKey}` };
}

/** extension → the content type it names (EXT_BY_TYPE turned round; the first type wins: mp3 → audio/mpeg) */
const TYPE_BY_EXT: Record<string, string> = Object.entries(EXT_BY_TYPE).reduce<Record<string, string>>((m, [type, ext]) => {
  m[ext] ??= type;
  return m;
}, {});
/** the content types that say nothing about the file */
const VAGUE_TYPES = new Set(["", "application/octet-stream", "binary/octet-stream", "application/binary"]);

/** A mirrored output's extension and stored content type (pure — the golden pins it): a content type EXT_BY_TYPE knows →
 *  its extension; octet-stream / unknown → the URL path's extension when it is a known one ("jpeg" = "jpg") → else the
 *  kind's default (DEFAULT_EXT). The stored type is the declared one unless it says nothing (octet-stream), then the
 *  extension's — so the browser renders a picture as a picture. A declared type that is not STORABLE (image/svg+xml,
 *  text/html, …) is never kept — the extension's type stands in (an SVG answer for a picture model is stored as
 *  output_0.png, image/png: inert). */
export function mirrorFileType(declared: string, url: string, kind: ModelKind): { ext: string; contentType: string } {
  const type = declared.split(";")[0].trim().toLowerCase();
  let ext = EXT_BY_TYPE[type];
  if (!ext) {
    let path = "";
    try {
      path = new URL(url).pathname;
    } catch {
      /* not a URL: no extension to read */
    }
    const fromPath = /\.([a-z0-9]{1,5})$/i.exec(path)?.[1]?.toLowerCase();
    const known = fromPath === "jpeg" ? "jpg" : fromPath;
    ext = known && TYPE_BY_EXT[known] ? known : DEFAULT_EXT[kind];
  }
  return { ext, contentType: VAGUE_TYPES.has(type) || !isStorableType(type) ? (TYPE_BY_EXT[ext] ?? "application/octet-stream") : type };
}

/** Mirror a model run's output to `<keyBase>.<ext>` (the settle's `<r2_prefix>/output_<i>` — docs/MODELS.md):
 *  fetch, read the content type, pick the extension (mirrorFileType), stream it in like streamUrlToR2 (multipart,
 *  never buffered whole, never re-encoded), immutable. `bytes` = what was streamed, counted. Throws on a non-2xx
 *  (an expired output URL surfaces as 403) or a storage failure — the settle keeps the row in flight. */
export async function mirrorUrlToR2(
  url: string,
  keyBase: string,
  kind: ModelKind,
): Promise<{ url: string; key: string; contentType: string; bytes: number }> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`fetch ${res.status}`);
  const { ext, contentType } = mirrorFileType(res.headers.get("content-type") ?? "", url, kind);
  const key = `${keyBase}.${ext}`;
  try {
    storableTypeOrThrow(contentType, key);
  } catch (e) {
    await res.body.cancel().catch(() => {});
    throw e;
  }
  const put = await streamBodyToR2(res.body, key, contentType);
  return { url: put.url, key, contentType, bytes: put.bytes };
}

/** Stream a body this server holds open (a provider's response) into R2 under `key` — multipart under the hood, never
 *  buffered whole, never re-encoded, immutable. The object exists only once the upload completes: a function killed
 *  mid-stream leaves no half object under `key` (the bucket expires the stray parts). `signal`: aborting it aborts the
 *  upload (its parts dropped, nothing under `key`) and the call throws. `bytes` = what was streamed, counted. Throws
 *  when the type is not storable (the body cancelled, nothing written) or the storage refuses. */
export async function streamBodyToR2(
  body: ReadableStream<Uint8Array>,
  key: string,
  contentType: string,
  signal?: AbortSignal,
): Promise<{ url: string; bytes: number }> {
  let type: string;
  try {
    type = storableTypeOrThrow(contentType, key);
  } catch (e) {
    await body.cancel().catch(() => {});
    throw e;
  }
  let bytes = 0;
  const counted = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) {
        bytes += chunk.byteLength;
        ctl.enqueue(chunk);
      },
    }),
  );
  const upload = new Upload({
    client: r2Client(),
    params: { Bucket: R2_BUCKET(), Key: key, Body: counted, ContentType: type, CacheControl: IMMUTABLE_CACHE },
  });
  const stop = () => void upload.abort().catch(() => {});
  if (signal?.aborted) {
    await body.cancel().catch(() => {});
    throw signal.reason ?? new Error("aborted");
  }
  signal?.addEventListener("abort", stop, { once: true });
  try {
    await upload.done();
  } finally {
    signal?.removeEventListener("abort", stop);
  }
  return { url: `${R2_PUBLIC()}/${key}`, bytes };
}

// ── any-bucket helpers (docs/BACKUP.md) ──
// The writers above all target the public bucket. The nightly backup writes to R2_BACKUP_BUCKET() and prunes its own
// old dumps there, so these take the bucket explicitly. Same client, same key.

/** Put bytes under `key` in `bucket`. No IMMUTABLE_CACHE: a backup key (backups/<date>/<table>.jsonl.gz) is
 *  rewritten when the cron runs twice in a day, and the bucket has no public domain to cache at. */
export async function putBytesToBucket(bucket: string, key: string, bytes: Buffer, contentType: string): Promise<{ key: string; bytes: number }> {
  await r2Client().send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: contentType || "application/octet-stream" }),
  );
  return { key, bytes: bytes.length };
}

/** Every key under `prefix` in `bucket`, page by page (ListObjectsV2's continuation token). */
export async function listKeys(bucket: string, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  for (let page = 0; page < 10_000; page++) {
    const out = await r2Client().send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, MaxKeys: 1000, ContinuationToken: token }),
    );
    for (const o of out.Contents ?? []) if (o.Key) keys.push(o.Key);
    if (!out.IsTruncated || !out.NextContinuationToken) return keys;
    token = out.NextContinuationToken;
  }
  throw new Error("the listing never ended");
}

/** Delete `keys` from `bucket`, one DeleteObject each (a prune deletes one day's ≈ 20 objects; the batch call's
 *  checksum headers buy nothing at that size). REFUSES the public bucket: originals are sacred (CLAUDE.md) and
 *  nothing in the app deletes from it — only the backup prune deletes, and only its own dumps. → the count. */
export async function deleteKeys(bucket: string, keys: string[]): Promise<number> {
  if (bucket === R2_BUCKET()) throw new Error("deleteKeys refuses the public bucket");
  let n = 0;
  for (const key of keys) {
    await r2Client().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    n++;
  }
  return n;
}
