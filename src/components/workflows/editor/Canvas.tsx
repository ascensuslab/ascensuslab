"use client";

// The board (slice U4, 2026-10-07 — the handoff's editor, direction A + turn 4 + v3 3b / 3c). The canvas is --ground with
// the 18 px dot grid, r18; it pans (drag the empty board, or scroll) and zooms (⌘ / ctrl + scroll, a pinch) INSIDE the
// panel — the page never scrolls. Nodes: drag to move; the 10 px grip at the bottom-right resizes width and media height
// together (min 150 for inputs, 200 for the rest); both are saved in `definition.board.nodes[key]` on release (one undo
// step each). Wires: drag from a dot to a dot — a wire only takes the same type (graph.ts wireTakes: the ports that take
// it are ringed, the rest dim); dropped on a node's body it lands on that node's first port that takes it; a wired
// in-dot picks its wire up again; dropped in empty space it opens the type-aware "Add a node" search (3c). A click on a
// wire selects it (Backspace removes it). Bottom-left: "+ Add a node" · Fit · Tidy; bottom-right the hint "drag from a
// dot to wire it · a wire only takes the same type". The validation banner sits on top, inside the canvas.
// While a run of this workflow lives (4d): the wires of a running node pulse, the wires from nodes not done are dashed.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { isTerminalRun, type InputType } from "@/lib/workflows/types";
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
  wireMotion,
  wireTakes,
  type Carry,
  type FieldLike,
} from "./graph";
import { BOARD, fitView, resized, wirePath, zoomAt, type View } from "./layout";
import BoardNode, { type NodeHandlers } from "./Node";
import Wires, { type DrawnWire, type WireLook } from "./Wire";
import { Palette, TypeSearch, oneLine, searchRows, type PaletteChoice, type SearchRow } from "./AddNodePalette";
import type { EditorState, NodeView } from "./useEditorState";
import type { LinkMark } from "./Port";

type LinkEnd = { node: string; port: string; dir: "in" | "out" };
type Drag =
  | { t: "pan"; sx: number; sy: number; vx: number; vy: number; moved: boolean }
  | { t: "move"; id: string; sx: number; sy: number; x0: number; y0: number; dx: number; dy: number; moved: boolean }
  | { t: "resize"; id: string; sx: number; sy: number; w0: number; h0: number; w: number; h: number }
  | { t: "link"; from: LinkEnd; x: number; y: number; hover: LinkEnd | null; overNode: string | null };
type Search = { at: { x: number; y: number }; board: { x: number; y: number }; link: (LinkEnd & { carry: Carry | null; field: FieldLike | null }) | null };

const isListy = (c: Carry | null) => !!c && (c.t === "mediaList" || c.t === "list" || c.t === "any");

export default function Canvas({
  st,
  banner,
  paletteOpen,
  setPaletteOpen,
  onRetry,
  onDuplicateRef,
}: {
  st: EditorState;
  banner: ReactNode;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  onRetry: () => void;
  onDuplicateRef: (ref: string) => void;
}) {
  const readOnly = st.meta.readOnly;
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [fitted, setFitted] = useState(false);
  /** the user moved the view: no more automatic fits (the media of the last run arrive after the first look) */
  const [userView, setUserView] = useState(false);
  const [fitBounds, setFitBounds] = useState("");
  const [drag, setDragState] = useState<Drag | null>(null);
  const [search, setSearch] = useState<Search | null>(null);
  const [flash, setFlash] = useState<{ node: string; at: number } | null>(null);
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
        if (drag?.t === "resize" && drag.id === n.id) return { ...n, w: drag.w, mediaH: n.media ? drag.h : n.mediaH, box: { ...n.box, w: drag.w, h: n.box.h + (n.media ? drag.h - n.mediaH : 0) } };
        return n;
      }),
    [st.nodes, drag],
  );
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const rects = useCallback(() => nodes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.box.h })), [nodes]);

  // the first look: every node in view (once the nodes and the canvas's size are known) — and again while the board
  // still grows (its last run's media, a character's face) until the user moves the view
  const topRoom = st.banner ? 72 : 40;
  const bounds = nodes.length ? `${Math.min(...nodes.map((n) => n.x))},${Math.min(...nodes.map((n) => n.y))},${Math.max(...nodes.map((n) => n.x + n.w))},${Math.max(...nodes.map((n) => n.y + n.box.h))}|${size.w}x${size.h}|${topRoom}` : "";
  if (nodes.length && size.w > 0 && (!fitted || (!userView && bounds !== fitBounds))) {
    setFitted(true);
    setFitBounds(bounds);
    setView(fitView(rects(), size.w, size.h, topRoom));
  }
  // "Go to step 3": centre it and flash it
  const [seenFocus, setSeenFocus] = useState(st.focusReq);
  if (st.focusReq !== seenFocus) {
    setSeenFocus(st.focusReq);
    const n = st.focusReq ? byId.get(st.focusReq.node) : null;
    if (n && size.w) {
      const k = Math.max(view.k, 0.7);
      setView({ k, x: Math.round(size.w / 2 - (n.x + n.w / 2) * k), y: Math.round(Math.min(80, size.h / 2 - (n.y + n.box.h / 2) * k)) });
      setFlash({ node: n.id, at: st.focusReq!.at });
    }
  }

  const fit = useCallback(() => setView(fitView(rects(), size.w, size.h, topRoom)), [rects, size, topRoom]);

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
      return { x: n.x + n.w, y: n.y + (j >= 0 ? n.box.outY(j) : 19) };
    }
    const j = n.ins.findIndex((p) => p.name === port);
    return { x: n.x, y: n.y + (j >= 0 ? n.box.inY(j) : n.role === "output" ? n.box.moreY + 10 : 19) };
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
      st.actions.select(id);
      st.actions.selectWire(null);
      setSearch(null);
      if (readOnly) return;
      const n = byId.get(id);
      if (!n) return;
      setDrag({ t: "move", id, sx: e.clientX, sy: e.clientY, x0: n.x, y0: n.y, dx: 0, dy: 0, moved: false });
    },
    [st.actions, readOnly, byId, setDrag],
  );
  const onGripDown = useCallback(
    (e: RPointerEvent, id: string) => {
      if (e.button !== 0 || readOnly) return;
      e.stopPropagation();
      e.preventDefault();
      const n = byId.get(id);
      if (!n) return;
      setDrag({ t: "resize", id, sx: e.clientX, sy: e.clientY, w0: n.w, h0: n.mediaH, w: n.w, h: n.mediaH });
    },
    [readOnly, byId, setDrag],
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
  const live = useRef({ view, toBoard, landing, byId, st, setDrag, size });
  useLayoutEffect(() => {
    live.current = { view, toBoard, landing, byId, st, setDrag, size };
  });

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      const L = live.current;
      if (!d) return;
      if (d.t === "pan") {
        const moved = d.moved || Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3;
        if (moved && !d.moved) setUserView(true);
        L.setDrag({ ...d, moved });
        setView((v) => ({ ...v, x: d.vx + (e.clientX - d.sx), y: d.vy + (e.clientY - d.sy) }));
      } else if (d.t === "move") {
        const dx = (e.clientX - d.sx) / L.view.k;
        const dy = (e.clientY - d.sy) / L.view.k;
        L.setDrag({ ...d, dx, dy, moved: d.moved || Math.abs(dx) + Math.abs(dy) > 2 });
      } else if (d.t === "resize") {
        const n = L.byId.get(d.id);
        const r = resized(n?.role ?? "step", { w: d.w0, h: d.h0 }, (e.clientX - d.sx) / L.view.k, (e.clientY - d.sy) / L.view.k, !!n?.media);
        L.setDrag({ ...d, w: r.w, h: r.h ?? d.h0 });
      } else if (d.t === "link") {
        const p = L.toBoard(e.clientX, e.clientY);
        const el = document.elementFromPoint(e.clientX, e.clientY);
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
        if (!d.moved) {
          L.st.actions.select(null);
          L.st.actions.selectWire(null);
        }
      } else if (d.t === "move") {
        if (d.moved) {
          const n = L.byId.get(d.id);
          L.st.actions.move(d.id, { x: Math.max(0, d.x0 + d.dx), y: Math.max(0, d.y0 + d.dy), ...(n?.w ? { w: n.w } : {}) });
        }
      } else if (d.t === "resize") {
        const n = L.byId.get(d.id);
        if (n && (d.w !== d.w0 || d.h !== d.h0)) L.st.actions.move(d.id, { x: n.x, y: n.y, w: d.w, ...(n.media ? { h: d.h } : {}) });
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
  }, [dragging]);

  // the wheel: scroll pans, ⌘ / ctrl + scroll (and a pinch) zooms about the pointer
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement | null)?.closest(".we-search,.we-pal")) return;
      e.preventDefault();
      setUserView(true);
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) setView((v) => zoomAt(v, e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.01)));
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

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
        else if (paletteOpen) setPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readOnly, st.selected, openSearchAt, search, paletteOpen, setPaletteOpen]);

  // ── the wires as drawn ──
  const liveRun = !!st.boardRun && !isTerminalRun(st.boardRun.status);
  const badPorts = useMemo(() => {
    const s = new Set<string>();
    for (const n of nodes) {
      for (const p of n.ins) if (p.state === "gone") s.add(`${n.id}|${p.name}`);
      for (const port of Object.keys(n.notes)) s.add(`${n.id}|${port}`);
    }
    return s;
  }, [nodes]);
  const drawn: DrawnWire[] = useMemo(() => {
    const out: DrawnWire[] = [];
    for (const w of st.graph.wires) {
      const a = byId.get(w.from.node);
      const b = byId.get(w.to.node);
      if (!a || !b) continue;
      const p1 = portXY(a, "out", w.from.port);
      const p2 = portXY(b, "in", w.to.port);
      let look: WireLook = "dim";
      let pulse = false;
      if (badPorts.has(`${b.id}|${w.to.port}`)) look = "bad";
      else if (st.selectedWire === w.id) look = "picked";
      else if (liveRun && a.motion) {
        const wm = wireMotion(a.motion.motion);
        look = wm === "wait" ? "wait" : "on";
        pulse = wm === "pulse";
      } else if (st.selected && (st.selected === a.id || st.selected === b.id)) look = "lit";
      out.push({ id: w.id, d: wirePath(p1.x, p1.y, p2.x, p2.y), look, pulse });
    }
    return out;
  }, [st.graph.wires, byId, portXY, badPorts, st.selectedWire, liveRun, st.selected]);
  const ghost = useMemo(() => {
    if (drag?.t !== "link") return null;
    const n = byId.get(drag.from.node);
    if (!n) return null;
    const p = portXY(n, drag.from.dir, drag.from.port);
    return drag.from.dir === "out" ? { d: wirePath(p.x, p.y, drag.x, drag.y), x: drag.x, y: drag.y } : { d: wirePath(drag.x, drag.y, p.x, p.y), x: drag.x, y: drag.y };
  }, [drag, byId, portXY]);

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

  // ── the palette ──
  // the Script tile's one line comes from the node listing (the kind's own words)
  const paletteLines = useMemo(() => {
    const out: Record<string, string> = {};
    const script = oneLine(st.lib?.nodes?.find((n) => n.kind === "script")?.description);
    if (script) out.script = script;
    return out;
  }, [st.lib]);
  const centre = useCallback(() => {
    const p = { x: (size.w / 2 - view.x) / view.k - 110, y: (size.h / 3 - view.y) / view.k };
    // a little apart from the last node added there
    return { x: Math.round(p.x + (st.def.steps.length % 4) * 18), y: Math.round(p.y + (st.def.steps.length % 4) * 18) };
  }, [size, view, st.def.steps.length]);
  const onPalette = useCallback(
    (c: PaletteChoice) => {
      setPaletteOpen(false);
      if (c.kind === "duplicate") return onDuplicateRef(c.workflow);
      if (c.kind === "output") {
        const has = st.nodes.some((n) => n.id === OUT_ID);
        if (has) return st.actions.goto(OUT_ID);
      }
      const at = centre();
      if (c.kind === "input") st.actions.addNode({ kind: "input", type: c.type, item: c.item, at });
      else if (c.kind === "workflow") st.actions.addNode({ kind: "workflow", workflow: c.workflow, at });
      else st.actions.addNode({ kind: c.kind, at });
    },
    [setPaletteOpen, onDuplicateRef, st.nodes, st.actions, centre],
  );

  const handlers: NodeHandlers = {
    onNodeDown,
    onGripDown,
    onDotDown,
    onPick: (id) => {
      st.actions.select(id);
      st.actions.goto(id);
    },
    onMore: st.actions.toggleExpanded,
    onFold: st.actions.toggleFold,
    onRetry,
    onDuration: st.actions.setDuration,
    mark,
  };
  const linking = drag?.t === "link";
  const outputDrop: LinkMark = linking && drag.from.dir === "out" ? "ok" : linking ? "no" : null;

  return (
    <div
      ref={ref}
      className={`we-canvas${drag?.t === "pan" && drag.moved ? " panning" : ""}${linking ? " linking we-linking" : ""}`}
      style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${BOARD.grid * view.k}px ${BOARD.grid * view.k}px` }}
      onPointerDown={onBoardDown}
      onDoubleClick={(e) => {
        if (readOnly || (e.target as HTMLElement).closest("[data-we-node]")) return;
        openSearchAt(e.clientX, e.clientY);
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
            h={handlers}
          />
        ))}
      </div>
      {banner}
      {!readOnly && paletteOpen && (
        <Palette
          builtins={st.lib?.builtins ?? []}
          mine={(st.lib?.workflows ?? []).filter((c) => c.id !== st.meta.id)}
          modelCount={st.catalog.all?.length ?? null}
          onPick={onPalette}
          onClose={() => setPaletteOpen(false)}
          canDuplicate
          lines={paletteLines}
        />
      )}
      {search && searchView && <TypeSearch key={`${search.at.x}:${search.at.y}`} at={search.at} head={searchView.head} rows={searchView.rows} foot={searchView.foot} onPick={pickRow} onClose={() => setSearch(null)} />}
      <div className="we-tools" onPointerDown={(e) => e.stopPropagation()}>
        {!readOnly && (
          <button type="button" className="we-tool" onClick={() => setPaletteOpen(!paletteOpen)}>
            + Add a node
          </button>
        )}
        <button
          type="button"
          className="we-tool"
          onClick={() => {
            fit();
            setUserView(false);
          }}
          disabled={!nodes.length}
        >
          Fit
        </button>
        {!readOnly && (
          <button
            type="button"
            className="we-tool"
            disabled={!nodes.length}
            onClick={() => {
              st.actions.tidy((id) => {
                const n = byId.get(id);
                return n ? { w: n.w, h: n.box.h } : { w: 230, h: 120 };
              });
              setFitted(false);
              setUserView(false);
            }}
          >
            Tidy
          </button>
        )}
        {!readOnly && <span className="we-keys">/ or space</span>}
      </div>
      <span className="we-hint">
        {readOnly
          ? "drag the board to look around · ⌘ + scroll zooms · read only"
          : linking
            ? "drop it on a ringed dot · on a node · or in empty space to add one"
            : "drag from a dot to wire it · a wire only takes the same type"}
      </span>
      {view.k !== 1 && <span className="we-zoom">{Math.round(view.k * 100)}%</span>}
    </div>
  );
}

