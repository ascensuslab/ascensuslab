// NE1 (2026-12-05) — Enhanced two-pass video export filtergraph builder (SERVER-ONLY).
// Direct port of native-export-implementation/engine/lib/advanced.py.

import { randChoice, randInt, randUniform, type RandomFn } from "./synth";
import { NATIVE_EXPORT_FFMPEG_THREADS } from "./profiles";

export const ADVANCED_RANGES = Object.freeze({
  saturation: [0.97, 1.03] as const,
  contrast: [0.97, 1.03] as const,
  brightness: [-0.01, 0.01] as const,
  gamma: [0.96, 1.04] as const,
  vignette: [0.05, 0.15] as const,
  noise: [2.0, 5.0] as const,
  hueShift: [3.0, 6.0] as const,
  sharpen: [0.5, 1.2] as const,
  rgbShift: [0.005, 0.02] as const,
  zoom: [1.03, 1.06] as const,
  rotation: [-0.5, 0.5] as const,
  lens: [0.0003, 0.006] as const,
  perspective: [3, 8] as const,
  stretch: [0.01, 0.025] as const,
  pixelShift: [1.0, 2.0] as const,
  pixelShiftFreq: [3, 8] as const,
  waveWarp: [0.5, 1.0] as const,
  wavePeriod: [30, 90] as const,
  speed: [0.96, 1.04] as const,
  volume: [0.96, 1.04] as const,
  framerate: [29.85, 30.15] as const,
  cutStart: [0.05, 0.2] as const,
  cutEnd: [0.05, 0.2] as const,
  audioBitrateK: [128, 192] as const,
  selfOverlayAlpha: 0.05,
  edgeCrop: [0.006, 0.014] as const,
  fixedInset: 16,
});

/** The temporal self-blend: the clip with its own REVERSED copy laid over it at `alpha`.
 *  NE2 (2026-12-06): the reversed copy now comes in as input 1, a raw yuv420p stream on `pipe:0` that the engine plays
 *  backwards from disk (render.ts runFfmpegWithReversedRaw), instead of `split` + `reverse` inside the graph: `reverse`
 *  holds every decoded frame in RAM and the split branch queued a second copy (664 MB for a 10 s 720×1280 clip, OOM on
 *  0.5 GB). Same blend (same alpha, same overlay, same encoder settings), memory now a few frames.
 *  NE3 (2026-12-06): input 0 is read with -noautorotate and the reversed copy is extracted the same way (CODED size): the
 *  blend stays in the source's coded orientation, so the advanced pass (also -noautorotate, + the chain's own transpose)
 *  turns a rotated phone clip once — before, the blend autorotated and the advanced pass turned it again. No change for
 *  a clip without rotation (every Lab generation). `threads`: the run's thread count (render.ts videoThreadsOf). */
export function selfOverlayCommand(
  ffmpegBin: string,
  src: string,
  tmpPath: string,
  reversed: { width: number; height: number; fps: number },
  alpha = ADVANCED_RANGES.selfOverlayAlpha,
  threads: number = NATIVE_EXPORT_FFMPEG_THREADS,
): string[] {
  const t = String(threads);
  const chain = `[1:v]format=yuva420p,colorchannelmixer=aa=${alpha.toFixed(4)}[_ov];[0:v][_ov]overlay=shortest=1,format=yuv420p[out]`;
  return [
    ffmpegBin, "-nostdin", "-v", "error", "-y",
    "-filter_threads", t, "-filter_complex_threads", t,
    "-noautorotate", "-threads", t, "-i", src,
    "-f", "rawvideo", "-pix_fmt", "yuv420p", "-video_size", `${reversed.width}x${reversed.height}`,
    "-framerate", reversed.fps.toFixed(6), "-i", "pipe:0",
    "-filter_complex", chain,
    "-map", "[out]", "-map", "0:a?",
    "-c:a", "aac", "-b:a", "192k",
    "-c:v", "libx264", "-crf", "18", "-preset", "fast",
    "-pix_fmt", "yuv420p",
    "-threads", t,
    tmpPath,
  ];
}

export function rotationFilter(rotation: number): string | null {
  const norm = ((rotation % 360) + 360) % 360;
  if (norm === 90) return "transpose=2";
  if (norm === 270) return "transpose=1";
  if (norm === 180) return "hflip,vflip";
  return null;
}

/** NE3: the wave warp's parameters, as the geq expression uses them (amplitudes already rounded like the expression) */
export type WaveWarp = { full: number; half: number; periods: [number, number, number, number] };

/** NE3: the advanced chain cut around its wave warp (the geq): `pre` (from [0:v] to the hflip — the frame is then
 *  width×height yuv420p), the warp, `post` (speed, noise, hue, sharpen, rgb shift) and `tail` (the pixel shift). The
 *  geq evaluates its expression per pixel in ffmpeg's interpreter: ~82 % of an advanced export's time (measured); the
 *  warp is static (no T), so render.ts runs it as a precomputed bilinear map between two ffmpeg processes, same math. */
export type AdvancedChainSplit = { maps: string; pre: string; geq: string; post: string[]; tail: string; wave: WaveWarp };

export function buildAdvancedChain(
  width: number,
  height: number,
  rotation = 0,
  rng: RandomFn = Math.random,
): { chain: string; speed: number; chosen: Record<string, unknown>; split: AdvancedChainSplit } {
  const c: Record<string, unknown> = {};
  const main: string[] = ["[0:v]format=yuv420p"];

  const turn = rotationFilter(rotation);
  if (turn) {
    c.applied_rotation = rotation;
    main.push(turn);
  }

  const vignette = randUniform(ADVANCED_RANGES.vignette[0], ADVANCED_RANGES.vignette[1], rng);
  c.vignette = vignette;
  main.push(`vignette=${vignette.toFixed(4)}`);

  const brightness = randUniform(ADVANCED_RANGES.brightness[0], ADVANCED_RANGES.brightness[1], rng);
  const contrast = randUniform(ADVANCED_RANGES.contrast[0], ADVANCED_RANGES.contrast[1], rng);
  const saturation = randUniform(ADVANCED_RANGES.saturation[0], ADVANCED_RANGES.saturation[1], rng);
  const gamma = randUniform(ADVANCED_RANGES.gamma[0], ADVANCED_RANGES.gamma[1], rng);
  c.brightness = brightness;
  c.contrast = contrast;
  c.saturation = saturation;
  c.gamma = gamma;
  main.push(`eq=brightness=${brightness.toFixed(4)}:contrast=${contrast.toFixed(4)}:saturation=${saturation.toFixed(4)}:gamma=${gamma.toFixed(4)}`);

  const rot = randUniform(ADVANCED_RANGES.rotation[0], ADVANCED_RANGES.rotation[1], rng);
  c.rotation = rot;
  main.push(`rotate=${rot.toFixed(4)}*PI/180`);

  const k1 = randUniform(ADVANCED_RANGES.lens[0], ADVANCED_RANGES.lens[1], rng);
  const k2 = randUniform(ADVANCED_RANGES.lens[0], ADVANCED_RANGES.lens[1], rng);
  c.lens_k1 = k1;
  c.lens_k2 = k2;
  main.push(`lenscorrection=k1=${k1.toFixed(4)}:k2=${k2.toFixed(4)}`);

  const px = randInt(ADVANCED_RANGES.perspective[0], ADVANCED_RANGES.perspective[1], rng);
  const variant = randChoice(["right_y", "left_y", "bottom_x"] as const, rng);
  c.perspective_px = px;
  c.perspective_variant = variant;
  if (variant === "right_y") {
    main.push(`perspective=x0=0:y0=0:x1=W+0:y1=${px}:x2=0:y2=H+0:x3=W+0:y3=H+-${px}:interpolation=linear`);
  } else if (variant === "left_y") {
    main.push(`perspective=x0=0:y0=${px}:x1=W+0:y1=0:x2=0:y2=H+-${px}:x3=W+0:y3=H+0:interpolation=linear`);
  } else {
    main.push(`perspective=x0=0:y0=0:x1=W+0:y1=0:x2=${px}:y2=H+0:x3=W+-${px}:y3=H+0:interpolation=linear`);
  }

  main.push(`crop=iw-${ADVANCED_RANGES.fixedInset}:ih-${ADVANCED_RANGES.fixedInset}`);

  const zoom = randUniform(ADVANCED_RANGES.zoom[0], ADVANCED_RANGES.zoom[1], rng);
  c.zoom = zoom;
  main.push(`crop=iw/${zoom.toFixed(4)}:ih/${zoom.toFixed(4)}`);

  const left = randUniform(ADVANCED_RANGES.edgeCrop[0], ADVANCED_RANGES.edgeCrop[1], rng);
  const right = randUniform(ADVANCED_RANGES.edgeCrop[0], ADVANCED_RANGES.edgeCrop[1], rng);
  const top = randUniform(ADVANCED_RANGES.edgeCrop[0], ADVANCED_RANGES.edgeCrop[1], rng);
  const bottom = randUniform(ADVANCED_RANGES.edgeCrop[0], ADVANCED_RANGES.edgeCrop[1], rng);
  c.edge_crop = [left, right, top, bottom];
  main.push(
    `crop=w='iw-(iw*${left.toFixed(3)})-(iw*${right.toFixed(3)})':h='ih-(ih*${top.toFixed(3)})-(ih*${bottom.toFixed(3)})':x='iw*${left.toFixed(3)}':y='ih*${top.toFixed(3)}'`,
  );

  const stretch = randUniform(ADVANCED_RANGES.stretch[0], ADVANCED_RANGES.stretch[1], rng);
  const stretchAxis = randChoice(["w", "h"] as const, rng);
  c.stretch = stretch;
  c.stretch_axis = stretchAxis;
  const shave = stretchAxis === "w" ? `crop=iw*${(1 - stretch).toFixed(4)}:ih` : `crop=iw:ih*${(1 - stretch).toFixed(4)}`;
  main.push(
    `scale=${width}:${height}:force_original_aspect_ratio=increase`,
    `crop=${width}:${height}`,
    shave,
    `scale=${width}:${height}:force_original_aspect_ratio=disable`,
  );

  c.hflip = true;
  main.push("hflip");

  const amp = randUniform(ADVANCED_RANGES.waveWarp[0], ADVANCED_RANGES.waveWarp[1], rng);
  const f = [0, 1, 2, 3].map(() => randInt(ADVANCED_RANGES.wavePeriod[0], ADVANCED_RANGES.wavePeriod[1], rng));
  c.wave_amplitude = amp;
  c.wave_periods = f;
  const sx = `sin(2*PI*X/${f[0]}+2*PI*Y/${f[1]})*sin(2*PI*X/${f[2]}+2*PI*Y/${f[3]})`;
  const sy = `sin(2*PI*X/${f[1]}+2*PI*Y/${f[0]})*sin(2*PI*X/${f[3]}+2*PI*Y/${f[2]})`;
  const half = (amp / 2).toFixed(2);
  const full = amp.toFixed(2);
  const geqAt = main.length;
  const geq = `geq=lum='p(X+${full}*${sx},Y+${full}*${sy})':cb='cb(X+${half}*${sx},Y+${half}*${sy})':cr='cr(X+${half}*${sx},Y+${half}*${sy})'`;
  main.push(geq);

  const speed = randUniform(ADVANCED_RANGES.speed[0], ADVANCED_RANGES.speed[1], rng);
  c.speed = speed;
  if (speed !== 1.0) main.push(`setpts=PTS/${speed.toFixed(4)}`);

  const noise = randUniform(ADVANCED_RANGES.noise[0], ADVANCED_RANGES.noise[1], rng);
  c.noise = noise;
  main.push(`noise=alls=${noise.toFixed(4)}:allf=t+u`);

  const hue = randUniform(ADVANCED_RANGES.hueShift[0], ADVANCED_RANGES.hueShift[1], rng) * randChoice([-1, 1] as const, rng);
  c.hue = hue;
  main.push(`hue=h=${hue.toFixed(2)}`);

  const sharpen = randUniform(ADVANCED_RANGES.sharpen[0], ADVANCED_RANGES.sharpen[1], rng);
  c.sharpen = sharpen;
  main.push(`unsharp=5:5:${sharpen.toFixed(2)}:5:5:0.0`);

  const rgb = (["rg", "rb", "gr", "gb", "br", "bg"] as const).reduce<Record<string, number>>((acc, k) => {
    acc[k] = randUniform(ADVANCED_RANGES.rgbShift[0], ADVANCED_RANGES.rgbShift[1], rng) * randChoice([-1, 1] as const, rng);
    return acc;
  }, {});
  c.rgb_shift = rgb;
  main.push(
    `colorchannelmixer=rr=1:rg=${rgb.rg.toFixed(4)}:rb=${rgb.rb.toFixed(4)}:gr=${rgb.gr.toFixed(4)}:gg=1:gb=${rgb.gb.toFixed(4)}:br=${rgb.br.toFixed(4)}:bg=${rgb.bg.toFixed(4)}:bb=1`,
  );

  const psAmp = randUniform(ADVANCED_RANGES.pixelShift[0], ADVANCED_RANGES.pixelShift[1], rng) * randChoice([-1, 1] as const, rng);
  const psFreq = randInt(ADVANCED_RANGES.pixelShiftFreq[0], ADVANCED_RANGES.pixelShiftFreq[1], rng);
  c.pixel_shift = psAmp;
  c.pixel_shift_freq = psFreq;

  const maps =
    `nullsrc=s=${width}x${height}:d=0.04,format=gray,geq=lum='128+${psAmp.toFixed(3)}*sin(${psFreq}*3.14159*Y/${height})',loop=loop=-1:size=1[_xmap];` +
    `nullsrc=s=${width}x${height}:d=0.04,format=gray,geq=lum='128+${psAmp.toFixed(3)}*cos(${psFreq}*3.14159*X/${width})',loop=loop=-1:size=1[_ymap];`;
  const tail =
    `[_ps_in];[_ps_in]format=gbrp[_ps_rgb];` +
    `[_ps_rgb][_xmap][_ymap]displace=edge=smear,format=yuv420p,pad=ceil(iw/2)*2:ceil(ih/2)*2,setsar=1`;

  const split: AdvancedChainSplit = {
    maps,
    pre: main.slice(0, geqAt).join(","),
    geq,
    post: main.slice(geqAt + 1),
    tail,
    wave: { full: Number(full), half: Number(half), periods: [f[0], f[1], f[2], f[3]] },
  };
  return { chain: maps + main.join(",") + tail, speed, chosen: c, split };
}
