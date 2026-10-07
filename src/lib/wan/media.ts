// Wan 3.0 — SERVER ONLY media prep (docs/WAN30_PORT.md "Slice B"): the pictures and the clip as
// Gemini gets them (analyze.py's _parts: pictures shrunk to 1024 px JPEG, a clip over 8 MB
// re-encoded to 720p), the clip's length and size (ffmpeg's own report), and the fetches of the
// user's files for /api/video.
//
// Every URL fetched here passes isOwnStorageUrl first, so the SSRF guard sits in front of every
// fetch, not only in the routes (which check too, to answer 400 before any work). Redirects are
// refused. Local paths are only ever files this server made (temp files) or, in
// scripts/wan-analysis-dryrun.mts, a run folder on this machine — never a path from a request.
// ffmpeg never auto-probes: the demuxer is forced from the file's magic bytes and only the file
// protocol is allowed, so a playlist dressed up as a clip cannot make it fetch anything (the
// same rule as /api/board/trim). Temp folders live under os.tmpdir(); callers remove them in a
// finally (dropTempDir).

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdtemp, open, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { isOwnStorageUrl } from "@/lib/media";

/** A file the user has to change (not ours, unreadable, too big, not a video) — a 400. */
export class WanMediaError extends Error {}

const CLIP_INLINE_MAX = 8 * 1024 * 1024; // analyze.py: a bigger clip is re-encoded to 720p before sending
const IMAGE_EDGE = 1024; // analyze.py: pictures go at most this big on the long edge
export const MAX_CLIP_BYTES = 200 * 1024 * 1024; // a clip of at most 14 s; more is refused mid-download
export const MAX_PICTURE_BYTES = 32 * 1024 * 1024; // = /api/upload/presign's image cap
const MAX_INLINE_CLIP_BYTES = 48 * 1024 * 1024; // never inline more than this into one Gemini request

const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
const tooBig = (what: string, max: number) => new WanMediaError(`${what} is more than ${mb(max)} MB.`);

// ── temp folders ───────────────────────────────────────────────────────────
export async function makeTempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "wan-"));
}

export async function dropTempDir(dir: string | null | undefined): Promise<void> {
  if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
}

// ── fetching the user's files (own storage only) ─────────────────────────────
async function getOwn(url: string, what: string, timeoutMs: number, maxBytes: number): Promise<Response> {
  if (!isOwnStorageUrl(url)) throw new WanMediaError(`${what} must be one of your uploaded files.`);
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw new WanMediaError(`${what} could not be fetched: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {});
    throw new WanMediaError(`${what} could not be fetched (HTTP ${res.status}).`);
  }
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body.cancel().catch(() => {});
    throw tooBig(what, maxBytes);
  }
  return res;
}

/** One of OUR storage files → its bytes and content type; more than maxBytes is refused. */
export async function fetchOwnMedia(
  url: string,
  maxBytes: number,
  what: string,
): Promise<{ bytes: Buffer; contentType: string }> {
  const res = await getOwn(url, what, 60_000, maxBytes);
  const reader = res.body!.getReader();
  const chunks: Buffer[] = [];
  let seen = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      seen += value.byteLength;
      if (seen > maxBytes) {
        await reader.cancel().catch(() => {});
        throw tooBig(what, maxBytes);
      }
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
  } catch (e) {
    if (e instanceof WanMediaError) throw e;
    throw new WanMediaError(`${what} could not be fetched: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!seen) throw new WanMediaError(`${what} is empty.`);
  return { bytes: Buffer.concat(chunks, seen), contentType: res.headers.get("content-type")?.split(";")[0].trim() ?? "" };
}

/** Stream one of OUR storage files to `dest` (a clip can be big) → bytes written + its type. */
export async function downloadOwnMedia(
  url: string,
  dest: string,
  maxBytes: number,
  what: string,
): Promise<{ bytes: number; contentType: string }> {
  const res = await getOwn(url, what, 180_000, maxBytes);
  let seen = 0;
  const cap = new Transform({
    transform(chunk: Buffer, _enc, done) {
      seen += chunk.length;
      if (seen > maxBytes) done(tooBig(what, maxBytes));
      else done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(res.body as unknown as NodeReadableStream), cap, createWriteStream(dest));
  } catch (e) {
    if (e instanceof WanMediaError) throw e;
    throw new WanMediaError(`${what} could not be downloaded: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!seen) throw new WanMediaError(`${what} is empty.`);
  return { bytes: seen, contentType: res.headers.get("content-type")?.split(";")[0].trim() ?? "" };
}

// ── ffmpeg ───────────────────────────────────────────────────────────────────
type ClipKind = "mp4" | "webm";
// the demuxer is forced — ffmpeg must never pick one from the content (see the header)
const DEMUXER: Record<ClipKind, string> = { mp4: "mov,mp4,m4a,3gp,3g2,mj2", webm: "matroska,webm" };
// ISO-BMFF (MP4 / MOV / M4V): a box type at bytes 4–8; old QuickTime files may not start with ftyp
const ISO_BOXES = new Set(["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot"]);

async function clipKind(path: string): Promise<ClipKind> {
  const fh = await open(path, "r");
  try {
    const head = Buffer.alloc(12);
    const { bytesRead } = await fh.read(head, 0, 12, 0);
    if (bytesRead >= 8 && ISO_BOXES.has(head.toString("latin1", 4, 8))) return "mp4";
    if (bytesRead >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return "webm"; // EBML: Matroska / WebM
  } finally {
    await fh.close();
  }
  throw new WanMediaError("The clip must be an MP4, MOV or WebM video.");
}

type FfmpegRun = { code: number | null; stderr: string; timedOut: boolean };

/** The /api/board/trim spawn pattern: stderr kept (its first 64 KB), SIGKILL on timeout. */
function runFfmpeg(args: string[], timeoutMs: number): Promise<FfmpegRun> {
  if (!ffmpegPath) return Promise.reject(new Error("ffmpeg binary unavailable"));
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", "ignore", "pipe"] });
    let buf = "";
    let timedOut = false;
    p.stderr.on("data", (d) => {
      if (buf.length < 65536) buf += d.toString();
    });
    const killer = setTimeout(() => {
      timedOut = true;
      p.kill("SIGKILL");
    }, timeoutMs);
    p.on("error", (e) => {
      clearTimeout(killer);
      reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      resolve({ code, stderr: buf, timedOut });
    });
  });
}

export type ClipProbe = { seconds: number; width: number | null; height: number | null; fps?: number | null };

/** `ffmpeg -i clip` with no output: ffmpeg describes the input on stderr (then exits 1 for want
 *  of an output), and that description is all we read — `Duration: HH:MM:SS.ss` and the first
 *  video stream's size (turned when the clip carries a ±90° rotation). A clip whose length
 *  cannot be read is refused: every limit (14 s, 30 s in and out) depends on it. */
export async function probeClip(path: string): Promise<ClipProbe> {
  const kind = await clipKind(path);
  const r = await runFfmpeg(
    ["-hide_banner", "-nostdin", "-protocol_whitelist", "file", "-f", DEMUXER[kind], "-i", path],
    30_000,
  );
  const d = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(r.stderr);
  const seconds = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  if (!(seconds > 0)) throw new WanMediaError("The clip's length could not be read; it may not be a playable video.");
  const v = /Stream #\d+:\d+.*?: Video: .*?, (\d{2,5})x(\d{2,5})[\s,[]/.exec(r.stderr);
  let width = v ? Number(v[1]) : null;
  let height = v ? Number(v[2]) : null;
  const rot = /displaymatrix: rotation of (-?\d+(?:\.\d+)?) degrees/.exec(r.stderr) ?? /\brotate\s*:\s*(-?\d+)/.exec(r.stderr);
  if (rot && Math.abs(Math.round(Number(rot[1]))) % 180 === 90) [width, height] = [height, width];
  // the frame rate (2026-10-07, the workflows' measure node — "…, 30 fps," or ", 29.97 tbr," in ffmpeg's stream line)
  const f = /, (\d+(?:\.\d+)?) (?:fps|tbr)\b/.exec(r.stderr);
  return { seconds, width, height, fps: f ? Number(f[1]) : null };
}

/** The clip's length in seconds (ffmpeg's Duration line). */
export async function probeClipSeconds(path: string): Promise<number> {
  return (await probeClip(path)).seconds;
}

/** analyze.py → sdwriter's shrink_clip(): 720p on the long edge, H.264 + AAC, CRF 26. */
async function shrinkClip(src: string, dst: string, kind: ClipKind): Promise<boolean> {
  const vf = "scale='if(gt(iw,ih),min(720,iw),-2)':'if(gt(iw,ih),-2,min(720,ih))'";
  try {
    const r = await runFfmpeg(
      [
        "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-protocol_whitelist", "file", "-f", DEMUXER[kind], "-i", src,
        "-vf", vf, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26",
        "-movflags", "+faststart", "-c:a", "aac", "-b:a", "96k", dst,
      ],
      180_000,
    );
    if (r.code !== 0 || r.timedOut) {
      console.error("wan clip re-encode failed:", r.timedOut ? "timed out" : r.stderr.trim().split("\n").pop());
      return false;
    }
    return (await stat(dst)).size > 0;
  } catch (e) {
    console.error("wan clip re-encode failed:", e instanceof Error ? e.message : e);
    return false;
  }
}

// ── what Gemini gets ─────────────────────────────────────────────────────────
/** A local clip file → `data:video/mp4;base64,…`, as analyze.py sends it: re-encoded to 720p when
 *  it is over 8 MB (and, beyond the Python, when it is WebM — the data URL says mp4), else the
 *  file as it is; a failed re-encode sends the original, like analyze.py. */
export async function prepClipFileForLlm(path: string, tmpDir: string): Promise<string> {
  const kind = await clipKind(path);
  let src = path;
  if ((await stat(path)).size > CLIP_INLINE_MAX || kind !== "mp4") {
    const small = join(tmpDir, `clip-llm-${randomUUID().slice(0, 8)}.mp4`);
    if (await shrinkClip(path, small, kind)) src = small;
  }
  // `src` is a parameter or a temp-folder join, never a project file: unignored, Turbopack's NFT
  // trace read it as "any file" and pulled the whole project into both video routes' bundles
  const bytes = await readFile(/*turbopackIgnore: true*/ src);
  if (bytes.length > MAX_INLINE_CLIP_BYTES) {
    throw new WanMediaError(`The clip is still ${mb(bytes.length)} MB after re-encoding; Gemini takes at most `
      + `${mb(MAX_INLINE_CLIP_BYTES)} MB. Trim it or lower its resolution.`);
  }
  return `data:video/mp4;base64,${bytes.toString("base64")}`;
}

/** An own-storage clip URL → the data: URL Gemini gets (downloaded into a temp folder that is
 *  always removed). The routes, which download the clip anyway to measure it, use
 *  prepClipFileForLlm on their copy instead. */
export async function prepClipForLlm(url: string): Promise<string> {
  const dir = await makeTempDir();
  try {
    const path = join(dir, "clip");
    await downloadOwnMedia(url, path, MAX_CLIP_BYTES, "The clip");
    return await prepClipFileForLlm(path, dir);
  } finally {
    await dropTempDir(dir);
  }
}

function imageMime(bytes: Buffer, declared: string): string {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes.readUInt32BE(0) === 0x89504e47) return "image/png";
  if (bytes.toString("latin1", 0, 4) === "GIF8") return "image/gif";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  const brand = bytes.toString("latin1", 4, 12);
  if (brand === "ftypavif") return "image/avif";
  if (/^ftyp(heic|heix|mif1|msf1)$/.test(brand)) return "image/heic";
  return declared.startsWith("image/") ? declared : "application/octet-stream";
}

/** A picture — an own-storage URL, or bytes the caller already holds — → a JPEG data: URL at
 *  most 1024 px on the long edge (quality 85, EXIF orientation applied, transparency on white).
 *  If sharp cannot read it (HEIC, for one), the original goes, like analyze.py.
 *  The second argument is the picture's name in errors, or `{ what?, edge? }` — `edge` = another
 *  long-edge cap (the carousel reader sends 1536, as make_carousels.py's data_uri does). */
export async function prepImageForLlm(
  src: string | Buffer,
  opts: string | { what?: string; edge?: number } = "A picture",
): Promise<string> {
  const what = typeof opts === "string" ? opts : (opts.what ?? "A picture");
  const edge = typeof opts === "object" && Number.isInteger(opts.edge) && opts.edge! > 0 ? opts.edge! : IMAGE_EDGE;
  let bytes: Buffer;
  let declared = "";
  if (typeof src === "string") ({ bytes, contentType: declared } = await fetchOwnMedia(src, MAX_PICTURE_BYTES, what));
  else bytes = src;
  if (bytes.length < 12) throw new WanMediaError(`${what} is not a picture.`);
  try {
    const out = await sharp(bytes, { failOn: "none" })
      .rotate()
      .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 85 })
      .toBuffer();
    return `data:image/jpeg;base64,${out.toString("base64")}`;
  } catch {
    return `data:${imageMime(bytes, declared)};base64,${bytes.toString("base64")}`;
  }
}
