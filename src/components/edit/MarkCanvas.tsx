"use client";

// The drawing surface: the picture as big as the stage allows, the marks over it as SVG in the picture's own pixels
// (so they land in the same place on the full-size copy the model gets — render.ts), and the tools above it: Box,
// Circle, Arrow, Brush, Text, six colours (red first), three line widths, Undo, Redo, Clear. Pointer events, so a
// finger draws like a mouse; the surface takes no scrolling touches (touch-action: none).

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  COLORS, COLOR_NAMES, MARK_FONT, SIZES, SIZE_NAMES, TOOLS, arrowHead, boxOf, brushPath, fontOf, isEmptyMark, strokeOf,
  type Mark, type MarkSize, type Tool,
} from "@/lib/edit/edit";
import { useFit, useNaturalSize } from "./useFit";

const svg = (children: ReactNode) => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
const TOOL_ICON: Record<Tool, ReactNode> = {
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
};

/** the marks as SVG, in picture pixels */
export function MarksSvg({ marks, w, h }: { marks: readonly Mark[]; w: number; h: number }) {
  return (
    <>
      {marks.map((m, i) => {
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

export default function MarkCanvas({ url, marks, onMarks, empty }: {
  url: string | null;
  marks: Mark[];
  onMarks: (m: Mark[]) => void;
  /** what the stage shows with no picture */
  empty: ReactNode;
}) {
  const [tool, setTool] = useState<Tool>("rect");
  const [color, setColor] = useState<string>(COLORS[0]);
  const [size, setSize] = useState<MarkSize>("m");
  const [redo, setRedo] = useState<Mark[]>([]);
  const [live, setLive] = useState<Mark | null>(null);
  const [typing, setTyping] = useState<{ x: number; y: number; text: string } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<SVGSVGElement>(null);
  const nat = useNaturalSize(url);
  const box = useFit(stage, nat ? nat.w / nat.h : null);

  const add = (m: Mark) => {
    if (isEmptyMark(m)) return;
    onMarks([...marks, m]);
    setRedo([]);
  };
  const undo = () => {
    if (!marks.length) return;
    setRedo((r) => [marks[marks.length - 1], ...r]);
    onMarks(marks.slice(0, -1));
  };
  const redoOne = () => {
    if (!redo.length) return;
    onMarks([...marks, redo[0]]);
    setRedo((r) => r.slice(1));
  };
  const clear = () => {
    if (!marks.length) return;
    setRedo([]);
    onMarks([]);
  };

  // ⌘Z / ⇧⌘Z, unless a text box has the keys
  const keys = useRef({ undo, redoOne });
  useEffect(() => {
    keys.current = { undo, redoOne };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) keys.current.redoOne();
        else keys.current.undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // a new picture starts with nothing to redo and no half-typed text
  useEffect(() => {
    queueMicrotask(() => {
      setRedo([]);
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
  const down = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!nat || e.button > 0) return;
    e.preventDefault();
    const [x, y] = at(e);
    if (tool === "text") {
      if (typed.current) commitText();
      else {
        typed.current = { x, y, text: "" };
        setTyping(typed.current);
      }
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setLive(tool === "brush" ? { t: "brush", c: color, s: size, p: [x, y] } : { t: tool as "rect" | "ellipse" | "arrow", c: color, s: size, x1: x, y1: y, x2: x, y2: y } as Mark);
  };
  const move = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!live || !nat) return;
    const [x, y] = at(e);
    if (live.t === "brush") {
      const p = live.p;
      // a point every few picture pixels is enough and keeps the stamp small
      if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < Math.max(2, strokeOf(live.s, nat.w, nat.h) / 3)) return;
      setLive({ ...live, p: [...p, x, y] });
    } else if (live.t !== "text") setLive({ ...live, x2: x, y2: y });
  };
  const up = () => {
    if (live) add(live);
    setLive(null);
  };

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
        <div className="ed-colors" role="group" aria-label="Colour">
          {COLORS.map((c) => (
            <button key={c} type="button" className={color === c ? "on" : undefined} aria-pressed={color === c} onClick={() => setColor(c)} title={COLOR_NAMES[c]} aria-label={COLOR_NAMES[c]}>
              <span style={{ background: c }} />
            </button>
          ))}
        </div>
        <div className="bp-seg ed-seg sizes" role="group" aria-label="Line width">
          {SIZES.map((s) => (
            <button key={s} type="button" className={size === s ? "on" : undefined} aria-pressed={size === s} onClick={() => setSize(s)} title={SIZE_NAMES[s]} aria-label={SIZE_NAMES[s]}>
              <span className={`dot ${s}`} />
            </button>
          ))}
        </div>
        <span className="sp" />
        <div className="ed-acts">
          <button type="button" className="bp-hbtn" onClick={undo} disabled={!marks.length} title="Undo (⌘Z)">
            {ICON.undo} <span className="lb">Undo</span>
          </button>
          <button type="button" className="bp-hbtn" onClick={redoOne} disabled={!redo.length} title="Redo (⇧⌘Z)">
            {ICON.redo} <span className="lb">Redo</span>
          </button>
          <button type="button" className="bp-hbtn" onClick={clear} disabled={!marks.length} title="Remove every mark">
            {ICON.clear} <span className="lb">Clear</span>
          </button>
        </div>
      </div>
      <div className="ed-stage" ref={stage}>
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
              <MarksSvg marks={live ? [...marks, live] : marks} w={nat.w} h={nat.h} />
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
