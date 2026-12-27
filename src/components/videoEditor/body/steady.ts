/**
 * VB1 (2026-12-22) — her body zones over a whole clip, steadied. Every frame is read on its own (detectSubject.ts), so a
 * zone jumps a few pixels from one frame to the next; an edit that follows it would tremble. Pure.
 *
 * Each number of each zone is a line over time: single jumps are taken out (Hampel), the rest is smoothed on both sides
 * of the frame, so nothing lags behind her. Sizes are smoothed 4 × as much as positions: her waist moves, it does not
 * grow. The precise zones of a part map (partZones.ts), read on a few frames only, are kept as their distance from the
 * steady zone, in sizes of that zone, and carried between those frames.
 */
import type { BodyAnalysis } from "@/components/lightbox/retouch/v2/types";
import type { PartFit } from "@/components/lightbox/retouch/v2/partZones";

/** what one frame says about her body: BodyAnalysis without the pictures */
export type Zones = Omit<BodyAnalysis, "alpha" | "skin" | "hair" | "parts">;

type Line = Float64Array;
const SIZE = new Set(["rx", "ry", "r", "width", "backBias", "facingSide"]);

const median = (xs: number[]): number => {
  const s = xs.sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** single jumps replaced by the middle of their neighbours */
export function withoutJumps(x: Line, r: number, k = 2.5): Line {
  const y = x.slice();
  for (let i = 0; i < x.length; i++) {
    const w = Array.from(x.subarray(Math.max(0, i - r), i + r + 1));
    const m = median(w.slice());
    const s = 1.4826 * median(w.map((v) => Math.abs(v - m))) + 1e-4;
    if (Math.abs(x[i] - m) > k * s) y[i] = m;
  }
  return y;
}

/** where a line that goes through the first (or last) `k` values begins: one trembling value must not decide it */
function endOf(x: Line, k: number, last: boolean): number {
  const n = Math.min(k, x.length);
  const v = (i: number) => (last ? x[x.length - 1 - i] : x[i]);
  let my = 0;
  for (let i = 0; i < n; i++) my += v(i) / n;
  const mx = (n - 1) / 2;
  let a = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    a += (i - mx) * (v(i) - my);
    b += (i - mx) ** 2;
  }
  return my - (b ? a / b : 0) * mx;
}

/** smoothed over `s` frames either side; past the ends the line goes on as it came, so her movement there is kept */
export function smooth(x: Line, s: number): Line {
  const n = x.length;
  if (n < 3 || s <= 0.05) return x.slice();
  const R = Math.ceil(3 * s);
  const g = Float64Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-0.5 * ((i - R) / s) ** 2));
  const k = Math.max(4, Math.ceil(2 * s));
  const first = endOf(x, k, false);
  const final = endOf(x, k, true);
  const get = (i: number): number => {
    if (i < 0) return 2 * first - x[Math.min(n - 1, -i)];
    if (i >= n) return 2 * final - x[Math.max(0, 2 * (n - 1) - i)];
    return x[i];
  };
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let a = 0;
    let b = 0;
    for (let k = -R; k <= R; k++) {
      a += g[k + R] * get(i + k);
      b += g[k + R];
    }
    out[i] = a / b;
  }
  return out;
}

/** frames without a reading take the line between their neighbours; null when too few frames have one */
export function filled(x: (number | null | undefined)[]): Line | null {
  const known = x.flatMap((v, i) => (typeof v === "number" && Number.isFinite(v) ? [i] : []));
  if (known.length < Math.max(1, x.length * 0.2)) return null;
  return between(known, known.map((i) => x[i] as number), x.length);
}

function between(at: readonly number[], v: readonly number[], n: number): Line {
  const out = new Float64Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    while (k < at.length - 1 && at[k + 1] <= i) k++;
    if (i <= at[0]) out[i] = v[0];
    else if (k >= at.length - 1) out[i] = v[v.length - 1];
    else out[i] = v[k] + ((v[k + 1] - v[k]) * (i - at[k])) / (at[k + 1] - at[k]);
  }
  return out;
}

const PLAIN = {
  head: ["cx", "cy", "rx", "ry", "chinY", "boxLeft", "boxRight", "boxTop", "neckEnd", "hairMinX", "hairMaxX", "hairMinY", "hairMaxY"],
  chest: ["cx", "cy", "rx", "ry", "leftCx", "rightCx", "facingSide"],
  waist: ["cx", "cy", "rx", "ry"],
  hips: ["cx", "cy", "rx", "ry", "backBias"],
  shoulders: ["y", "leftX", "rightX", "width"],
  legsBand: ["hipY", "footY"],
  neckBand: ["chinY", "shoulderY", "cx", "rx"],
} as const;
const SIDED = { thighs: ["cx", "cy", "rx", "ry"], arms: ["x0", "y0", "x1", "y1", "r"] } as const;

type Rec = Record<string, unknown>;
const pick = (o: unknown, ...path: string[]): unknown => path.reduce<unknown>((v, k) => (v as Rec | null | undefined)?.[k], o);

/** One shot of a clip: `frames` in order (null = nobody found there), `fits` = the frames with a part map. */
export function steadyZones(frames: readonly (Zones | null)[], fps: number, fits: ReadonlyMap<number, PartFit> = new Map()): (Zones | null)[] {
  const n = frames.length;
  const first = frames.find((f) => f?.hasPose);
  if (!first) return frames.map(() => null);
  const s = Math.max(0.6, fps * 0.06);
  const line = (x: Line, key: string) => smooth(withoutJumps(x, SIZE.has(key) ? 8 : 4), SIZE.has(key) ? s * 4 : s);

  /** a zone's keys over the shot; `scaleKey` = the size its positions are measured in */
  const zone = (path: readonly string[], keys: readonly string[], scaleKey: string | null): Line[] | null => {
    const raw = keys.map((k) => filled(frames.map((f) => (f?.hasPose ? (pick(f, ...path, k) as number | undefined) : undefined))));
    if (raw.some((r) => !r)) return null;
    const lines = keys.map((k, i) => line(raw[i]!, k));
    const scale = scaleKey ? lines[keys.indexOf(scaleKey)] : null;
    if (!scale) return lines;
    return lines.map((base, i) => {
      const known = [...fits].flatMap(([f, z]) => {
        const v = pick(z, ...path, keys[i]);
        return typeof v === "number" ? [[f, v] as const] : [];
      });
      if (!known.length) return base;
      known.sort((a, b) => a[0] - b[0]);
      const at = known.map(([f]) => f);
      if (keys[i] === "rx" || keys[i] === "ry" || keys[i] === "r") {
        const q = known.map(([f, v]) => v / Math.max(1e-4, base[f]));
        const m = median(q.slice());
        const c = between(at, q.map((v) => Math.min(m * 1.33, Math.max(m * 0.75, v))), n);
        return base.map((v, f) => v * c[f]);
      }
      if (SIZE.has(keys[i])) return base;
      const q = known.map(([f, v]) => (v - base[f]) / Math.max(1e-4, scale[f]));
      const m = median(q.slice());
      const c = between(at, q.map((v) => Math.min(m + 0.25, Math.max(m - 0.25, v))), n);
      return base.map((v, f) => v + c[f] * scale[f]);
    });
  };

  const out: Rec[] = frames.map(() => ({}));
  for (const [part, keys] of Object.entries(PLAIN)) {
    const scaleKey = (keys as readonly string[]).includes("rx") ? "rx" : null;
    const z = zone([part], keys, scaleKey);
    out.forEach((o, i) => (o[part] = z ? Object.fromEntries(keys.map((k, j) => [k, z[j][i]])) : null));
  }
  for (const [part, keys] of Object.entries(SIDED)) {
    out.forEach((o) => (o[part] = {}));
    for (const side of ["left", "right"]) {
      const z = zone([part, side], keys, part === "arms" ? "r" : "rx");
      const fit = part === "arms" && [...fits.values()].some((f) => pick(f, part, side, "fit"));
      out.forEach((o, i) => ((o[part] as Rec)[side] = z ? { ...Object.fromEntries(keys.map((k, j) => [k, z[j][i]])), ...(fit ? { fit: true } : {}) } : null));
    }
  }
  // the way she faces, by most of the frames round each one: a single wrong reading must not flip Butt / Hips
  const cut = [...fits.values()].some((f) => f.head?.cutTop);
  const mapped = [...fits.values()].some((f) => f.head);
  const span = Math.max(2, Math.round(fps * 0.25));
  return out.map((o, i) => {
    const votes = new Map<BodyAnalysis["view"], number>();
    for (let k = Math.max(0, i - span); k <= Math.min(n - 1, i + span); k++) {
      const v = frames[k]?.hasPose ? frames[k]!.view : null;
      if (v) votes.set(v, (votes.get(v) ?? 0) + 1);
    }
    const view = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? first.view;
    const head = o.head as Rec | null;
    if (head && mapped) head.cutTop = cut;
    return { ...o, view, hasPose: true, width: first.width, height: first.height, maskW: first.maskW, maskH: first.maskH } as unknown as Zones;
  });
}
