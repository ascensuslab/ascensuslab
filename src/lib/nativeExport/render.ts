// NE1 (2026-12-05) — FFprobe & FFmpeg rendering pipelines for NATIVE EXPORT (SERVER-ONLY).
// On macOS uses h264_videotoolbox (-allow_sw 1); on Linux (Trigger.dev worker) uses libx264,
// followed by signature.ts rewriteStsdFile() to set VendorID='appl' and CompressorName='H.264'.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  NATIVE_EXPORT_PLATFORMS,
  NATIVE_EXPORT_RANGES,
  VIDEO_BRAND,
  VIDEO_HANDLERS,
  type NativeExportPlatformKey,
} from "./profiles";
import { randInt, randUniform, type RandomFn, type SynthesizedIdentity } from "./synth";
import { ADVANCED_RANGES, buildAdvancedChain } from "./advanced";

const execFileAsync = promisify(execFile);

export const ffmpegBin = (): string => process.env.FFMPEG_PATH?.trim() || "ffmpeg";
export const ffprobeBin = (): string => process.env.FFPROBE_PATH?.trim() || "ffprobe";

export type MediaProbe = {
  width: number;
  height: number;
  codedWidth: number;
  codedHeight: number;
  rotation: number;
  duration: number;
  hasAudio: boolean;
};

export async function probeMedia(filePath: string): Promise<MediaProbe> {
  const { stdout } = await execFileAsync(
    ffprobeBin(),
    ["-v", "error", "-show_streams", "-show_format", "-of", "json", filePath],
    { maxBuffer: 10 * 1024 * 1024 },
  );
  const data = JSON.parse(stdout) as {
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      duration?: string;
      tags?: Record<string, string>;
      side_data_list?: Array<{ rotation?: number | string }>;
    }>;
    format?: { duration?: string };
  };
  const streams = data.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video");
  if (!video || !video.width || !video.height) {
    throw new Error("ffprobe: no video/image stream found");
  }
  const audio = streams.find((s) => s.codec_type === "audio");

  let rotation = 0;
  for (const side of video.side_data_list ?? []) {
    if (side.rotation !== undefined && side.rotation !== null) {
      rotation = Math.trunc(Number(side.rotation));
    }
  }
  if (!rotation && video.tags?.rotate) {
    rotation = Math.trunc(Number(video.tags.rotate));
  }
  rotation = ((rotation % 360) + 360) % 360;

  const codedWidth = Math.trunc(video.width);
  const codedHeight = Math.trunc(video.height);
  const swapped = rotation === 90 || rotation === 270;
  const width = swapped ? codedHeight : codedWidth;
  const height = swapped ? codedWidth : codedHeight;
  const duration = Number(data.format?.duration ?? video.duration ?? 0) || 0;

  return { width, height, codedWidth, codedHeight, rotation, duration, hasAudio: !!audio };
}

export function resolveTargetSize(info: MediaProbe, platform: NativeExportPlatformKey = "original"): [number, number] {
  const preset = NATIVE_EXPORT_PLATFORMS[platform]?.size ?? null;
  const [rawW, rawH] = preset ?? [info.width, info.height];
  // H.264 requires even dimensions
  return [Math.max(2, Math.floor(rawW / 2) * 2), Math.max(2, Math.floor(rawH / 2) * 2)];
}

export function buildVisualReencodeChain(rng: RandomFn = Math.random): { parts: string[]; chosen: Record<string, unknown> } {
  const chosen: Record<string, unknown> = {};
  const rotateDeg = randUniform(NATIVE_EXPORT_RANGES.rotateDeg[0], NATIVE_EXPORT_RANGES.rotateDeg[1], rng);
  chosen.rotate_deg = rotateDeg;
  const parts: string[] = ["format=yuv420p", `rotate=${rotateDeg.toFixed(3)}*PI/180`];

  if (rng() < NATIVE_EXPORT_RANGES.cropScaleChance) {
    const cs = randUniform(NATIVE_EXPORT_RANGES.cropScale[0], NATIVE_EXPORT_RANGES.cropScale[1], rng);
    chosen.crop_scale = cs;
    parts.push(`crop=iw*${cs.toFixed(4)}:ih*${cs.toFixed(4)}`);
  } else {
    chosen.crop_scale = null;
  }

  const vignette = randUniform(NATIVE_EXPORT_RANGES.vignette[0], NATIVE_EXPORT_RANGES.vignette[1], rng);
  const noise = randUniform(NATIVE_EXPORT_RANGES.noise[0], NATIVE_EXPORT_RANGES.noise[1], rng);
  const unsharp = randUniform(NATIVE_EXPORT_RANGES.unsharp[0], NATIVE_EXPORT_RANGES.unsharp[1], rng);
  const k1 = randUniform(NATIVE_EXPORT_RANGES.lensK1[0], NATIVE_EXPORT_RANGES.lensK1[1], rng);
  const k2 = randUniform(NATIVE_EXPORT_RANGES.lensK2[0], NATIVE_EXPORT_RANGES.lensK2[1], rng);
  chosen.vignette = vignette;
  chosen.noise = noise;
  chosen.unsharp = unsharp;
  chosen.lens_k1 = k1;
  chosen.lens_k2 = k2;

  parts.push(
    `vignette=${vignette.toFixed(3)}`,
    `noise=alls=${noise.toFixed(1)}:allf=t+u`,
    `unsharp=5:5:${unsharp.toFixed(2)}:5:5:0.0`,
    `lenscorrection=k1=${k1.toFixed(6)}:k2=${k2.toFixed(6)}`,
  );

  const left = randUniform(NATIVE_EXPORT_RANGES.edgeCrop[0], NATIVE_EXPORT_RANGES.edgeCrop[1], rng);
  const right = randUniform(NATIVE_EXPORT_RANGES.edgeCrop[0], NATIVE_EXPORT_RANGES.edgeCrop[1], rng);
  const top = randUniform(NATIVE_EXPORT_RANGES.edgeCrop[0], NATIVE_EXPORT_RANGES.edgeCrop[1], rng);
  const bottom = randUniform(NATIVE_EXPORT_RANGES.edgeCrop[0], NATIVE_EXPORT_RANGES.edgeCrop[1], rng);
  chosen.edge_crop = [left, right, top, bottom];
  parts.push(
    `crop=w='iw-(iw*${left.toFixed(4)})-(iw*${right.toFixed(4)})':h='ih-(ih*${top.toFixed(4)})-(ih*${bottom.toFixed(4)})':x='iw*${left.toFixed(4)}':y='ih*${top.toFixed(4)}'`,
  );

  return { parts, chosen };
}

export function videoMetadataArgs(identity: SynthesizedIdentity, hasAudio: boolean): string[] {
  const loc = identity.locationShort;
  const args: string[] = [
    "-metadata", `location=${loc}`,
    "-metadata", `location-eng=${loc}`,
    "-metadata:s:v", `location=${loc}`,
    "-metadata", `com.apple.quicktime.location.ISO6709=${identity.locationIso6709}`,
    "-metadata", `com.apple.quicktime.location.accuracy.horizontal=${identity.locationAccuracy}`,
    "-metadata", `creation_time=${identity.time.utcIso}`,
    "-metadata", `com.apple.quicktime.creationdate=${identity.time.localQuickTime}`,
    "-metadata:s:v", `creation_time=${identity.time.utcIso}`,
  ];
  if (hasAudio) args.push("-metadata:s:a", `creation_time=${identity.time.utcIso}`);
  args.push(
    "-metadata", "com.apple.quicktime.make=Apple",
    "-metadata", `com.apple.quicktime.model=${identity.device.model}`,
    "-metadata", `com.apple.quicktime.software=${identity.device.software}`,
    "-metadata", "com.apple.quicktime.full-frame-rate-playback-intent=1",
    "-metadata:s:v", `handler_name=${VIDEO_HANDLERS.v}`,
  );
  if (hasAudio) args.push("-metadata:s:a", `handler_name=${VIDEO_HANDLERS.a}`);
  args.push("-metadata:s:v", "language=und");
  if (hasAudio) args.push("-metadata:s:a", "language=und");
  return args;
}

export function videoEncoderArgs(bitrateK: number, platform: NodeJS.Platform = process.platform): { encoder: string; args: string[] } {
  if (platform === "darwin") {
    return {
      encoder: "h264_videotoolbox",
      args: ["-c:v", "h264_videotoolbox", "-b:v", `${bitrateK}k`, "-allow_sw", "1", "-pix_fmt", "yuv420p"],
    };
  }
  return {
    encoder: "libx264",
    args: ["-c:v", "libx264", "-preset", "medium", "-b:v", `${bitrateK}k`, "-pix_fmt", "yuv420p"],
  };
}

export function buildImageCommand(
  src: string,
  dst: string,
  info: MediaProbe,
  rng: RandomFn = Math.random,
): { argv: string[]; chosen: Record<string, unknown> } {
  const { parts, chosen } = buildVisualReencodeChain(rng);
  const chain = [...parts, `scale=${info.width}x${info.height}`, "setsar=1"];
  chosen.output_size = [info.width, info.height];
  chosen.jpeg_quality = NATIVE_EXPORT_RANGES.jpegQuality;
  const argv = [
    ffmpegBin(), "-nostdin", "-v", "error",
    "-thread_queue_size", "512",
    "-i", src, "-y",
    "-filter:v", chain.join(","),
    "-map_metadata", "-1",
    "-vcodec", "mjpeg",
    "-q:v", String(NATIVE_EXPORT_RANGES.jpegQuality),
    dst,
  ];
  return { argv, chosen };
}

export function buildStandardVideoCommand(
  src: string,
  dst: string,
  info: MediaProbe,
  identity: SynthesizedIdentity,
  opts: { platform?: NativeExportPlatformKey; removeAudio?: boolean; osPlatform?: NodeJS.Platform } = {},
  rng: RandomFn = Math.random,
): { argv: string[]; chosen: Record<string, unknown> } {
  const trim = randUniform(NATIVE_EXPORT_RANGES.videoTrimHead[0], NATIVE_EXPORT_RANGES.videoTrimHead[1], rng);
  const tempo = randUniform(NATIVE_EXPORT_RANGES.videoAtempo[0], NATIVE_EXPORT_RANGES.videoAtempo[1], rng);
  const volume = randUniform(NATIVE_EXPORT_RANGES.videoVolume[0], NATIVE_EXPORT_RANGES.videoVolume[1], rng);
  const bitrate = randInt(NATIVE_EXPORT_RANGES.videoBitrateK[0], NATIVE_EXPORT_RANGES.videoBitrateK[1], rng);
  const platform = opts.platform ?? "original";
  const [w, h] = resolveTargetSize(info, platform);
  const duration = Math.max(0.1, (info.duration - trim) / tempo);
  const keepAudio = info.hasAudio && !opts.removeAudio;

  const { parts, chosen } = buildVisualReencodeChain(rng);
  const enc = videoEncoderArgs(bitrate, opts.osPlatform);
  Object.assign(chosen, {
    trim_head: trim,
    atempo: tempo,
    volume: keepAudio ? volume : null,
    bitrate_k: bitrate,
    output_size: [w, h],
    duration,
    encoder: enc.encoder,
    platform,
  });

  const chain = [
    ...parts,
    `scale=${w}:${h}:force_original_aspect_ratio=disable`,
    "format=yuv420p",
    "pad=ceil(iw/2)*2:ceil(ih/2)*2",
    "setsar=1",
    `setpts=PTS/${tempo.toFixed(4)}`,
  ];

  const argv: string[] = [
    ffmpegBin(), "-nostdin", "-v", "error",
    "-ss", trim.toFixed(2),
    "-thread_queue_size", "512",
    "-i", src, "-y",
  ];
  if (keepAudio) {
    argv.push("-filter:a", `volume=${volume.toFixed(4)},atempo=${tempo.toFixed(4)}`);
  } else {
    argv.push("-an");
  }
  argv.push(
    "-filter:v", chain.join(","),
    "-f", "mov",
    "-brand", VIDEO_BRAND,
    "-movflags", "+faststart+use_metadata_tags",
    "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
    ...videoMetadataArgs(identity, keepAudio),
    "-t", duration.toFixed(2),
    "-map_metadata", "-1",
    "-threads", "0",
    ...enc.args,
    dst,
  );
  return { argv, chosen };
}

export function buildAdvancedVideoCommand(
  src: string,
  dst: string,
  info: MediaProbe,
  identity: SynthesizedIdentity,
  opts: { platform?: NativeExportPlatformKey; removeAudio?: boolean; osPlatform?: NodeJS.Platform } = {},
  rng: RandomFn = Math.random,
): { argv: string[]; chosen: Record<string, unknown> } {
  const platform = opts.platform ?? "original";
  const [w, h] = resolveTargetSize(info, platform);
  const { chain, speed, chosen } = buildAdvancedChain(w, h, info.rotation, rng);
  const cutStart = randUniform(ADVANCED_RANGES.cutStart[0], ADVANCED_RANGES.cutStart[1], rng);
  const cutEnd = randUniform(ADVANCED_RANGES.cutEnd[0], ADVANCED_RANGES.cutEnd[1], rng);
  const volume = randUniform(ADVANCED_RANGES.volume[0], ADVANCED_RANGES.volume[1], rng);
  const fps = randUniform(ADVANCED_RANGES.framerate[0], ADVANCED_RANGES.framerate[1], rng);
  const bitrate = randInt(NATIVE_EXPORT_RANGES.videoBitrateK[0], NATIVE_EXPORT_RANGES.videoBitrateK[1], rng);
  const audioBitrate = randInt(ADVANCED_RANGES.audioBitrateK[0], ADVANCED_RANGES.audioBitrateK[1], rng);
  const duration = Math.max(0.1, (info.duration - cutStart - cutEnd) / speed);
  const keepAudio = info.hasAudio && !opts.removeAudio;
  const enc = videoEncoderArgs(bitrate, opts.osPlatform);

  Object.assign(chosen, {
    cut_start: cutStart,
    cut_end: cutEnd,
    framerate: fps,
    bitrate_k: bitrate,
    audio_bitrate_k: keepAudio ? audioBitrate : null,
    volume: keepAudio ? volume : null,
    atempo: speed,
    duration,
    output_size: [w, h],
    encoder: enc.encoder,
    mode: "advanced",
    platform,
  });

  const argv: string[] = [
    ffmpegBin(), "-nostdin", "-v", "error",
    "-noautorotate",
    "-thread_queue_size", "512",
    "-i", src, "-y",
    "-filter_complex", chain,
  ];
  if (keepAudio) {
    argv.push("-b:a", `${audioBitrate}k`, "-filter:a", `atempo=${speed.toFixed(4)},volume=${volume.toFixed(4)}`);
  } else {
    argv.push("-an");
  }
  argv.push(
    "-r", fps.toFixed(2),
    "-ss", cutStart.toFixed(2),
    "-t", duration.toFixed(2),
    "-f", "mov",
    "-brand", VIDEO_BRAND,
    "-movflags", "+faststart+use_metadata_tags",
    "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
    ...videoMetadataArgs(identity, keepAudio),
    "-map_metadata", "-1",
    "-threads", "0",
    ...enc.args,
    dst,
  );
  return { argv, chosen };
}

export async function runFfmpeg(argv: readonly string[], timeoutMs = 15 * 60_000): Promise<void> {
  const [bin, ...args] = argv;
  try {
    await execFileAsync(bin, args, { maxBuffer: 20 * 1024 * 1024, timeout: timeoutMs });
  } catch (err) {
    const e = err as { stderr?: string; message?: string };
    throw new Error(`ffmpeg failed: ${(e.stderr || e.message || String(err)).trim().slice(0, 1500)}`);
  }
}
