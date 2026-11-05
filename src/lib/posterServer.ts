// SERVER ONLY — the poster maker (docs/INSTANT.md §3, 2026-10-06 — Daniel: "everything needs to be instant").
// Every video on OUR storage gets a still next to it, `<video key>.poster.jpg` (the convention is src/lib/poster.ts);
// this file makes it. ensurePoster(videoUrl): HEAD the sibling key → there: done; missing → ffmpeg reads the video
// BY URL (range requests — a 100 MB clip is never downloaded whole), takes the frame at 0.5 s, longest edge at most 720 px (the browser's uploadClient capture uses the same rule),
// JPEG q3 (≈ 30 KB), and puts it next to the video with the immutable Cache-Control. Callers: wanSettle (after the
// mirror, before the flip), trimServer (after its put — from its own temp file), trending/copy (after a video copy),
// GET /api/media/poster (the safety net — posterRouteAnswer below), scripts/backfill-posters.mts.
// It NEVER throws: every failure logs one line and answers null — a missing poster is never a failed job (the
// grid's VideoStill asks the on-demand route, then falls back to the old first-frame probe).
// ffmpeg never auto-probes: the demuxer is forced from the extension and only the protocols the input needs are
// allowed (the trimServer / wan/media.ts rule — a playlist dressed up as a clip cannot make it fetch anything).
// The key rules, shared with the route and the presign's posterFor: a key we write is [A-Za-z0-9._/-] only, with no
// empty or dot segment; its OWNER is the second segment under uploads/ characters/ generations/ wardrobe/.
// OF1 (2026-11-05): the caller's folders = the account's id or one of its OWNER-ID SET (storageOwners.ts — a generation
// moved into the team keeps its former account's id in its key). These two are WRITE grants for a still NEXT TO the
// video (<video key>.poster.jpg): a moved video's poster lands under its former id, in the same bucket — accepted.
// Logs name the key only (public storage paths; never another host's URL — it may be a signed link).

import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { POSTER_AT_SECONDS, POSTER_MAX_EDGE, posterKeyOf, posterUrlOf, videoOfPoster } from "@/lib/poster";
import { IMMUTABLE_CACHE, R2_BUCKET, R2_PUBLIC, r2Client } from "@/lib/r2";

/** a poster's Cache-Control: the key never changes content (docs/INSTANT.md rule 3) */
export const posterCacheControl = IMMUTABLE_CACHE;

const FFMPEG_TIMEOUT_MS = 20_000;
const S3_TIMEOUT_MS = 10_000;
const MAX_POSTER_BYTES = 4 * 1024 * 1024; // a 720-px JPEG at q3 is ≈ 30–150 KB; more means something is wrong
/** the browser's own poster upload (POST /api/upload/presign { posterFor, size }) */
export const POSTER_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;

// forced from the extension — never let ffmpeg pick a demuxer from the content (see the header)
const DEMUXER_BY_EXT: Record<string, string> = {
  mp4: "mov,mp4,m4a,3gp,3g2,mj2",
  mov: "mov,mp4,m4a,3gp,3g2,mj2",
  webm: "matroska,webm",
};
const KEY_RE = /^[\w./-]+$/;
/** the folders whose second segment is the owner's user id */
export const USER_ROOTS: readonly string[] = ["uploads", "characters", "generations", "wardrobe"];

/** The bucket key of a video on OUR storage (fragment and query dropped — posterUrlOf's rule), or null: another
 *  host, not a video, or not a key we would ever write (a character outside [A-Za-z0-9._/-], an empty or dot
 *  segment). Pure. */
export function ownVideoKey(videoUrl: string): string | null {
  const poster = posterUrlOf(videoUrl);
  if (!poster) return null;
  const base = `${R2_PUBLIC()}/`;
  const clean = videoOfPoster(poster);
  if (!clean.startsWith(base)) return null;
  const key = clean.slice(base.length);
  if (key.length > 512 || !KEY_RE.test(key)) return null;
  if (key.split("/").some((s) => s === "" || s === "." || s === "..")) return null;
  return key;
}

/** Whose folder a key is in: the second segment under uploads/ characters/ generations/ wardrobe/ (null for any
 *  other root, or a key with no file under the owner's folder). Pure. */
export function keyOwner(key: string): string | null {
  const parts = key.split("/");
  return parts.length >= 3 && USER_ROOTS.includes(parts[0]) && parts[1] ? parts[1] : null;
}

/** the key's owner is the caller's: one id, or one of the account's owner-id set (OF1; an empty set → no) */
const sameUser = (a: string | null, b: string | readonly string[]): boolean =>
  !!a && (typeof b === "string" ? [b] : b).some((x) => typeof x === "string" && !!x && a.toLowerCase() === x.toLowerCase());

const notFound = (e: unknown): boolean =>
  (e as { name?: string })?.name === "NotFound" || (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404;
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

type Frame = { jpeg: Buffer } | { jpeg: null; why: string };

/** One ffmpeg run: the frame at `at` seconds → JPEG bytes on stdout (the wan/media.ts runFfmpeg pattern: stderr
 *  kept, SIGKILL on timeout; stdout collected up to MAX_POSTER_BYTES). */
function grabFrame(input: string, demuxer: string, local: boolean, at: number): Promise<Frame> {
  if (!ffmpegPath) return Promise.resolve({ jpeg: null, why: "ffmpeg binary unavailable" });
  const args = [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    "-protocol_whitelist", local ? "file" : "http,https,tcp,tls",
    "-f", demuxer, "-ss", String(at), "-i", input,
    "-frames:v", "1", "-vf", `scale='if(gt(iw,ih),min(${POSTER_MAX_EDGE},iw),-2)':'if(gt(iw,ih),-2,min(${POSTER_MAX_EDGE},ih))'`, "-q:v", "3", "-f", "image2", "pipe:1",
  ];
  return new Promise((resolve) => {
    const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let size = 0;
    let over = false;
    let timedOut = false;
    let stderr = "";
    p.stdout.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MAX_POSTER_BYTES) {
        over = true;
        p.kill("SIGKILL");
      } else chunks.push(d);
    });
    p.stderr.on("data", (d: Buffer) => {
      if (stderr.length < 65536) stderr += d.toString();
    });
    const killer = setTimeout(() => {
      timedOut = true;
      p.kill("SIGKILL");
    }, FFMPEG_TIMEOUT_MS);
    p.on("error", (e) => {
      clearTimeout(killer);
      resolve({ jpeg: null, why: `ffmpeg could not start (${e.message})` });
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      if (timedOut) return resolve({ jpeg: null, why: `ffmpeg took more than ${FFMPEG_TIMEOUT_MS / 1000} s` });
      if (over) return resolve({ jpeg: null, why: `the still is over ${MAX_POSTER_BYTES / 1024 / 1024} MB` });
      if (code !== 0) return resolve({ jpeg: null, why: `ffmpeg failed: ${stderr.trim().split("\n").pop() || `exit ${code}`}` });
      const jpeg = Buffer.concat(chunks, size);
      if (jpeg.length === 0) return resolve({ jpeg: null, why: "no frame" });
      if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return resolve({ jpeg: null, why: "ffmpeg's output is not a JPEG" });
      resolve({ jpeg });
    });
  });
}

/**
 * The still next to a video on our storage — made when it is missing. → `{ url, made }` (made: false = it was
 * already there), or null when it could not be had (logged, one line). Never throws.
 * `opts.localFile`: read the frame from this file instead of the URL — a file THIS server just wrote (trimServer's
 * temp mp4), so the trim's answer waits ≈ 0.2 s instead of a second trip through the storage. Never a path from a
 * request.
 */
export async function ensurePoster(
  videoUrl: string,
  opts: { localFile?: string } = {},
): Promise<{ url: string; made: boolean } | null> {
  const key = ownVideoKey(videoUrl);
  if (!key) {
    console.error("poster: not a video on our storage — no still made");
    return null;
  }
  try {
    if (!process.env.R2_ENDPOINT) {
      console.error(`poster ${key}: the storage is not configured here (no R2_ENDPOINT) — no still made`);
      return null;
    }
    const posterKey = posterKeyOf(key);
    const url = `${R2_PUBLIC()}/${posterKey}`;
    try {
      await r2Client().send(new HeadObjectCommand({ Bucket: R2_BUCKET(), Key: posterKey }), { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) });
      return { url, made: false };
    } catch (e) {
      if (!notFound(e)) {
        console.error(`poster ${key}: the HEAD failed (${why(e)}) — no still made`);
        return null;
      }
    }
    const demuxer = DEMUXER_BY_EXT[(key.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase()];
    if (!demuxer) {
      console.error(`poster ${key}: not an mp4 / mov / webm — no still made`);
      return null;
    }
    const input = opts.localFile ?? `${R2_PUBLIC()}/${key}`;
    const local = opts.localFile !== undefined;
    let frame = await grabFrame(input, demuxer, local, POSTER_AT_SECONDS);
    // a clip shorter than half a second has no frame at 0.5 s: its first one instead
    if (!frame.jpeg && frame.why === "no frame") frame = await grabFrame(input, demuxer, local, 0);
    if (!frame.jpeg) {
      console.error(`poster ${key}: ${frame.why}`);
      return null;
    }
    await r2Client().send(
      new PutObjectCommand({
        Bucket: R2_BUCKET(),
        Key: posterKey,
        Body: frame.jpeg,
        ContentType: "image/jpeg",
        CacheControl: posterCacheControl,
      }),
      { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) },
    );
    return { url, made: true };
  } catch (e) {
    console.error(`poster ${key}: ${why(e)}`);
    return null;
  }
}

// ── GET /api/media/poster's core (pure of Next; the route only authenticates and answers) ──
export type PosterAnswer = { status: 302; location: string } | { status: 400 | 401 | 403 | 502; error: string };

/** The on-demand route: 401 no user · 400 not a video on our storage · 403 not in the caller's folder · 502 the
 *  still could not be made · else 302 to `<poster>?v=<unix seconds>` (the query misses the edge's cached 404 of
 *  the bare poster URL — see the route's header). `owner` = the account's id or its owner-id set (OF1 — the route
 *  passes user.ownerIds; an empty set refuses: 403). */
export async function posterRouteAnswer(owner: string | readonly string[] | null, src: unknown, now = Date.now()): Promise<PosterAnswer> {
  if (!owner) return { status: 401, error: "not signed in" };
  const key = typeof src === "string" ? ownVideoKey(src.trim()) : null;
  if (!key) return { status: 400, error: "src must be a video on your storage" };
  if (!sameUser(keyOwner(key), owner)) return { status: 403, error: "that video is not in your folders" };
  const made = await ensurePoster(`${R2_PUBLIC()}/${key}`);
  if (!made) return { status: 502, error: "the still could not be made" };
  return { status: 302, location: `${made.url}?v=${Math.floor(now / 1000)}` };
}

// ── POST /api/upload/presign { posterFor, size } (the browser's own still, after its video upload) ──
/** → the poster key to sign and its byte count, or the 400's words. The video must be on our storage, in the
 *  caller's folders (OF1: the account's id or its owner-id set — the presign passes user.ownerIds); the still 1 byte –
 *  2 MB. */
export function readPosterFor(
  posterFor: unknown,
  size: unknown,
  owner: string | readonly string[],
): { ok: true; key: string; bytes: number } | { ok: false; error: string } {
  const key = typeof posterFor === "string" ? ownVideoKey(posterFor.trim()) : null;
  if (!key) return { ok: false, error: "posterFor must be the URL of a video on your storage" };
  if (!sameUser(keyOwner(key), owner)) return { ok: false, error: "posterFor must be one of your own videos" };
  const bytes = Number(size);
  if (!Number.isInteger(bytes) || bytes <= 0 || bytes > POSTER_UPLOAD_MAX_BYTES) {
    return { ok: false, error: `the still must be 1 byte – ${POSTER_UPLOAD_MAX_BYTES / 1024 / 1024} MB` };
  }
  return { ok: true, key: posterKeyOf(key), bytes };
}
