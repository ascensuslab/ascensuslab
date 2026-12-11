"use client";

// SL1c · the pinned step's grab bar sizes the prompt box (2026-11-29, Adam; 2026-12-11, Bartolic: "make the prompt box
// smaller so you can actually see the media inputs"). Drag up = taller, drag down = shorter; Settings, Tries and Generate
// stay at the foot. The least is MIN_H (about two lines); the most puts the step's top at the middle of the window
// (MAX_TOP). The chosen height is kept per person and per Studio in localStorage; the window's size and the step's own
// content clamp what shows, never what was chosen. Desktop only: the phone keeps today's compact step (no bar).
// Double-click = back to the default (the box sizes to its text); ↑ ↓ = 24 px.
// RS1 (12-11): the bar did nothing since the prompt became the chip box (`.cp-pbox`, no textarea): the hook measured
// `textarea.bp-prompt`, found none, and never applied a height. It now measures whichever box is there.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

/** the step's top may rise to this fraction of the window's height, no higher */
export const MAX_TOP = 0.5;
/** one arrow key press */
export const KEY_STEP = 24;
/** the shortest the prompt box goes (px): about two lines */
export const MIN_H = 44;

/** the prompt box: the chip box today, the old textarea where it is still used */
const BOX = ".cp-pbox, textarea.bp-prompt";

/** the height shown: what was chosen, within MIN_H … max. Pure. */
export function clampHeight(want: number, max: number): number {
  return Math.round(Math.max(MIN_H, Math.min(Number.isFinite(want) ? want : MIN_H, Math.max(MIN_H, max))));
}

// v2: an absolute height (v1 kept an extra on top of the default and could only grow)
const storeKey = (studio: string, who: string) => `studio-play:v2:${studio}:prompt-h:${who || "me"}`;
function readH(key: string): number {
  try {
    const n = Number(window.localStorage.getItem(key));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  } catch {
    return 0;
  }
}
function writeH(key: string, n: number) {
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
  /** true when a chosen height shows (the step's class `grown`) */
  grown: boolean;
  /** the step's style: `--st-ph` = the prompt box's height while sized */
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
  /** the chosen height (0 = the default: the box sizes to its text) */
  const [want, setWant] = useState(0);
  /** the tallest the box may be right now */
  const [max, setMax] = useState(0);
  const sized = on && want > 0 && max > 0;
  const h = sized ? clampHeight(want, max) : 0;
  const drag = useRef<{ y: number; from: number; max: number } | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a read of localStorage after mount (and per person / Studio)
    setWant(readH(key));
  }, [key]);

  /** the box's height now, and the most it may reach: its height plus the room from the step's top up to the middle */
  const measure = useCallback((): { now: number; max: number } => {
    const el = ref.current;
    const box = el?.querySelector<HTMLElement>(BOX);
    if (!el || !box) return { now: 0, max: 0 };
    const now = box.offsetHeight;
    const room = Math.max(0, el.getBoundingClientRect().top - window.innerHeight * MAX_TOP);
    return { now, max: Math.round(now + room) };
  }, []);

  useLayoutEffect(() => {
    if (!on) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a layout read (the box and the room) after each size change
    setMax(measure().max);
  }, [on, h, measure]);

  // the window resized, or the step's content changed (Settings opened or folded): measure the room again
  useEffect(() => {
    if (!on) return;
    const again = () => setMax(measure().max);
    window.addEventListener("resize", again);
    const ro = typeof ResizeObserver === "function" && ref.current ? new ResizeObserver(again) : null;
    if (ro && ref.current) ro.observe(ref.current);
    return () => {
      window.removeEventListener("resize", again);
      ro?.disconnect();
    };
  }, [on, measure]);

  const keep = useCallback(
    (n: number) => {
      setWant(n);
      writeH(key, n);
    },
    [key],
  );

  const end = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    document.documentElement.classList.remove("st-resizing");
    keep(clampHeight(d.from + (d.y - e.clientY), d.max));
  };

  return {
    ref,
    grown: sized,
    style: sized ? ({ "--st-ph": `${h}px` } as CSSProperties) : undefined,
    handle: on
      ? {
          onPointerDown: (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            const m = measure();
            if (!m.now) return;
            setMax(m.max);
            drag.current = { y: e.clientY, from: m.now, max: m.max };
            e.currentTarget.setPointerCapture(e.pointerId);
            document.documentElement.classList.add("st-resizing");
          },
          onPointerMove: (e) => {
            const d = drag.current;
            if (!d) return;
            setWant(clampHeight(d.from + (d.y - e.clientY), d.max));
          },
          onPointerUp: end,
          onPointerCancel: end,
          onDoubleClick: () => keep(0),
          onKeyDown: (e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            const m = measure();
            if (!m.now) return;
            setMax(m.max);
            keep(clampHeight(m.now + (e.key === "ArrowUp" ? KEY_STEP : -KEY_STEP), m.max));
          },
          "aria-valuenow": h,
          "aria-valuemin": MIN_H,
          "aria-valuemax": Math.round(max),
        }
      : null,
  };
}
