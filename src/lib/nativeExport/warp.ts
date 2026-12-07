// NE3 (2026-12-06) — the advanced chain's wave warp, run in the engine instead of ffmpeg's geq (SERVER-ONLY).
// The geq (advanced.ts buildAdvancedChain) evaluates, for every pixel of every frame, an interpreted expression with four
// sines: ~0.7 s per 720×1280 frame on one core, ~82 % of an advanced export (measured: 194 s → 34 s without it). The warp
// does not depend on time (no T), so the source position of every output pixel is computed ONCE per run here, and each
// frame is a bilinear lookup (~15 ms per 720p frame). Same math as ffmpeg 5.1's vf_geq, step for step:
//   lum: p(X + full·sx, Y + full·sy)   cb/cr: cb(X + half·sx, Y + half·sy) on the chroma planes' own coordinates
//   sx = sin(2·PI·X/f0 + 2·PI·Y/f1)·sin(2·PI·X/f2 + 2·PI·Y/f3)   sy = sin(2·PI·X/f1 + 2·PI·Y/f0)·sin(2·PI·X/f3 + 2·PI·Y/f2)
//   getpix (bilinear): x, y clipped to [0, w−2] / [0, h−2], xi = (int)x, weights x−xi / y−yi,
//   (1−y)·((1−x)·a + x·b) + y·((1−x)·c + x·d), stored to 8 bits by truncation.
// Measured on 30 frames of the real Wan clip: 278 bytes of 41 M differ, each by 1 (the last bit of a sine) — 99.9 dB.

import { spawn } from "node:child_process";
import type { WaveWarp } from "./advanced";

type PlanePlan = { size: number; width: number; idx: Int32Array; fx: Float64Array; fy: Float64Array };
export type WarpPlan = { width: number; height: number; frameBytes: number; planes: PlanePlan[] };

function planePlan(w: number, h: number, a: number, f: readonly [number, number, number, number]): PlanePlan {
  const size = w * h;
  const idx = new Int32Array(size);
  const fx = new Float64Array(size);
  const fy = new Float64Array(size);
  const PI = Math.PI;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // the expression's own order of operations (left to right), so the doubles are the geq's
      let px = x + a * Math.sin((2 * PI * x) / f[0] + (2 * PI * y) / f[1]) * Math.sin((2 * PI * x) / f[2] + (2 * PI * y) / f[3]);
      let py = y + a * Math.sin((2 * PI * x) / f[1] + (2 * PI * y) / f[0]) * Math.sin((2 * PI * x) / f[3] + (2 * PI * y) / f[2]);
      px = Math.min(Math.max(px, 0), w - 2);
      py = Math.min(Math.max(py, 0), h - 2);
      const xi = Math.trunc(px);
      const yi = Math.trunc(py);
      const k = y * w + x;
      idx[k] = yi * w + xi;
      fx[k] = px - xi;
      fy[k] = py - yi;
    }
  }
  return { size, width: w, idx, fx, fy };
}

/** the warp's lookup for a width×height yuv420p frame (even sizes) */
export function waveWarpPlan(width: number, height: number, wave: WaveWarp): WarpPlan {
  const cw = Math.ceil(width / 2);
  const ch = Math.ceil(height / 2);
  const chroma = planePlan(cw, ch, wave.half, wave.periods);
  return {
    width,
    height,
    frameBytes: width * height + 2 * cw * ch,
    // cb and cr share one lookup (same size, same amplitude)
    planes: [planePlan(width, height, wave.full, wave.periods), chroma, chroma],
  };
}

/** warp one raw yuv420p frame (`src`, frameBytes long) into `dst` */
export function applyWaveWarp(plan: WarpPlan, src: Uint8Array, dst: Uint8Array): void {
  let off = 0;
  for (const p of plan.planes) {
    const { size, width: w, idx, fx, fy } = p;
    for (let k = 0; k < size; k++) {
      const i = off + idx[k];
      const x = fx[k];
      const y = fy[k];
      // a Uint8Array store truncates, as the geq's store to uint8_t
      dst[off + k] = (1 - y) * ((1 - x) * src[i] + x * src[i + 1]) + y * ((1 - x) * src[i + w] + x * src[i + 1 + w]);
    }
    off += size;
  }
}

/** Run `pre` (raw yuv420p frames on its stdout) → the warp → `post` (raw frames on its stdin). Both processes are killed
 *  when one fails or the time is up; the error carries the failing process's stderr. Memory: the lookup (~20 bytes per
 *  pixel) and a few frames in flight (the pipe's backpressure holds `pre` while `post` is busy). */
export async function runFfmpegWarpPipe(
  pre: readonly string[],
  post: readonly string[],
  plan: WarpPlan,
  timeoutMs = 15 * 60_000,
): Promise<{ frames: number }> {
  const [preBin, ...preArgs] = pre;
  const [postBin, ...postArgs] = post;
  const a = spawn(preBin, preArgs, { stdio: ["ignore", "pipe", "pipe"] });
  const b = spawn(postBin, postArgs, { stdio: ["pipe", "ignore", "pipe"] });
  const errA: string[] = [];
  const errB: string[] = [];
  const keep = (list: string[]) => (d: Buffer) => {
    if (list.join("").length < 20_000) list.push(d.toString());
  };
  a.stderr.on("data", keep(errA));
  b.stderr.on("data", keep(errB));
  const exitOf = (c: typeof a | typeof b) =>
    new Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: Error }>((resolve) => {
      c.on("error", (error) => resolve({ code: null, signal: null, error }));
      c.on("close", (code, signal) => resolve({ code, signal }));
    });
  const exitA = exitOf(a);
  const exitB = exitOf(b);
  const killAll = () => {
    a.kill("SIGKILL");
    b.kill("SIGKILL");
  };
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    killAll();
  }, timeoutMs);

  let bClosed = false;
  b.stdin.on("error", () => {
    // post stopped reading (it failed or finished): its exit code decides
    bClosed = true;
  });
  b.stdin.on("close", () => {
    bClosed = true;
  });

  const fb = plan.frameBytes;
  let frames = 0;
  let pending = Buffer.allocUnsafe(fb);
  let filled = 0;
  let pumpError: Error | null = null;
  try {
    for await (const chunk of a.stdout as AsyncIterable<Buffer>) {
      let pos = 0;
      while (pos < chunk.length) {
        const n = Math.min(fb - filled, chunk.length - pos);
        chunk.copy(pending, filled, pos, pos + n);
        filled += n;
        pos += n;
        if (filled === fb) {
          const out = Buffer.allocUnsafe(fb);
          applyWaveWarp(plan, pending, out);
          frames++;
          filled = 0;
          if (bClosed) break;
          if (!b.stdin.write(out)) {
            await new Promise<void>((resolve) => {
              const done = () => {
                b.stdin.off("drain", done);
                b.stdin.off("close", done);
                resolve();
              };
              b.stdin.on("drain", done);
              b.stdin.on("close", done);
            });
          }
        }
      }
      if (bClosed) break;
    }
    if (filled !== 0 && !bClosed) pumpError = new Error(`ffmpeg failed: the warp got a partial frame (${filled} of ${fb} bytes)`);
  } catch (e) {
    pumpError = e instanceof Error ? e : new Error(String(e));
  }
  pending = Buffer.alloc(0);
  if (pumpError || bClosed) a.kill("SIGKILL");
  if (pumpError) b.kill("SIGKILL");
  else if (!bClosed) b.stdin.end();

  const [ra, rb] = await Promise.all([exitA, exitB]).finally(() => clearTimeout(timer));
  const why = (r: { code: number | null; signal: NodeJS.Signals | null; error?: Error }, err: string[]) =>
    (err.join("").trim() || r.error?.message || (r.signal ? `killed by ${r.signal}` : `exit code ${r.code}`)).slice(0, 1500);
  if (timedOut) throw new Error("ffmpeg failed: the advanced export took too long and was stopped");
  if (rb.code !== 0) throw new Error(`ffmpeg failed: ${why(rb, errB)}`);
  // post finished: pre must have finished cleanly too (killed above only after post stopped reading early)
  if (pumpError) throw pumpError;
  if (ra.code !== 0 && !bClosed) throw new Error(`ffmpeg failed: ${why(ra, errA)}`);
  if (frames < 1) throw new Error("ffmpeg failed: the advanced export produced no frame");
  return { frames };
}
