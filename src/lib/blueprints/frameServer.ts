// The blueprint page's frame: one still of a reel on our storage, at full size, as a PNG next to the user's uploads.
// The frame is the swap's input (image 1), so it is never scaled or re-compressed: ffmpeg decodes the frame at `at`
// seconds and writes it lossless. Only our own storage is read (the account's own files or a shared trending copy).

import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import { isOwnStorageFile } from "@/lib/storagePath";
import { R2_PUBLIC, putBytesToR2 } from "@/lib/r2";

const FFMPEG_TIMEOUT_MS = 60_000;
const MAX_FRAME_BYTES = 40 * 1024 * 1024; // a 4K PNG is ≈ 15–25 MB
const DEMUXER_BY_EXT: Record<string, string> = { mp4: "mov,mp4,m4a,3gp,3g2,mj2", mov: "mov,mp4,m4a,3gp,3g2,mj2", webm: "matroska,webm" };

export class FrameError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the route's body → { url, at }, or the refusal in plain words. Pure. */
export function readFrameBody(v: unknown): { ok: true; url: string; at: number } | { ok: false; error: string } {
  if (!isObj(v)) return { ok: false, error: "Send { url, at }: the reel on our storage and the second to take." };
  const url = typeof v.url === "string" ? v.url.trim() : "";
  const at = typeof v.at === "number" ? v.at : NaN;
  if (!url) return { ok: false, error: "url: the reel's address on our storage." };
  if (!Number.isFinite(at) || at < 0 || at > 600) return { ok: false, error: "at: the second to take, 0–600." };
  return { ok: true, url, at };
}

/** One frame of `url` at `at` seconds → its PNG on our storage (uploads/<user>/frame-…png). */
export async function grabFrame(opts: { userId: string; ownerIds: readonly string[]; url: string; at: number }): Promise<{ url: string }> {
  const { userId, url, at } = opts;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(userId)) throw new Error("bad user id");
  if (!url.startsWith(`${R2_PUBLIC()}/`) || url.length > 600 || url.includes("..") || !isOwnStorageFile(url, opts.ownerIds)) {
    throw new FrameError(400, "The reel must be one of your files on our storage.");
  }
  if (!ffmpegPath) throw new FrameError(501, "ffmpeg is not available on this server.");
  const ext = (url.split("?")[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
  const demuxer = DEMUXER_BY_EXT[ext];
  if (!demuxer) throw new FrameError(400, "Only an mp4, mov or webm reel has frames to take.");

  const args = [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    "-protocol_whitelist", "http,https,tcp,tls",
    // -ss before -i seeks to the nearest keyframe and decodes forward: the exact frame, quickly
    "-ss", at.toFixed(3), "-f", demuxer, "-i", url,
    "-frames:v", "1", "-f", "image2", "-c:v", "png", "pipe:1",
  ];
  const png = await new Promise<Buffer>((resolve, reject) => {
    const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let size = 0;
    let stderr = "";
    let fail: string | null = null;
    p.stdout.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MAX_FRAME_BYTES) {
        fail = "The frame is larger than 40 MB.";
        p.kill("SIGKILL");
      } else chunks.push(d);
    });
    p.stderr.on("data", (d: Buffer) => {
      if (stderr.length < 8192) stderr += d.toString();
    });
    const killer = setTimeout(() => {
      fail = "Taking the frame took more than a minute.";
      p.kill("SIGKILL");
    }, FFMPEG_TIMEOUT_MS);
    p.on("error", (e) => {
      clearTimeout(killer);
      reject(new FrameError(500, `ffmpeg could not start (${e.message}).`));
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      if (fail) return reject(new FrameError(500, fail));
      if (code !== 0) return reject(new FrameError(500, `ffmpeg failed: ${stderr.trim().split("\n").pop() || `exit ${code}`}`));
      const out = Buffer.concat(chunks, size);
      if (out.length < 8 || out[0] !== 0x89 || out[1] !== 0x50) return reject(new FrameError(400, "No frame at that second (past the end of the reel?)."));
      resolve(out);
    });
  });
  const key = `uploads/${userId}/frame-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.png`;
  const put = await putBytesToR2(key, png, "image/png");
  return { url: put.url };
}
