// SERVER ONLY — lossless MP4 faststart (moves the moov atom to byte 0 so browsers start playing on the first 64 KB
// range request instead of seeking to the end of a 7–15 MB file) + fire-and-forget Cloudflare thumb warming on settle.

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { posterUrlOf } from "@/lib/poster";
import { thumbUrl } from "@/lib/thumb";

const FASTSTART_MAX_BYTES = 60 * 1024 * 1024;
const FASTSTART_TIMEOUT_MS = 15_000;
const WARM_ACCEPT = "image/avif,image/webp,image/apng,image/*,*/*;q=0.8";

/** Walk top-level ISO BMFF MP4 boxes: returns true when `moov` appears before `mdat` (already faststart). Pure. */
export function hasFaststartMoov(buf: Buffer): boolean {
  let offset = 0;
  const len = buf.length;
  while (offset + 8 <= len) {
    let size = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "moov") return true;
    if (type === "mdat") return false;
    if (size === 1) {
      if (offset + 16 > len) return false;
      const hi = buf.readUInt32BE(offset + 8);
      const lo = buf.readUInt32BE(offset + 12);
      size = hi * 4294967296 + lo;
      if (size < 16) return false;
    } else if (size === 0) {
      return false;
    } else if (size < 8) {
      return false;
    }
    offset += size;
  }
  return false;
}

/** Lossless remux (`ffmpeg -c copy -movflags +faststart`) when `moov` sits after `mdat`. Never throws; falls back to
 *  the original buffer on any failure or if already faststart. */
export async function ensureFaststartBuffer(buf: Buffer): Promise<{ buffer: Buffer; remuxed: boolean }> {
  if (!ffmpegPath || buf.length < 32 || buf.length > FASTSTART_MAX_BYTES || hasFaststartMoov(buf)) {
    return { buffer: buf, remuxed: false };
  }
  const id = randomUUID();
  const inPath = join(tmpdir(), `fs-in-${id}.mp4`);
  const outPath = join(tmpdir(), `fs-out-${id}.mp4`);
  try {
    await fs.writeFile(inPath, buf);
    const ok = await new Promise<boolean>((resolve) => {
      const p = spawn(
        ffmpegPath as string,
        [
          "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
          "-protocol_whitelist", "file",
          "-f", "mov,mp4,m4a,3gp,3g2,mj2",
          "-i", inPath,
          "-c", "copy",
          "-movflags", "+faststart",
          outPath,
        ],
        { stdio: ["ignore", "ignore", "pipe"] },
      );
      const timer = setTimeout(() => {
        p.kill("SIGKILL");
        resolve(false);
      }, FASTSTART_TIMEOUT_MS);
      p.on("error", () => {
        clearTimeout(timer);
        resolve(false);
      });
      p.on("close", (code) => {
        clearTimeout(timer);
        resolve(code === 0);
      });
    });
    if (!ok) return { buffer: buf, remuxed: false };
    const out = await fs.readFile(outPath);
    if (out.length > 0 && hasFaststartMoov(out)) {
      return { buffer: out, remuxed: true };
    }
    return { buffer: buf, remuxed: false };
  } catch {
    return { buffer: buf, remuxed: false };
  } finally {
    await Promise.all([fs.unlink(inPath).catch(() => {}), fs.unlink(outPath).catch(() => {})]);
  }
}

/** Fire-and-forget pre-warm of Cloudflare `/cdn-cgi/image/width=400` edge/tiered cache for newly settled outputs.
 *  Runs only on Vercel production so offline unit/golden tests never observe unexpected fetches. */
export function warmSettledThumbs(urls: readonly string[]): void {
  if (process.env.VERCEL !== "1" || !urls.length) return;
  const targets = new Set<string>();
  for (const raw of urls) {
    if (typeof raw !== "string" || !raw) continue;
    const still = posterUrlOf(raw) ?? raw;
    const th = thumbUrl(still, 400);
    if (th !== still) targets.add(th);
  }
  for (const url of [...targets].slice(0, 6)) {
    void fetch(url, { headers: { Accept: WARM_ACCEPT }, signal: AbortSignal.timeout(8_000) })
      .then((r) => r.body?.cancel().catch(() => {}))
      .catch(() => {});
  }
}
