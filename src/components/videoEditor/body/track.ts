/**
 * VB1 (2026-12-22) — what the reading worker (read-worker.ts) hands to the page about a clip, and the small pure rules
 * both sides share: her box, zones read on a crop, which finished background a frame shows.
 */
import type { Mat3 } from "./camera";
import type { Zones } from "./steady";

/** a part of the picture, 0..1 */
export type Box = { x: number; y: number; w: number; h: number };

/** one frame as read: her cut-out (matte.ts `pack`) over `box`, w × h */
export type FrameRead = { t: number; box: Box; w: number; h: number; matte: Uint8Array | null; zones: Zones | null };

/** a finished background picture, shown to the frames round it */
export type KeyPicture = { frame: number; w: number; h: number; rgba: Uint8ClampedArray };

/** how a frame finds its background: point (0..1) of the frame → `m` → point (0..1) of the key, then the grid (plate.ts) */
export type Carry = { key: number; m: Mat3; grid: Float32Array };

export type ReadRequest = { type: "open"; blob: Blob } | { type: "background" } | { type: "close" };
export type ReadMessage =
  | { type: "about"; w: number; h: number; duration: number; fps: number }
  | { type: "frame"; i: number; read: FrameRead; p: number }
  /** every frame is read: the zones steadied, and the first frame of each shot */
  | { type: "read"; zones: (Zones | null)[]; shots: number[]; found: boolean }
  | { type: "carry"; carry: Carry[][] }
  | { type: "key"; index: number; picture: KeyPicture }
  | { type: "stage"; stage: "read" | "background" | "fill" | "parts"; p: number }
  | { type: "zones"; zones: (Zones | null)[] }
  | { type: "done"; ms: Record<string, number> }
  | { type: "failed"; message: string };

const X = new Set(["cx", "boxLeft", "boxRight", "hairMinX", "hairMaxX", "leftCx", "rightCx", "leftX", "rightX", "x0", "x1"]);
const Y = new Set(["cy", "chinY", "boxTop", "neckEnd", "hairMinY", "hairMaxY", "y", "hipY", "footY", "shoulderY", "y0", "y1"]);
const WIDE = new Set(["rx", "width"]);
const HIGH = new Set(["ry", "r"]);

/** zones read on a crop, in the whole picture's 0..1 (the numbers at the top are the picture's own size: they stay) */
export function outOfBox<T>(o: T, b: Box, zone = false): T {
  if (!o || typeof o !== "object") return o;
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => {
      if (typeof v !== "number") return [k, outOfBox(v, b, true)];
      if (!zone) return [k, v];
      if (X.has(k)) return [k, b.x + v * b.w];
      if (Y.has(k)) return [k, b.y + v * b.h];
      return [k, WIDE.has(k) ? v * b.w : HIGH.has(k) ? v * b.h : v];
    }),
  ) as T;
}

/** her box on the next frame: room round where she is now; it grows at once and shrinks slowly, so the crop is calm */
export function nextBox(now: Box, her: Box): Box {
  const mx = Math.max(0.03, her.w * 0.18);
  const my = Math.max(0.03, her.h * 0.08);
  const x0 = Math.max(0, her.x - mx);
  const y0 = Math.max(0, her.y - my);
  const x1 = Math.min(1, her.x + her.w + mx);
  const y1 = Math.min(1, her.y + her.h + my);
  const ease = (from: number, to: number, grows: boolean) => (grows ? to : from + (to - from) * 0.12);
  const a = ease(now.x, x0, x0 < now.x);
  const b = ease(now.y, y0, y0 < now.y);
  const c = ease(now.x + now.w, x1, x1 > now.x + now.w);
  const d = ease(now.y + now.h, y1, y1 > now.y + now.h);
  return { x: a, y: b, w: c - a, h: d - b };
}

/** The backgrounds frame `i` shows: the nearest key, and where the nearest one changes both for a few frames (the shares
 *  add up to 1). `keys` = their frames, rising; `shot` = the first and the last frame of the frame's shot. */
export function sharesOf(i: number, keys: readonly number[], shot: readonly [number, number], blend = 3): { key: number; share: number }[] {
  const near = keys.map((f, key) => ({ key, d: Math.abs(f - i), f })).filter((k) => k.f >= shot[0] && k.f <= shot[1]);
  near.sort((a, b) => a.d - b.d || a.key - b.key);
  if (!near.length) return [];
  if (near.length < 2) return [{ key: near[0].key, share: 1 }];
  const a = 0.5 + 0.5 * Math.min(1, (near[1].d - near[0].d) / 2 / blend);
  return a >= 1 ? [{ key: near[0].key, share: 1 }] : [{ key: near[0].key, share: a }, { key: near[1].key, share: 1 - a }];
}
