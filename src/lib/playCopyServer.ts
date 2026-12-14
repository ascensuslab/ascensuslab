// SERVER ONLY — VL1 the playback copy maker (the convention and the rule: src/lib/playCopy.ts).
// ensurePlayCopy(videoUrl): the copy already there → its URL; else the original's facts (its first 64 KB from the
// bucket for the box order, ffmpeg's own report for codec, size and rate) → playCopyReason says it plays well as it is →
// null, nothing written; else the copy is made the way playCopyWay says — "move": the original's bytes with the index
// moved first (faststart.moveMoovFirst, no re-encode) when the late index is its only fault; "encode": ffmpeg encodes it
// BY URL (range requests) into a temp file (+faststart needs a seekable output) — and the copy is put beside the original — immutable, If-None-Match so a second writer (the webhook
// and a reconcile racing) never rewrites a key the edge may already hold. The ORIGINAL is only ever read.
// It NEVER throws: every failure logs one line and answers null — a missing copy only means the original plays.
// ffmpeg never auto-probes (posterServer's rule): the demuxer is forced from the extension, only http(s) is allowed.

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import ffmpegPath from "ffmpeg-static";
import { after } from "next/server";
import { moveMoovFirst } from "@/lib/faststart";
import { PLAY_MAX_MBPS, PLAY_SCALE, indexIsLate, playCopyCandidate, playCopyKeyOf, playCopyReason, playCopyWay, type VideoFacts } from "@/lib/playCopy";
import { ownVideoKey } from "@/lib/posterServer";
import { IMMUTABLE_CACHE, R2_BUCKET, R2_PUBLIC, headR2, r2Client } from "@/lib/r2";

const DEMUXER_BY_EXT: Record<string, string> = { mp4: "mov,mp4,m4a,3gp,3g2,mj2", mov: "mov,mp4,m4a,3gp,3g2,mj2", webm: "matroska,webm" };
const HEAD_BYTES = 65_536;
const S3_TIMEOUT_MS = 15_000;
const PROBE_TIMEOUT_MS = 20_000;
/** the encode's own limit; a caller's budget (opts.budgetMs) can only shorten it */
const ENCODE_TIMEOUT_MS = 100_000;
/** an original past this is left alone (the encode would not fit a function) */
const MAX_SOURCE_BYTES = 300 * 1024 * 1024;

const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

type Run = { code: number | null; stderr: string; timedOut: boolean; error?: string };
function runFfmpeg(args: string[], timeoutMs: number): Promise<Run> {
  // ffmpeg-static (as on Vercel); PLAY_COPY_FFMPEG = another binary, for the backfill on a machine whose network needs a
  // proxy the static build cannot use (scripts/ops/play-copies.mts) — never set on Vercel. Its own spawn, ignored by
  // Turbopack's trace (a path from the environment would take the whole project into the functions)
  const own = process.env.PLAY_COPY_FFMPEG?.trim();
  if (!own && !ffmpegPath) return Promise.resolve({ code: null, stderr: "", timedOut: false, error: "ffmpeg binary unavailable" });
  return new Promise((resolve) => {
    const p = own ? spawn(/*turbopackIgnore: true*/ own, args, { stdio: ["ignore", "ignore", "pipe"] }) : spawn(ffmpegPath as string, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let timedOut = false;
    p.stderr.on("data", (d: Buffer) => {
      if (stderr.length < 65536) stderr += d.toString();
    });
    const killer = setTimeout(() => {
      timedOut = true;
      p.kill("SIGKILL");
    }, Math.max(1, timeoutMs));
    p.on("error", (e) => {
      clearTimeout(killer);
      resolve({ code: null, stderr, timedOut, error: `ffmpeg could not start (${e.message})` });
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      resolve({ code, stderr, timedOut });
    });
  });
}

/** ffmpeg's report on an input (`ffmpeg -i <url>` with no output) → codec, size, rate. Pure. */
export function reportFacts(stderr: string): Omit<VideoFacts, "lateIndex"> {
  const video = /Stream #\d+:\d+[^:]*: Video: ([a-z0-9_]+)[^\n]*?, (\d{2,5})x(\d{2,5})/i.exec(stderr);
  const rate = /Duration: [^,]+, start: [^,]+, bitrate: (\d+) kb\/s/.exec(stderr);
  return {
    codec: video ? video[1].toLowerCase() : null,
    width: video ? Number(video[2]) : null,
    height: video ? Number(video[3]) : null,
    mbps: rate ? Number(rate[1]) / 1000 : null,
  };
}

/** the ffmpeg arguments of the copy (the rule's numbers live in playCopy.ts). Pure. */
export function playCopyArgs(input: string, demuxer: string, out: string): string[] {
  return [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    "-protocol_whitelist", "http,https,tcp,tls",
    "-f", demuxer, "-i", input,
    "-map", "0:v:0", "-map", "0:a:0?",
    "-vf", PLAY_SCALE,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-maxrate", `${PLAY_MAX_MBPS}M`, "-bufsize", `${PLAY_MAX_MBPS * 2}M`,
    "-pix_fmt", "yuv420p", "-profile:v", "high",
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    "-f", "mp4", out,
  ];
}

/** The original's facts: its box order from the bucket, the rest from ffmpeg's report. null = it could not be read. */
async function videoFactsOf(key: string, demuxer: string): Promise<VideoFacts | null> {
  const got = await r2Client().send(new GetObjectCommand({ Bucket: R2_BUCKET(), Key: key, Range: `bytes=0-${HEAD_BYTES - 1}` }), {
    abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS),
  });
  const head = got.Body ? await got.Body.transformToByteArray() : new Uint8Array();
  const probe = await runFfmpeg(["-hide_banner", "-nostdin", "-protocol_whitelist", "http,https,tcp,tls", "-f", demuxer, "-i", `${R2_PUBLIC()}/${key}`], PROBE_TIMEOUT_MS);
  if (probe.error || probe.timedOut) return null;
  const facts = reportFacts(probe.stderr);
  if (!facts.codec) return null;
  return { lateIndex: indexIsLate(head) === true, ...facts };
}

/** What ensurePlayCopy would do for a video (the backfill's dry run reads it): its copy's key and whether it is there,
 *  the original's size and facts, and why it needs a copy (null = it plays well as it is). null = not a video of our
 *  own folders, or it could not be read (logged). Never throws. */
export type PlayCopyPlan = { key: string; copyKey: string; has: boolean; bytes: number; facts: VideoFacts | null; reason: string | null; demuxer: string };
export async function playCopyPlan(videoUrl: string): Promise<PlayCopyPlan | null> {
  const key = playCopyCandidate(videoUrl) ? ownVideoKey(videoUrl) : null;
  if (!key || !process.env.R2_ENDPOINT) return null;
  try {
    const copyKey = playCopyKeyOf(key);
    const demuxer = DEMUXER_BY_EXT[(key.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase()];
    if (!demuxer) return null;
    if (await headR2(copyKey)) return { key, copyKey, has: true, bytes: 0, facts: null, reason: null, demuxer };
    const original = await headR2(key);
    if (!original?.size) return null;
    if (original.size > MAX_SOURCE_BYTES) return { key, copyKey, has: false, bytes: original.size, facts: null, reason: null, demuxer };
    const facts = await videoFactsOf(key, demuxer);
    if (!facts) console.error(`play copy ${key}: the original could not be read — no copy made`);
    return { key, copyKey, has: false, bytes: original.size, facts, reason: facts ? playCopyReason(facts) : null, demuxer };
  } catch (e) {
    console.error(`play copy ${key}: ${why(e)}`);
    return null;
  }
}

/**
 * The playback copy beside a video on our storage — made when the original needs one (playCopyReason) and it is not
 * there yet. → `{ url, made }` (made: false = it was already there), or null: no copy needed, or it could not be made
 * (logged, one line). Never throws. `opts.budgetMs`: what the caller's function leaves for it (the encode stops past it).
 */
export async function ensurePlayCopy(videoUrl: string, opts: { budgetMs?: number } = {}): Promise<{ url: string; made: boolean } | null> {
  const started = Date.now();
  const budget = Math.min(ENCODE_TIMEOUT_MS, opts.budgetMs ?? ENCODE_TIMEOUT_MS);
  const plan = await playCopyPlan(videoUrl);
  if (!plan) return null;
  const { key, copyKey } = plan;
  const url = `${R2_PUBLIC()}/${copyKey}`;
  if (plan.has) return { url, made: false };
  if (!plan.reason || !plan.facts) return null;
  let dir: string | null = null;
  try {
    const left = budget - (Date.now() - started);
    if (left < 5_000) {
      console.warn(`play copy ${key}: too little time left (${Math.round(left / 1000)} s) — no copy made`);
      return null;
    }
    let bytes: Buffer | null = null;
    let way: "moved" | "encoded" = "encoded";
    // the late index its only fault: its own bytes with the index first (no re-encode); refused → the encode below
    if (playCopyWay(plan.facts, plan.bytes) === "move") {
      const got = await r2Client().send(new GetObjectCommand({ Bucket: R2_BUCKET(), Key: key }), { abortSignal: AbortSignal.timeout(Math.min(left, 60_000)) });
      const whole = got.Body ? Buffer.from(await got.Body.transformToByteArray()) : null;
      const moved = whole && whole.length === plan.bytes ? moveMoovFirst(whole) : { why: "the read came back short" };
      if (moved.buffer) {
        bytes = moved.buffer;
        way = "moved";
      } else console.warn(`play copy ${key}: the index could not be moved (${moved.why}) — encoding instead`);
    }
    if (!bytes) {
      const rest = budget - (Date.now() - started);
      if (rest < 5_000) return null;
      dir = await mkdtemp(join(tmpdir(), "play-"));
      const out = join(dir, "play.mp4");
      const enc = await runFfmpeg(playCopyArgs(`${R2_PUBLIC()}/${key}`, plan.demuxer, out), rest);
      if (enc.error || enc.timedOut || enc.code !== 0) {
        console.error(`play copy ${key}: ${enc.error ?? (enc.timedOut ? `the encode took over ${Math.round(rest / 1000)} s` : `ffmpeg failed: ${enc.stderr.trim().split("\n").pop() || `exit ${enc.code}`}`)}`);
        return null;
      }
      // `out` is a temp-folder join, never a project file: without turbopackIgnore, Turbopack's NFT trace takes the whole
      // project into every function that imports this (wan/media.ts's rule)
      bytes = await readFile(/*turbopackIgnore: true*/ out);
      if (bytes.length < 1024 || bytes.length >= plan.bytes) {
        console.warn(`play copy ${key}: the copy (${bytes.length} B) is no lighter than the original (${plan.bytes} B) — not stored`);
        return null;
      }
    }
    try {
      await r2Client().send(
        new PutObjectCommand({ Bucket: R2_BUCKET(), Key: copyKey, Body: bytes, ContentType: "video/mp4", CacheControl: IMMUTABLE_CACHE, IfNoneMatch: "*" }),
        { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) },
      );
    } catch (e) {
      const s = e as { $metadata?: { httpStatusCode?: number } };
      if (s?.$metadata?.httpStatusCode === 412) return { url, made: false }; // another writer was first: its copy stands
      throw e;
    }
    console.log(`play copy ${key}: ${way} (${plan.reason}; ${(plan.bytes / 1048576).toFixed(1)} → ${(bytes.length / 1048576).toFixed(1)} MB in ${((Date.now() - started) / 1000).toFixed(1)} s)`);
    return { url, made: true };
  } catch (e) {
    console.error(`play copy ${key}: ${why(e)}`);
    return null;
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** For a batch of video URLs: which already have a playback copy (one HEAD each, side by side). A URL that is not a
 *  candidate (playCopy.playCopyCandidate) answers null without a request. Never throws: a failed HEAD answers null. */
export async function playCopiesOf(urls: readonly string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  await Promise.all(
    urls.map(async (u) => {
      const key = playCopyCandidate(u) ? ownVideoKey(u) : null;
      if (!key) {
        out[u] = null;
        return;
      }
      const copyKey = playCopyKeyOf(key);
      out[u] = await headR2(copyKey)
        .then((h) => (h ? `${R2_PUBLIC()}/${copyKey}` : null))
        .catch(() => null);
    }),
  );
  return out;
}

/** The settle's hand-off (wanSettle, after a video row flips to completed): each settled video's copy is made AFTER the
 *  answer (next/server after()), one after the other, within what the function has left (`endsAt`, ms since epoch).
 *  Outside a request (a golden, a script) nothing is made — the backfill script calls ensurePlayCopy itself. Never
 *  throws, never holds the settle. */
export function makePlayCopiesLater(urls: readonly string[], endsAt: number): void {
  const videos = urls.filter((u) => playCopyCandidate(u));
  if (!videos.length) return;
  const work = async () => {
    for (const u of videos) {
      const left = endsAt - Date.now();
      if (left < 10_000) return;
      await ensurePlayCopy(u, { budgetMs: left - 3_000 });
    }
  };
  try {
    after(() => work().catch((e) => console.error(`play copy: ${why(e)}`)));
  } catch {
    // not inside a request: nothing
  }
}
