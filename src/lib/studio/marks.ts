// The marks drawn on a picture (the Draw tool, DT1 — first made for the Edit page of 2026-11-27, which DT1 removed): a
// box, a circle, an arrow, a pen stroke, words, a picture put on top — each in the picture's own pixels, so it lands in
// the same place on the full-size copy (components/studio/play/draw/render.ts). The owner, 13:21Z: "the draw should be
// like a pen. It should look natural … when you make a circle … it should be selectable, should be movable" — so a pen
// stroke is a smooth curve (quadratic pieces through the points' midpoints; a pen's pressure sets its width), and every
// mark stays an object: found under a point, moved, resized by its handles, removed. Pure: no React, no DOM.

// ── the tools ──
export type Tool = "move" | "brush" | "rect" | "ellipse" | "arrow" | "text";
export const TOOLS: { key: Tool; label: string }[] = [
  { key: "move", label: "Move" },
  { key: "rect", label: "Box" },
  { key: "ellipse", label: "Circle" },
  { key: "arrow", label: "Arrow" },
  { key: "brush", label: "Pen" },
  { key: "text", label: "Text" },
];
/** the marks' colour until another is picked (any colour can be picked) */
export const DEFAULT_COLOR = "#ff2d2d";
export const SIZES = ["s", "m", "l"] as const;
export type MarkSize = (typeof SIZES)[number];
export const SIZE_NAMES: Record<MarkSize, string> = { s: "Thin", m: "Medium", l: "Thick" };

/** a mark, in the picture's own pixels (0…w, 0…h) */
export type Mark =
  /** a pen stroke: x0, y0, x1, y1, …; `q` = a pen's pressure at each point (0…1), only when the device gives it */
  | { t: "brush"; c: string; s: MarkSize; p: number[]; q?: number[] }
  | { t: "rect"; c: string; s: MarkSize; x1: number; y1: number; x2: number; y2: number }
  | { t: "ellipse"; c: string; s: MarkSize; x1: number; y1: number; x2: number; y2: number }
  | { t: "arrow"; c: string; s: MarkSize; x1: number; y1: number; x2: number; y2: number }
  | { t: "text"; c: string; s: MarkSize; x: number; y: number; text: string }
  /** a picture put on top: its top-left corner and size, in the picture's pixels (its own shape kept) */
  | { t: "image"; url: string; x: number; y: number; w: number; h: number };

/** a line's width for a picture of this size: a share of its long edge, so marks look the same on any picture */
export const strokeOf = (s: MarkSize, w: number, h: number): number => Math.max(2, Math.round(Math.max(w, h) * { s: 0.004, m: 0.008, l: 0.015 }[s]));
/** a text mark's font size, likewise */
export const fontOf = (s: MarkSize, w: number, h: number): number => Math.max(12, Math.round(Math.max(w, h) * { s: 0.028, m: 0.042, l: 0.064 }[s]));
export const MARK_FONT = "600 {px}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

/** a box mark's corners in order (any drag direction) */
export function boxOf(m: { x1: number; y1: number; x2: number; y2: number }): { x: number; y: number; w: number; h: number } {
  return { x: Math.min(m.x1, m.x2), y: Math.min(m.y1, m.y2), w: Math.abs(m.x2 - m.x1), h: Math.abs(m.y2 - m.y1) };
}

/** an arrow's two head lines: from the tip back at ±28°, a length that follows the line width */
export function arrowHead(m: { x1: number; y1: number; x2: number; y2: number }, width: number): [number, number, number, number, number, number] {
  const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1);
  const len = Math.min(Math.hypot(m.x2 - m.x1, m.y2 - m.y1) * 0.45, width * 5 + 10);
  const at = (d: number) => [m.x2 - len * Math.cos(a + d), m.y2 - len * Math.sin(a + d)] as const;
  const [lx, ly] = at(0.49);
  const [rx, ry] = at(-0.49);
  return [lx, ly, m.x2, m.y2, rx, ry];
}

// ── the pen ──
const r1 = (v: number) => Math.round(v * 10) / 10;
/** a pen stroke as one smooth SVG path: a quadratic piece through each point's midpoints (the point its control), the
 *  ends exact; one point is a dot. The canvas paints the same path (render.ts: Path2D). */
export function brushPath(p: readonly number[]): string {
  const n = p.length >> 1;
  if (n < 1) return "";
  if (n === 1) return `M${p[0]} ${p[1]}L${r1(p[0] + 0.1)} ${p[1]}`;
  if (n === 2) return `M${p[0]} ${p[1]}L${p[2]} ${p[3]}`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 1; i < n - 1; i++) d += `Q${p[2 * i]} ${p[2 * i + 1]} ${r1((p[2 * i] + p[2 * i + 2]) / 2)} ${r1((p[2 * i + 1] + p[2 * i + 3]) / 2)}`;
  return `${d}L${p[2 * n - 2]} ${p[2 * n - 1]}`;
}
/** a pen's width at a pressure (0…1): half the line at the lightest touch, about 1.6 × at the firmest; 0.5 = the line */
export const pressureWidth = (base: number, q: number) => Math.max(1, base * (0.45 + 1.15 * Math.max(0, Math.min(1, q))));
/** a stroke with its pen's pressure: the same curve in pieces, each with its own width (round ends join them smoothly);
 *  a stroke without pressure is one piece at the line's width */
export function brushPieces(p: readonly number[], q: readonly number[] | undefined, base: number): { d: string; w: number }[] {
  const n = p.length >> 1;
  if (!q || q.length !== n || n < 3) return [{ d: brushPath(p), w: base }];
  const x = (i: number) => p[2 * i];
  const y = (i: number) => p[2 * i + 1];
  const mx = (i: number) => r1((x(i) + x(i + 1)) / 2);
  const my = (i: number) => r1((y(i) + y(i + 1)) / 2);
  const out: { d: string; w: number }[] = [{ d: `M${x(0)} ${y(0)}L${mx(0)} ${my(0)}`, w: pressureWidth(base, (q[0] + q[1]) / 2) }];
  for (let i = 1; i < n - 1; i++) out.push({ d: `M${mx(i - 1)} ${my(i - 1)}Q${x(i)} ${y(i)} ${mx(i)} ${my(i)}`, w: pressureWidth(base, q[i]) });
  out.push({ d: `M${mx(n - 2)} ${my(n - 2)}L${x(n - 1)} ${y(n - 1)}`, w: pressureWidth(base, (q[n - 2] + q[n - 1]) / 2) });
  return out;
}
/** the pen's next point: a little behind the hand (a light smoothing of the jitter), the last point exact */
export const smoothPoint = (prev: readonly [number, number], raw: readonly [number, number], k = 0.55): [number, number] => [
  Math.round(prev[0] + (raw[0] - prev[0]) * k),
  Math.round(prev[1] + (raw[1] - prev[1]) * k),
];

/** whether a mark is too small to keep (a click without a drag) */
export function isEmptyMark(m: Mark): boolean {
  if (m.t === "image") return !(m.w >= 4 && m.h >= 4);
  if (m.t === "text") return !m.text.trim();
  if (m.t === "brush") return m.p.length < 2;
  return Math.hypot(m.x2 - m.x1, m.y2 - m.y1) < 4;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const COLOR_RE = /^#[0-9a-f]{6}$/i;

/** marks read back (storage, a run's stamp); anything else is dropped. Pure. */
export function readMarks(v: unknown): Mark[] {
  if (!Array.isArray(v)) return [];
  const out: Mark[] = [];
  for (const m of v) {
    if (isObj(m) && m.t === "image" && /^https?:\/\//.test(str(m.url)) && [m.x, m.y, m.w, m.h].every(num) && (m.w as number) > 0 && (m.h as number) > 0) {
      out.push({ t: "image", url: str(m.url), x: m.x as number, y: m.y as number, w: m.w as number, h: m.h as number });
      continue;
    }
    if (!isObj(m) || !COLOR_RE.test(str(m.c))) continue;
    const s: MarkSize = SIZES.includes(m.s as MarkSize) ? (m.s as MarkSize) : "m";
    const c = str(m.c);
    if (m.t === "brush" && Array.isArray(m.p) && m.p.every(num) && m.p.length % 2 === 0) {
      const q = Array.isArray(m.q) && m.q.length * 2 === m.p.length && m.q.every(num) ? (m.q as number[]) : null;
      out.push(q ? { t: "brush", c, s, p: m.p as number[], q } : { t: "brush", c, s, p: m.p as number[] });
    } else if ((m.t === "rect" || m.t === "ellipse" || m.t === "arrow") && [m.x1, m.y1, m.x2, m.y2].every(num))
      out.push({ t: m.t, c, s, x1: m.x1 as number, y1: m.y1 as number, x2: m.x2 as number, y2: m.y2 as number } as Mark);
    else if (m.t === "text" && num(m.x) && num(m.y) && str(m.text).trim()) out.push({ t: "text", c, s, x: m.x, y: m.y, text: str(m.text).slice(0, 200) });
  }
  return out;
}

/** a picture put on top of a w × h picture: a third of its width (its own shape kept), centred on `at` (a drop point)
 *  or in the middle */
export function placedImage(url: string, size: { w: number; h: number }, base: { w: number; h: number }, at?: readonly [number, number] | null): Mark {
  const w = Math.round(Math.min(base.w / 3, (base.h / 3) * (size.w / size.h)));
  const h = Math.round(w * (size.h / size.w));
  const [cx, cy] = at ?? [base.w / 2, base.h / 2];
  return { t: "image", url, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h };
}

// ── every mark an object: found, moved, resized ──
export type Box = { x: number; y: number; w: number; h: number };
/** a text's width at a font size (the browser measures it; else an estimate) */
export type Measure = (text: string, px: number) => number;
const guessWidth: Measure = (text, px) => text.length * px * 0.56;

/** the box a mark takes up, in picture pixels (`w` × `h` = the picture's size, for the line and the font) */
export function markBox(m: Mark, w: number, h: number, measure: Measure = guessWidth): Box {
  if (m.t === "image") return { x: m.x, y: m.y, w: m.w, h: m.h };
  if (m.t === "text") {
    const px = fontOf(m.s, w, h);
    return { x: m.x, y: m.y - px * 0.6, w: measure(m.text, px), h: px * 1.2 };
  }
  const half = strokeOf(m.s, w, h) / 2;
  if (m.t === "brush") {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < m.p.length; i += 2) {
      x0 = Math.min(x0, m.p[i]);
      x1 = Math.max(x1, m.p[i]);
      y0 = Math.min(y0, m.p[i + 1]);
      y1 = Math.max(y1, m.p[i + 1]);
    }
    return { x: x0 - half, y: y0 - half, w: x1 - x0 + 2 * half, h: y1 - y0 + 2 * half };
  }
  const b = boxOf(m);
  return { x: b.x - half, y: b.y - half, w: b.w + 2 * half, h: b.h + 2 * half };
}

const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
const inBox = (b: Box, x: number, y: number, pad = 0) => x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;

/** how far a point is from a mark's line (0 inside words or a picture; Infinity = not on it) */
function lineDist(m: Mark, x: number, y: number, w: number, h: number, measure: Measure): number {
  if (m.t === "image" || m.t === "text") return inBox(markBox(m, w, h, measure), x, y) ? 0 : Infinity;
  const half = strokeOf(m.s, w, h) / 2;
  if (m.t === "brush") {
    let d = m.p.length === 2 ? Math.hypot(x - m.p[0], y - m.p[1]) : Infinity;
    for (let i = 0; i + 3 < m.p.length; i += 2) d = Math.min(d, segDist(x, y, m.p[i], m.p[i + 1], m.p[i + 2], m.p[i + 3]));
    return Math.max(0, d - half);
  }
  if (m.t === "arrow") return Math.max(0, segDist(x, y, m.x1, m.y1, m.x2, m.y2) - half);
  const b = boxOf(m);
  if (m.t === "rect") {
    const edge = Math.min(segDist(x, y, b.x, b.y, b.x + b.w, b.y), segDist(x, y, b.x + b.w, b.y, b.x + b.w, b.y + b.h), segDist(x, y, b.x, b.y + b.h, b.x + b.w, b.y + b.h), segDist(x, y, b.x, b.y, b.x, b.y + b.h));
    return Math.max(0, edge - half);
  }
  const rx = Math.max(1, b.w / 2);
  const ry = Math.max(1, b.h / 2);
  const r = Math.hypot((x - b.x - rx) / rx, (y - b.y - ry) / ry);
  return Math.max(0, Math.abs(r - 1) * Math.min(rx, ry) - half);
}

/** the mark under a point (its index), else -1: the topmost whose line is within `tol`; else the smallest box or circle
 *  the point is inside (so a mark inside a box is found before the box) */
export function markAt(marks: readonly Mark[], x: number, y: number, w: number, h: number, tol: number, measure: Measure = guessWidth): number {
  for (let i = marks.length - 1; i >= 0; i--) if (lineDist(marks[i], x, y, w, h, measure) <= tol) return i;
  let best = -1;
  let area = Infinity;
  marks.forEach((m, i) => {
    if (m.t !== "rect" && m.t !== "ellipse") return;
    const b = boxOf(m);
    if (inBox(b, x, y) && b.w * b.h < area) {
      best = i;
      area = b.w * b.h;
    }
  });
  return best;
}

/** a mark moved by dx, dy */
export function movedMark(m: Mark, dx: number, dy: number): Mark {
  const r = Math.round;
  if (m.t === "brush") return { ...m, p: m.p.map((v, i) => r(v + (i % 2 ? dy : dx))) };
  if (m.t === "text" || m.t === "image") return { ...m, x: r(m.x + dx), y: r(m.y + dy) };
  return { ...m, x1: r(m.x1 + dx), y1: r(m.y1 + dy), x2: r(m.x2 + dx), y2: r(m.y2 + dy) };
}

/** a handle: a box's or a circle's corners, an arrow's two ends, a picture's or a stroke's bottom-right corner (it
 *  scales them); words only move */
export type Handle = "nw" | "ne" | "sw" | "se" | "a" | "b";
export function handlesOf(m: Mark, w: number, h: number): { k: Handle; x: number; y: number }[] {
  if (m.t === "arrow") return [{ k: "a", x: m.x1, y: m.y1 }, { k: "b", x: m.x2, y: m.y2 }];
  if (m.t === "rect" || m.t === "ellipse") {
    const b = boxOf(m);
    return [{ k: "nw", x: b.x, y: b.y }, { k: "ne", x: b.x + b.w, y: b.y }, { k: "sw", x: b.x, y: b.y + b.h }, { k: "se", x: b.x + b.w, y: b.y + b.h }];
  }
  if (m.t === "image") return [{ k: "se", x: m.x + m.w, y: m.y + m.h }];
  if (m.t === "brush" && m.p.length > 2) {
    const b = markBox(m, w, h);
    return [{ k: "se", x: b.x + b.w, y: b.y + b.h }];
  }
  return [];
}

/** a mark with one handle dragged to x, y (`orig` = the mark when the drag began) */
export function resizedMark(orig: Mark, k: Handle, x: number, y: number, w: number, h: number): Mark {
  const r = Math.round;
  if (orig.t === "arrow") return k === "a" ? { ...orig, x1: r(x), y1: r(y) } : { ...orig, x2: r(x), y2: r(y) };
  if (orig.t === "rect" || orig.t === "ellipse") {
    const b = boxOf(orig);
    // the corner across from the one held stays
    const fx = k === "nw" || k === "sw" ? b.x + b.w : b.x;
    const fy = k === "nw" || k === "ne" ? b.y + b.h : b.y;
    return { ...orig, x1: r(fx), y1: r(fy), x2: r(x), y2: r(y) };
  }
  if (orig.t === "image") {
    const nw = Math.max(16, r(x - orig.x));
    return { ...orig, w: nw, h: r((nw * orig.h) / orig.w) };
  }
  if (orig.t === "brush") {
    const b = markBox(orig, w, h);
    const k2 = Math.max(0.1, Math.max((x - b.x) / Math.max(1, b.w), (y - b.y) / Math.max(1, b.h)));
    return { ...orig, p: orig.p.map((v, i) => r((i % 2 ? b.y : b.x) + (v - (i % 2 ? b.y : b.x)) * k2)) };
  }
  return orig;
}
