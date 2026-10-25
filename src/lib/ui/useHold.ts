"use client";

// Press and hold (slice HS1, 2026-10-25 — opus5-changes/2026-10-25-hold-select/BRIEF.md; Daniel: "select needs to work
// when i hold down"). The Photos / Instagram gesture: a pointer (mouse, touch, pen) held still on a tile for 450 ms calls
// `onHold` — the page enters Select mode with that tile picked; in Select mode the tile hands its own toggle (a hold = a
// click). Every tile spreads these handlers (the Feed's and Trash's FeedTile, Trending's and Saved's ReelTileView); no
// tile keeps a timer of its own.
//   - Only the primary pointer's main button arms it. A move of more than 8 px (a scroll, a drag), the pointer up before
//     450 ms (a click: it opens, as before), a cancel (the browser took the gesture) or a leave disarms it.
//   - The click that follows a completed hold is swallowed (one flag per tile, in the capture phase — the tile's onClick
//     never sees it); so is the click of a press that moved past the 8 px (a drag is not a click either). The flag dies
//     on the next press, or HOLD_CLICK_MS after the release (a click that never came — a long touch often sends none).
//   - `contextmenu` is prevented while the hold is armed or held (Android's long-press menu); iOS's callout, the text
//     selection and the image drag are the tiles' CSS (feed.css / trending.css: -webkit-touch-callout, user-select,
//     -webkit-user-drag).
//   - `onHold` may answer false (the page would not pick that tile): then nothing was held — the release clicks as usual.
//   - No onHold (null / undefined): inert — the handlers do nothing.
// Keyboard: untouched (Enter / Space are the tile's own). The machine (holdMachine) is pure — the timers come in as a
// scheduler — so scripts/feed-ui-golden.mts drives it with a fake clock.

import { useEffect, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";

/** how long a press must stay put to be a hold */
export const HOLD_MS = 450;
/** how far it may wander (px) and still be one */
export const HOLD_MOVE = 8;
/** after a held (or dragged) release, how long its click is still swallowed */
export const HOLD_CLICK_MS = 600;

export type HoldPointer = { pointerId: number; isPrimary: boolean; button: number; clientX: number; clientY: number };
export type HoldEvent = { preventDefault(): void; stopPropagation(): void };
/** the press: idle · armed (the timer runs) · held (onHold took it; until the release) · moved (a drag; until the release) */
export type HoldPhase = "idle" | "armed" | "held" | "moved";
export type HoldConfig = { onHold: (() => boolean | void) | null; ms: number; move: number };
export type HoldTimers = { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void };

export type HoldMachine = {
  down(p: HoldPointer): void;
  move(p: HoldPointer): void;
  /** pointerup / pointercancel / pointerleave: the press ends */
  end(p: Pick<HoldPointer, "pointerId">): void;
  contextMenu(e: HoldEvent): void;
  click(e: HoldEvent): void;
  configure(c: Partial<HoldConfig>): void;
  /** the timers stopped, back to idle (unmount; the machine stays usable — Strict Mode mounts twice) */
  dispose(): void;
  /** for the golden */
  state(): { phase: HoldPhase; swallow: boolean };
};

export function holdMachine(timers: HoldTimers, init: Partial<HoldConfig> = {}): HoldMachine {
  const cfg: HoldConfig = { onHold: null, ms: HOLD_MS, move: HOLD_MOVE, ...init };
  let phase: HoldPhase = "idle";
  let id = -1;
  let x0 = 0;
  let y0 = 0;
  let timer: unknown = null;
  let swallow = false;
  let window_: unknown = null;
  const stopTimer = () => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };
  const stopWindow = () => {
    if (window_ !== null) timers.clear(window_);
    window_ = null;
  };
  const idle = () => {
    stopTimer();
    phase = "idle";
  };
  return {
    down(p) {
      // a new press: the last one's swallow (if its click never came) is over
      swallow = false;
      stopWindow();
      idle();
      if (!cfg.onHold || !p.isPrimary || p.button !== 0) return;
      phase = "armed";
      id = p.pointerId;
      x0 = p.clientX;
      y0 = p.clientY;
      timer = timers.set(() => {
        timer = null;
        if (phase !== "armed") return;
        const took = cfg.onHold ? cfg.onHold() !== false : false;
        phase = took ? "held" : "idle";
        swallow = took;
      }, cfg.ms);
    },
    move(p) {
      if (phase !== "armed" || p.pointerId !== id) return;
      if (Math.hypot(p.clientX - x0, p.clientY - y0) <= cfg.move) return;
      stopTimer();
      phase = "moved";
      swallow = true;
    },
    end(p) {
      if (phase === "idle" || p.pointerId !== id) return;
      const was = phase;
      idle();
      if (was === "armed") return;
      // held / moved: the click that follows is swallowed — for a moment only
      stopWindow();
      window_ = timers.set(() => {
        window_ = null;
        swallow = false;
      }, HOLD_CLICK_MS);
    },
    contextMenu(e) {
      if (phase === "armed" || phase === "held") e.preventDefault();
    },
    click(e) {
      if (!swallow) return;
      swallow = false;
      stopWindow();
      e.preventDefault();
      e.stopPropagation();
    },
    configure(c) {
      Object.assign(cfg, c);
    },
    dispose() {
      idle();
      stopWindow();
      swallow = false;
    },
    state: () => ({ phase, swallow }),
  };
}

/** What a tile's hold does — the one rule every tile asks: in Select mode, on a tile it may pick, its toggle (= its click);
 *  outside it, on a tile the page could pick and with a page that has the mode (`enter`: an onHold), the page's onHold
 *  (the mode on, that tile picked); else nothing (a running output, a carousel on the Trending tab, Highlights). */
export function holdAction({ select, may, enter }: { select: boolean; may: boolean; enter: boolean }): "toggle" | "enter" | null {
  if (!may) return null;
  if (select) return "toggle";
  return enter ? "enter" : null;
}

const BROWSER_TIMERS: HoldTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export type HoldHandlers = {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave: (e: ReactPointerEvent<HTMLElement>) => void;
  onContextMenu: (e: ReactMouseEvent<HTMLElement>) => void;
  onClickCapture: (e: ReactMouseEvent<HTMLElement>) => void;
};

/** The pointer handlers to spread on a tile: `onHold` after `ms` held still (null / undefined = no hold). */
export function useHold(onHold: (() => boolean | void) | null | undefined, { ms = HOLD_MS, move = HOLD_MOVE }: { ms?: number; move?: number } = {}): HoldHandlers {
  const [m] = useState(() => holdMachine(BROWSER_TIMERS));
  // the latest onHold / ms / move (read when the timer fires, never during render)
  useEffect(() => {
    m.configure({ onHold: onHold ?? null, ms, move });
  });
  useEffect(() => () => m.dispose(), [m]);
  const [handlers] = useState<HoldHandlers>(() => ({
    onPointerDown: (e) => m.down(e),
    onPointerMove: (e) => m.move(e),
    onPointerUp: (e) => m.end(e),
    onPointerCancel: (e) => m.end(e),
    onPointerLeave: (e) => m.end(e),
    onContextMenu: (e) => m.contextMenu(e),
    onClickCapture: (e) => m.click(e),
  }));
  return handlers;
}
