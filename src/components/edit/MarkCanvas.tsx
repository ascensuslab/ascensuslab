"use client";

// The drawing surface: the picture as big as the stage allows, the marks over it as SVG in the picture's own pixels
// (so they land in the same place on the full-size copy the model gets — render.ts), and the tools above it: Move,
// Box, Circle, Arrow, Brush, Text, Picture (any picture put on top; Move drags it, its corner handle resizes it, Delete
// removes it), any colour (red to start), three line widths, Undo, Redo, Clear. Pictures dropped on the stage (files from
// the computer, or a picture dragged from the page) go on top where they are dropped; with no picture yet the parent
// makes the first one the canvas. Pointer events, so a
// finger draws like a mouse; the surface takes no scrolling touches (touch-action: none).

import { useEffect, useRef, useState, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  DEFAULT_COLOR, MARK_FONT, SIZES, SIZE_NAMES, TOOLS, arrowHead, boxOf, brushPath, fontOf, imageAt, isEmptyMark, placedImage, strokeOf,
  type Mark, type MarkSize, type Tool,
} from "@/lib/edit/edit";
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
  brush: svg(<path d="M4 18c2.5 0 3.5-1.2 4-3l8.5-8.5a2.1 2.1 0 013 3L11 18c-1.8.5-3 1.5-3 2.5M15 8l1.5 1.5" />),
  text: svg(<path d="M5 6V4h14v2M12 4v16M9 20h6" />),
};
const ICON = {
  undo: svg(<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" />),
  redo: svg(<path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3" />),
  clear: svg(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />),
  picture: svg(<><rect x="3" y="5" width="13" height="13" rx="1.5" /><path d="M3 15l4-4 5 5M19 3v6M16 6h6" /></>),
};

/** the marks as SVG, in picture pixels */
export function MarksSvg({ marks, w, h }: { marks: readonly Mark[]; w: number; h: number }) {
  return (
    <>
      {marks.map((m, i) => {
        if (m.t === "image") return <image key={i} href={m.url} x={m.x} y={m.y} width={m.w} height={m.h} preserveAspectRatio="none" />;
        const lw = strokeOf(m.s, w, h);
        const k = { stroke: m.c, strokeWidth: lw, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
        if (m.t === "brush") return <path key={i} d={brushPath(m.p)} {...k} />;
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

export default function MarkCanvas({ url, marks, onMarks, onPickPicture, onDropPictures, adding, empty, actions }: {
  url: string | null;
  marks: Mark[];
  onMarks: (m: Mark[]) => void;
  /** open the picture picker; `put` places the picked picture on the canvas */
  onPickPicture: (put: (pic: Placed) => void) => void;
  /** pictures dropped on the stage (files, or a picture of the page); `put` places each on the canvas at the drop point
   *  (no picture yet: the parent makes the first one the canvas) */
  onDropPictures: (drop: DataTransfer, put: ((pic: Placed) => void) | null) => void;
  /** pictures being read or uploaded for the canvas */
  adding: boolean;
  /** what the stage shows with no picture */
  empty: ReactNode;
  /** DT1: the host's own buttons after Undo · Redo · Clear (the Studio's Draw tool: Remove the picture) */
  actions?: ReactNode;
}) {
  const [tool, setTool] = useState<Tool>("rect");
  const [color, setColor] = useState<string>(DEFAULT_COLOR);
  const [size, setSize] = useState<MarkSize>("m");
  // the marks as they were before each change, and the changes undone (whole lists: a move is undone like a stroke)
  const [past, setPast] = useState<Mark[][]>([]);
  const [future, setFuture] = useState<Mark[][]>([]);
  const [live, setLive] = useState<Mark | null>(null);
  /** a picture on top being moved or resized: its index and what it is during the drag */
  const [drag, setDrag] = useState<{ i: number; mode: "move" | "size"; from: [number, number]; orig: Extract<Mark, { t: "image" }>; now: Mark } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [typing, setTyping] = useState<{ x: number; y: number; text: string } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<SVGSVGElement>(null);
  const nat = useNaturalSize(url);
  const box = useFit(stage, nat ? nat.w / nat.h : null);
  const sel = picked !== null && marks[picked]?.t === "image" ? picked : null;

  const commit = (next: Mark[]) => {
    setPast((p) => [...p, marks]);
    setFuture([]);
    onMarks(next);
  };
  const add = (m: Mark) => {
    if (!isEmptyMark(m)) commit([...marks, m]);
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
      onDropPictures(e.dataTransfer, url && nat ? (pic) => place(pic, at ? [at[0] + n * 40, at[1] + n++ * 40] : null) : null);
    },
  };

  // ⌘Z / ⇧⌘Z, and Delete / Backspace on a picked picture, unless a text box has the keys
  const keys = useRef({ undo, redoOne, removePicked });
  useEffect(() => {
    keys.current = { undo, redoOne, removePicked };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) keys.current.redoOne();
        else keys.current.undo();
      } else if (e.key === "Delete" || e.key === "Backspace") keys.current.removePicked();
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

  const at = (e: ReactPointerEvent): [number, number] => {
    const r = surface.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * nat!.w;
    const y = ((e.clientY - r.top) / r.height) * nat!.h;
    return [Math.round(Math.max(0, Math.min(nat!.w, x))), Math.round(Math.max(0, Math.min(nat!.h, y)))];
  };
  // the text being typed, read by commitText so a blur and a tap in the same moment add it once
  const typed = useRef(typing);
  useEffect(() => {
    typed.current = typing;
  });
  const commitText = () => {
    const t = typed.current;
    typed.current = null;
    if (t && t.text.trim()) add({ t: "text", c: color, s: size, x: t.x, y: t.y, text: t.text.trim() });
    setTyping(null);
  };
  /** the resize handle's reach, in picture pixels (about 22 screen pixels) */
  const reach = box && nat ? (22 * nat.w) / box.w : 40;
  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!nat || e.button > 0) return;
    e.preventDefault();
    const [x, y] = at(e);
    if (tool === "move") {
      const cur = sel !== null ? marks[sel] : null;
      const onHandle = cur && cur.t === "image" && Math.hypot(x - (cur.x + cur.w), y - (cur.y + cur.h)) <= reach;
      const i = onHandle ? sel! : imageAt(marks, x, y);
      setPicked(i >= 0 ? i : null);
      const m = i >= 0 ? marks[i] : null;
      if (m && m.t === "image") {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ i, mode: onHandle ? "size" : "move", from: [x, y], orig: m, now: m });
      }
      return;
    }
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
    setLive(tool === "brush" ? { t: "brush", c: color, s: size, p: [x, y] } : ({ t: tool, c: color, s: size, x1: x, y1: y, x2: x, y2: y } as Mark));
  };
  const move = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!nat) return;
    if (drag) {
      const [x, y] = at(e);
      const o = drag.orig;
      const now =
        drag.mode === "move"
          ? { ...o, x: Math.round(o.x + x - drag.from[0]), y: Math.round(o.y + y - drag.from[1]) }
          : (() => {
              const w = Math.max(16, Math.round(o.w + x - drag.from[0]));
              return { ...o, w, h: Math.round((w * o.h) / o.w) };
            })();
      setDrag({ ...drag, now });
      return;
    }
    if (!live) return;
    const [x, y] = at(e);
    if (live.t === "brush") {
      const p = live.p;
      // a point every few picture pixels is enough and keeps the stamp small
      if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < Math.max(2, strokeOf(live.s, nat.w, nat.h) / 3)) return;
      setLive({ ...live, p: [...p, x, y] });
    } else if (live.t === "rect" || live.t === "ellipse" || live.t === "arrow") setLive({ ...live, x2: x, y2: y });
  };
  const up = () => {
    if (drag) {
      if (drag.now !== drag.orig) commit(marks.map((m, i) => (i === drag.i ? drag.now : m)));
      setDrag(null);
      return;
    }
    if (live) add(live);
    setLive(null);
  };
  const shown = drag ? marks.map((m, i) => (i === drag.i ? drag.now : m)) : live ? [...marks, live] : marks;
  const selMark = sel !== null ? shown[sel] : null;

  const scale = box && nat ? box.w / nat.w : 1;
  return (
    <div className="ed-draw">
      <div className="ed-tools" role="toolbar" aria-label="Drawing tools">
        <div className="bp-seg ed-seg" role="group" aria-label="Tool">
          {TOOLS.map((t) => (
            <button key={t.key} type="button" className={tool === t.key ? "on" : undefined} aria-pressed={tool === t.key} onClick={() => (commitText(), setTool(t.key))} title={t.label}>
              {TOOL_ICON[t.key]}
              <span className="lb">{t.label}</span>
            </button>
          ))}
        </div>
        <button type="button" className="bp-hbtn ed-addpic" onClick={addPicture} disabled={!nat} title="Put a picture on top">
          {ICON.picture} <span className="lb">Picture</span>
        </button>
        <label className="ed-color" title="Colour: tap to pick any">
          <span className="sw" style={{ background: color }} />
          <span className="lb">Colour</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Colour" />
        </label>
        <div className="bp-seg ed-seg sizes" role="group" aria-label="Line width">
          {SIZES.map((s) => (
            <button key={s} type="button" className={size === s ? "on" : undefined} aria-pressed={size === s} onClick={() => setSize(s)} title={SIZE_NAMES[s]} aria-label={SIZE_NAMES[s]}>
              <span className={`dot ${s}`} />
            </button>
          ))}
        </div>
        <span className="sp" />
        <div className="ed-acts">
          {sel !== null ? (
            <button type="button" className="bp-hbtn rmpic" onClick={removePicked} title="Remove this picture (Delete)">
              {ICON.clear} <span className="lb">Remove picture</span>
            </button>
          ) : null}
          <button type="button" className="bp-hbtn" onClick={undo} disabled={!past.length} title="Undo (⌘Z)">
            {ICON.undo} <span className="lb">Undo</span>
          </button>
          <button type="button" className="bp-hbtn" onClick={redoOne} disabled={!future.length} title="Redo (⇧⌘Z)">
            {ICON.redo} <span className="lb">Redo</span>
          </button>
          <button type="button" className="bp-hbtn" onClick={clear} disabled={!marks.length} title="Remove every mark">
            {ICON.clear} <span className="lb">Clear</span>
          </button>
          {actions}
        </div>
      </div>
      <div className={`ed-stage${over ? " over" : ""}`} ref={stage} {...dropProps}>
        {over ? <span className="ed-drop">{url ? "Drop to put it on top" : "Drop to edit this picture"}</span> : null}
        {adding ? <span className="ed-drop busy">Adding the picture…</span> : null}
        {!url ? (
          empty
        ) : !nat || !box ? (
          <span className="ed-pic wait">
            <span className="rs-skel" />
          </span>
        ) : (
          <span className="ed-pic" style={{ width: box.w, height: box.h }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" draggable={false} />
            <svg
              ref={surface}
              className={`ed-surface t-${tool}`}
              viewBox={`0 0 ${nat.w} ${nat.h}`}
              preserveAspectRatio="none"
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
            >
              <MarksSvg marks={shown} w={nat.w} h={nat.h} />
              {selMark && selMark.t === "image" ? (
                <g className="ed-selbox" pointerEvents="none">
                  <rect x={selMark.x} y={selMark.y} width={selMark.w} height={selMark.h} fill="none" stroke="#fff" strokeWidth={reach / 10} strokeDasharray={`${reach / 3} ${reach / 4}`} />
                  <circle cx={selMark.x + selMark.w} cy={selMark.y + selMark.h} r={reach / 2.2} fill="#fff" stroke="#111" strokeWidth={reach / 14} />
                </g>
              ) : null}
            </svg>
            {typing ? (
              <input
                className="ed-typing"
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
