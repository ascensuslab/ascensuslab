// NE1 (2026-12-05) — FFprobe & FFmpeg rendering pipelines for NATIVE EXPORT (SERVER-ONLY).
// On macOS uses h264_videotoolbox (-allow_sw 1); on Linux (Trigger.dev worker) uses libx264,
// followed by signature.ts rewriteStsdFile() to set VendorID='appl' and CompressorName='H.264'.

import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import { promisify } from "node:util";
import {
  NATIVE_EXPORT_FFMPEG_THREADS,
  NATIVE_EXPORT_PLATFORMS,
  NATIVE_EXPORT_RANGES,
  VIDEO_BRAND,
  VIDEO_HANDLERS,
  type NativeExportPlatformKey,
} from "./profiles";
import { randInt, randUniform, type RandomFn, type SynthesizedIdentity } from "./synth";
import { ADVANCED_RANGES, buildAdvancedChain, type WaveWarp } from "./advanced";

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
  /** NE2: the video stream's frame rate (avg_frame_rate, else r_frame_rate); undefined when ffprobe gives none */
  fps?: number;
};

const rateOf = (raw: string | undefined): number | undefined => {
  const m = /^(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/.exec(raw ?? "");
  if (!m) return undefined;
  const v = Number(m[1]) / (m[2] ? Number(m[2]) : 1);
  return Number.isFinite(v) && v > 0 && v < 1000 ? v : undefined;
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
      avg_frame_rate?: string;
      r_frame_rate?: string;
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

  const fps = rateOf(video.avg_frame_rate) ?? rateOf(video.r_frame_rate);

  return { width, height, codedWidth, codedHeight, rotation, duration, hasAudio: !!audio, ...(fps ? { fps } : {}) };
}

export function resolveTargetSize(info: MediaProbe, platform: NativeExportPlatformKey = "original"): [number, number] {
  const preset = NATIVE_EXPORT_PLATFORMS[platform]?.size ?? null;
  const [rawW, rawH] = preset ?? [info.width, info.height];
  // H.264 requires even dimensions
  return [Math.max(2, Math.floor(rawW / 2) * 2), Math.max(2, Math.floor(rawH / 2) * 2)];
}

/** NE1b: resolve realistic iPhone 12MP photo dimensions while preserving composition.
 *  Never downscales images whose long edge is already >= 3024 px. Small AI outputs (e.g. 896×1200)
 *  snap to native iPhone camera frames (3024×4032 for ~3:4, 2268×4032 for ~9:16, 3024×3024 for ~1:1)
 *  or scale proportionally to a 4032 px long edge for other aspect ratios. */
export function resolveImageSize(info: Pick<MediaProbe, "width" | "height">): { width: number; height: number; snapped: boolean } {
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const w = Math.max(2, info.width);
  const h = Math.max(2, info.height);
  if (Math.max(w, h) >= 3024) {
    return { width: even(w), height: even(h), snapped: false };
  }
  const ar = w / h;
  if (ar >= 0.72 && ar <= 0.78) return { width: 3024, height: 4032, snapped: true };
  if (ar >= 1.28 && ar <= 1.39) return { width: 4032, height: 3024, snapped: true };
  if (ar >= 0.54 && ar <= 0.59) return { width: 2268, height: 4032, snapped: true };
  if (ar >= 1.7 && ar <= 1.85) return { width: 4032, height: 2268, snapped: true };
  if (ar >= 0.96 && ar <= 1.04) return { width: 3024, height: 3024, snapped: true };
  const scale = 4032 / Math.max(w, h);
  return { width: even(w * scale), height: even(h * scale), snapped: false };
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

/** NE3: the thread count a video command uses — `threads` when it is a whole number in 1..8, else the default
 *  (NATIVE_EXPORT_FFMPEG_THREADS). Never 0 (host-sized): see NATIVE_EXPORT_FFMPEG_THREADS. */
export const videoThreadsOf = (threads?: number): number =>
  Number.isInteger(threads) && threads! >= 1 && threads! <= 8 ? threads! : NATIVE_EXPORT_FFMPEG_THREADS;

/** NE2: global ffmpeg thread caps for a video command (filters + filter_complex); the decoder and the encoder get
 *  their own "-threads" (before "-i" / before the output). Never host-sized: see NATIVE_EXPORT_FFMPEG_THREADS. */
export function videoThreadArgs(threads?: number): string[] {
  const t = String(videoThreadsOf(threads));
  return ["-filter_threads", t, "-filter_complex_threads", t];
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
): { argv: string[]; chosen: Record<string, unknown>; outputSize: [number, number] } {
  const { parts, chosen } = buildVisualReencodeChain(rng);
  const target = resolveImageSize(info);
  const scaleFilters = target.snapped
    ? [`scale=${target.width}:${target.height}:flags=lanczos:force_original_aspect_ratio=increase`, `crop=${target.width}:${target.height}`]
    : [`scale=${target.width}:${target.height}:flags=lanczos`];
  // Convert sRGB pixels accurately into Display P3 (smpte432 primaries + sRGB transfer, full PC range) to match the
  // embedded Apple Display P3 ICC profile without oversaturation or black/white clipping.
  const chain = [
    ...parts,
    ...scaleFilters,
    "colorspace=iall=bt709:iprimaries=bt709:itrc=srgb:irange=tv:primaries=smpte432:trc=srgb:space=bt709:range=pc",
    "setsar=1",
  ];
  chosen.output_size = [target.width, target.height];
  chosen.jpeg_quality = NATIVE_EXPORT_RANGES.jpegQuality;
  const argv = [
    ffmpegBin(), "-nostdin", "-v", "error",
    "-thread_queue_size", "512",
    "-i", src, "-y",
    "-filter:v", chain.join(","),
    "-fflags", "+bitexact", "-flags:v", "+bitexact",
    "-map_metadata", "-1",
    "-vcodec", "mjpeg",
    "-q:v", String(NATIVE_EXPORT_RANGES.jpegQuality),
    dst,
  ];
  return { argv, chosen, outputSize: [target.width, target.height] };
}

export function buildStandardVideoCommand(
  src: string,
  dst: string,
  info: MediaProbe,
  identity: SynthesizedIdentity,
  opts: { platform?: NativeExportPlatformKey; removeAudio?: boolean; osPlatform?: NodeJS.Platform; threads?: number } = {},
  rng: RandomFn = Math.random,
): { argv: string[]; chosen: Record<string, unknown> } {
  const threads = String(videoThreadsOf(opts.threads));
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
    ...videoThreadArgs(opts.threads),
    "-ss", trim.toFixed(2),
    "-thread_queue_size", "512",
    "-threads", threads,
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
    "-threads", threads,
    ...enc.args,
    dst,
  );
  return { argv, chosen };
}

/** NE3: a source's video timeline when it is EXACTLY regular — every frame's pts is n × step in `timeBase`, from 0, and
 *  the file starts at 0 (no stream starting earlier) — so the frames can travel as raw video (no timestamps) and get
 *  their very same pts back (-framerate den/(step·num) + settb=num/den). Anything else → null (the single-pass command). */
export type ExactTimeline = { timeBase: [number, number]; step: number; frames: number };

export async function probeExactTimeline(filePath: string): Promise<ExactTimeline | null> {
  try {
    const { stdout } = await execFileAsync(
      ffprobeBin(),
      ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=time_base:format=start_time:packet=pts", "-of", "json", filePath],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    const data = JSON.parse(stdout) as { streams?: { time_base?: string }[]; packets?: { pts?: number }[]; format?: { start_time?: string } };
    const m = /^(\d+)\/(\d+)$/.exec(data.streams?.[0]?.time_base ?? "");
    if (!m || Number(data.format?.start_time ?? NaN) !== 0) return null;
    const timeBase: [number, number] = [Number(m[1]), Number(m[2])];
    const pts = (data.packets ?? []).map((p) => p.pts);
    if (pts.length < 2 || pts.some((v) => !Number.isInteger(v))) return null;
    const sorted = (pts as number[]).sort((a, b) => a - b);
    const step = sorted[1] - sorted[0];
    if (sorted[0] !== 0 || step <= 0) return null;
    for (let n = 0; n < sorted.length; n++) if (sorted[n] !== n * step) return null;
    if (!(timeBase[0] > 0 && timeBase[1] > 0)) return null;
    return { timeBase, step, frames: sorted.length };
  } catch {
    return null;
  }
}

/** NE3: the advanced export as two ffmpeg processes around the wave warp (runFfmpegWarpPipe): `pre` decodes and runs the
 *  chain up to the hflip, writing raw yuv420p frames to stdout; the engine warps each frame (warp.ts — the geq's exact
 *  math, precomputed); `post` reads them on stdin with the source's own timestamps back, runs the rest of the chain, takes
 *  the audio from the source and encodes with the single-pass command's very output options. */
export type AdvancedSplit = { pre: string[]; post: string[]; width: number; height: number; wave: WaveWarp };

export function buildAdvancedVideoCommand(
  src: string,
  dst: string,
  info: MediaProbe,
  identity: SynthesizedIdentity,
  opts: {
    platform?: NativeExportPlatformKey;
    removeAudio?: boolean;
    osPlatform?: NodeJS.Platform;
    threads?: number;
    /** NE3: `src`'s exact timeline (probeExactTimeline) — given, the result also carries `split` */
    timeline?: ExactTimeline | null;
  } = {},
  rng: RandomFn = Math.random,
): { argv: string[]; chosen: Record<string, unknown>; split: AdvancedSplit | null } {
  const threads = String(videoThreadsOf(opts.threads));
  const platform = opts.platform ?? "original";
  const [w, h] = resolveTargetSize(info, platform);
  const { chain, speed, chosen, split: parts } = buildAdvancedChain(w, h, info.rotation, rng);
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

  const audioArgs = keepAudio ? ["-b:a", `${audioBitrate}k`, "-filter:a", `atempo=${speed.toFixed(4)},volume=${volume.toFixed(4)}`] : ["-an"];
  const outputArgs = [
    "-r", fps.toFixed(2),
    "-ss", cutStart.toFixed(2),
    "-t", duration.toFixed(2),
    "-f", "mov",
    "-brand", VIDEO_BRAND,
    "-movflags", "+faststart+use_metadata_tags",
    "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
    ...videoMetadataArgs(identity, keepAudio),
    "-map_metadata", "-1",
    "-threads", threads,
    ...enc.args,
    dst,
  ];
  const argv: string[] = [
    ffmpegBin(), "-nostdin", "-v", "error",
    ...videoThreadArgs(opts.threads),
    "-noautorotate",
    "-thread_queue_size", "512",
    "-threads", threads,
    "-i", src, "-y",
    "-filter_complex", chain,
    ...audioArgs,
    ...outputArgs,
  ];

  let split: AdvancedSplit | null = null;
  const tl = opts.timeline;
  if (tl && w % 2 === 0 && h % 2 === 0) {
    const [num, den] = tl.timeBase;
    const pre = [
      ffmpegBin(), "-nostdin", "-v", "error",
      ...videoThreadArgs(opts.threads),
      "-noautorotate",
      "-thread_queue_size", "512",
      "-threads", threads,
      "-i", src,
      "-filter_complex", `${parts.pre},format=yuv420p[_pre]`,
      "-map", "[_pre]", "-an", "-sn", "-dn",
      "-fps_mode", "passthrough",
      "-f", "rawvideo", "-pix_fmt", "yuv420p", "pipe:1",
    ];
    const post = [
      ffmpegBin(), "-nostdin", "-v", "error",
      ...videoThreadArgs(opts.threads),
      "-f", "rawvideo", "-pix_fmt", "yuv420p", "-video_size", `${w}x${h}`, "-framerate", `${den}/${tl.step * num}`, "-i", "pipe:0",
      ...(keepAudio ? ["-thread_queue_size", "512", "-i", src] : []),
      "-y",
      "-filter_complex", `${parts.maps}[0:v]settb=${num}/${den},${parts.post.join(",")}${parts.tail}[_out]`,
      "-map", "[_out]",
      ...(keepAudio ? ["-map", "1:a:0"] : []),
      ...audioArgs,
      ...outputArgs,
    ];
    split = { pre, post, width: w, height: h, wave: parts.wave };
  }
  return { argv, chosen, split };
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

/** NE2: bytes of one raw yuv420p frame (ffmpeg rawvideo, no padding; odd sizes round the chroma planes up). */
export function rawYuv420pFrameBytes(width: number, height: number): number {
  return width * height + 2 * Math.ceil(width / 2) * Math.ceil(height / 2);
}

/** NE2: decode the source's first video stream to a raw yuv420p file on disk, so the self-overlay can play it backwards
 *  without ffmpeg's `reverse` filter holding the whole clip in RAM. NE3: in the CODED orientation (-noautorotate), as the
 *  advanced pass reads input 0 — the chain's own transpose then turns the blend once. */
export function buildRawVideoExtractCommand(src: string, rawPath: string, threads?: number): string[] {
  const t = String(videoThreadsOf(threads));
  return [
    ffmpegBin(), "-nostdin", "-v", "error", "-y",
    "-filter_threads", t,
    "-noautorotate",
    "-threads", t,
    "-i", src,
    "-map", "0:v:0", "-an", "-sn", "-dn",
    "-fps_mode", "passthrough",
    "-pix_fmt", "yuv420p",
    "-f", "rawvideo",
    rawPath,
  ];
}

/** NE2: run an ffmpeg command whose `pipe:0` input is the raw yuv420p file at `rawPath` played BACKWARDS (last frame
 *  first), streamed frame by frame with backpressure: memory stays at a few frames whatever the clip length. */
export async function runFfmpegWithReversedRaw(
  argv: readonly string[],
  rawPath: string,
  frameBytes: number,
  timeoutMs = 15 * 60_000,
): Promise<void> {
  const [bin, ...args] = argv;
  const { size } = await fs.stat(rawPath);
  const frames = Math.floor(size / frameBytes);
  if (frames < 1) throw new Error("ffmpeg failed: the reversed overlay source has no frames");

  const child = spawn(bin, args, { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => {
    if (stderr.length < 20_000) stderr += d.toString();
  });
  let stdinClosed = false;
  child.stdin.on("error", () => {
    // ffmpeg may stop reading early (overlay shortest=1): EPIPE here is expected, its exit code decides
    stdinClosed = true;
  });
  child.stdin.on("close", () => {
    stdinClosed = true;
  });
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code, signal) => resolve({ code, signal }));
  });
  const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);

  const fh = await fs.open(rawPath, "r");
  try {
    for (let k = frames - 1; k >= 0 && !stdinClosed; k--) {
      const buf = Buffer.allocUnsafe(frameBytes);
      const { bytesRead } = await fh.read(buf, 0, frameBytes, k * frameBytes);
      if (bytesRead !== frameBytes) break;
      if (!child.stdin.write(buf)) {
        await new Promise<void>((resolve) => {
          const done = () => {
            child.stdin.off("drain", done);
            child.stdin.off("close", done);
            resolve();
          };
          child.stdin.on("drain", done);
          child.stdin.on("close", done);
        });
      }
    }
  } finally {
    await fh.close().catch(() => {});
    if (!stdinClosed) child.stdin.end();
  }

  const { code, signal } = await exited.finally(() => clearTimeout(timer));
  if (code !== 0) {
    const why = stderr.trim() || (signal ? `killed by ${signal}` : `exit code ${code}`);
    throw new Error(`ffmpeg failed: ${why.slice(0, 1500)}`);
  }
}
