// SERVER ONLY — frame-accurate clip trim, shared by /api/video/trim and the MCP trim tools so they run the SAME ffmpeg
// command. ffmpeg reads the source DIRECTLY from its URL (the https demuxer seeks with range requests, so a 400 MB
// source never downloads whole); the trimmed mp4 lands in uploads/{userId}/ — the original is never touched.
// Vercel: the ~80 MB ffmpeg-static binary must be traced into each calling route (next.config
// outputFileTracingIncludes).
// The trimmed mp4 is put immutable and gets its still right after the put (posterServer.ensurePoster, from the temp
// file — no second storage trip); a failed still is logged, never fails the trim. TR1 (2026-12-02): its key is the
// cut's own — uploads/{userId}/trim-{hash of source url · start · length}.mp4 — so the same cut asked again (a reel put
// in the Studio's bar a second time) is a HEAD and its stored answer, not a second download + encode. Same bytes either
// way: the cut is a pure function of the source (originals never change under a key) and the command below.
// Security: the source must be one of THE CALLER's files (the account's owner-id set, storageOwners.ts) or a shared
// trending copy (storagePath.isOwnStorageFile), and ffmpeg may open only http(s) (-protocol_whitelist).

import { spawn } from "node:child_process";
import { readFile, stat, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { createHash } from "node:crypto";
import { HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { isOwnStorageUrl } from "@/lib/media";
import { isOwnStorageFile } from "@/lib/storagePath";
import { ensurePoster } from "@/lib/posterServer";
import { IMMUTABLE_CACHE, r2Client, R2_BUCKET, R2_PUBLIC } from "@/lib/r2";
import { CLIP_MAX_SECONDS } from "@/lib/wan/compose";
import { probeClip } from "@/lib/wan/media";

const MAX_TRIM_SECONDS = 60; // driving clips are ≤20s; must finish well inside maxDuration
const MAX_OUT_BYTES = 200 * 1024 * 1024; // sanity cap on the re-encoded clip
// the callers' maxDuration is 120 s: ffmpeg is killed 15 s before it, leaving room for the upload
const FFMPEG_TIMEOUT_MS = (120 - 15) * 1000;

// Force the demuxer from the file extension — NEVER let ffmpeg auto-probe.
// Auto-probe would honor playlist formats (m3u8/concat) whose entries make
// ffmpeg fetch attacker-chosen URLs server-side (SSRF), even though the input
// itself lives on our storage.
const DEMUXER_BY_EXT: Record<string, string> = {
  mp4: "mov,mp4,m4a,3gp,3g2,mj2",
  mov: "mov,mp4,m4a,3gp,3g2,mj2",
  webm: "matroska,webm",
};

/** A refusal or failure with the HTTP status the route answers. */
export class TrimError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The own-storage check (null = fine): never let a trim fetch arbitrary hosts. With `owner`: one of that account's
 *  own files (its owner-id set) or a shared trending copy (isOwnStorageFile), never another account's. */
function trimUrlError(url: string, owner?: string | readonly string[]): string | null {
  if (!url.startsWith(R2_PUBLIC() + "/") || url.length > 600 || url.includes("..")) {
    return "url must be one of your storage files";
  }
  if (owner !== undefined && !isOwnStorageFile(url, owner)) return "url must be one of your storage files";
  return null;
}

export type TrimResult = {
  /** public URL of the trimmed mp4 (uploads/{userId}/trim-{ts}-{rand}.mp4) */
  url: string;
  /** the output's measured length (ffmpeg's Duration line); the requested length if unreadable */
  seconds: number;
  /** the output's display size; null when ffmpeg could not describe it */
  width: number | null;
  height: number | null;
};

/**
 * Cut `seconds` from `start` of an own-storage mp4/mov/webm into a fresh H.264 + AAC mp4 on R2.
 * Throws TrimError (status + message) for a bad request or a failed encode; any other throw is an infrastructure
 * failure (the routes answer 500 with its message).
 * `requireVideo`: refuse (400) an output ffmpeg cannot describe — e.g. a start past the clip's end — before anything
 * is uploaded.
 */
export async function trimClip(opts: {
  userId: string;
  /** the ids whose files may be cut — the account's owner-id set (storageOwners); absent = [userId]. The output always
   *  lands under uploads/<userId>. */
  ownerIds?: readonly string[];
  url: string;
  start: number;
  seconds: number;
  requireVideo?: boolean;
}): Promise<TrimResult> {
  const { userId, url, start, seconds: dur } = opts;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(userId)) throw new Error("bad user id");
  const urlErr = trimUrlError(url, opts.ownerIds ?? userId);
  if (urlErr) throw new TrimError(400, urlErr);
  if (!Number.isFinite(start) || !Number.isFinite(dur) || start < 0 || dur <= 0) {
    throw new TrimError(400, "bad trim range");
  }
  if (dur < 0.05 || dur > MAX_TRIM_SECONDS) {
    throw new TrimError(400, `trim must be 0.05–${MAX_TRIM_SECONDS} seconds`);
  }
  if (!ffmpegPath) throw new TrimError(501, "ffmpeg binary unavailable");
  const ext = (url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
  const demuxer = DEMUXER_BY_EXT[ext];
  if (!demuxer) throw new TrimError(400, "only mp4 / mov / webm can be trimmed");

  // TR1: the cut's own key; a cut already made is answered from its stored copy (its measures in the object's metadata)
  const key = trimKey(userId, url, start, dur);
  const done = await storedTrim(key);
  if (done) return done;

  const out = join(tmpdir(), `trim-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.mp4`);
  try {
    // -ss before -i + re-encode = frame-accurate
    const args = [
      "-y",
      // the source is a remote URL — ffmpeg opens http(s) and nothing else (no file:, no concat:)
      "-protocol_whitelist", "http,https,tcp,tls",
      "-ss", start.toFixed(3),
      "-f", demuxer,
      "-i", url,
      "-t", dur.toFixed(3),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "18",
      // dense keyframes (~1 s): x264's default GOP (~250 frames) makes every later seek decode seconds of frames, and
      // trimmed clips feed the frame-picker, where seek latency matters
      "-g", "30",
      "-keyint_min", "30",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-movflags", "+faststart",
      out,
    ];
    const result = await new Promise<{ code: number | null; tail: string; timedOut: boolean }>(
      (resolve, reject) => {
        const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", "ignore", "pipe"] });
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
      },
    );
    if (result.timedOut) {
      throw new TrimError(500, "trim took too long — try a shorter range or lower-resolution clip");
    }
    if (result.code !== 0) {
      const lines = result.tail.trim().split("\n");
      throw new TrimError(500, `ffmpeg failed: ${lines[lines.length - 1] ?? "unknown"}`);
    }

    const info = await stat(out).catch(() => null);
    if (!info || info.size === 0) throw new TrimError(500, "ffmpeg produced no output");
    if (info.size > MAX_OUT_BYTES) throw new TrimError(500, "trimmed clip too large");

    // our own temp file, demuxer forced, file protocol only (probeClip's rules)
    const probe = await probeClip(out).catch(() => null);
    if (opts.requireVideo && (!probe || probe.width === null || probe.height === null)) {
      throw new TrimError(400, "Nothing left to cut there: the start is at or past the end of the clip.");
    }

    const bytes = await readFile(/*turbopackIgnore: true*/ out);
    const seconds = probe?.seconds ?? dur;
    const width = probe?.width ?? null;
    const height = probe?.height ?? null;
    await r2Client().send(
      new PutObjectCommand({
        Bucket: R2_BUCKET(),
        Key: key,
        Body: bytes,
        ContentType: "video/mp4",
        CacheControl: IMMUTABLE_CACHE,
        Metadata: { seconds: String(seconds), width: String(width ?? ""), height: String(height ?? "") },
      }),
    );
    const trimmed = `${R2_PUBLIC()}/${key}`;
    // its still, from the temp file (before the finally removes it); a failure is tolerated
    await ensurePoster(trimmed, { localFile: out });
    return { url: trimmed, seconds, width, height };
  } finally {
    unlink(out).catch(() => {});
  }
}

/** TR1: the cut's key — the source, the start and the length (ms), hashed; bump `v` if the ffmpeg command changes */
export function trimKey(userId: string, url: string, start: number, seconds: number): string {
  const h = createHash("sha256").update(`v1|${url}|${Math.round(start * 1000)}|${Math.round(seconds * 1000)}`).digest("hex").slice(0, 24);
  return `uploads/${userId}/trim-${h}.mp4`;
}

const num = (v: string | undefined): number | null => (v && Number.isFinite(Number(v)) ? Number(v) : null);

/** TR1: the stored cut under `key` (null = not made yet, or made without its measures — it is made again) */
async function storedTrim(key: string): Promise<TrimResult | null> {
  const head = await r2Client()
    .send(new HeadObjectCommand({ Bucket: R2_BUCKET(), Key: key }))
    .catch(() => null);
  const seconds = num(head?.Metadata?.seconds);
  if (!head || seconds === null) return null;
  return { url: `${R2_PUBLIC()}/${key}`, seconds, width: num(head.Metadata?.width), height: num(head.Metadata?.height) };
}

// ── /api/video/trim's body (pure; here so the route file only exports route fields) ──
const VIDEO_TRIM_MAX_SECONDS = 30; // = TOTAL_MAX_SECONDS: no Wan job can use more of a clip than this

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** /api/video/trim's body → the trim to run, or its refusal in plain English (a 400). */
export function readVideoTrimBody(
  body: unknown,
): { ok: true; url: string; start: number; seconds: number } | { ok: false; error: string } {
  if (!isObj(body)) return { ok: false, error: "Send the clip to trim as { url, start, seconds }." };
  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!url) return { ok: false, error: "Which clip? The url is missing." };
  if (!isOwnStorageUrl(url) || trimUrlError(url)) return { ok: false, error: "The clip must be one of your uploaded files." };
  const start = body.start === undefined || body.start === null ? 0 : body.start;
  if (typeof start !== "number" || !Number.isFinite(start) || start < 0) {
    return { ok: false, error: "The start must be a number of seconds, 0 or more." };
  }
  const seconds = body.seconds === undefined || body.seconds === null ? CLIP_MAX_SECONDS : body.seconds;
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 1 || seconds > VIDEO_TRIM_MAX_SECONDS) {
    return { ok: false, error: `The length must be between 1 and ${VIDEO_TRIM_MAX_SECONDS} seconds.` };
  }
  return { ok: true, url, start, seconds };
}
