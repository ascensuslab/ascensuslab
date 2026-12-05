// RV1a (2026-12-05, docs/VOICE.md): the engine's AudioMixer in Lab — SERVER ONLY. The package's FfmpegMixer, run on the
// ffmpeg-static binary Lab already ships (next.config.ts outputFileTracingIncludes lists every route that spawns it).
// The package measures the dry voice with ffprobe; Lab has no ffprobe binary (no ffprobe-static), so `duration` is
// overridden here to read ffmpeg's own "Duration:" line (as src/lib/videoSeconds.ts does); the vendored mixer also uses it
// to measure the looping takes (VENDORED.md "Lab changes"). Only files on the local disk are read (the temp voice; with the local store, the ambience takes).
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { FfmpegMixer, PROBE_TIMEOUT_MS } from "@/lib/voice-engine/effects/mixer";
import { runBounded } from "@/lib/voice-engine/util/run";

/** ffmpeg's "Duration: hh:mm:ss.cc" → seconds, or 0 (PURE — scripts/voice-golden.mts). */
export function durationOfStderr(stderr: string): number {
  const d = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr);
  return d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
}

/** One `ffmpeg -i <local file>` → its stderr (capped at 64 KB); the process group SIGKILLed at the timeout ("" then).
 *  ffmpeg exits 1 here (no output file): the code is ignored, only the Duration line counts. */
async function probe(file: string): Promise<string> {
  if (!ffmpegPath) throw new Error("ffmpeg binary unavailable");
  const r = await runBounded(ffmpegPath as string, ["-hide_banner", "-nostdin", "-protocol_whitelist", "file", "-i", file], { timeoutMs: PROBE_TIMEOUT_MS }).catch(() => null);
  return r?.stderr ?? "";
}

export class LabMixer extends FfmpegMixer {
  constructor() {
    super({ ffmpeg: (ffmpegPath as string | null) ?? "ffmpeg", ffprobe: "unused" });
  }
  override async duration(file: string): Promise<number> {
    return durationOfStderr(await probe(file));
  }
}

/** An MP3's length in seconds (0 when unreadable), measured from a temp copy. */
export async function audioSeconds(bytes: Uint8Array): Promise<number> {
  const dir = await mkdtemp(join(tmpdir(), "voice-len-"));
  try {
    const f = join(dir, "line.mp3");
    await writeFile(f, bytes);
    return Math.round(durationOfStderr(await probe(f)) * 100) / 100;
  } catch {
    return 0;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
