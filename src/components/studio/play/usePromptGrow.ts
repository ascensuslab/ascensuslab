"use client";

// SL1c · step 3 taller by its top edge (2026-11-29, Adam: "make step ③ taller or shorter by dragging its top edge").
// The pinned step's grab bar adds height to the prompt box only (Settings, Tries and Generate stay at the foot). The least
// is today's size (0 extra); the most puts the step's top at the middle of the window (MAX_TOP of its height, Adam: "about
// the middle of the screen"). The extra is kept per person and per Studio in localStorage; the window's size and the
// step's own content (Settings opened) clamp what shows, never what was chosen. Desktop only: the phone keeps today's
// compact step (no bar). Double-click = back to the default; ↑ ↓ = 24 px.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

/** the step's top may rise to this fraction of the window's height, no higher */
export const MAX_TOP = 0.5;
/** one arrow key press */
export const KEY_STEP = 24;

/** the extra height shown: what was chosen, within 0 … the room up to the middle. Pure. */
export function clampGrow(want: number, max: number): number {
  return Math.max(0, Math.min(Number.isFinite(want) ? want : 0, Math.max(0, max)));
}

const storeKey = (studio: string, who: string) => `studio-play:v1:${studio}:prompt-grow:${who || "me"}`;
function readGrow(key: string): number {
  try {
    const n = Number(window.localStorage.getItem(key));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  } catch {
    return 0;
  }
}
function writeGrow(key: string, n: number) {
  try {
    if (n > 0) window.localStorage.setItem(key, String(Math.round(n)));
    else window.localStorage.removeItem(key);
  } catch {
    // a private window or full storage: the height lives for this visit only
  }
}

export type PromptGrow = {
  /** on the step's root (the pinned `.st-s3`) */
  ref: RefObject<HTMLDivElement | null>;
  /** true when the extra shows (the step's class `grown`) */
  grown: boolean;
  /** the step's style: `--st-ph` = the prompt box's height while grown */
  style: CSSProperties | undefined;
  /** the grab bar's props (null on the phone: no bar) */
  handle: {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => void;
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => void;
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => void;
    onPointerCancel: (e: PointerEvent<HTMLDivElement>) => void;
    onDoubleClick: () => void;
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
    "aria-valuenow": number;
    "aria-valuemin": number;
    "aria-valuemax": number;
  } | null;
};

/** `on` = the step is on screen at desktop width; `studio` + `who` (the person's id) name the kept height */
export function usePromptGrow({ on, studio, who }: { on: boolean; studio: string; who: string }): PromptGrow {
  const ref = useRef<HTMLDivElement | null>(null);
  const key = storeKey(studio, who);
  const [want, setWant] = useState(0);
  const [max, setMax] = useState(0);
  /** the prompt box's own height (today's size), read while nothing is added */
  const [base, setBase] = useState<number | null>(null);
  const grow = on && base !== null ? clampGrow(want, max) : 0;
  const grown = grow > 0;
  /** the extra the page shows right now (the room is measured against it) */
  const shown = useRef(0);
  const drag = useRef<{ y: number; from: number; max: number } | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a read of localStorage after mount (and per person / Studio)
    setWant(readGrow(key));
  }, [key]);

  /** the room left for the step's top: from where it is up to the middle of the window, plus what is already added */
  const room = useCallback((): number => {
    const el = ref.current;
    if (!el) return 0;
    return Math.max(0, Math.round(shown.current + el.getBoundingClientRect().top - window.innerHeight * MAX_TOP));
  }, []);

  useLayoutEffect(() => {
    shown.current = grow;
    if (!on) return;
    const box = ref.current?.querySelector<HTMLTextAreaElement>("textarea.bp-prompt");
    if (box && !grown) setBase(box.offsetHeight);
    setMax(room());
  }, [on, grow, grown, room]);

  // the window resized, or the step's content changed (Settings opened or folded): measure the room again
  useEffect(() => {
    if (!on) return;
    const again = () => setMax(room());
    window.addEventListener("resize", again);
    const ro = typeof ResizeObserver === "function" && ref.current ? new ResizeObserver(again) : null;
    if (ro && ref.current) ro.observe(ref.current);
    return () => {
      window.removeEventListener("resize", again);
      ro?.disconnect();
    };
  }, [on, room]);

  const keep = useCallback(
    (n: number) => {
      setWant(n);
      writeGrow(key, n);
    },
    [key],
  );

  const end = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    document.documentElement.classList.remove("st-resizing");
    keep(shown.current);
  };

  return {
    ref,
    grown,
    style: grown && base !== null ? ({ "--st-ph": `${base + grow}px` } as CSSProperties) : undefined,
    handle: on
      ? {
          onPointerDown: (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            const m = room();
            setMax(m);
            drag.current = { y: e.clientY, from: clampGrow(want, m), max: m };
            e.currentTarget.setPointerCapture(e.pointerId);
            document.documentElement.classList.add("st-resizing");
          },
          onPointerMove: (e) => {
            const d = drag.current;
            if (!d) return;
            setWant(clampGrow(d.from + (d.y - e.clientY), d.max));
          },
          onPointerUp: end,
          onPointerCancel: end,
          onDoubleClick: () => keep(0),
          onKeyDown: (e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            const m = room();
            setMax(m);
            keep(clampGrow(clampGrow(want, m) + (e.key === "ArrowUp" ? KEY_STEP : -KEY_STEP), m));
          },
          "aria-valuenow": Math.round(grow),
          "aria-valuemin": 0,
          "aria-valuemax": Math.round(max),
        }
      : null,
  };
}
