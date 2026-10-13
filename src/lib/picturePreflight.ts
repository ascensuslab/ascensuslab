// Picture pre-flight (Hairline E3, 2026-10-12 — docs/HAIRLINE_2026-10.md §5.5 (10): "pre-flight checks before paid
// steps (picture ≥ 240 px, formats) in validate_workflow and save_to_wardrobe"). A picture too small or in a format the
// paid models refuse failed only AFTER the money path had started (the prompt written, the row made); this answers it
// first, in words, from the file's first bytes. SERVER ONLY (it fetches).
//   sniffPicture(bytes)   the format and the pixel size from the header alone (JPEG SOF, PNG IHDR, WebP VP8 / VP8L /
//                         VP8X, GIF) — pure; AVIF / HEIC: the format only
//   pictureProblem(f, w)  the sentence refusing it, or null: a format outside PICTURE_FORMATS, a size under
//                         PICTURE_MIN_PX on either side, a header that is not a picture. Never "fixed" for the caller:
//                         nothing is converted or upscaled silently (originals are sacred; the owner picks a better one)
//   probePicture(url)     one Range read (≤ 2 MB) of one of OUR storage files → its facts; anything else → null
// Used by: the workflow validation (validate.ts rule 13, the pictures a PAID step would be sent), the MCP's
// save_to_wardrobe and character_asset_add (the Library / character-asset path: refused, nothing written), and the
// Library's own upload route can call checkLibraryPicture (src/lib/wardrobeServer.ts) the same way.
import { isOwnStorageUrl } from "@/lib/media";

/** The smallest side a picture may have before a paid step (the models' own floor; Wan refuses under 240). */
export const PICTURE_MIN_PX = 240;
/** The picture formats every paid model of ours takes. */
export const PICTURE_FORMATS = ["jpeg", "png", "webp"] as const;
export type PictureFormat = (typeof PICTURE_FORMATS)[number] | "gif" | "avif" | "heic";
export type PictureFacts = { format: PictureFormat | null; width: number | null; height: number | null };
/** how much of the file the probe reads: the header of every format above (a JPEG's SOF can sit behind its EXIF / ICC) */
export const PROBE_BYTES = 2 * 1024 * 1024;

const NAMES: Record<PictureFormat, string> = { jpeg: "JPEG", png: "PNG", webp: "WebP", gif: "GIF", avif: "AVIF", heic: "HEIC" };

function jpegSize(b: Buffer): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1];
    if (m === 0xff) {
      i++;
      continue;
    }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = b.readUInt16BE(i + 2);
    // SOF0–SOF15, less DHT (C4), JPG (C8) and DAC (CC)
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    if (m === 0xda) return null; // the scan began without a frame header
    i += 2 + len;
  }
  return null;
}

/** The format and size from a file's first bytes (pure). Unknown → all null. */
export function sniffPicture(b: Buffer): PictureFacts {
  const none: PictureFacts = { format: null, width: null, height: null };
  if (b.length < 12) return none;
  if (b[0] === 0xff && b[1] === 0xd8) {
    const s = jpegSize(b);
    return { format: "jpeg", width: s?.width ?? null, height: s?.height ?? null };
  }
  if (b.readUInt32BE(0) === 0x89504e47 && b.length >= 24) return { format: "png", width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.toString("latin1", 0, 4) === "GIF8") return { format: "gif", width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP" && b.length >= 30) {
    const chunk = b.toString("latin1", 12, 16);
    if (chunk === "VP8 ") return { format: "webp", width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") {
      const [b0, b1, b2, b3] = [b[21], b[22], b[23], b[24]];
      return { format: "webp", width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
    }
    if (chunk === "VP8X") return { format: "webp", width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    return { format: "webp", width: null, height: null };
  }
  const brand = b.toString("latin1", 4, 12);
  if (brand === "ftypavif" || brand === "ftypavis") return { format: "avif", width: null, height: null };
  if (/^ftyp(heic|heix|mif1|msf1)$/.test(brand)) return { format: "heic", width: null, height: null };
  return none;
}

/** The sentence refusing this picture before a paid step, or null = fine. `what` names it ("The picture", "face"). */
export function pictureProblem(f: PictureFacts | null, what = "The picture"): string | null {
  if (!f || !f.format) return `${what} is not a picture we can read (JPEG, PNG or WebP).`;
  if (!(PICTURE_FORMATS as readonly string[]).includes(f.format)) {
    return `${what} is ${NAMES[f.format]}; the models take JPEG, PNG or WebP — save it as one of those first. Nothing was converted.`;
  }
  if (f.width === null || f.height === null) return `${what}'s size could not be read from the file (a damaged ${NAMES[f.format]}?).`;
  if (f.width < PICTURE_MIN_PX || f.height < PICTURE_MIN_PX) {
    return (
      `${what} is ${f.width} × ${f.height} px; a picture must be at least ${PICTURE_MIN_PX} × ${PICTURE_MIN_PX} px. ` +
      "It is never upscaled for you — use a larger one."
    );
  }
  return null;
}

type Probe = (url: string) => Promise<PictureFacts | null>;
let probeOverride: Probe | null = null;
/** The goldens' stand-in for the network (null = the real read again). */
export function setPictureProbe(fn: Probe | null): void {
  probeOverride = fn;
}

/** The first bytes of one of OUR storage files → its facts; not ours → null (never fetched). A fetch that fails throws. */
export async function probePicture(url: string, fetcher: typeof fetch = fetch): Promise<PictureFacts | null> {
  if (probeOverride) return probeOverride(url);
  if (!isOwnStorageUrl(url)) return null;
  const res = await fetcher(url, { headers: { Range: `bytes=0-${PROBE_BYTES - 1}` }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // a server that ignores Range sends the whole file: read only the head, then stop
  const chunks: Buffer[] = [];
  let seen = 0;
  const reader = res.body?.getReader();
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      seen += value.byteLength;
      if (seen >= PROBE_BYTES) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  }
  return sniffPicture(Buffer.concat(chunks, seen).subarray(0, PROBE_BYTES));
}
