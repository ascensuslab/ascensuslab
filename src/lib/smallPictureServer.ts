// SERVER ONLY — CF1: makes a stored picture's small copy (smallPicture.ts has the why and the key). The original is read
// from the bucket and never written; the copy is put under `small/…`, immutable like every server write.
import { GetObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { R2_BUCKET, putBytesToR2, r2Client } from "@/lib/r2";
import { isPictureKey, smallKeyOf, type SmallWidth } from "@/lib/smallPicture";

/** an original past this is not read into memory (the largest stored picture is ≈ 30 MB) */
const MAX_BYTES = 60 * 1024 * 1024;
const MAX_PIXELS = 120_000_000;
const S3_TIMEOUT_MS = 20_000;
const QUALITY = 78;

export type SmallAnswer = { ok: true; bytes: Buffer } | { ok: false; status: 400 | 404 | 413 | 502; error: string };

/** the picture `width` px wide (never enlarged), upright, its transparency kept */
export const shrink = (bytes: Uint8Array, width: SmallWidth): Promise<Buffer> =>
  sharp(bytes, { limitInputPixels: MAX_PIXELS }).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: QUALITY }).toBuffer();

const missing = (e: unknown): boolean => {
  const s = e as { name?: string; $metadata?: { httpStatusCode?: number } };
  return s?.name === "NoSuchKey" || s?.name === "NotFound" || s?.$metadata?.httpStatusCode === 404;
};

/** Make and store `key`'s small copy → its bytes. Never throws: the caller shows the original instead. A copy that was made
 *  but could not be stored is still answered (the next view makes it again). */
export async function makeSmallPicture(key: string, width: SmallWidth): Promise<SmallAnswer> {
  if (!isPictureKey(key)) return { ok: false, status: 400, error: "not a stored picture" };
  let original: Uint8Array;
  try {
    const got = await r2Client().send(new GetObjectCommand({ Bucket: R2_BUCKET(), Key: key }), { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) });
    if ((got.ContentLength ?? 0) > MAX_BYTES) return { ok: false, status: 413, error: "the picture is too big" };
    if (!got.Body) return { ok: false, status: 404, error: "no such picture" };
    original = await got.Body.transformToByteArray();
  } catch (e) {
    if (missing(e)) return { ok: false, status: 404, error: "no such picture" };
    console.error(`small picture: ${key} was not read: ${e instanceof Error ? e.message : e}`);
    return { ok: false, status: 502, error: "the picture was not read" };
  }
  let bytes: Buffer;
  try {
    bytes = await shrink(original, width);
  } catch (e) {
    console.error(`small picture: ${key} at ${width} px was not made: ${e instanceof Error ? e.message : e}`);
    return { ok: false, status: 502, error: "the small picture was not made" };
  }
  try {
    await putBytesToR2(smallKeyOf(key, width), bytes, "image/webp", AbortSignal.timeout(S3_TIMEOUT_MS));
  } catch (e) {
    console.error(`small picture: ${key} at ${width} px was not stored: ${e instanceof Error ? e.message : e}`);
  }
  return { ok: true, bytes };
}
