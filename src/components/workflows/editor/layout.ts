// The board's geometry (slice U4, 2026-10-07 — the designer's handoff, "Editor · turn 4": the node anatomy top to bottom,
// "move and resize", Fit · Tidy). PURE: the canvas draws from it and the wires end where it says, so a node never has to
// be measured in the DOM (wires follow a drag live). The numbers are the prototype's (`Workflow Editor v4.dc.html`):
//   a node: padding 10 / 10 · the head row 18 (disc + kind · model) · the sub line 16 · the rate row 16 (steps only) ·
//   the selector 34 + 8 (an LLM / Model node before the pick) · ports 20 each (in, then out) · "+ n more" 20 · the
//   Workflow node's fold 28 (+ 18 per inner step when open) · the media box last, 8 above and 6 below, radius 12.
//   An input is 170 wide (min 150), a step 230 (min 200); the bottom-right grip resizes width and media height together.
// Tidy (and the first look when a workflow has no `board`): a left-to-right layered layout by the graph's topological
// order — the inputs in column 0, a step one column right of the latest step it reads, the outputs last; inside a
// column, nodes sit by the mean height of what feeds them (ties: list order). Deterministic: the same definition and
// sizes give the same board (the golden checks it).

import type { Board, WorkflowDefinition } from "@/lib/workflows/types";
import { stepDeps, topoOrder } from "@/lib/workflows/graph";
import { OUT_ID, inId, refsAt, stId, parseNodeId, boardKeyOf, type NodeRole } from "./graph";

export const NODE = {
  pad: 10,
  head: 18,
  sub: 16,
  rate: 16,
  selector: 42,
  row: 20,
  more: 20,
  fold: 28,
  foldRow: 18,
  mediaTop: 8,
  mediaBottom: 6,
  inputW: 170,
  stepW: 230,
  outputW: 220,
  minInputW: 150,
  minStepW: 200,
  minMediaH: 40,
  maxMediaH: 900,
} as const;
export const BOARD = { margin: 24, colGap: 64, rowGap: 24, fitPad: 40, minZoom: 0.25, maxZoom: 1.6, grid: 18 } as const;

export type BoxSpec = {
  role: NodeRole;
  w: number;
  /** the rate row (steps, the Output node) */
  rate: boolean;
  /** the 34 px selector (an LLM / Model node before the pick) */
  selector: boolean;
  ins: number;
  outs: number;
  /** the "+ n more" row */
  more: boolean;
  /** the Workflow node's fold: null = none, else the inner steps listed when open (0 = closed) */
  fold: null | number;
  /** the media box's height; 0 = no media */
  mediaH: number;
};
export type Box = { w: number; h: number; headH: number; inY: (j: number) => number; outY: (j: number) => number; moreY: number; foldY: number; mediaY: number };

/** a node's rows, relative to its top-left */
export function boxOf(b: BoxSpec): Box {
  const headH = NODE.pad + NODE.head + NODE.sub + (b.rate ? NODE.rate : 0) + (b.selector ? NODE.selector : 0);
  const inY = (j: number) => headH + j * NODE.row + NODE.row / 2;
  const outY = (j: number) => headH + (b.ins + j) * NODE.row + NODE.row / 2;
  const moreY = headH + (b.ins + b.outs) * NODE.row;
  const foldY = moreY + (b.more ? NODE.more : 0);
  const foldH = b.fold === null ? 0 : NODE.fold + b.fold * NODE.foldRow;
  const mediaY = foldY + foldH + (b.mediaH ? NODE.mediaTop : 0);
  const h = mediaY + (b.mediaH ? b.mediaH + NODE.mediaBottom : 0) + NODE.pad;
  return { w: b.w, h, headH, inY, outY, moreY, foldY, mediaY };
}

export const defaultWidth = (role: NodeRole) => (role === "input" ? NODE.inputW : role === "output" ? NODE.outputW : NODE.stepW);
export const minWidth = (role: NodeRole) => (role === "input" ? NODE.minInputW : NODE.minStepW);

/** the media box's height when the board does not say: by what it shows and the node's width */
export function defaultMediaH(kind: MediaKind, w: number): number {
  const inner = Math.max(40, w - 20);
  switch (kind) {
    case "video":
    case "image":
      return Math.round(Math.min(300, inner * 1.5));
    case "face":
      return 140;
    case "thumbs":
      return 64;
    case "json":
      return 66;
    case "text":
      return 54;
    case "facts":
      return 30;
    case "still":
      return Math.round(Math.min(320, inner * 1.15));
    default:
      return 0;
  }
}
export type MediaKind = "video" | "image" | "face" | "thumbs" | "text" | "json" | "facts" | "still" | "none";

/** a resize: width and media height together, within the minimums */
export function resized(role: NodeRole, start: { w: number; h: number }, dx: number, dy: number, hasMedia: boolean): { w: number; h?: number } {
  const w = Math.max(minWidth(role), Math.round(start.w + dx));
  if (!hasMedia) return { w };
  return { w, h: Math.max(NODE.minMediaH, Math.min(NODE.maxMediaH, Math.round(start.h + dy))) };
}

// ── Tidy ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Placed = Record<string, { x: number; y: number }>;

/** the inputs each step reads (by key) */
function inputReads(def: WorkflowDefinition): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const s of def.steps) {
    const set = new Set<string>();
    const refs = [...refsAt(s.with ?? {}), ...(typeof s.map === "string" ? [{ ref: s.map }] : []), ...(typeof s.when === "string" ? [{ ref: s.when }] : [])];
    for (const { ref } of refs) {
      const m = /^\$inputs\.([A-Za-z_][\w-]*)/.exec(ref);
      if (m) set.add(m[1]);
    }
    out.set(s.key, set);
  }
  return out;
}

/** the columns: inputs 0, a step 1 + its latest step dependency, the outputs last (a loop: list order) */
export function columnsOf(def: WorkflowDefinition): Map<string, number> {
  const cols = new Map<string, number>();
  for (const i of def.inputs) cols.set(inId(i.key), 0);
  const deps = stepDeps(def);
  const topo = topoOrder(def);
  const order = topo.ok ? topo.order : def.steps.map((s) => s.key);
  let max = 0;
  order.forEach((k, idx) => {
    let c = 1;
    if (topo.ok) for (const d of deps.get(k) ?? []) c = Math.max(c, (cols.get(stId(d)) ?? 0) + 1);
    else c = idx + 1;
    cols.set(stId(k), c);
    max = Math.max(max, c);
  });
  cols.set(OUT_ID, max + 1);
  return cols;
}

/** Tidy: every node's top-left, by key (the board's keys) — sizes come in (the canvas's boxes) */
export function tidy(def: WorkflowDefinition, sizeOf: (nodeId: string) => { w: number; h: number }): Placed {
  const cols = columnsOf(def);
  const reads = inputReads(def);
  const deps = stepDeps(def);
  const listIndex = new Map<string, number>([
    ...def.inputs.map((i, k): [string, number] => [inId(i.key), k]),
    ...def.steps.map((s, k): [string, number] => [stId(s.key), k]),
    [OUT_ID, 0],
  ]);
  const nCols = Math.max(0, ...cols.values()) + 1;
  const byCol: string[][] = Array.from({ length: nCols }, () => []);
  for (const [id, c] of cols) byCol[c].push(id);
  const centre = new Map<string, number>();
  const placed: Placed = {};
  let x = BOARD.margin;
  // the first consumer of each input (its column, then its list place) decides the inputs' order
  const firstUse = new Map<string, number>();
  def.steps.forEach((s, k) => {
    for (const key of reads.get(s.key) ?? []) {
      const rank = (cols.get(stId(s.key)) ?? 0) * 1000 + k;
      if (!firstUse.has(key) || rank < firstUse.get(key)!) firstUse.set(key, rank);
    }
  });
  for (let c = 0; c < nCols; c++) {
    const ids = byCol[c].slice();
    const score = (id: string): number => {
      const { role, key } = parseNodeId(id);
      if (role === "input") return firstUse.get(key) ?? 1e9;
      if (role === "output") return 0;
      const feeders = [...(deps.get(key) ?? [])].map((d) => stId(d)).concat([...(reads.get(key) ?? [])].map((i) => inId(i)));
      const ys = feeders.map((f) => centre.get(f)).filter((v): v is number => v !== undefined);
      return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
    };
    ids.sort((a, b) => score(a) - score(b) || (listIndex.get(a) ?? 0) - (listIndex.get(b) ?? 0));
    let y = BOARD.margin;
    let colW = 0;
    for (const id of ids) {
      const s = sizeOf(id);
      placed[boardKeyOf(id, def)] = { x, y };
      centre.set(id, y + s.h / 2);
      y += s.h + BOARD.rowGap;
      colW = Math.max(colW, s.w);
    }
    x += colW + BOARD.colGap;
  }
  return placed;
}

/** Tidy as a board: the positions, every size the old board had kept */
export function tidyBoard(def: WorkflowDefinition, sizeOf: (nodeId: string) => { w: number; h: number }): Board {
  const pos = tidy(def, sizeOf);
  const nodes: Board["nodes"] = {};
  for (const [key, p] of Object.entries(pos)) {
    const prev = def.board?.nodes?.[key];
    nodes[key] = { x: p.x, y: p.y, ...(prev?.w !== undefined ? { w: prev.w } : {}), ...(prev?.h !== undefined ? { h: prev.h } : {}) };
  }
  return { nodes };
}

// ── Fit ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export type View = { x: number; y: number; k: number };
export type Rect = { x: number; y: number; w: number; h: number };
/** the view that shows every rect inside the viewport (padding 40; `top` = room above — 72 under the banner), never
 *  zoomed past 1 */
export function fitView(rects: readonly Rect[], vw: number, vh: number, top: number = BOARD.fitPad): View {
  if (!rects.length || vw <= 0 || vh <= 0) return { x: 0, y: 0, k: 1 };
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  const bw = Math.max(1, x1 - x0);
  const bh = Math.max(1, y1 - y0);
  const k = Math.max(BOARD.minZoom, Math.min(1, (vw - 2 * BOARD.fitPad) / bw, (vh - top - BOARD.fitPad) / bh));
  const x = Math.round((vw - bw * k) / 2 - x0 * k);
  const y = Math.round(Math.max(top, Math.min(top, (vh - bh * k) / 2)) - y0 * k);
  return { x, y, k: Math.round(k * 1000) / 1000 };
}
/** zoom about a point of the viewport */
export function zoomAt(v: View, px: number, py: number, factor: number): View {
  const k = Math.max(BOARD.minZoom, Math.min(BOARD.maxZoom, v.k * factor));
  const f = k / v.k;
  return { k, x: px - (px - v.x) * f, y: py - (py - v.y) * f };
}

/** a wire's path: a bezier from a right port to a left port (the prototype's: dx = max(40, |x2 − x1| / 2)) */
export function wirePath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(40, Math.abs(x2 - x1) / 2);
  const r = (n: number) => Math.round(n * 10) / 10;
  return `M${r(x1)} ${r(y1)} C${r(x1 + dx)} ${r(y1)} ${r(x2 - dx)} ${r(y2)} ${r(x2)} ${r(y2)}`;
}
