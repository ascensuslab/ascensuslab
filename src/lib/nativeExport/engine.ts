// NE1 (2026-12-05) — End-to-end NATIVE EXPORT media processor (SERVER-ONLY).
// Takes a local input file + NativeExportSettings, produces a freshly re-encoded and Apple-packaged
// IMG_XXXX.jpeg (image) or IMG_XXXX.mov (video) in `outDir`, leaving the original untouched.

import fs from "node:fs/promises";
import path from "node:path";
import { normalizeNativeExportSettings, type NativeExportSettings } from "./profiles";
import { nextImgFilename, synthesizeIdentity, type RandomFn, type SynthesizedIdentity } from "./synth";
import { buildMakerNote } from "./makernote";
import { rewriteStsdFile } from "./signature";
import { backdateFile, writeImageExif } from "./exif";
import { selfOverlayCommand } from "./advanced";
import { runFfmpegWarpPipe, waveWarpPlan } from "./warp";
import {
  buildAdvancedVideoCommand,
  buildImageCommand,
  buildRawVideoExtractCommand,
  buildStandardVideoCommand,
  ffmpegBin,
  probeExactTimeline,
  probeMedia,
  rawYuv420pFrameBytes,
  runFfmpeg,
  videoThreadsOf,
  runFfmpegWithReversedRaw,
} from "./render";

export type NativeExportResult = {
  outputPath: string;
  filename: string;
  contentType: "image/jpeg" | "video/quicktime";
  kind: "image" | "video";
  identity: SynthesizedIdentity;
  params: Record<string, unknown>;
  signatureEntries: number;
};

/** Run the full NATIVE EXPORT pipeline on one file (image or video). Deletes partial output on error. */
export async function runNativeExport(
  inputPath: string,
  outDir: string,
  kind: "image" | "video",
  rawSettings: Partial<NativeExportSettings>,
  rng: RandomFn = Math.random,
  /** NE3: ffmpeg threads for the video commands (the worker passes nativeExportThreadsOf(its machine)); default
   *  NATIVE_EXPORT_FFMPEG_THREADS. The photo command never takes it (its choices are pinned). */
  opts: { threads?: number } = {},
): Promise<NativeExportResult> {
  const settings = normalizeNativeExportSettings(rawSettings);
  await fs.mkdir(outDir, { recursive: true });

  const filename = nextImgFilename(kind, rng);
  const outputPath = path.join(outDir, filename);
  const identity = synthesizeIdentity({ country: settings.country, city: settings.city, device: settings.device }, rng);

  let blendTemp: string | null = null;
  let rawTemp: string | null = null;
  try {
    const info = await probeMedia(inputPath);

    if (kind === "image") {
      const { argv, chosen, outputSize } = buildImageCommand(inputPath, outputPath, info, rng);
      await runFfmpeg(argv);
      const { bytes: mnBytes, photoId } = buildMakerNote(identity.device.makernote, rng);
      await writeImageExif(outputPath, identity, outputSize[0], outputSize[1], mnBytes, rng);
      await backdateFile(outputPath, identity.time.utcEpochSec);
      return {
        outputPath,
        filename,
        contentType: "image/jpeg",
        kind: "image",
        identity,
        params: { ...chosen, photo_id: photoId },
        signatureEntries: 0,
      };
    }

    // Video path
    let sourceForMain = inputPath;
    if (settings.advanced && settings.selfOverlay) {
      const tag = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      blendTemp = path.join(outDir, `.ne-blend-${tag}.mp4`);
      // NE2: the reversed copy is decoded to disk once, then streamed backwards into the blend (bounded memory)
      rawTemp = path.join(outDir, `.ne-rev-${tag}.yuv`);
      // NE3: both in the CODED orientation (-noautorotate), as the advanced pass reads its input
      await runFfmpeg(buildRawVideoExtractCommand(inputPath, rawTemp, opts.threads));
      const frameBytes = rawYuv420pFrameBytes(info.codedWidth, info.codedHeight);
      const frames = Math.floor((await fs.stat(rawTemp)).size / frameBytes);
      const fps = info.fps ?? (info.duration > 0 && frames > 0 ? frames / info.duration : 30);
      const blendCmd = selfOverlayCommand(
        ffmpegBin(),
        inputPath,
        blendTemp,
        { width: info.codedWidth, height: info.codedHeight, fps },
        undefined,
        videoThreadsOf(opts.threads),
      );
      await runFfmpegWithReversedRaw(blendCmd, rawTemp, frameBytes);
      await fs.unlink(rawTemp).catch(() => {});
      rawTemp = null;
      sourceForMain = blendTemp;
    }

    // NE3: an advanced export whose input has an exactly regular timeline runs its wave warp in the engine (warp.ts),
    // between two ffmpeg processes — same output, ~5× faster; any other input keeps the single-pass command (geq)
    const timeline = settings.advanced ? await probeExactTimeline(sourceForMain) : null;
    const buildCmd = (osPlatform?: NodeJS.Platform) =>
      settings.advanced
        ? buildAdvancedVideoCommand(
            sourceForMain,
            outputPath,
            info,
            identity,
            { platform: settings.platform, removeAudio: settings.removeAudio, osPlatform, threads: opts.threads, timeline },
            rng,
          )
        : { ...buildStandardVideoCommand(
            sourceForMain,
            outputPath,
            info,
            identity,
            { platform: settings.platform, removeAudio: settings.removeAudio, osPlatform, threads: opts.threads },
            rng,
          ), split: null };
    const run = async (cmd: ReturnType<typeof buildCmd>): Promise<void> => {
      if (!cmd.split) return runFfmpeg(cmd.argv);
      await runFfmpegWarpPipe(cmd.split.pre, cmd.split.post, waveWarpPlan(cmd.split.width, cmd.split.height, cmd.split.wave));
      cmd.chosen.wave_warp = "engine";
    };

    let cmd = buildCmd();
    try {
      await run(cmd);
    } catch (err) {
      // On macOS, VideoToolbox can fail in headless/sandboxed environments (-12908); fall back cleanly to libx264.
      if (process.platform === "darwin" && cmd.chosen.encoder === "h264_videotoolbox") {
        cmd = buildCmd("linux");
        await run(cmd);
      } else {
        throw err;
      }
    }
    const { chosen } = cmd;
    const signatureEntries = await rewriteStsdFile(outputPath);
    await backdateFile(outputPath, identity.time.utcEpochSec);

    return {
      outputPath,
      filename,
      contentType: "video/quicktime",
      kind: "video",
      identity,
      params: { ...chosen, signature_entries: signatureEntries },
      signatureEntries,
    };
  } catch (err) {
    await fs.unlink(outputPath).catch(() => {});
    throw err;
  } finally {
    if (blendTemp) await fs.unlink(blendTemp).catch(() => {});
    if (rawTemp) await fs.unlink(rawTemp).catch(() => {});
  }
}
