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
// Paint (SP1, 2026-10-25 — opus5-changes/2026-10-25-select-paint/BRIEF.md; Daniel: "there is still no hold down mouse
// button to keep selecting"): a MOUSE press on a pickable tile that moves past the 8 px slack starts PAINTING instead of
// doing nothing — the tile's `onPaint` runs its hold's own action at once (in Select mode: its toggle; outside it: the
// page's way in, the mode on with that tile) and opens the grid's paint (usePaint) with the value that action set (picked
// → the paint unpicks, unpicked → it picks: `paintAction`); every pickable tile the pointer then ENTERS takes that value
// (set, never toggled; each tile once per paint — paintMachine); the release ends it and its click is swallowed (the
// hold's own rule: the pressed tile holds the pointer — setPointerCapture — so the click lands on it). The grid finds the
// tile under the pointer by `document.elementFromPoint` (the pressed tile keeps the pointer, so the others never see
// it); its listeners sit on the window for the paint's life only. Touch and pen: unchanged (a drag scrolls, the hold is
// the way in). The empty set leaves Select mode (`selectModeOn`): every page with a mode (Feed, Trending, Saved) is in it
// only while something is picked; Saved › Trash (always selecting) has nothing to leave.

import { useEffect, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";

/** how long a press must stay put to be a hold */
export const HOLD_MS = 450;
/** how far it may wander (px) and still be one */
export const HOLD_MOVE = 8;
/** after a held (or dragged) release, how long its click is still swallowed */
export const HOLD_CLICK_MS = 600;

/** `pointerType` (SP1): "mouse" may paint; touch / pen never (absent = not a mouse) */
export type HoldPointer = { pointerId: number; isPrimary: boolean; button: number; clientX: number; clientY: number; pointerType?: string };
export type HoldEvent = { preventDefault(): void; stopPropagation(): void };
/** the press: idle · armed (the timer runs) · held (onHold took it; until the release) · moved (a drag; until the release) ·
 *  painting (SP1: a mouse drag that paints the selection; until the release) */
export type HoldPhase = "idle" | "armed" | "held" | "moved" | "painting";
/** `onPaint` (SP1): a mouse press moved past `move` — the tile starts a paint (false: it would not — a plain drag) */
export type HoldConfig = { onHold: (() => boolean | void) | null; ms: number; move: number; onPaint: ((p: HoldPointer) => boolean | void) | null };
export type HoldTimers = { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void };

export type HoldMachine = {
  down(p: HoldPointer): void;
  move(p: HoldPointer): void;
  /** pointerup / pointercancel: the press ends */
  end(p: Pick<HoldPointer, "pointerId">): void;
  /** pointerleave: the press ends — unless the pointer left past the slack with a paint to start (SP1: a fast drag
   *  that leaves the tile before a move inside it crossed the 8 px) or already painting (the pointer is held then) */
  leave(p: HoldPointer): void;
  contextMenu(e: HoldEvent): void;
  click(e: HoldEvent): void;
  configure(c: Partial<HoldConfig>): void;
  /** the timers stopped, back to idle (unmount; the machine stays usable — Strict Mode mounts twice) */
  dispose(): void;
  /** for the golden */
  state(): { phase: HoldPhase; swallow: boolean };
};

export function holdMachine(timers: HoldTimers, init: Partial<HoldConfig> = {}): HoldMachine {
  const cfg: HoldConfig = { onHold: null, ms: HOLD_MS, move: HOLD_MOVE, onPaint: null, ...init };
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
  const move = (p: HoldPointer) => {
    if (phase !== "armed" || p.pointerId !== id) return;
    if (Math.hypot(p.clientX - x0, p.clientY - y0) <= cfg.move) return;
    stopTimer();
    // SP1: a mouse drag paints (the tile's onPaint takes it); touch / pen, or a tile that would not: a plain drag
    const painted = p.pointerType === "mouse" && !!cfg.onPaint && cfg.onPaint(p) !== false;
    phase = painted ? "painting" : "moved";
    swallow = true;
  };
  const end = (p: Pick<HoldPointer, "pointerId">) => {
    if (phase === "idle" || p.pointerId !== id) return;
    const was = phase;
    idle();
    if (was === "armed") return;
    // held / moved / painting: the click that follows is swallowed — for a moment only
    stopWindow();
    window_ = timers.set(() => {
      window_ = null;
      swallow = false;
    }, HOLD_CLICK_MS);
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
    move,
    leave(p) {
      move(p);
      if (phase !== "painting") end(p);
    },
    end,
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

/** SP1: the value a paint from this tile sets on every tile it enters — the opposite of the tile's state (holdAction's
 *  own action: in Select mode its toggle, outside it the page's way in = picked); null = no paint from here (the tile
 *  holds nothing: not pickable, or a page without the mode). */
export function paintAction({ select, may, enter, picked }: { select: boolean; may: boolean; enter: boolean; picked: boolean }): boolean | null {
  const a = holdAction({ select, may, enter });
  if (a === "toggle") return !picked;
  return a === "enter" ? true : null;
}

/** SP1, the empty set leaves Select mode: a page with a mode is in it only while its set holds something (Feed, Trending,
 *  Saved — a click on the last box, a paint that unpicks it, Clear, a verb that emptied it all end the mode at once). */
export const selectModeOn = (set: { readonly size: number } | null | undefined): boolean => !!set && set.size > 0;

export type PaintConfig = {
  /** set the tile `key` to `value` (in / out of the set — never a toggle) */
  apply: ((key: string, value: boolean) => void) | null;
  /** whether the paint may set that tile (the grid's own rule; an unknown key — not this grid's: no) */
  may: (key: string) => boolean;
};
export type PaintMachine = {
  /** the paint starts on `key` (already set by the tile itself — its hold's action) with `value` for every tile entered */
  start(key: string, value: boolean, pointerId: number): void;
  /** the pointer is over `key` (null: between tiles, or not a tile) */
  over(key: string | null, pointerId: number): void;
  /** the release (another pointer's is ignored; no id = end it whatever it is) */
  end(pointerId?: number): void;
  active(): boolean;
  configure(c: Partial<PaintConfig>): void;
  /** for the golden */
  state(): { value: boolean | null; seen: string[] };
};

/** SP1: the grid's paint — pure (the golden drives it with fake pointers): each tile it enters takes the paint's value
 *  once (a tile left and entered again is not set again; a tile it may not set is skipped). */
export function paintMachine(init: Partial<PaintConfig> = {}): PaintMachine {
  const cfg: PaintConfig = { apply: null, may: () => false, ...init };
  let value: boolean | null = null;
  let id = -1;
  const seen = new Set<string>();
  return {
    start(key, v, pointerId) {
      value = v;
      id = pointerId;
      seen.clear();
      seen.add(key);
    },
    over(key, pointerId) {
      if (value === null || pointerId !== id || key === null || seen.has(key) || !cfg.apply || !cfg.may(key)) return;
      seen.add(key);
      cfg.apply(key, value);
    },
    end(pointerId) {
      if (value === null || (pointerId !== undefined && pointerId !== id)) return;
      value = null;
      id = -1;
      seen.clear();
    },
    active: () => value !== null,
    configure(c) {
      Object.assign(cfg, c);
    },
    state: () => ({ value, seen: [...seen] }),
  };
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

/** The pointer handlers to spread on a tile: `onHold` after `ms` held still (null / undefined = no hold); `paint` (SP1)
 *  when a mouse press moves past `move` (null / undefined = a drag does nothing, as before). */
export function useHold(
  onHold: (() => boolean | void) | null | undefined,
  { ms = HOLD_MS, move = HOLD_MOVE, paint = null }: { ms?: number; move?: number; paint?: ((p: HoldPointer) => boolean | void) | null } = {},
): HoldHandlers {
  const [m] = useState(() => holdMachine(BROWSER_TIMERS));
  // the latest onHold / ms / move / paint (read when the timer fires or the press moves, never during render)
  useEffect(() => {
    m.configure({ onHold: onHold ?? null, ms, move, onPaint: paint ?? null });
  });
  useEffect(() => () => m.dispose(), [m]);
  const [handlers] = useState<HoldHandlers>(() => {
    // SP1: a paint holds the pointer on the pressed tile (its release and its click land there; it never "leaves")
    const held = (e: ReactPointerEvent<HTMLElement>, run: () => void) => {
      const was = m.state().phase;
      run();
      if (was === "painting" || m.state().phase !== "painting") return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // the pointer is gone already: the paint's own listeners still end it
      }
    };
    return {
      onPointerDown: (e) => m.down(e),
      onPointerMove: (e) => held(e, () => m.move(e)),
      onPointerUp: (e) => m.end(e),
      onPointerCancel: (e) => m.end(e),
      onPointerLeave: (e) => held(e, () => m.leave(e)),
      onContextMenu: (e) => m.contextMenu(e),
      onClickCapture: (e) => m.click(e),
    };
  });
  return handlers;
}

/** SP1: the grid's paint, for its tiles' `useHold(…, { paint })`: `start` opens a paint (the window's pointer moves then
 *  set every tile the pointer enters — `keyOf` names the tile under it from `document.elementFromPoint` — and the release,
 *  a cancel, a move with the button up or the window losing focus end it). Null when the grid has no `apply` (a grid
 *  without Select mode: nothing paints). */
export type Paint = { start: (key: string, value: boolean, p: HoldPointer) => void };
export function usePaint(apply: ((key: string, value: boolean) => void) | null | undefined, may: (key: string) => boolean, keyOf: (el: Element) => string | null): Paint | null {
  const [m] = useState(() => paintMachine());
  const [ctl] = useState(() => {
    let off: (() => void) | null = null;
    let tileOf = keyOf;
    const keyAt = (x: number, y: number): string | null => {
      const el = document.elementFromPoint(x, y);
      return el ? tileOf(el) : null;
    };
    const stop = () => {
      m.end();
      off?.();
      off = null;
    };
    const start = (key: string, value: boolean, p: HoldPointer) => {
      stop();
      m.start(key, value, p.pointerId);
      const onMove = (e: PointerEvent) => {
        if (e.pointerId !== p.pointerId) return;
        if ((e.buttons & 1) === 0) return stop();
        m.over(keyAt(e.clientX, e.clientY), e.pointerId);
      };
      const onUp = (e: PointerEvent) => {
        if (e.pointerId === p.pointerId) stop();
      };
      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", onUp, true);
      window.addEventListener("pointercancel", onUp, true);
      window.addEventListener("blur", stop);
      off = () => {
        window.removeEventListener("pointermove", onMove, true);
        window.removeEventListener("pointerup", onUp, true);
        window.removeEventListener("pointercancel", onUp, true);
        window.removeEventListener("blur", stop);
      };
      // the move that started it may already be over the next tile
      m.over(keyAt(p.clientX, p.clientY), p.pointerId);
    };
    return { start, stop, find: (k: (el: Element) => string | null) => void (tileOf = k) };
  });
  // the latest apply / may / keyOf (read when the pointer moves, never during render)
  useEffect(() => {
    m.configure({ apply: apply ?? null, may });
    ctl.find(keyOf);
  });
  useEffect(() => () => ctl.stop(), [ctl]);
  const [api] = useState<Paint>(() => ({ start: ctl.start }));
  return apply ? api : null;
}
