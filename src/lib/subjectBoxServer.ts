// SA1 (server): a stored picture's SubjectBox (lib/subjectBox.ts), measured on its 400 px variant (thumb.thumbUrl — the
// same one the sheet's tiles load first, so the edge has it): 400 px wide is ¼ % of precision, a few KB to read. Read-only:
// nothing is written, the stored file is never touched. Remembered per server instance (a stored URL's file never changes).
import sharp from "sharp";
import { isOwnStorageUrl } from "@/lib/media";
import { alphaBox, type SubjectBox } from "@/lib/subjectBox";
import { thumbUrl } from "@/lib/thumb";

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const KEEP = 2000;
const seen = new Map<string, SubjectBox>();

/** the box, or null when the URL is not our storage's picture or cannot be read */
export async function measureSubject(url: string): Promise<SubjectBox | null> {
  if (!isOwnStorageUrl(url) || /\.(mp4|webm|mov)(\?|$)/i.test(url)) return null;
  const hit = seen.get(url);
  if (hit) return hit;
  const res = await fetch(thumbUrl(url, 400), { signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null);
  if (!res?.ok) return null;
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES) return null;
  try {
    const { data, info } = await sharp(bytes, { limitInputPixels: 40_000_000 }).raw().toBuffer({ resolveWithObject: true });
    const box = alphaBox(data, info.width, info.height, info.channels);
    if (seen.size >= KEEP) seen.delete(seen.keys().next().value as string);
    seen.set(url, box);
    return box;
  } catch {
    return null;
  }
}
