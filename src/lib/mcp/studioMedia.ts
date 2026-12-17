// What Claude sees of the Studio's inputs (MC1): each picture as a small JPEG, each video as a few frames — previews made
// in memory for the answer only; the stored files are never changed (originals are sacred). Only our own storage is read
// (the account's files or a shared Trending copy — storagePath.isOwnStorageFile); anything else is answered by its URL.
// SERVER ONLY.

import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { R2_PUBLIC } from "@/lib/r2";
import { isOwnStorageFile } from "@/lib/storagePath";

/** the long edge of a preview: enough for Claude to read a face, an outfit, a room */
const PREVIEW_EDGE = 1280;
const FRAME_EDGE = 1024;
/** frames per video, spread over its length */
export const VIDEO_FRAMES = 4;
const FETCH_TIMEOUT_MS = 20_000;
const FFMPEG_TIMEOUT_MS = 30_000;
const MAX_FETCH_BYTES = 80 * 1024 * 1024;

export type Preview = { data: string; mimeType: "image/jpeg" };

/** whether the file may be read for a preview: https, on our storage, the account's own (or a shared copy) */
export function readable(url: string, owners: readonly string[]): boolean {
  return url.startsWith(`${R2_PUBLIC()}/`) && url.length <= 1000 && !url.includes("..") && isOwnStorageFile(url, owners);
}

/** one picture → a JPEG preview (base64) */
export async function picturePreview(url: string): Promise<Preview> {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`the file answered ${res.status}`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_FETCH_BYTES) throw new Error("the file is too big to look at");
  const buf = Buffer.from(await res.arrayBuffer());
  const out = await sharp(buf, { failOn: "none" }).rotate().resize(PREVIEW_EDGE, PREVIEW_EDGE, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
  return { data: out.toString("base64"), mimeType: "image/jpeg" };
}

function run(args: string[]): Promise<{ out: Buffer; err: string; code: number | null }> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error("ffmpeg is not available"));
    const p = spawn(ffmpegPath, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), FFMPEG_TIMEOUT_MS);
    p.stdout.on("data", (b: Buffer) => out.push(b));
    p.stderr.on("data", (b: Buffer) => {
      if (err.length < 20_000) err += b.toString();
    });
    p.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(timer);
      resolve({ out: Buffer.concat(out), err, code });
    });
  });
}

/** a video's length in seconds, from ffmpeg's header read (null = not read) */
export function durationOf(stderr: string): number | null {
  const m = stderr.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** a video's length in seconds (one header read; null = not read) — the Studio's Duration "Auto" reads it the same way */
export async function videoSeconds(url: string): Promise<number | null> {
  return durationOf((await run(["-hide_banner", "-i", url])).err);
}

/** the seconds to take frames at: spread over the length, never the very first or last frame */
export function frameTimes(seconds: number | null, n = VIDEO_FRAMES): number[] {
  if (!seconds || seconds <= 0) return [0];
  return Array.from({ length: n }, (_, i) => Math.round(((seconds * (i + 0.5)) / n) * 100) / 100);
}

/** one video → its length and VIDEO_FRAMES JPEG frames (base64), each with its second */
export async function videoFrames(url: string): Promise<{ seconds: number | null; frames: (Preview & { at: number })[] }> {
  const head = await run(["-hide_banner", "-i", url]);
  const seconds = durationOf(head.err);
  const frames = await Promise.all(
    frameTimes(seconds).map(async (at) => {
      const r = await run(["-hide_banner", "-loglevel", "error", "-ss", String(at), "-i", url, "-frames:v", "1", "-vf", `scale='min(${FRAME_EDGE},iw)':-2`, "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "4", "pipe:1"]);
      if (r.code !== 0 || !r.out.length) return null;
      return { at, data: r.out.toString("base64"), mimeType: "image/jpeg" as const };
    }),
  );
  return { seconds, frames: frames.filter((f): f is Preview & { at: number } => !!f) };
}
