import {
  DeleteObjectsCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

// Shared server-side R2 (S3) client. Lazy singleton like everywhere else.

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

export const R2_BUCKET = () => process.env.R2_BUCKET ?? "realstagram";
export const R2_PUBLIC = () =>
  (process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai").replace(/\/$/, "");

/**
 * Stream a remote URL into R2 (multipart under the hood — handles 100 MB+
 * TikTok videos without buffering the whole file). Returns the public URL
 * and byte count. Throws on non-2xx (expired CDN URLs surface as 403).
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
    },
  });
  await upload.done();
  const len = Number(res.headers.get("content-length"));
  return { url: `${R2_PUBLIC()}/${key}`, bytes: Number.isFinite(len) && len > 0 ? len : 0 };
}

/** HEAD an object — null if it doesn't exist. */
export async function headObject(key: string): Promise<{ bytes: number; contentType: string } | null> {
  try {
    const res = await r2Client().send(new HeadObjectCommand({ Bucket: R2_BUCKET(), Key: key }));
    return { bytes: res.ContentLength ?? 0, contentType: res.ContentType ?? "" };
  } catch {
    return null;
  }
}

/**
 * Delete every object under a prefix (carousel removal). Prefix MUST be a
 * fully-scoped path (carousels/{userId}/…) — the caller owns that guarantee.
 * Returns how many objects were deleted.
 */
export async function deletePrefix(prefix: string): Promise<number> {
  if (!prefix || prefix.includes("..") || !prefix.endsWith("/")) {
    throw new Error("bad prefix");
  }
  let deleted = 0;
  let token: string | undefined;
  do {
    const page = await r2Client().send(
      new ListObjectsV2Command({
        Bucket: R2_BUCKET(),
        Prefix: prefix,
        ContinuationToken: token,
      }),
    );
    const keys = (page.Contents ?? []).map((o) => ({ Key: o.Key! })).filter((k) => k.Key);
    if (keys.length) {
      await r2Client().send(
        new DeleteObjectsCommand({ Bucket: R2_BUCKET(), Delete: { Objects: keys } }),
      );
      deleted += keys.length;
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return deleted;
}
