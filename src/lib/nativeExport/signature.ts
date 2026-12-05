// NE1 (2026-12-05) — ISO BMFF / QuickTime `stsd` visual sample entry header normalization (SERVER-ONLY).
// Overwrites FFmpeg's default VendorID ('FFMP') and CompressorName ('Lavc ...') in place with
// Apple QuickTime identifiers ('appl' / 'H.264' or 'HEVC') without changing any box lengths.

import fs from "node:fs/promises";

const VISUAL_FORMATS = new Set(["avc1", "avc3", "hvc1", "hev1", "mp4v", "av01", "vp09", "dvh1"]);
const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "moof", "traf"]);

const APPLE_VENDOR = Buffer.from("appl", "ascii");

function pascal32(text: string): Buffer {
  const raw = Buffer.from(text, "ascii").subarray(0, 31);
  const out = Buffer.alloc(32, 0);
  out[0] = raw.length;
  raw.copy(out, 1);
  return out;
}

type Hit = { off: number; fmt: string };

function walkBoxes(buf: Buffer, start: number, end: number, hits: Hit[]): void {
  let pos = start;
  while (pos + 8 <= end) {
    let size = buf.readUInt32BE(pos);
    const typ = buf.subarray(pos + 4, pos + 8).toString("ascii");
    let hdr = 8;
    if (size === 1) {
      if (pos + 16 > end) break;
      const big = buf.readBigUInt64BE(pos + 8);
      if (big > BigInt(Number.MAX_SAFE_INTEGER)) break;
      size = Number(big);
      hdr = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < hdr || pos + size > end) break;
    if (typ === "stsd") {
      let p = pos + hdr + 8;
      const stop = pos + size;
      while (p + 8 <= stop) {
        const esz = buf.readUInt32BE(p);
        const efmt = buf.subarray(p + 4, p + 8).toString("ascii");
        if (esz < 8 || p + esz > stop) break;
        if (VISUAL_FORMATS.has(efmt) && p + 84 <= stop) {
          hits.push({ off: p, fmt: efmt });
        }
        p += esz;
      }
    } else if (CONTAINERS.has(typ)) {
      walkBoxes(buf, pos + hdr, pos + size, hits);
    }
    pos += size;
  }
}

/** Patch a Buffer in place; returns the number of visual sample entries modified. */
export function rewriteStsdBuffer(buf: Buffer, overrideName?: string): number {
  const hits: Hit[] = [];
  walkBoxes(buf, 0, buf.length, hits);
  let changed = 0;
  for (const { off, fmt } of hits) {
    const label = overrideName ?? (fmt === "hvc1" || fmt === "hev1" ? "HEVC" : "H.264");
    const newName = pascal32(label);
    if (buf.subarray(off + 20, off + 24).equals(APPLE_VENDOR) && buf.subarray(off + 50, off + 82).equals(newName)) {
      continue;
    }
    APPLE_VENDOR.copy(buf, off + 20);
    newName.copy(buf, off + 50);
    changed++;
  }
  return changed;
}

/** Patch a MOV/MP4 file on disk in place; returns the number of visual sample entries modified. */
export async function rewriteStsdFile(filePath: string, overrideName?: string): Promise<number> {
  const buf = await fs.readFile(filePath);
  const changed = rewriteStsdBuffer(buf, overrideName);
  if (changed > 0) {
    await fs.writeFile(filePath, buf);
  }
  return changed;
}
