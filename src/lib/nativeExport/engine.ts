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
import {
  buildAdvancedVideoCommand,
  buildImageCommand,
  buildStandardVideoCommand,
  ffmpegBin,
  probeMedia,
  runFfmpeg,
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
): Promise<NativeExportResult> {
  const settings = normalizeNativeExportSettings(rawSettings);
  await fs.mkdir(outDir, { recursive: true });

  const filename = nextImgFilename(kind, rng);
  const outputPath = path.join(outDir, filename);
  const identity = synthesizeIdentity({ country: settings.country, city: settings.city, device: settings.device }, rng);

  let blendTemp: string | null = null;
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
      blendTemp = path.join(outDir, `.ne-blend-${Date.now()}-${Math.random().toString(36).slice(2)}.mp4`);
      const blendCmd = selfOverlayCommand(ffmpegBin(), inputPath, blendTemp);
      await runFfmpeg(blendCmd);
      sourceForMain = blendTemp;
    }

    const buildCmd = (osPlatform?: NodeJS.Platform) =>
      settings.advanced
        ? buildAdvancedVideoCommand(
            sourceForMain,
            outputPath,
            info,
            identity,
            { platform: settings.platform, removeAudio: settings.removeAudio, osPlatform },
            rng,
          )
        : buildStandardVideoCommand(
            sourceForMain,
            outputPath,
            info,
            identity,
            { platform: settings.platform, removeAudio: settings.removeAudio, osPlatform },
            rng,
          );

    let { argv, chosen } = buildCmd();
    try {
      await runFfmpeg(argv);
    } catch (err) {
      // On macOS, VideoToolbox can fail in headless/sandboxed environments (-12908); fall back cleanly to libx264.
      if (process.platform === "darwin" && chosen.encoder === "h264_videotoolbox") {
        ({ argv, chosen } = buildCmd("linux"));
        await runFfmpeg(argv);
      } else {
        throw err;
      }
    }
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
  }
}
