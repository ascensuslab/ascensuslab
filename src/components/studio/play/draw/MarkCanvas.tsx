"use client";

// The drawing surface (the Draw tool, DT1 — first the Edit page's, which DT1 removed): the picture as big as the stage
// allows, the marks over it as SVG in the picture's own pixels (so they land in the same place on the full-size copy —
// render.ts), and the tools above it: Move, Box, Circle, Arrow, Pen, Text, Picture (any picture put on top); any colour
// (red to start), three line widths, Undo, Redo, Clear. The owner, 13:21Z: "the draw should be like a pen … natural …
// the circle should be selectable, should be movable as well":
//   · the pen is a smooth curve (lib/studio/marks.ts brushPath), the hand's jitter smoothed a little as it draws, every
//     point the browser saw (coalesced events); a pen's pressure sets the width, a mouse or a finger draws an even line;
//   · every mark stays an object: a box, circle or arrow just drawn (or words just typed) is picked; Move picks any mark
//     (the topmost under the pointer; inside a box, the smallest). A picked mark drags to move, its handles resize it
//     (a box's or circle's corners, an arrow's ends, a picture's or a stroke's corner), the colour and the width change
//     it, × on it / Delete / Backspace remove it, Escape lets it go.
// Pictures dropped on the stage (files, or a picture dragged from the page) go on top where they are dropped. Pointer
// events, so a finger draws like a mouse; the surface takes no scrolling touches (touch-action: none).

import { useEffect, useRef, useState, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  DEFAULT_COLOR, MARK_FONT, SIZES, SIZE_NAMES, TOOLS, arrowHead, boxOf, brushPieces, fontOf, handlesOf, isEmptyMark, markAt, markBox, movedMark, placedImage, resizedMark, smoothPoint,
  strokeOf, type Handle, type Mark, type MarkSize, type Measure, type Tool,
} from "@/lib/studio/marks";
import { canTakeDrag } from "@/lib/mediaDrop";
import { useFit, useNaturalSize } from "./useFit";

const svg = (children: ReactNode) => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
const TOOL_ICON: Record<Tool, ReactNode> = {
  move: svg(<path d="M5 3l14 7-6 2-2 6z" />),
  rect: svg(<rect x="4" y="5" width="16" height="14" rx="1" />),
  ellipse: svg(<ellipse cx="12" cy="12" rx="8.5" ry="7" />),
  arrow: svg(<path d="M5 19L19 5M10 5h9v9" />),
  brush: svg(<path d="M4 20c3-1 4.5-3 6-6l7.5-7.5a2.1 2.1 0 013 3L13 17c-3 1.5-5 2.5-9 3zM15 8l1.5 1.5" />),
  text: svg(<path d="M5 6V4h14v2M12 4v16M9 20h6" />),
};
const ICON = {
  undo: svg(<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" />),
  redo: svg(<path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3" />),
  clear: svg(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />),
  picture: svg(<><rect x="3" y="5" width="13" height="13" rx="1.5" /><path d="M3 15l4-4 5 5M19 3v6M16 6h6" /></>),
};

/** a text's width at a font size, as the browser lays it out (one canvas for the page) */
let measurer: CanvasRenderingContext2D | null | undefined;
const measure: Measure = (text, px) => {
  if (measurer === undefined) measurer = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!measurer) return text.length * px * 0.56;
  measurer.font = MARK_FONT.replace("{px}", String(px));
  return measurer.measureText(text).width;
};

/** the marks as SVG, in picture pixels */
export function MarksSvg({ marks, w, h }: { marks: readonly Mark[]; w: number; h: number }) {
  return (
    <>
      {marks.map((m, i) => {
        if (m.t === "image") return <image key={i} href={m.url} x={m.x} y={m.y} width={m.w} height={m.h} preserveAspectRatio="none" />;
        const lw = strokeOf(m.s, w, h);
        const k = { stroke: m.c, strokeWidth: lw, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
        if (m.t === "brush") {
          const pieces = brushPieces(m.p, m.q, lw);
          return pieces.length === 1 ? (
            <path key={i} d={pieces[0].d} {...k} />
          ) : (
            <g key={i}>
              {pieces.map((x, j) => (
                <path key={j} d={x.d} {...k} strokeWidth={x.w} />
              ))}
            </g>
          );
        }
        if (m.t === "rect") {
          const b = boxOf(m);
          return <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} {...k} strokeLinejoin="miter" />;
        }
        if (m.t === "ellipse") {
          const b = boxOf(m);
          return <ellipse key={i} cx={b.x + b.w / 2} cy={b.y + b.h / 2} rx={b.w / 2} ry={b.h / 2} {...k} />;
        }
        if (m.t === "arrow") {
          const [lx, ly, tx, ty, rx, ry] = arrowHead(m, lw);
          return <path key={i} d={`M${m.x1} ${m.y1}L${m.x2} ${m.y2}M${lx} ${ly}L${tx} ${ty}L${rx} ${ry}`} {...k} />;
        }
        const px = fontOf(m.s, w, h);
        return (
          <text key={i} x={m.x} y={m.y} fill={m.c} dominantBaseline="middle" style={{ font: MARK_FONT.replace("{px}", String(px)) }}>
            {m.text}
          </text>
        );
      })}
    </>
  );
}

/** a picture to put on the canvas: its address and size */
export type Placed = { url: string; w: number; h: number };
type Drag = { i: number; how: "move" | Handle; from: [number, number]; orig: Mark; now: Mark };

export default function MarkCanvas({ url, marks, onMarks, onPickPicture, onDropPictures, adding, actions }: {
  url: string;
  marks: Mark[];
  onMarks: (m: Mark[]) => void;
  /** open the picture picker; `put` places the picked picture on the canvas */
  onPickPicture: (put: (pic: Placed) => void) => void;
  /** pictures dropped on the stage (files, or a picture of the page); `put` places each at the drop point (null while the
   *  picture's size is not read yet) */
  onDropPictures: (drop: DataTransfer, put: ((pic: Placed) => void) | null) => void;
  /** pictures being read or uploaded for the canvas */
  adding: boolean;
  /** the host's own buttons after Undo · Redo · Clear (Draw: Remove the picture) */
  actions?: ReactNode;
}) {
  const [tool, setTool] = useState<Tool>("rect");
  const [color, setColor] = useState<string>(DEFAULT_COLOR);
  const [size, setSize] = useState<MarkSize>("m");
  // the marks as they were before each change, and the changes undone (whole lists: a move is undone like a stroke)
  const [past, setPast] = useState<Mark[][]>([]);
  const [future, setFuture] = useState<Mark[][]>([]);
  const [live, setLive] = useState<Mark | null>(null);
  /** a mark being moved or resized */
  const [drag, setDrag] = useState<Drag | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [typing, setTyping] = useState<{ x: number; y: number; text: string } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<SVGSVGElement>(null);
  const nat = useNaturalSize(url);
  const box = useFit(stage, nat ? nat.w / nat.h : null);
  const sel = picked !== null && picked < marks.length ? picked : null;

  const commit = (next: Mark[]) => {
    setPast((p) => [...p, marks]);
    setFuture([]);
    onMarks(next);
  };
  /** a new mark on top; `pick` = it is picked once drawn */
  const add = (m: Mark, pick: boolean) => {
    if (isEmptyMark(m)) return;
    commit([...marks, m]);
    setPicked(pick ? marks.length : null);
  };
  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [marks, ...f]);
    onMarks(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
    setPicked(null);
  };
  const redoOne = () => {
    if (!future.length) return;
    setPast((p) => [...p, marks]);
    onMarks(future[0]);
    setFuture((f) => f.slice(1));
    setPicked(null);
  };
  const clear = () => {
    if (!marks.length) return;
    commit([]);
    setPicked(null);
  };
  const removePicked = () => {
    if (sel === null) return;
    commit(marks.filter((_, i) => i !== sel));
    setPicked(null);
  };
  /** the colour or the width: the picked mark takes it too */
  // a colour or a width: with Move, the picked mark takes it; with a drawing tool it is the next mark's (the mark just
  // drawn keeps its own and is let go, so a red box stays red when blue is picked for the circle after it)
  const restyle = (o: { c?: string; s?: MarkSize }) => {
    if (tool !== "move") {
      if (sel !== null) setPicked(null);
      return;
    }
    const m = sel !== null ? marks[sel] : null;
    if (!m || m.t === "image") return;
    commit(marks.map((x, i) => (i === sel ? ({ ...x, ...o } as Mark) : x)));
  };
  // each placed picture is added to the marks as they are when it arrives (several can land from one drop)
  const marksNow = useRef(marks);
  useEffect(() => {
    marksNow.current = marks;
  });
  const place = (pic: Placed, at?: readonly [number, number] | null) => {
    if (!nat) return;
    const cur = marksNow.current;
    const next = [...cur, placedImage(pic.url, pic, nat, at)];
    marksNow.current = next;
    setPast((p) => [...p, cur]);
    setFuture([]);
    onMarks(next);
    setPicked(cur.length);
    setTool("move");
  };
  const addPicture = () => onPickPicture((pic) => place(pic));

  // a drop: files from the computer, or a picture dragged from the page
  const [over, setOver] = useState(false);
  const dropAt = (e: { clientX: number; clientY: number }): [number, number] | null => {
    const r = surface.current?.getBoundingClientRect();
    if (!r || !nat) return null;
    const x = ((e.clientX - r.left) / r.width) * nat.w;
    const y = ((e.clientY - r.top) / r.height) * nat.h;
    return x >= 0 && y >= 0 && x <= nat.w && y <= nat.h ? [Math.round(x), Math.round(y)] : null;
  };
  const dropProps = {
    onDragOver: (e: ReactDragEvent) => {
      if (!canTakeDrag([...e.dataTransfer.types])) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      if (!over) setOver(true);
    },
    onDragLeave: (e: ReactDragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: ReactDragEvent) => {
      e.preventDefault();
      setOver(false);
      const at = dropAt(e);
      let n = 0;
      // several pictures from one drop fan out a little so none hides another
      onDropPictures(e.dataTransfer, nat ? (pic) => place(pic, at ? [at[0] + n * 40, at[1] + n++ * 40] : null) : null);
    },
  };

  // ⌘Z / ⇧⌘Z, Delete / Backspace on a picked mark, Escape lets it go — unless a text box has the keys
  const keys = useRef({ undo, redoOne, removePicked });
  useEffect(() => {
    keys.current = { undo, redoOne, removePicked };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      // (the colour well takes no typing: a colour just picked, then Delete, still removes the mark)
      if (el && ((el.tagName === "INPUT" && (el as HTMLInputElement).type !== "color") || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) keys.current.redoOne();
        else keys.current.undo();
      } else if (e.key === "Delete" || e.key === "Backspace") keys.current.removePicked();
      else if (e.key === "Escape") setPicked(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // a new picture starts with no history, nothing picked and no half-typed text
  useEffect(() => {
    queueMicrotask(() => {
      setPast([]);
      setFuture([]);
      setPicked(null);
      setTyping(null);
    });
  }, [url]);

  const atXY = (cx: number, cy: number): [number, number] => {
    const r = surface.current!.getBoundingClientRect();
    const x = ((cx - r.left) / r.width) * nat!.w;
    const y = ((cy - r.top) / r.height) * nat!.h;
    return [Math.round(Math.max(0, Math.min(nat!.w, x))), Math.round(Math.max(0, Math.min(nat!.h, y)))];
  };
  const at = (e: { clientX: number; clientY: number }) => atXY(e.clientX, e.clientY);
  // the text being typed, read by commitText so a blur and a tap in the same moment add it once
  const typed = useRef(typing);
  useEffect(() => {
    typed.current = typing;
  });
  const commitText = () => {
    const t = typed.current;
    typed.current = null;
    if (t && t.text.trim()) add({ t: "text", c: color, s: size, x: t.x, y: t.y, text: t.text.trim() }, true);
    setTyping(null);
  };
  /** about 22 screen pixels, in picture pixels: a handle's reach */
  const reach = box && nat ? (22 * nat.w) / box.w : 40;
  /** the picked mark's × : its place and size, in picture pixels — off a corner, on the picture, clear of every handle
   *  (it is pressed first): top-right, top-left, bottom-right, bottom-left outside; a mark filling the picture, inside */
  const closeOf = (m: Mark) => {
    const b = markBox(m, nat!.w, nat!.h, measure);
    const r = reach / 1.7;
    const d = reach * 1.1;
    const hs = handlesOf(m, nat!.w, nat!.h);
    const spots: [number, number][] = [
      [b.x + b.w + d, b.y - d], [b.x - d, b.y - d], [b.x + b.w + d, b.y + b.h + d], [b.x - d, b.y + b.h + d], [b.x + b.w - d, b.y + d], [b.x + d, b.y + d],
    ];
    const fits = ([x, y]: [number, number]) => x >= r && x <= nat!.w - r && y >= r && y <= nat!.h - r && hs.every((hh) => Math.hypot(x - hh.x, y - hh.y) > reach * 1.5);
    const [x, y] = spots.find(fits) ?? spots[4];
    return { x: Math.max(r, Math.min(nat!.w - r, x)), y: Math.max(r, Math.min(nat!.h - r, y)), r };
  };
  const grab = (e: ReactPointerEvent<SVGSVGElement>, i: number, how: Drag["how"], from: [number, number]) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ i, how, from, orig: marks[i], now: marks[i] });
  };
  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!nat || e.button > 0) return;
    e.preventDefault();
    const [x, y] = at(e);
    const cur = sel !== null ? marks[sel] : null;
    if (cur && sel !== null) {
      const c = closeOf(cur);
      if (Math.hypot(x - c.x, y - c.y) <= c.r * 1.25) return removePicked();
      const hd = handlesOf(cur, nat.w, nat.h).find((hh) => Math.hypot(x - hh.x, y - hh.y) <= reach * 0.7);
      if (hd) return grab(e, sel, hd.k, [x, y]);
    }
    if (tool === "move") {
      const i = markAt(marks, x, y, nat.w, nat.h, reach * 0.5, measure);
      setPicked(i >= 0 ? i : null);
      if (i >= 0) grab(e, i, "move", [x, y]);
      return;
    }
    // a drawing tool: a press on the mark just drawn (still picked) moves it
    if (cur && sel !== null && markAt([cur], x, y, nat.w, nat.h, reach * 0.5, measure) === 0) return grab(e, sel, "move", [x, y]);
    setPicked(null);
    if (tool === "text") {
      if (typed.current) commitText();
      else {
        typed.current = { x, y, text: "" };
        setTyping(typed.current);
      }
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    // a pen (a stylus) gives its pressure; a mouse or a finger draws an even line
    const pen = e.pointerType === "pen" && e.pressure > 0;
    setLive(tool === "brush" ? { t: "brush", c: color, s: size, p: [x, y], ...(pen ? { q: [e.pressure] } : {}) } : ({ t: tool, c: color, s: size, x1: x, y1: y, x2: x, y2: y } as Mark));
  };
  const move = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!nat) return;
    if (drag) {
      const [x, y] = at(e);
      const now = drag.how === "move" ? movedMark(drag.orig, x - drag.from[0], y - drag.from[1]) : resizedMark(drag.orig, drag.how, x, y, nat.w, nat.h);
      setDrag({ ...drag, now });
      return;
    }
    if (!live) return;
    if (live.t === "brush") {
      // every point the browser saw since the last move, a little smoothed; close points are skipped
      const evs = e.nativeEvent.getCoalescedEvents?.() ?? [];
      const seen = evs.length ? evs : [e.nativeEvent];
      const gap = Math.max(1.5, strokeOf(live.s, nat.w, nat.h) / 4);
      let p = live.p;
      let q = live.q;
      for (const ev of seen) {
        const raw = atXY(ev.clientX, ev.clientY);
        const last: [number, number] = [p[p.length - 2], p[p.length - 1]];
        if (Math.hypot(raw[0] - last[0], raw[1] - last[1]) < gap) continue;
        p = [...p, ...smoothPoint(last, raw)];
        if (q) q = [...q, ev.pressure];
      }
      if (p !== live.p) setLive({ ...live, p, ...(q ? { q } : {}) });
    } else if (live.t === "rect" || live.t === "ellipse" || live.t === "arrow") {
      const [x, y] = at(e);
      setLive({ ...live, x2: x, y2: y });
    }
  };
  const up = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (drag) {
      if (drag.now !== drag.orig) commit(marks.map((m, i) => (i === drag.i ? drag.now : m)));
      setDrag(null);
      return;
    }
    if (!live) return;
    if (live.t === "brush" && nat) {
      // the stroke ends exactly where the pen lifted
      const [x, y] = at(e);
      const p = live.p;
      const end = p.length >= 4 && (p[p.length - 2] !== x || p[p.length - 1] !== y);
      add(end ? { ...live, p: [...p, x, y], ...(live.q ? { q: [...live.q, live.q[live.q.length - 1]] } : {}) } : live, false);
    } else add(live, true);
    setLive(null);
  };
  const shown = drag ? marks.map((m, i) => (i === drag.i ? drag.now : m)) : live ? [...marks, live] : marks;
  const selMark = sel !== null && !live ? shown[sel] : null;

  const scale = box && nat ? box.w / nat.w : 1;
  const selView = (() => {
    if (!selMark || !nat) return null;
    const b = markBox(selMark, nat.w, nat.h, measure);
    const pad = reach * 0.25;
    const c = closeOf(selMark);
    const hr = reach / 2.8;
    const sw = reach / 11;
    return (
      <g className="dr-sel" pointerEvents="none">
        {selMark.t === "arrow" ? null : (
          <>
            <rect x={b.x - pad} y={b.y - pad} width={b.w + 2 * pad} height={b.h + 2 * pad} fill="none" stroke="rgba(0,0,0,.45)" strokeWidth={sw * 2.2} />
            <rect x={b.x - pad} y={b.y - pad} width={b.w + 2 * pad} height={b.h + 2 * pad} fill="none" stroke="#fff" strokeWidth={sw} strokeDasharray={`${reach / 3} ${reach / 4}`} />
          </>
        )}
        {handlesOf(selMark, nat.w, nat.h).map((hh) => (
          <circle key={hh.k} cx={hh.x} cy={hh.y} r={hr} fill="#fff" stroke="#111" strokeWidth={sw} />
        ))}
        <circle cx={c.x} cy={c.y} r={c.r} fill="#111" stroke="#fff" strokeWidth={sw} />
        <path d={`M${c.x - c.r * 0.38} ${c.y - c.r * 0.38}L${c.x + c.r * 0.38} ${c.y + c.r * 0.38}M${c.x + c.r * 0.38} ${c.y - c.r * 0.38}L${c.x - c.r * 0.38} ${c.y + c.r * 0.38}`} stroke="#fff" strokeWidth={sw * 1.6} strokeLinecap="round" />
      </g>
    );
  })();
  return (
    <div className="dr-draw">
      <div className="dr-tools" role="toolbar" aria-label="Drawing tools">
        <div className="bp-seg dr-seg" role="group" aria-label="Tool">
          {TOOLS.map((t) => (
            <button key={t.key} type="button" className={tool === t.key ? "on" : undefined} aria-pressed={tool === t.key} onClick={() => (commitText(), setTool(t.key))} title={t.label} aria-label={t.label}>
              {TOOL_ICON[t.key]}
            </button>
          ))}
        </div>
        <button type="button" className="bp-hbtn dr-addpic" onClick={addPicture} disabled={!nat} title="Put a picture on top" aria-label="Put a picture on top">
          {ICON.picture}
        </button>
        <label className="dr-color" title="Colour: tap to pick any">
          <span className="sw" style={{ background: color }} />
          <input
            type="color"
            value={color}
            onChange={(e) => {
              setColor(e.target.value);
              restyle({ c: e.target.value });
            }}
            aria-label="Colour"
          />
        </label>
        <div className="bp-seg dr-seg sizes" role="group" aria-label="Line width">
          {SIZES.map((s) => (
            <button
              key={s}
              type="button"
              className={size === s ? "on" : undefined}
              aria-pressed={size === s}
              onClick={() => {
                setSize(s);
                restyle({ s });
              }}
              title={SIZE_NAMES[s]}
              aria-label={SIZE_NAMES[s]}
            >
              <span className={`dot ${s}`} />
            </button>
          ))}
        </div>
        <div className="dr-acts">
          <button type="button" className="bp-hbtn" onClick={undo} disabled={!past.length} title="Undo (⌘Z)" aria-label="Undo">
            {ICON.undo}
          </button>
          <button type="button" className="bp-hbtn" onClick={redoOne} disabled={!future.length} title="Redo (⇧⌘Z)" aria-label="Redo">
            {ICON.redo}
          </button>
          <button type="button" className="bp-hbtn" onClick={clear} disabled={!marks.length} title="Remove every mark" aria-label="Clear">
            {ICON.clear}
          </button>
          {actions}
        </div>
      </div>
      <div className={`dr-stage${over ? " over" : ""}`} ref={stage} {...dropProps}>
        {over ? <span className="dr-drop">Drop to put it on top</span> : null}
        {adding ? <span className="dr-drop busy">Adding the picture…</span> : null}
        {!nat || !box ? (
          <span className="dr-pic wait">
            <span className="rs-skel" />
          </span>
        ) : (
          <span className="dr-pic" style={{ width: box.w, height: box.h }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" draggable={false} />
            <svg
              ref={surface}
              className={`dr-surface t-${tool}`}
              viewBox={`0 0 ${nat.w} ${nat.h}`}
              preserveAspectRatio="none"
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
            >
              <MarksSvg marks={shown} w={nat.w} h={nat.h} />
              {selView}
            </svg>
            {typing ? (
              <input
                className="dr-typing"
                autoFocus
                value={typing.text}
                placeholder="Type, then Enter"
                maxLength={200}
                style={{
                  left: typing.x * scale,
                  top: typing.y * scale,
                  color,
                  font: MARK_FONT.replace("{px}", String(Math.max(13, fontOf(size, nat.w, nat.h) * scale))),
                }}
                onChange={(e) => {
                  const next = { ...typing, text: e.target.value };
                  typed.current = next;
                  setTyping(next);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitText();
                  if (e.key === "Escape") setTyping(null);
                }}
                onBlur={commitText}
              />
            ) : null}
          </span>
        )}
      </div>
    </div>
  );
}
