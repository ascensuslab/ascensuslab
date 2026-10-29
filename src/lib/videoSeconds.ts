// A video's length in seconds, read by ffmpeg from its URL — SERVER ONLY. Moved here unchanged from the old app-model
// helpers (AN1, 2026-10-29: the outfit pick and the wardrobe describe went, this one function stayed): a Copy-sheet run
// (src/lib/trending/copyRun.ts) and the Studio's Prepare (src/lib/studio/prepare.ts) read a reel's length when the feed and
// the copy carry none.
//   - ffmpeg reads the video BY URL with range requests (a 500 MB clip is never downloaded); the demuxer is forced from the
//     extension (never auto-probed — a playlist format would fetch other URLs) and only http(s) is allowed (posterServer's
//     and trimServer's rule). No output file: `-i <url>` alone prints the Duration line on stderr and exits.
// Vercel: every route that calls it needs the ffmpeg binary in next.config's outputFileTracingIncludes
// (/api/trending/copy-run and /api/studio have it).
import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";

const FFMPEG_TIMEOUT_MS = 25_000;
const DEMUXER: Record<string, string> = { mp4: "mov,mp4,m4a,3gp,3g2,mj2", mov: "mov,mp4,m4a,3gp,3g2,mj2", webm: "matroska,webm" };
const extOf = (url: string) => (url.split(/[?#]/)[0]!.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();

/** One ffmpeg run → its stderr (capped at 64 KB), SIGKILL on timeout. */
function ffmpegStderr(args: string[]): Promise<string> {
  if (!ffmpegPath) return Promise.resolve("");
  return new Promise((resolve) => {
    const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr?.on("data", (d: Buffer) => {
      if (err.length < 65536) err += d.toString();
    });
    const killer = setTimeout(() => p.kill("SIGKILL"), FFMPEG_TIMEOUT_MS);
    p.on("error", () => {
      clearTimeout(killer);
      resolve(err);
    });
    p.on("close", () => {
      clearTimeout(killer);
      resolve(err);
    });
  });
}

/** A video's length in seconds (ffmpeg's Duration line, read by URL), or 0 (not a known video extension, unreadable). */
export async function videoSeconds(url: string): Promise<number> {
  const demuxer = DEMUXER[extOf(url)];
  if (!demuxer) return 0;
  const err = await ffmpegStderr(["-hide_banner", "-nostdin", "-protocol_whitelist", "http,https,tcp,tls", "-f", demuxer, "-i", url]);
  const d = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(err);
  return d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
}
