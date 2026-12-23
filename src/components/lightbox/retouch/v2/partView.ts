/**
 * "Show detected" (DV1, 2026-12-22): her body in colours, part by part, as the editor found it.
 *
 * Bartolic, 12-22: "id like to see the detection like show detected button or something which shows what is been detected".
 * One colour and one name per slider of the Body tab, cut from what the sliders work with: the part map (partMap.ts), the
 * detector's breast boxes (bodyParts.ts) and the zones fitted to both (partZones.ts), inside the editor's own cut-out. So a
 * part that sits wrong here is a slider that will move the wrong place. The compositor lays the colours on the picture and
 * moves them with the edits (glCompositor.ts, inspect 3); the names are drawn over it (usePhotoRetouch.tsx).
 *
 * Pure: numbers in, numbers out (scripts/edit-tool-golden.mts).
 */

import type { BodyAnalysis, BodyValues } from "./types";
import { islands, PART, type PartMap } from "./partMap";
import { trimToCutout } from "./partZones";

/** a slider that has a part of her (Height has a band of the picture instead) */
export type ViewKey = Exclude<keyof BodyValues, "height">;

/** the Body tab's parts, top to bottom: the id in a view = the place in this list + 1. Colours on media, like a tag's black:
 *  neighbours far apart, all as light as each other. */
export const VIEW_PARTS: readonly { key: ViewKey; label: string; rgb: readonly [number, number, number] }[] = [
  { key: "head", label: "Head", rgb: [255, 112, 140] },
  { key: "neck", label: "Neck", rgb: [255, 190, 92] },
  { key: "shoulders", label: "Shoulders", rgb: [70, 160, 255] },
  { key: "breasts", label: "Breasts", rgb: [255, 122, 214] },
  { key: "arms", label: "Arms", rgb: [80, 220, 160] },
  { key: "waist", label: "Waist", rgb: [255, 226, 92] },
  { key: "buttHips", label: "Butt / Hips", rgb: [150, 130, 255] },
  { key: "thighs", label: "Thighs", rgb: [48, 214, 220] },
  { key: "legs", label: "Legs", rgb: [255, 150, 96] },
];
const ID = Object.fromEntries(VIEW_PARTS.map((p, i) => [p.key, i + 1])) as Record<ViewKey, number>;
/** her torso where no slider works (between the shoulders and the breasts): seen, but without a name */
const TORSO = VIEW_PARTS.length + 1;
const IDS = TORSO + 1;

/** the breasts as the detector boxed them (an oval in each box), or the sliders' circles where it found none */
export function breastOvals(a: BodyAnalysis): { cx: number; cy: number; rx: number; ry: number }[] {
  const c = a.chest;
  if (!c) return [];
  const boxes = (a.parts ?? [])
    .filter((p) => p.kind === "breast" && p.score >= 0.3)
    .map((p) => ({ cx: (p.x0 + p.x1) / 2, cy: (p.y0 + p.y1) / 2, rx: (p.x1 - p.x0) / 2, ry: (p.y1 - p.y0) / 2 }))
    .filter((o) => Math.abs(o.cy - c.cy) < c.ry && Math.min(Math.abs(o.cx - c.leftCx), Math.abs(o.cx - c.rightCx)) < c.rx * 0.5);
  if (boxes.length) return boxes.slice(0, 2);
  return [c.leftCx, c.rightCx].map((cx) => ({ cx, cy: c.cy, rx: (c.rx * 0.72) / 1.5, ry: (c.ry * 0.92) / 1.5 }));
}

/** Which slider's part each pixel of her is (0 = not her, or nothing the editor knows). */
export function viewIds(a: BodyAnalysis, map: PartMap): PartMap {
  const m = fillSpecks(trimToCutout(map, a.alpha, a.maskW, a.maskH), a);
  const { w, h } = m;
  const out = new Uint8Array(m.data.length);
  const ovals = breastOvals(a);
  const sh = a.shoulders;
  const nk = a.neckBand;
  const shY = sh?.y ?? nk?.shoulderY ?? null;
  // the shoulders: from the neck down a fifth of their own width (in the picture's height)
  const cap = sh ? (sh.width * a.width) / Math.max(1, a.height) / 5 : 0;
  const hipTop = a.hips && a.waist ? (a.waist.cy + a.waist.ry + a.hips.cy - a.hips.ry) / 2 : a.hips ? a.hips.cy - a.hips.ry * 0.7 : null;
  const hipEnd = a.hips ? a.hips.cy + a.hips.ry * 0.3 : null;
  const bust = ovals.length ? Math.max(...ovals.map((o) => o.cy)) : null;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const p = m.data[y * w + x];
      if (p === PART.background) continue;
      const u = (x + 0.5) / w;
      let id = TORSO;
      if (p === PART.head) id = ID.head;
      else if (p === PART.lowerLeg) id = ID.legs;
      else if (p === PART.upperLeg) id = hipEnd !== null && v < hipEnd ? ID.buttHips : ID.thighs;
      else if (p === PART.upperArm || p === PART.lowerArm) {
        id = sh && shY !== null && p === PART.upperArm && v < shY + cap && u > sh.leftX - sh.width * 0.2 && u < sh.rightX + sh.width * 0.2 ? ID.shoulders : ID.arms;
      } else if (ovals.some((o) => ((u - o.cx) / o.rx) ** 2 + ((v - o.cy) / o.ry) ** 2 <= 1)) id = ID.breasts;
      else if (nk && shY !== null && v < shY - cap * 0.35 && Math.abs(u - nk.cx) < nk.rx * 1.15) id = ID.neck;
      else if (shY !== null && v < shY + cap) id = ID.shoulders;
      else if (hipTop !== null && v > hipTop) id = ID.buttHips;
      else if (a.waist && (bust === null || v > bust)) id = ID.waist;
      out[y * w + x] = id;
    }
  }
  return { w, h, data: out };
}

/** Holes the map left inside her (a dark bikini's knot) take the part around them; the gap between an arm and her waist is
 *  outside her cut-out and stays. */
function fillSpecks(m: PartMap, a: BodyAnalysis): PartMap {
  if (!a.alpha || !a.maskW) return m;
  const { w, h } = m;
  const data = new Uint8Array(m.data);
  const inside = (x: number, y: number) =>
    a.alpha[Math.min(a.maskH - 1, Math.floor(((y + 0.5) / h) * a.maskH)) * a.maskW + Math.min(a.maskW - 1, Math.floor(((x + 0.5) / w) * a.maskW))] >= 0.5;
  const limit = Math.round(w * h * 0.004);
  for (const c of islands(data, w, h, PART.background)) {
    if (c.pixels.length > limit || c.edge) continue;
    if (c.pixels.every((i) => inside(i % w, Math.floor(i / w)))) for (const i of c.pixels) data[i] = c.around;
  }
  return { w, h, data };
}

export type DetectedView = {
  w: number;
  h: number;
  /** the part's id per pixel, drawn smooth from the map's own size */
  ids: Uint8Array;
  /** how much of a line runs through the pixel (0..255): her outline and the borders between parts */
  line: Uint8Array;
  /** the point deepest inside each part that is there, 0..1 */
  marks: { key: ViewKey; u: number; v: number }[];
  /** her left and right edge per 1/64 of the height, 0..1 (null = not in that row): the names stand beside her */
  edges: readonly ([number, number] | null)[];
};

const ROWS = 64;

/** The colours' map: `viewIds` drawn smooth at `long` px on the long side. */
export function detectedView(a: BodyAnalysis, map: PartMap, long = 1024): DetectedView {
  const small = viewIds(a, map);
  const s = Math.max(1, long / Math.max(small.w, small.h));
  const w = Math.round(small.w * s);
  const h = Math.round(small.h * s);
  const n = small.w * small.h;
  // a soft mask per part; the strongest one owns the pixel, and where two are as strong runs the line
  const present = [...new Set(small.data)].filter((id) => id > 0);
  const soft = present.map((id) => {
    let cur = new Float32Array(n);
    for (let i = 0; i < n; i++) cur[i] = small.data[i] === id ? 1 : 0;
    for (let k = 0; k < 2; k++) cur = blur5(cur, small.w, small.h);
    return cur;
  });
  const kOf = new Int8Array(IDS).fill(-1);
  present.forEach((id, k) => (kOf[id] = k));
  const ids = new Uint8Array(w * h);
  const line = new Uint8Array(w * h);
  const alpha = blur5(a.alpha, a.maskW, a.maskH); // her outline without the matte's own steps
  for (let y = 0; y < h; y++) {
    const [y0, y1, fy] = at(y, h, small.h);
    const [my0, my1, mfy] = at(y, h, a.maskH);
    for (let x = 0; x < w; x++) {
      const [mx0, mx1, mfx] = at(x, w, a.maskW);
      const her = mix4(alpha, a.maskW, mx0, mx1, mfx, my0, my1, mfy);
      if (her < 0.35) continue;
      const [x0, x1, fx] = at(x, w, small.w);
      let best = 0;
      let next = 0;
      let id = 0;
      let sum = 0;
      // most pixels lie well inside one part: only that one is read
      const own = kOf[small.data[(fy < 0.5 ? y0 : y1) * small.w + (fx < 0.5 ? x0 : x1)]];
      const sure = own < 0 ? 0 : mix4(soft[own], small.w, x0, x1, fx, y0, y1, fy);
      if (sure > 0.97) {
        best = sum = sure;
        id = present[own];
      } else
        for (let k = 0; k < soft.length; k++) {
          const v = mix4(soft[k], small.w, x0, x1, fx, y0, y1, fy);
          sum += v;
          if (v > best) {
            next = best;
            best = v;
            id = present[k];
          } else if (v > next) next = v;
        }
      // the masks add up to 1 inside her: what is missing is "not her"
      if (1 - sum > best && best < 0.3) continue;
      if (her >= 0.5) ids[y * w + x] = id;
      const border = 1 - ramp(best - next, 0.1, 0.3);
      const outline = 1 - ramp(Math.abs(her - 0.5), 0.05, 0.15);
      line[y * w + x] = Math.round(255 * Math.max(her >= 0.5 ? border * 0.8 : 0, outline));
    }
  }
  return { w, h, ids, line, marks: marksOf(small), edges: edgesOf(small) };
}

/** The view as a texture: colours already multiplied by their cover. `only` = the one part whose slider is under the pointer:
 *  the others step back. */
export function paintView(view: DetectedView, only: ViewKey | null = null): Uint8Array {
  const { ids, line } = view;
  const out = new Uint8Array(ids.length * 4);
  const pick = only && ids.includes(ID[only]) ? ID[only] : 0;
  const fill = Array.from({ length: IDS }, (_, id) => (id === 0 ? 0 : id === TORSO ? (pick ? 0.04 : 0.12) : !pick ? 0.46 : id === pick ? 0.62 : 0.1));
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const l = (line[i] / 255) * (pick && id !== pick ? 0.45 : 0.9);
    if (!id && !l) continue;
    const [r, g, b] = id === TORSO || !id ? [255, 255, 255] : VIEW_PARTS[id - 1].rgb;
    const f = fill[id] * (1 - l);
    out[i * 4] = Math.round(r * f + 255 * l);
    out[i * 4 + 1] = Math.round(g * f + 255 * l);
    out[i * 4 + 2] = Math.round(b * f + 255 * l);
    out[i * 4 + 3] = Math.round(255 * (f + l));
  }
  return out;
}

export type PartLabel = { key: ViewKey; label: string; side: "left" | "right"; x: number; y: number; toX: number; toY: number };

const CHIP_H = 22;
const GAP = 4;
/** a name's width: its letters, the dot and the padding (11 px / 600) */
export const chipWidth = (label: string): number => Math.round(label.length * 6.3 + 27);

/** The view's marks and outline on the rows as they are seen with Height on the picture (HT1, heightMap.ts). */
export function rowsThrough(view: Pick<DetectedView, "marks" | "edges">, map: { seen: (v: number) => number; from: (v: number) => number }): Pick<DetectedView, "marks" | "edges"> {
  return {
    marks: view.marks.map((m) => ({ ...m, v: map.seen(m.v) })),
    edges: view.edges.map((_, k) => view.edges[Math.max(0, Math.min(ROWS - 1, Math.floor(map.from((k + 0.5) / ROWS) * ROWS)))]),
  };
}

/** Where the names go on a picture of W × H px: beside her, each at its part's height, never on top of each other. x is the
 *  chip's inner edge (its right edge on the left side), y its middle; toX, toY the point on her body. */
export function placeLabels(view: Pick<DetectedView, "marks" | "edges">, W: number, H: number): PartLabel[] {
  const edge = (y0: number, y1: number): [number, number] | null => {
    let l = 1;
    let r = 0;
    for (let k = Math.max(0, Math.floor((y0 / H) * ROWS)); k <= Math.min(ROWS - 1, Math.floor((y1 / H) * ROWS)); k++) {
      const e = view.edges[k];
      if (!e) continue;
      l = Math.min(l, e[0]);
      r = Math.max(r, e[1]);
    }
    return r > l ? [l * W, r * W] : null;
  };
  const taken = { left: 0, right: 0 };
  const sided = [...view.marks]
    .sort((a, b) => a.v - b.v)
    .map((m) => {
      const e = edge(m.v * H, m.v * H) ?? [0, W];
      const t = (m.u * W - e[0]) / Math.max(1, e[1] - e[0]);
      const side: "left" | "right" = t < 0.38 ? "left" : t > 0.62 ? "right" : taken.left < taken.right ? "left" : "right";
      taken[side]++;
      return { ...m, side, y: m.v * H };
    });
  const out: PartLabel[] = [];
  const lo = CHIP_H / 2 + 6;
  const hi = H - CHIP_H / 2 - 6;
  for (const side of ["left", "right"] as const) {
    const col = sided.filter((m) => m.side === side);
    let y = lo - CHIP_H - GAP;
    for (const m of col) y = m.y = Math.max(m.y, lo, y + CHIP_H + GAP);
    y = hi + CHIP_H + GAP;
    for (const m of [...col].reverse()) y = m.y = Math.min(m.y, y - CHIP_H - GAP);
    for (const m of col) {
      const part = VIEW_PARTS[ID[m.key] - 1];
      const e = edge(m.y - CHIP_H / 2, m.y + CHIP_H / 2) ?? [m.u * W, m.u * W];
      const cw = chipWidth(part.label);
      const x = side === "left" ? Math.max(cw + 6, e[0] - 14) : Math.min(W - cw - 6, e[1] + 14);
      out.push({ key: m.key, label: part.label, side, x: Math.round(x), y: Math.round(m.y), toX: Math.round(m.u * W), toY: Math.round(m.v * H) });
    }
  }
  return out;
}

const ramp = (v: number, a: number, b: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** pixel i of `size` on a grid of `n`: its two neighbours and the share of the second */
function at(i: number, size: number, n: number): [number, number, number] {
  const p = Math.max(0, Math.min(n - 1, ((i + 0.5) * n) / size - 0.5));
  const i0 = Math.floor(p);
  return [i0, Math.min(n - 1, i0 + 1), p - i0];
}

function mix4(d: Float32Array, w: number, x0: number, x1: number, fx: number, y0: number, y1: number, fy: number): number {
  const a = d[y0 * w + x0] * (1 - fx) + d[y0 * w + x1] * fx;
  const b = d[y1 * w + x0] * (1 - fx) + d[y1 * w + x1] * fx;
  return a * (1 - fy) + b * fy;
}

/** a 5 × 5 box blur */
function blur5(src: Float32Array, w: number, h: number): Float32Array<ArrayBuffer> {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const clampX = (x: number) => Math.max(0, Math.min(w - 1, x));
  const clampY = (y: number) => Math.max(0, Math.min(h - 1, y));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let t = 0;
      for (let k = -2; k <= 2; k++) t += src[y * w + clampX(x + k)];
      tmp[y * w + x] = t / 5;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let t = 0;
      for (let k = -2; k <= 2; k++) t += tmp[clampY(y + k) * w + x];
      out[y * w + x] = t / 5;
    }
  return out;
}

/** the point deepest inside each part (steps to its border, the picture's edge being one); a sliver has none */
function marksOf(m: PartMap): DetectedView["marks"] {
  const { w, h, data } = m;
  const d = new Uint16Array(data.length);
  const near = (i: number, x: number, y: number, dx: number, dy: number): number => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h || data[ny * w + nx] !== data[i]) return 0;
    return d[ny * w + nx];
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      d[i] = 1 + Math.min(near(i, x, y, -1, 0), near(i, x, y, 0, -1), near(i, x, y, -1, -1), near(i, x, y, 1, -1));
    }
  const best = new Map<number, number>();
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      d[i] = Math.min(d[i], 1 + Math.min(near(i, x, y, 1, 0), near(i, x, y, 0, 1), near(i, x, y, 1, 1), near(i, x, y, -1, 1)));
      const b = best.get(data[i]);
      if (b === undefined || d[i] > d[b]) best.set(data[i], i);
    }
  return VIEW_PARTS.flatMap(({ key }) => {
    const i = best.get(ID[key]);
    return i === undefined || d[i] < 5 ? [] : [{ key, u: ((i % w) + 0.5) / w, v: (Math.floor(i / w) + 0.5) / h }];
  });
}

function edgesOf(m: PartMap): DetectedView["edges"] {
  return Array.from({ length: ROWS }, (_, k) => {
    let l = m.w;
    let r = -1;
    for (let y = Math.floor((k * m.h) / ROWS); y < Math.floor(((k + 1) * m.h) / ROWS); y++)
      for (let x = 0; x < m.w; x++)
        if (m.data[y * m.w + x]) {
          if (x < l) l = x;
          if (x > r) r = x;
        }
    return r < l ? null : ([l / m.w, (r + 1) / m.w] as [number, number]);
  });
}
