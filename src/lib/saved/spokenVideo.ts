// SP1 (2026-12-30) — the two ffmpeg jobs of a spoken reel (lib/saved/spokenReels.ts). SERVER ONLY.
//   probeVideo   its size (turned as it plays), its length and its codec, read from the file's address (range requests)
//   remuxToMp4   a MOV / M4V → an MP4 beside it: the picture and the first sound COPIED, never re-encoded (Saved, the
//                tiles and the players tell a video by .mp4 / .webm). ffmpeg reads our address and writes /tmp, so the
//                disk holds one copy of the reel; the MP4 is then streamed to the storage and the copy removed.
// Vercel gives a function 500 MB of /tmp, shared by the calls its instance runs at the same time: one remux at a time
// (`alone`), and spokenReels caps a MOV at MOV_MAX_BYTES. Only addresses the caller built on our own storage come here;
// the demuxer is forced and only the protocols needed are allowed (posterServer.ts' rule).
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import ffmpegPath from "ffmpeg-static";
import { streamBodyToR2 } from "@/lib/r2";

const PROBE_TIMEOUT_MS = 45_000;
const REMUX_TIMEOUT_MS = 180_000;
const MOV_DEMUXER = "mov,mp4,m4a,3gp,3g2,mj2";
const demuxerOf = (ext: string): string => (ext === "webm" ? "matroska,webm" : MOV_DEMUXER);

/** the file itself can't be read or copied (it will not get better by trying again) */
export class UnreadableVideo extends Error {
  constructor(why: string) {
    super(why);
    this.name = "UnreadableVideo";
  }
}

export type VideoFacts = { width: number; height: number; duration: number | null; codec: string };

/** ffmpeg's own words for a storage that did not answer — not the file's fault */
const NETWORK_RE = /HTTP error|Server returned|Connection (?:refused|reset|timed out)|Input\/output error|Failed to resolve|Network is unreachable|TLS/i;

/** ffmpeg's stderr about an input → its facts, null without a picture stream. Pure. */
export function factsOf(stderr: string): VideoFacts | null {
  const v = /Stream #\d+:\d+.*?: Video: (\w+).*?, (\d{2,5})x(\d{2,5})[\s,[]/.exec(stderr);
  if (!v) return null;
  let [width, height] = [Number(v[2]), Number(v[3])];
  const rot = /displaymatrix: rotation of (-?\d+(?:\.\d+)?) degrees/.exec(stderr) ?? /\brotate\s*:\s*(-?\d+)/.exec(stderr);
  if (rot && Math.abs(Math.round(Number(rot[1]))) % 180 === 90) [width, height] = [height, width];
  const d = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr);
  const seconds = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  return { width, height, duration: seconds > 0 ? Math.round(seconds * 1000) / 1000 : null, codec: v[1].toLowerCase() };
}

type Ran = { code: number | null; stderr: string };
function ffmpeg(args: string[], timeoutMs: number): Promise<Ran> {
  if (!ffmpegPath) return Promise.reject(new Error("ffmpeg binary unavailable"));
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let late = false;
    p.stderr.on("data", (d: Buffer) => {
      if (stderr.length < 65_536) stderr += d.toString();
    });
    const killer = setTimeout(() => {
      late = true;
      p.kill("SIGKILL");
    }, timeoutMs);
    p.on("error", (e) => {
      clearTimeout(killer);
      reject(new Error(`ffmpeg could not start (${e.message})`));
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      if (late) reject(new Error(`ffmpeg took more than ${timeoutMs / 1000} s`));
      else resolve({ code, stderr });
    });
  });
}
const inputOf = (url: string, ext: string): string[] => ["-protocol_whitelist", "http,https,tcp,tls", "-f", demuxerOf(ext), "-i", url];
const lastLine = (stderr: string): string => (stderr.trim().split("\n").pop() ?? "").replace(/https?:\/\/\S+/g, "the file").slice(0, 200);

export async function probeVideo(url: string, ext: string): Promise<VideoFacts> {
  const r = await ffmpeg(["-hide_banner", "-nostdin", ...inputOf(url, ext)], PROBE_TIMEOUT_MS);
  const facts = factsOf(r.stderr);
  if (facts) return facts;
  if (NETWORK_RE.test(r.stderr)) throw new Error(`the video could not be read from the storage: ${lastLine(r.stderr)}`);
  throw new UnreadableVideo("no picture could be read in this file");
}

let queue: Promise<unknown> = Promise.resolve();
/** one at a time in this instance, in the order asked */
function alone<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}

/** the reel at `url` put in an MP4 at `key`; → its bytes. `codec` = probeVideo's (HEVC keeps Apple's tag, or Safari and
 *  QuickTime do not play it) */
export function remuxToMp4(url: string, key: string, codec: string): Promise<number> {
  return alone(async () => {
    const dir = await mkdtemp(join(tmpdir(), "spoken-"));
    const out = join(dir, "reel.mp4");
    try {
      const r = await ffmpeg(
        [
          "-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...inputOf(url, "mov"),
          "-map", "0:v:0", "-map", "0:a:0?", "-c", "copy", ...(codec === "hevc" ? ["-tag:v", "hvc1"] : []),
          "-movflags", "+faststart", "-f", "mp4", out,
        ],
        REMUX_TIMEOUT_MS,
      );
      if (r.code !== 0) {
        if (NETWORK_RE.test(r.stderr) || /No space left/i.test(r.stderr)) throw new Error(`the MP4 was not made: ${lastLine(r.stderr)}`);
        throw new UnreadableVideo("this video can't be put in an MP4 as it is — export it as MP4 (H.264) first");
      }
      const size = (await stat(out)).size;
      if (!size) throw new UnreadableVideo("this video is empty once put in an MP4");
      await streamBodyToR2(Readable.toWeb(createReadStream(out)) as unknown as ReadableStream<Uint8Array>, key, "video/mp4");
      return size;
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  });
}
