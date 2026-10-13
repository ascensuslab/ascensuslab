"use client";

// The board (slice U4, 2026-10-07 — the handoff's editor, direction A + turn 4 + v3 3b / 3c). The canvas is --ground with
// the 18 px dot grid, r18; it pans (drag the empty board, or scroll) and zooms (⌘ / ctrl + scroll, a pinch) INSIDE the
// panel — the page never scrolls. Nodes: drag to move; a 10 px grip on EACH corner resizes it both ways (Daniel,
// 2026-10-12: the opposite corner stays put; the minimums hold; the board keeps x / y / w / h)
// together (min 150 for inputs, 200 for the rest); both are saved in `definition.board.nodes[key]` on release (one undo
// step each). Wires: drag from a dot to a dot — a wire only takes the same type (graph.ts wireTakes: the ports that take
// it are ringed, the rest dim); dropped on a node's body it lands on that node's first port that takes it; a wired
// in-dot picks its wire up again; dropped in empty space it opens the type-aware "Add a node" search (3c). A click on a
// wire selects it (Backspace removes it). Bottom-left: "+ Add a node" · Fit · Tidy; bottom-right the hint "drag from a
// dot to wire it · a wire only takes the same type". The validation banner sits on top, inside the canvas.
// While a run of this workflow lives (4d): the wires of a running node pulse, the wires from nodes not done are dashed.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import type { InputType } from "@/lib/workflows/types";
import { stepDeps } from "@/lib/workflows/graph";
import {
  OUT_ID,
  MAP_PORT,
  WHEN_PORT,
  carryWords,
  fieldCarry,
  fieldTypeWord,
  fromWords,
  outputTypeWord,
  parseNodeId,
  wireTakes,
  type Carry,
  type FieldLike,
} from "./graph";
import { fitView, wirePath, zoomAt, type View } from "./layout";
import { TYPE_COLOR, ZOOM } from "./screenView";
import { NODE_DRAG } from "./Sidebar";
import BoardNode, { type NodeHandlers, type NodeRun, type NodeWriting } from "./Node";
import { RESIZE_MIN_W, minNodeH, outSockType, refusedWords, resizeFrom, rowsOf, socketY, type Corner } from "./nodeView";
import Wires, { type DrawnWire, type WireLook } from "./Wire";
import { TypeSearch, searchRows, type SearchRow } from "./AddNodePalette";
import type { EditorState, NodeView } from "./useEditorState";
import type { LinkMark } from "./Port";

type LinkEnd = { node: string; port: string; dir: "in" | "out" };
type Drag =
  | { t: "pan"; sx: number; sy: number; vx: number; vy: number; moved: boolean; tap?: string }
  | { t: "move"; id: string; sx: number; sy: number; x0: number; y0: number; dx: number; dy: number; moved: boolean }
  | { t: "resize"; id: string; corner: Corner; sx: number; sy: number; x0: number; y0: number; w0: number; h0: number; x: number; y: number; w: number; h: number; minH: number }
  | { t: "link"; from: LinkEnd; x: number; y: number; hover: LinkEnd | null; overNode: string | null };
type Search = { at: { x: number; y: number }; board: { x: number; y: number }; link: (LinkEnd & { carry: Carry | null; field: FieldLike | null }) | null };

type Refused = { node: string; port: string; x: number; y: number; text: string };
const NONE: readonly string[] = [];
const isListy = (c: Carry | null) => !!c && (c.t === "mediaList" || c.t === "list" || c.t === "any");

export default function Canvas({
  st,
  banner,
  view,
  setView,
  nodeRun,
  writingOf,
  freshOf,
  onTap,
  onDropNode,
  readOnly: readOnlyProp,
  userView,
  setUserView,
  phone = false,
  onNodeTap,
  opener,
}: {
  st: EditorState;
  banner: ReactNode;
  /** the view is the screen's (the toolbar's zoom group drives it — §8.4) */
  view: View;
  setView: (f: View | ((v: View) => View)) => void;
  /** a node's run state (counts, errors) — the screen's (useNodeCounts) */
  nodeRun?: (id: string) => NodeRun | null;
  /** a script the agent is writing (§8.8) */
  writingOf?: (id: string) => NodeWriting;
  /** the sockets the agent just added */
  freshOf?: (id: string) => readonly string[];
  /** a pointer down anywhere on the board (a node or the empty board): the Run popover closes (§8.9) */
  onTap?: () => void;
  /** a node of the Nodes tab dropped on the board, at this board point */
  onDropNode?: (itemId: string, at: { x: number; y: number }) => void;
  /** the phone's board: pan + zoom only (D2) */
  readOnly?: boolean;
  /** the user moved the view (a pan, a zoom): no more automatic fits */
  userView: boolean;
  setUserView: (on: boolean) => void;
  /** the phone (CHANGES phone §5): a drag anywhere pans, a tap on a node is `onNodeTap` (the screen zooms to it) */
  phone?: boolean;
  onNodeTap?: (id: string) => void;
  /** the first look (the phone opens at 62 % on the graph's left); default: fit on open */
  opener?: (rects: { x: number; y: number; w: number; h: number }[], w: number, h: number) => View;
}) {
  const readOnly = st.meta.readOnly || !!readOnlyProp;
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [fitted, setFitted] = useState(false);
  /** the user moved the view: no more automatic fits (the media of the last run arrive after the first look) */
  // (the user moved the view — the screen holds it: the toolbar's zoom counts too)
  const [fitBounds, setFitBounds] = useState("");
  const [drag, setDragState] = useState<Drag | null>(null);
  const [search, setSearch] = useState<Search | null>(null);
  const [flash, setFlash] = useState<{ node: string; at: number } | null>(null);
  /** a refused wire let go over its socket: kept on the board for a moment, so the reason can be read */
  const [stuck, setStuck] = useState<(Refused & { fromNode: string; fromPort: string }) | null>(null);
  useEffect(() => {
    if (!stuck) return;
    const t = setTimeout(() => setStuck(null), 2800);
    return () => clearTimeout(t);
  }, [stuck]);
  const dragRef = useRef<Drag | null>(null);
  const setDrag = useCallback((d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  }, []);

  // the canvas's size (Fit needs it)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // nodes as drawn (a drag / resize in flight moves its node live; the wires follow)
  const nodes: NodeView[] = useMemo(
    () =>
      st.nodes.map((n) => {
        if (drag?.t === "move" && drag.id === n.id) return { ...n, x: drag.x0 + drag.dx, y: drag.y0 + drag.dy };
        // a corner drag: the node's origin and size live (the wires follow — they end at its socket rows)
        if (drag?.t === "resize" && drag.id === n.id) return { ...n, x: drag.x, y: drag.y, w: drag.w, fixedH: true, box: { w: drag.w, h: drag.h } };
        return n;
      }),
    [st.nodes, drag],
  );
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const rects = useCallback(() => nodes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.box.h })), [nodes]);

  // the first look: every node in view (once the nodes and the canvas's size are known) — and again while the board
  // still grows (its last run's media, a character's face) until the user moves the view
  const topRoom = st.banner ? 72 : 32;
  const bounds = nodes.length ? `${Math.min(...nodes.map((n) => n.x))},${Math.min(...nodes.map((n) => n.y))},${Math.max(...nodes.map((n) => n.x + n.w))},${Math.max(...nodes.map((n) => n.y + n.box.h))}|${size.w}x${size.h}|${topRoom}` : "";
  // (the view is the screen's state: it is set from an effect, never while this renders)
  const wantFit = nodes.length > 0 && size.w > 0 && (!fitted || (!userView && bounds !== fitBounds));
  useLayoutEffect(() => {
    if (!wantFit) return;
    // the fit needs the board's measured size (the ResizeObserver's) — a layout effect is where it is known
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFitted(true);
    setFitBounds(bounds);
    setView(opener ? opener(rects(), size.w, size.h) : fitBoard(rects(), size.w, size.h, topRoom));
  }, [wantFit, bounds, rects, size, topRoom, setView, opener]);
  // "Go to step 3": centre it and flash it
  const [seenFocus, setSeenFocus] = useState(st.focusReq);
  useLayoutEffect(() => {
    if (st.focusReq === seenFocus) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSeenFocus(st.focusReq);
    const n = st.focusReq ? byId.get(st.focusReq.node) : null;
    if (n && size.w) {
      const k = Math.max(view.k, 0.7);
      setView({ k, x: Math.round(size.w / 2 - (n.x + n.w / 2) * k), y: Math.round(Math.min(80, size.h / 2 - (n.y + n.box.h / 2) * k)) });
      setFlash({ node: n.id, at: st.focusReq!.at });
    }
    // the view as it is when the request lands is all this reads
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.focusReq, seenFocus, byId, size.w, size.h, setView]);

  // ── coordinates ──
  const toBoard = useCallback(
    (cx: number, cy: number) => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return { x: 0, y: 0 };
      return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
    },
    [view],
  );
  const portXY = useCallback((n: NodeView, dir: "in" | "out", port: string) => {
    if (dir === "out") {
      const j = n.outs.findIndex((p) => p.name === port);
      return { x: n.x + n.w, y: n.y + socketY(Math.max(0, j)) };
    }
    const j = n.ins.findIndex((p) => p.name === port);
    // the Output node's drop row sits under its sockets
    return { x: n.x, y: n.y + (j >= 0 ? socketY(j) : n.role === "output" ? socketY(n.ins.length) : socketY(0)) };
  }, []);

  // ── wiring rules ──
  const deps = useMemo(() => stepDeps(st.def), [st.def]);
  /** does step `a` (transitively) read step `b` */
  const reads = useCallback(
    (a: string, b: string) => {
      const seen = new Set<string>();
      const stack = [a];
      while (stack.length) {
        const cur = stack.pop()!;
        for (const d of deps.get(cur) ?? []) {
          if (d === b) return true;
          if (!seen.has(d)) {
            seen.add(d);
            stack.push(d);
          }
        }
      }
      return false;
    },
    [deps],
  );
  const carryOf = useCallback((e: LinkEnd): Carry | null => byId.get(e.node)?.outs.find((p) => p.name === e.port)?.carry ?? null, [byId]);
  const fieldOf = useCallback((e: LinkEnd): FieldLike | null => byId.get(e.node)?.ins.find((p) => p.name === e.port)?.field ?? null, [byId]);
  /** may a wire from `out` land on `inp`: "whole" / "append", or null */
  const landing = useCallback(
    (out: LinkEnd, inp: LinkEnd): "whole" | "append" | null => {
      if (out.node === inp.node) return null;
      if (inp.node === OUT_ID) return "whole";
      const a = parseNodeId(out.node);
      const b = parseNodeId(inp.node);
      if (a.role === "step" && b.role === "step" && (a.key === b.key || reads(a.key, b.key))) return null;
      const c = carryOf(out);
      if (inp.port === MAP_PORT) return isListy(c) ? "whole" : null;
      if (inp.port === WHEN_PORT) return c?.t === "boolean" ? "whole" : null;
      const f = fieldOf(inp);
      if (!f) return byId.get(inp.node)?.ins.some((p) => p.name === inp.port) ? "whole" : null;
      if (!c) return f.kind === "json" ? "whole" : null;
      return wireTakes(f, c);
    },
    [carryOf, fieldOf, reads, byId],
  );
  const linkFrom = drag?.t === "link" ? drag.from : null;
  const mark = useCallback(
    (nodeId: string, dir: "in" | "out", port: string): LinkMark => {
      if (!linkFrom) return null;
      if (linkFrom.dir === dir) return "no";
      const target: LinkEnd = { node: nodeId, port, dir };
      return (linkFrom.dir === "out" ? landing(linkFrom, target) : landing(target, linkFrom)) ? "ok" : "no";
    },
    [landing, linkFrom],
  );

  // ── pointer: nodes, grips, dots, the board ──
  const onNodeDown = useCallback(
    (e: RPointerEvent, id: string) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      setSearch(null);
      // the phone: a drag over a node pans; a tap selects it (the screen zooms to it — onNodeTap)
      if (phone) {
        setDrag({ t: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false, tap: id });
        return;
      }
      st.actions.select(id);
      st.actions.selectWire(null);
      if (readOnly) return;
      const n = byId.get(id);
      if (!n) return;
      setDrag({ t: "move", id, sx: e.clientX, sy: e.clientY, x0: n.x, y0: n.y, dx: 0, dy: 0, moved: false });
    },
    [st.actions, readOnly, byId, setDrag, phone, view.x, view.y],
  );
  const onGripDown = useCallback(
    (e: RPointerEvent, id: string, corner: Corner) => {
      if (e.button !== 0 || readOnly) return;
      e.stopPropagation();
      e.preventDefault();
      const n = byId.get(id);
      if (!n) return;
      st.actions.select(id);
      const minH = minNodeH(rowsOf(n.ins.length, n.outs.length));
      // the node as drawn (its content may be taller than the laid-out box): the opposite corner is the drawn one
      const el = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-we-node]");
      const h0 = Math.max(minH, Math.round(el?.offsetHeight ?? n.box.h));
      setDrag({ t: "resize", id, corner, sx: e.clientX, sy: e.clientY, x0: n.x, y0: n.y, w0: n.w, h0, x: n.x, y: n.y, w: n.w, h: h0, minH });
    },
    [readOnly, byId, setDrag, st.actions],
  );
  const onDotDown = useCallback(
    (e: RPointerEvent, nodeId: string, dir: "in" | "out", port: string) => {
      if (e.button !== 0 || readOnly) return;
      e.stopPropagation();
      e.preventDefault();
      setSearch(null);
      const p = toBoard(e.clientX, e.clientY);
      if (dir === "in") {
        // a wired in-dot: pick its last wire up again (drop it on another port, or nowhere to remove it)
        const w = [...st.graph.wires].reverse().find((x) => x.to.node === nodeId && x.to.port === port);
        if (w) {
          st.actions.removeWire(w.id);
          setDrag({ t: "link", from: { node: w.from.node, port: w.from.port, dir: "out" }, x: p.x, y: p.y, hover: null, overNode: null });
          return;
        }
      }
      setDrag({ t: "link", from: { node: nodeId, port, dir }, x: p.x, y: p.y, hover: null, overNode: null });
    },
    [readOnly, toBoard, st.graph.wires, st.actions, setDrag],
  );
  const onBoardDown = (e: RPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    setSearch(null);
    setDrag({ t: "pan", sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false });
  };

  // the latest values for the window handlers
  const live = useRef({ view, toBoard, landing, byId, st, setDrag, size, refusalOf: (() => null) as (a: LinkEnd, b: LinkEnd) => Refused | null, setStuck, phone, onNodeTap });

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      const L = live.current;
      if (!d) return;
      if (d.t === "pan") {
        // a pan from 3 px (the phone: 4 — its CHANGES "Taps")
        const moved = d.moved || Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > (L.phone ? 4 : 3);
        if (moved && !d.moved) setUserView(true);
        L.setDrag({ ...d, moved });
        setView((v) => ({ ...v, x: d.vx + (e.clientX - d.sx), y: d.vy + (e.clientY - d.sy) }));
      } else if (d.t === "move") {
        const dx = (e.clientX - d.sx) / L.view.k;
        const dy = (e.clientY - d.sy) / L.view.k;
        L.setDrag({ ...d, dx, dy, moved: d.moved || Math.abs(dx) + Math.abs(dy) > 2 });
      } else if (d.t === "resize") {
        // any corner, both ways: the opposite corner stays put; the minimums hold (nodeView.resizeFrom)
        const r = resizeFrom(d.corner, { x: d.x0, y: d.y0, w: d.w0, h: d.h0 }, (e.clientX - d.sx) / L.view.k, (e.clientY - d.sy) / L.view.k, { w: RESIZE_MIN_W, h: d.minH });
        // the board starts at 0: growing past its top / left edge stops there (the opposite corner still stays put)
        if (r.x < 0) {
          r.w += r.x;
          r.x = 0;
        }
        if (r.y < 0) {
          r.h += r.y;
          r.y = 0;
        }
        L.setDrag({ ...d, ...r });
      } else if (d.t === "link") {
        const p = L.toBoard(e.clientX, e.clientY);
        // the phone: an unselected node is under its tap cover (.hw-ptap) — look through it to the socket below
        const el = L.phone ? (document.elementsFromPoint(e.clientX, e.clientY).find((x) => !x.classList.contains("hw-ptap")) ?? null) : document.elementFromPoint(e.clientX, e.clientY);
        const portEl = el?.closest<HTMLElement>("[data-we-port]");
        const nodeEl = el?.closest<HTMLElement>("[data-we-node]");
        const hover = portEl ? { node: portEl.dataset.node ?? "", port: portEl.dataset.port ?? "", dir: (portEl.dataset.wePort as "in" | "out") ?? "in" } : null;
        L.setDrag({ ...d, x: p.x, y: p.y, hover, overNode: nodeEl?.dataset.weNode ?? null });
      }
    };
    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      const L = live.current;
      L.setDrag(null);
      if (!d) return;
      if (d.t === "pan") {
        if (!d.moved && d.tap) L.onNodeTap?.(d.tap);
        else if (!d.moved) {
          L.st.actions.select(null);
          L.st.actions.selectWire(null);
        }
      } else if (d.t === "move") {
        if (d.moved) {
          const n = L.byId.get(d.id);
          L.st.actions.move(d.id, { x: Math.max(0, d.x0 + d.dx), y: Math.max(0, d.y0 + d.dy), ...(n?.w ? { w: n.w } : {}) });
        }
      } else if (d.t === "resize") {
        // the board keeps x / y / w / h (one undo step)
        if (d.w !== d.w0 || d.h !== d.h0 || d.x !== d.x0 || d.y !== d.y0) L.st.actions.move(d.id, { x: d.x, y: d.y, w: d.w, h: d.h });
      } else if (d.t === "link") {
        land(d, e.clientX, e.clientY);
      }
    };
    const land = (d: Extract<Drag, { t: "link" }>, cx: number, cy: number) => {
      const L = live.current;
      const tryEnd = (end: LinkEnd): boolean => {
        if (end.dir === d.from.dir) return false;
        const out = d.from.dir === "out" ? d.from : end;
        const inp = d.from.dir === "out" ? end : d.from;
        const how = L.landing(out, inp);
        if (!how) return false;
        L.st.actions.connect({ node: out.node, port: out.port }, { node: inp.node, port: inp.port }, how);
        return true;
      };
      if (d.hover && tryEnd(d.hover)) return;
      const no = d.hover ? L.refusalOf(d.from, d.hover) : null;
      if (no) {
        const src = d.from.dir === "out" ? d.from : d.hover!;
        L.setStuck({ ...no, fromNode: src.node, fromPort: src.port });
        return;
      }
      if (d.overNode && d.overNode !== d.from.node) {
        // dropped on a node's body: its first port that takes the wire
        const n = L.byId.get(d.overNode);
        if (n) {
          const ends: LinkEnd[] = d.from.dir === "out" ? (n.role === "output" ? [{ node: n.id, port: "", dir: "in" }] : n.ins.map((p) => ({ node: n.id, port: p.name, dir: "in" as const }))) : n.outs.map((p) => ({ node: n.id, port: p.name, dir: "out" as const }));
          for (const end of ends) if (tryEnd(end)) return;
        }
        return;
      }
      // dropped in empty space: the type-aware search (3c)
      const r = ref.current?.getBoundingClientRect();
      if (!r || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return;
      const at = { x: Math.min(Math.max(8, cx - r.left + 12), Math.max(8, r.width - 392)), y: Math.min(Math.max(8, cy - r.top - 30), Math.max(8, r.height - 420)) };
      const from = d.from;
      const carry = from.dir === "out" ? (L.byId.get(from.node)?.outs.find((p) => p.name === from.port)?.carry ?? null) : null;
      const field = from.dir === "in" ? (L.byId.get(from.node)?.ins.find((p) => p.name === from.port)?.field ?? null) : null;
      setSearch({ at, board: L.toBoard(cx, cy), link: { ...from, carry, field } });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragging, setUserView, setView]);

  // the wheel: scroll pans, ⌘ / ctrl + scroll (and a pinch) zooms about the pointer
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.closest(".we-search,.we-pal")) return;
      // a big box (a prompt, the code) that can scroll keeps the plain wheel
      const box = (e.target as HTMLElement | null)?.closest<HTMLElement>(".hw-scroll");
      if (box && !(e.ctrlKey || e.metaKey) && box.scrollHeight > box.clientHeight) return;
      e.preventDefault();
      setUserView(true);
      const r = el.getBoundingClientRect();
      // ⌘ / ctrl + wheel and a pinch zoom about the pointer, inside 50–140 % (§8.4, open point 16)
      if (e.ctrlKey || e.metaKey) setView((v) => zoomAt(v, e.clientX - r.left, e.clientY - r.top, Math.min(ZOOM.max / v.k, Math.max(ZOOM.min / v.k, Math.exp(-e.deltaY * 0.01)))));
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setView, setUserView]);

  // "/" (or space with nothing selected) opens the search, unfiltered
  const openSearchAt = useCallback(
    (cx?: number, cy?: number) => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const x = cx ?? r.left + r.width / 2 - 190;
      const y = cy ?? r.top + r.height / 3;
      setSearch({ at: { x: Math.max(8, x - r.left), y: Math.max(8, y - r.top) }, board: toBoard(x + 190, y), link: null });
    },
    [toBoard],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input,textarea,select,[contenteditable=true]") || t.isContentEditable)) return;
      if (readOnly) return;
      const onBoard = !t || t === document.body || t.classList.contains("we-canvas");
      if (e.key === "/" || (e.key === " " && onBoard && !st.selected)) {
        e.preventDefault();
        openSearchAt();
      } else if (e.key === "Escape") {
        if (search) setSearch(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readOnly, st.selected, openSearchAt, search]);

  // ── the wires as drawn (§8.7): the output's type colour; the selected node's 3 px, the rest at .35 ──
  const badPorts = useMemo(() => {
    const set = new Set<string>();
    for (const n of nodes) {
      for (const p of n.ins) if (p.state === "gone") set.add(`${n.id}|${p.name}`);
      for (const [port, note] of Object.entries(n.notes)) if (!/^(required|takes )/.test(note)) set.add(`${n.id}|${port}`);
    }
    return set;
  }, [nodes]);
  const outColor = useCallback((n: NodeView, port: string) => TYPE_COLOR[outSockType(n.outs.find((o) => o.name === port) ?? { type: "" })], []);
  const drawn: DrawnWire[] = useMemo(() => {
    const out: DrawnWire[] = [];
    for (const w of st.graph.wires) {
      const a = byId.get(w.from.node);
      const b = byId.get(w.to.node);
      if (!a || !b) continue;
      // a wire into a port the node does not draw (its bookkeeping — a budget stand-in) is not drawn either
      if (b.role === "step" && !b.ins.some((p) => p.name === w.to.port)) continue;
      const p1 = portXY(a, "out", w.from.port);
      const p2 = portXY(b, "in", w.to.port);
      let look: WireLook = "base";
      if (badPorts.has(`${b.id}|${w.to.port}`)) look = "bad";
      else if (st.selectedWire === w.id) look = "picked";
      else if (st.selected) look = st.selected === a.id || st.selected === b.id ? "lit" : "dim";
      out.push({ id: w.id, d: wirePath(p1.x, p1.y, p2.x, p2.y), look, color: outColor(a, w.from.port) });
    }
    return out;
  }, [st.graph.wires, byId, portXY, badPorts, st.selectedWire, st.selected, outColor]);

  // ── the refused wire (§8.7): a wire held over a socket that does not take it — on the board, before any run. The
  // validator's own type rule decides (wireTakes ⊆ fieldTakes); a loop / the same node is just not a target ──
  const refusalOf = useCallback(
    (from: LinkEnd, hover: LinkEnd | null): Refused | null => {
      if (!hover || hover.dir === from.dir || hover.node === from.node) return null;
      const out = from.dir === "out" ? from : hover;
      const inp = from.dir === "out" ? hover : from;
      if (inp.node === OUT_ID || inp.port.startsWith("$")) return null;
      const c = carryOf(out);
      const f = fieldOf(inp);
      if (!c || !f || c.t === "any" || f.kind === "json" || wireTakes(f, c)) return null;
      const target = byId.get(inp.node);
      if (!target) return null;
      const at = portXY(target, "in", inp.port);
      return { node: inp.node, port: inp.port, x: at.x, y: at.y, text: refusedWords(c, f, { title: target.title, kind: target.step?.kind ?? null }) };
    },
    [carryOf, fieldOf, byId, portXY],
  );
  const refusedNow = drag?.t === "link" ? refusalOf(drag.from, drag.hover) : null;
  const refused = refusedNow ?? stuck;
  const ghost = ((): { d: string; x: number; y: number; color: string; refused: boolean } | null => {
    if (drag?.t !== "link") {
      if (!stuck) return null;
      const n = byId.get(stuck.fromNode);
      if (!n) return null;
      const p = portXY(n, "out", stuck.fromPort);
      return { d: wirePath(p.x, p.y, stuck.x - 7, stuck.y), x: stuck.x - 7, y: stuck.y, color: "", refused: true };
    }
    const n = byId.get(drag.from.node);
    if (!n) return null;
    const p = portXY(n, drag.from.dir, drag.from.port);
    const color = drag.from.dir === "out" ? outColor(n, drag.from.port) : "var(--m-ink)";
    if (refusedNow) {
      // the same curve, 7 px short of the dot it may not take
      if (drag.from.dir === "out") return { d: wirePath(p.x, p.y, refusedNow.x - 7, refusedNow.y), x: refusedNow.x - 7, y: refusedNow.y, color, refused: true };
      const src = byId.get(drag.hover!.node);
      const q = src ? portXY(src, "out", drag.hover!.port) : { x: drag.x, y: drag.y };
      return { d: wirePath(q.x, q.y, p.x - 7, p.y), x: p.x - 7, y: p.y, color, refused: true };
    }
    return drag.from.dir === "out" ? { d: wirePath(p.x, p.y, drag.x, drag.y), x: drag.x, y: drag.y, color, refused: false } : { d: wirePath(drag.x, drag.y, p.x, p.y), x: drag.x, y: drag.y, color, refused: false };
  })();
  // the latest values for the window handlers (every render: a ref, nothing is set)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    live.current = { view, toBoard, landing, byId, st, setDrag, size, refusalOf, setStuck, phone, onNodeTap };
  });

  // ── the search's rows ──
  const searchView = useMemo(() => {
    if (!search) return null;
    const link = search.link;
    const rows = searchRows({
      give: link?.dir === "out" ? link.carry : null,
      need: link?.dir === "in" ? link.field : null,
      models: st.catalog.all ?? st.catalog.curated,
      builtins: st.lib?.builtins ?? [],
      mine: (st.lib?.workflows ?? []).filter((c) => c.id !== st.meta.id),
      defaultLlmName: st.llm?.getLlmModel(st.defaultLlm)?.name ?? "Gemini 3.8 Flash",
    });
    let head: { verb: "takes" | "gives"; type: string; where: string } | null = null;
    let foot = "↑ ↓ pick · ⏎ adds it · esc closes";
    if (link?.dir === "out" && link.carry) {
      const n = byId.get(link.node);
      const typeWord = n?.outs.find((p) => p.name === link.port)?.type || outputTypeWord(carryWords(link.carry));
      head = { verb: "takes", type: typeWord, where: fromWords(st.def, { node: link.node, port: link.port, tail: "" }) };
      foot = `↑ ↓ pick · ⏎ adds it wired to its ${typeWord} port · esc drops the wire`;
    } else if (link?.dir === "in" && link.field) {
      const n = byId.get(link.node);
      const typeWord = fieldTypeWord(link.field);
      head = { verb: "gives", type: typeWord, where: n?.role === "step" ? `step ${n.n} · ${link.port}` : link.port };
      foot = `↑ ↓ pick · ⏎ adds it wired to its ${carryWords(fieldCarry(link.field)).replace(/^an? /, "")} port · esc drops the wire`;
    }
    return { rows, head, foot };
  }, [search, st.catalog, st.lib, st.meta.id, st.llm, st.defaultLlm, st.def, byId]);
  const pickRow = useCallback(
    (r: SearchRow) => {
      const s = search;
      setSearch(null);
      if (!s) return;
      const at = { x: Math.round(s.board.x), y: Math.round(s.board.y - 20) };
      const spec = { kind: r.make.kind, model: r.make.model, workflow: r.make.workflow, type: r.make.type as InputType | undefined, item: r.make.item as InputType | undefined, at };
      void st.actions.addNodeWired(spec, s.link);
    },
    [search, st.actions],
  );

  const handlers: NodeHandlers = {
    onNodeDown,
    onGripDown,
    onDotDown,
    onMore: st.actions.toggleExpanded,
    mark,
  };
  const linking = drag?.t === "link";
  const outputDrop: LinkMark = linking && drag.from.dir === "out" ? "ok" : linking ? "no" : null;

  return (
    <div
      ref={ref}
      data-board="1"
      className={`we-canvas hw-board${drag?.t === "pan" && drag.moved ? " panning" : ""}${linking ? " linking we-linking" : ""}`}
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${BOARD_GRID * view.k}px ${BOARD_GRID * view.k}px` }}
      onPointerDownCapture={() => onTap?.()}
      onPointerDown={onBoardDown}
      onDoubleClick={(e) => {
        if (readOnly || (e.target as HTMLElement).closest("[data-we-node]")) return;
        openSearchAt(e.clientX, e.clientY);
      }}
      onDragOver={(e) => {
        if (readOnly || !onDropNode || !e.dataTransfer.types.includes(NODE_DRAG)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData(NODE_DRAG);
        if (readOnly || !onDropNode || !id) return;
        e.preventDefault();
        const p = toBoard(e.clientX, e.clientY);
        onDropNode(id, { x: Math.round(p.x - 110), y: Math.round(p.y - 15) });
      }}
      tabIndex={-1}
      aria-label="The workflow's board"
    >
      <div className="we-layer" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        <Wires
          wires={drawn}
          ghost={ghost}
          onPick={
            readOnly
              ? undefined
              : (id, e) => {
                  e.stopPropagation();
                  st.actions.selectWire(id);
                  st.actions.select(null);
                }
          }
        />
        {nodes.map((n) => (
          <BoardNode
            key={n.id}
            view={n}
            selected={st.selected === n.id}
            dragging={drag?.t === "move" && drag.id === n.id && drag.moved}
            flash={!!flash && flash.node === n.id}
            readOnly={readOnly}
            linking={linking}
            outputDrop={n.role === "output" ? outputDrop : null}
            run={nodeRun?.(n.id) ?? null}
            writing={writingOf?.(n.id) ?? null}
            fresh={freshOf?.(n.id) ?? NONE}
            refusedPort={refused && refused.node === n.id ? refused.port : null}
            phone={phone}
            h={handlers}
          />
        ))}
      </div>
      {refused && (
        <div className={`hw-chip${phone ? " phone" : ""}`} style={phone ? { top: view.y + refused.y * view.k + 14 } : { left: view.x + (refused.x + 12) * view.k, top: view.y + (refused.y + 10) * view.k }} role="status">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--m-red)" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d="M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z M9 9l6 6 M15 9l-6 6" />
          </svg>
          {refused.text}
        </div>
      )}
      {banner}
      {search && searchView && <TypeSearch key={`${search.at.x}:${search.at.y}`} at={search.at} head={searchView.head} rows={searchView.rows} foot={searchView.foot} onPick={pickRow} onClose={() => setSearch(null)} />}
    </div>
  );
}

/** the board's dot grid (§8.4: 20 px, the dots move with the content) */
const BOARD_GRID = 20;
/** fit-to-view on open (§8.4, open point 16): every node in view, inside the spec's 50 % and never past the default 82 % */
export function fitBoard(rects: Parameters<typeof fitView>[0], w: number, h: number, top: number): View {
  const v = fitView(rects, w, h, top);
  const k = Math.min(ZOOM.default, Math.max(ZOOM.min, v.k));
  if (k === v.k) return v;
  const x0 = rects.length ? Math.min(...rects.map((r) => r.x)) : 0;
  const y0 = rects.length ? Math.min(...rects.map((r) => r.y)) : 0;
  const x1 = rects.length ? Math.max(...rects.map((r) => r.x + r.w)) : 0;
  const bw = x1 - x0;
  // centred when it fits across, else from its left edge; from the top
  const x = bw * k < w - 80 ? Math.round((w - bw * k) / 2 - x0 * k) : Math.round(40 - x0 * k);
  return { k, x, y: Math.round(top - y0 * k) };
}
