// DB2 (2026-12-12, docs/changes/2026-12-12-dubbing.md): the dub's video work — SERVER ONLY (ffmpeg-static; the calling
// routes trace the binary, next.config outputFileTracingIncludes).
//   • cutPart: the From / To part of an upload, cut frame-accurately into a NEW file on our storage
//     (uploads/<owner>/dubpart-<hash>.mp4 — the upload itself is never touched: originals are sacred). Dubbing v2 has no
//     start / end of its own, so ElevenLabs is given the cut (and bills its length only).
//   • layDubbedTrack: Dubbing v2 gives back the dubbed AUDIO only (a lossless FLAC); the dubbed video is the source
//     video's own stream, copied as it is (no re-encode, its full resolution), with the FLAC as its sound (AAC 192k), in
//     an MP4 that starts playing at once (+faststart). An audio-only source gives an MP3.
// ffmpeg opens only our own storage (http(s), CLAUDE.md "own-storage URLs only reach ffmpeg") and its own temp files,
// with the demuxer forced from the file's extension — never auto-probed (a playlist could fetch other hosts).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, stat, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { isOwnStorageUrl } from "@/lib/media";
import { headR2, IMMUTABLE_CACHE, R2_BUCKET, R2_PUBLIC, r2Client } from "@/lib/r2";
import { ownerSegment } from "@/lib/voice/keys";

/** ffmpeg is killed before the route's maxDuration (300 s) runs out, leaving room for the upload */
const FFMPEG_TIMEOUT_MS = 250_000;
const MOV = "mov,mp4,m4a,3gp,3g2,mj2";

/** The demuxer for a file on our storage, from its extension (an unknown one is read as MP4 / MOV — the presigned
 *  upload keeps the picked file's extension, and phones record MP4 / MOV). */
export function dubDemuxerOf(url: string): string {
  const ext = (url.split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
  return ext === "webm" || ext === "mkv" ? "matroska,webm" : MOV;
}

const tmp = (ext: string) => join(tmpdir(), `dub-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`);

async function ffmpeg(args: string[]): Promise<string> {
  if (!ffmpegPath) throw new Error("ffmpeg binary unavailable");
  const r = await new Promise<{ code: number | null; tail: string; timedOut: boolean }>((resolve, reject) => {
    const p = spawn(ffmpegPath as string, ["-hide_banner", "-nostdin", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let buf = "";
    let timedOut = false;
    p.stderr.on("data", (d) => {
      buf = (buf + d.toString()).slice(-4000);
    });
    const killer = setTimeout(() => {
      timedOut = true;
      p.kill("SIGKILL");
    }, FFMPEG_TIMEOUT_MS);
    p.on("error", (e) => {
      clearTimeout(killer);
      reject(e);
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      resolve({ code, tail: buf, timedOut });
    });
  });
  if (r.timedOut) throw new Error("The video took too long to process — dub a shorter part (From / To).");
  if (r.code !== 0) {
    const lines = r.tail.trim().split("\n");
    throw new Error(`ffmpeg failed: ${(lines[lines.length - 1] ?? "unknown").slice(0, 200)}`);
  }
  return r.tail;
}

const durationOf = (stderr: string): number | null => {
  const all = [...stderr.matchAll(/time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/g)];
  const m = all[all.length - 1];
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
};

/** The part's key: the source, From and To hashed — the same part asked again is the stored one (no second encode). */
export function dubPartKey(ownerId: string, url: string, start: number, end: number | null): string {
  const h = createHash("sha256").update(`v1|${url}|${start}|${end ?? "end"}`).digest("hex").slice(0, 24);
  return `uploads/${ownerSegment(ownerId)}/dubpart-${h}.mp4`;
}

/** Cut From / To (whole seconds; null To = the end) of an upload into a new MP4 on our storage → its public URL and
 *  length (the length ffmpeg wrote; null if it couldn't be read). H.264 CRF 17 + AAC 192k: a cut is a re-encode (a
 *  copy would start on the previous keyframe, not at From). */
export async function cutPart(o: { ownerId: string; url: string; start: number; end: number | null }): Promise<{ url: string; seconds: number | null }> {
  if (!isOwnStorageUrl(o.url) || !o.url.startsWith(R2_PUBLIC() + "/")) throw new Error("ElevenLabs 400: the video must be one of your uploads.");
  const key = dubPartKey(o.ownerId, o.url, o.start, o.end);
  const head = await headR2(key).catch(() => null);
  if (head && head.size) return { url: `${R2_PUBLIC()}/${key}`, seconds: null };
  const out = tmp("mp4");
  try {
    const args = ["-protocol_whitelist", "http,https,tcp,tls"];
    if (o.start > 0) args.push("-ss", String(o.start));
    args.push("-f", dubDemuxerOf(o.url), "-i", o.url);
    if (o.end !== null) args.push("-t", String(o.end - o.start));
    args.push("-map", "0:v:0?", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out);
    const log = await ffmpeg(args);
    const info = await stat(out).catch(() => null);
    if (!info || info.size === 0) throw new Error("ElevenLabs 400: nothing left to dub there — From is past the end of the video.");
    await r2Client().send(new PutObjectCommand({ Bucket: R2_BUCKET(), Key: key, Body: await readFile(/*turbopackIgnore: true*/ out), ContentType: "video/mp4", CacheControl: IMMUTABLE_CACHE }));
    return { url: `${R2_PUBLIC()}/${key}`, seconds: durationOf(log) };
  } finally {
    await unlink(out).catch(() => {});
  }
}

/** ffmpeg writing `out`: a failure (its timeout's kill included) removes the partial file before it is thrown (wave 4
 *  A7, 12-12 — it stayed in a warm function's temp folder) */
async function into(out: string, args: string[]): Promise<void> {
  try {
    await ffmpeg(args);
  } catch (e) {
    await unlink(out).catch(() => {});
    throw e;
  }
}

/** Lay the dubbed FLAC (`trackPath`, a temp file) on the dubbed source (`videoUrl`, on our storage) → a temp file
 *  (the caller stores it, then deletes it) and its extension. `hasVideo` false (an audio source) → an MP3. */
export async function layDubbedTrack(o: { videoUrl: string; trackPath: string; hasVideo: boolean }): Promise<{ path: string; ext: "mp4" | "mp3" }> {
  if (!o.hasVideo) {
    const out = tmp("mp3");
    await into(out, ["-protocol_whitelist", "file", "-f", "flac", "-i", o.trackPath, "-c:a", "libmp3lame", "-b:a", "192k", out]);
    return { path: out, ext: "mp3" };
  }
  if (!isOwnStorageUrl(o.videoUrl) || !o.videoUrl.startsWith(R2_PUBLIC() + "/")) throw new Error("ffmpeg failed: the dubbed video isn't on our storage.");
  const out = tmp("mp4");
  await into(out, [
    "-protocol_whitelist", "http,https,tcp,tls", "-f", dubDemuxerOf(o.videoUrl), "-i", o.videoUrl,
    "-protocol_whitelist", "file", "-f", "flac", "-i", o.trackPath,
    "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out,
  ]);
  return { path: out, ext: "mp4" };
}
