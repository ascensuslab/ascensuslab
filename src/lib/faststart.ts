// SERVER ONLY — lossless MP4 faststart (moves the moov atom to byte 0 so browsers start playing on the first 64 KB
// range request instead of seeking to the end of a 7–15 MB file) + fire-and-forget Cloudflare thumb warming on settle.

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import type { ModelKind } from "@/lib/models/types";
import { posterUrlOf } from "@/lib/poster";
import { mirrorFileType, putBytesToR2, streamBodyToR2 } from "@/lib/r2";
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

/** The buffered copy's limits (mirrorVideoToR2). `bufferedMs` covers the request AND reading the body. A golden
 *  shortens it to run in milliseconds; nothing else writes it. */
export const videoMirrorLimits = { bufferedMs: 45_000, maxBufferedBytes: FASTSTART_MAX_BYTES };

/** Where a mirrored video goes: a fixed key and type (a Wan / upscale row's output_0.mp4), or a model run's
 *  `<keyBase>.<ext>` with the extension and type read from the provider's answer (mirrorFileType). */
export type VideoMirrorTarget = { key: string; contentType: string } | { keyBase: string; kind: ModelKind };
export type VideoMirror = {
  url: string;
  key: string;
  contentType: string;
  bytes: number;
  /** buffered = read whole, faststart remux when the file needs it; streamed = the provider's bytes piped through
   *  (no or a large Content-Length); fallback = the buffered copy failed, the provider's bytes streamed instead */
  via: "buffered" | "streamed" | "fallback";
};

/** THE copy of a finished provider video to OUR storage (both Atlas settles, NE-5). The faststart remux is an
 *  optimisation only, never a condition of saving a paid result:
 *    - a provider answer that is not 2xx throws at once (the settle keeps the row in flight; nothing is retried here);
 *    - no Content-Length, an unreadable one, or over maxBufferedBytes → the open body is streamed as is (no remux);
 *    - otherwise the body is read whole under `bufferedMs`, remuxed when its moov sits at the end (an mp4 only), put;
 *    - ANY failure of that buffered copy (time-out, body read, put) → the provider's file is fetched again and streamed
 *      to the SAME key in the same attempt. Only a failure of that stream throws.
 *  Nothing reaches the key before an upload completes, so a function killed mid-way leaves no half object; the row
 *  stays in flight and the next settle (webhook retry / reconcile) copies it again. */
export async function mirrorVideoToR2(url: string, target: VideoMirrorTarget): Promise<VideoMirror> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new Error(`the download took over ${videoMirrorLimits.bufferedMs / 1000} s`)), videoMirrorLimits.bufferedMs);
  let firstError: unknown;
  try {
    let res: Response | null = null;
    try {
      res = await fetch(url, { signal: ctl.signal });
    } catch (e) {
      firstError = e; // no answer at all (network, time-out before the headers): the streamed copy below tries once more
    }
    if (res) {
      if (!res.ok || !res.body) {
        await res.body?.cancel().catch(() => {});
        throw new Error(`fetch ${res.status}`);
      }
      const { key, contentType } = targetOf(target, res, url);
      const len = Number(res.headers.get("content-length") ?? "");
      if (!(Number.isFinite(len) && len > 0 && len <= videoMirrorLimits.maxBufferedBytes)) {
        clearTimeout(timer); // the stream has no time limit but the function's own
        const put = await streamBodyToR2(res.body, key, contentType);
        return { url: put.url, key, contentType, bytes: put.bytes, via: "streamed" };
      }
      try {
        const raw = Buffer.from(await res.arrayBuffer());
        clearTimeout(timer);
        const { buffer } = key.endsWith(".mp4") ? await ensureFaststartBuffer(raw) : { buffer: raw };
        const put = await putBytesToR2(key, buffer, contentType);
        return { url: put.url, key, contentType, bytes: put.bytes, via: "buffered" };
      } catch (e) {
        firstError = e;
      }
    }
  } finally {
    clearTimeout(timer);
  }
  // the buffered copy failed: the provider's own bytes, streamed, to the same key
  console.warn(`video mirror: the buffered copy failed (${errorWords(firstError)}); streaming the provider's file instead`);
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {});
    throw new Error(`fetch ${res.status}`);
  }
  const { key, contentType } = targetOf(target, res, url);
  const put = await streamBodyToR2(res.body, key, contentType);
  return { url: put.url, key, contentType, bytes: put.bytes, via: "fallback" };
}

function targetOf(target: VideoMirrorTarget, res: Response, url: string): { key: string; contentType: string } {
  if ("key" in target) return target;
  const { ext, contentType } = mirrorFileType(res.headers.get("content-type") ?? "", url, target.kind);
  return { key: `${target.keyBase}.${ext}`, contentType };
}

function errorWords(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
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
