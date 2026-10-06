import { S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

// Shared server-side R2 (S3) client. Lazy singleton like everywhere else.
// 2026-10-06 (docs/INSTANT.md rule 3, "everything instant"): every object a SERVER writer puts carries
// IMMUTABLE_CACHE — keys are unique (ids, timestamps) and never rewritten (originals are sacred), so the
// browser and the edge may keep them for a year. Used by streamUrlToR2, trimServer, trending/copy and
// posterServer. Not on presigned PUTs: the signer makes Cache-Control a signed header, so the browser /
// the MCP agent would have to send it byte for byte (and the bucket's CORS allow it) — the edge's Cache
// Rule covers those objects.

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

/** Cache-Control on every object a server writer puts (see the header). */
export const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";

export const R2_BUCKET = () => process.env.R2_BUCKET ?? "realstagram";
export const R2_PUBLIC = () =>
  (process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai").replace(/\/$/, "");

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
  const res = await fetch(sourceUrl);
  if (!res.ok || !res.body) throw new Error(`fetch ${res.status}`);
  const upload = new Upload({
    client: r2Client(),
    params: {
      Bucket: R2_BUCKET(),
      Key: key,
      Body: res.body,
      ContentType: contentType ?? res.headers.get("content-type") ?? "application/octet-stream",
      CacheControl: IMMUTABLE_CACHE,
    },
  });
  await upload.done();
  const len = Number(res.headers.get("content-length"));
  return { url: `${R2_PUBLIC()}/${key}`, bytes: Number.isFinite(len) && len > 0 ? len : 0 };
}
