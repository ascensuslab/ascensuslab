// Stills and small pictures for the app's Haiku calls — SERVER ONLY. Kept from the in-app agent's sight (Hairline A3
// follow-up, 2026-10-13) when the agent was retired (R1, 2026-10-15): the outfit pick takes 6 frames of a reel
// (src/lib/trending/outfitPick.ts), the wardrobe describe sends a picture ≤ 1024 px (src/lib/wardrobeDescribeServer.ts),
// a Copy-sheet run reads a reel's length (src/lib/trending/copyRun.ts).
//   - ffmpeg reads a video BY URL with range requests (a 500 MB clip is never downloaded), the demuxer forced from the
//     extension, only http(s) allowed (posterServer's rule); a still is ≤ FRAME_EDGE on its long edge.
//   - modelPictureUrl: the original when it is ≤ IMAGE_EDGE, else a resized sibling `<key>.agent.jpg` via sharp (made
//     once — the suffix stays as the agent named it, so the siblings already on R2 are reused; the original untouched).
import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { isOwnStorageUrl } from "@/lib/media";
import { putBytesToR2 } from "@/lib/r2";

/** a picture sent to the model: ≤ 1024 px on the long edge; a frame: ≤ 768 px */
export const IMAGE_EDGE = 1024;
export const FRAME_EDGE = 768;
/** frameTimes' bounds */
const FRAMES_DEFAULT = 4;
const FRAMES_MAX = 8;

const FFMPEG_TIMEOUT_MS = 25_000;
const MAX_FRAME_BYTES = 3 * 1024 * 1024;
const MAX_PICTURE_BYTES = 25 * 1024 * 1024;
const DEMUXER: Record<string, string> = { mp4: "mov,mp4,m4a,3gp,3g2,mj2", mov: "mov,mp4,m4a,3gp,3g2,mj2", webm: "matroska,webm" };
const extOf = (url: string) => (url.split(/[?#]/)[0]!.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
const base = () => (process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai").replace(/\/+$/, "");

/** The bucket key of a URL on our storage (query / fragment dropped), or null. */
export function ownKey(url: unknown): string | null {
  if (!isOwnStorageUrl(url)) return null;
  const key = url.slice(base().length + 1).split(/[?#]/)[0]!;
  if (!key || key.split("/").some((s) => s === "" || s === "." || s === "..")) return null;
  return key;
}

/** The seconds to take `n` stills at: given times (clamped into the clip, sorted, at most 8) or n at even intervals
 *  from the start to just before the end. Pure. */
export function frameTimes(duration: number, n: number, at?: readonly number[] | null): number[] {
  const count = Math.max(1, Math.min(FRAMES_MAX, Math.floor(n) || FRAMES_DEFAULT));
  const end = Math.max(0, duration - Math.min(1, duration * 0.1)); // a frame AT the end is often black / missing
  const clamp = (s: number) => Math.round(Math.min(end, Math.max(0, s)) * 100) / 100;
  if (at && at.length) return [...new Set(at.filter((s) => Number.isFinite(s)).map(clamp))].sort((a, b) => a - b).slice(0, FRAMES_MAX);
  if (count === 1) return [clamp(end / 2)];
  return Array.from({ length: count }, (_, i) => clamp((end * i) / (count - 1)));
}

/** One ffmpeg run, stderr kept, SIGKILL on timeout; stdout collected (capped). */
function ffmpeg(args: string[], collect: boolean): Promise<{ code: number | null; out: Buffer; err: string; timedOut: boolean }> {
  if (!ffmpegPath) return Promise.resolve({ code: -1, out: Buffer.alloc(0), err: "ffmpeg binary unavailable", timedOut: false });
  return new Promise((resolve) => {
    const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", collect ? "pipe" : "ignore", "pipe"] });
    const chunks: Buffer[] = [];
    let size = 0;
    let err = "";
    let timedOut = false;
    p.stdout?.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MAX_FRAME_BYTES) p.kill("SIGKILL");
      else chunks.push(d);
    });
    p.stderr?.on("data", (d: Buffer) => {
      if (err.length < 65536) err += d.toString();
    });
    const killer = setTimeout(() => {
      timedOut = true;
      p.kill("SIGKILL");
    }, FFMPEG_TIMEOUT_MS);
    p.on("error", (e) => {
      clearTimeout(killer);
      resolve({ code: -1, out: Buffer.alloc(0), err: e.message, timedOut });
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      resolve({ code, out: Buffer.concat(chunks), err, timedOut });
    });
  });
}

const inputArgs = (url: string) => ["-hide_banner", "-nostdin", "-protocol_whitelist", "http,https,tcp,tls", "-f", DEMUXER[extOf(url)]!];

/** A video's length in seconds (ffmpeg's Duration line, read by URL), or 0. */
export async function videoSeconds(url: string): Promise<number> {
  const r = await ffmpeg([...inputArgs(url), "-i", url], false);
  const d = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(r.err);
  return d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
}

/** The still at `at` seconds, ≤ FRAME_EDGE on the long edge, JPEG — or null (the outfit pick's 6 frames). */
export async function frameAt(url: string, at: number): Promise<Buffer | null> {
  const scale = `scale='if(gt(iw,ih),min(${FRAME_EDGE},iw),-2)':'if(gt(iw,ih),-2,min(${FRAME_EDGE},ih))'`;
  const r = await ffmpeg(
    ["-loglevel", "error", "-y", ...inputArgs(url), "-ss", String(at), "-i", url, "-frames:v", "1", "-vf", scale, "-q:v", "4", "-f", "image2", "pipe:1"],
    true,
  );
  if (r.code !== 0 || r.timedOut || r.out.length < 3 || r.out[0] !== 0xff || r.out[1] !== 0xd8) return null;
  return r.out;
}

async function fetchOwn(url: string, max: number): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const len = Number(res.headers.get("content-length"));
    if (Number.isFinite(len) && len > max) return null;
    const b = Buffer.from(await res.arrayBuffer());
    return b.length > max ? null : b;
  } catch {
    return null;
  }
}

/** A picture for the model as a URL on our storage, ≤ IMAGE_EDGE: the original when it is small enough, else a resized
 *  sibling `<key>.agent.jpg` (made once; the original untouched). Null when it cannot be read. */
export async function modelPictureUrl(url: string): Promise<string | null> {
  const bytes = await fetchOwn(url, MAX_PICTURE_BYTES);
  if (!bytes) return null;
  try {
    const meta = await sharp(bytes).metadata();
    const edge = Math.max(meta.width ?? 0, meta.height ?? 0);
    if (edge > 0 && edge <= IMAGE_EDGE && ["jpeg", "png", "webp"].includes(meta.format ?? "")) return url;
    const key = ownKey(url);
    if (!key) return null;
    const small = await sharp(bytes).rotate().resize({ width: IMAGE_EDGE, height: IMAGE_EDGE, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    return (await putBytesToR2(`${key}.agent.jpg`, small, "image/jpeg")).url;
  } catch (e) {
    console.error(`haiku sight: a picture could not be prepared: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}
