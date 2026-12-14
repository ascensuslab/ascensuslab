"use client";

// Press and hold — the Photos / Instagram gesture: a pointer held still on a tile for 450 ms calls `onHold` (the page
// enters Select mode with that tile picked); in Select mode a hold = a click (the tile's toggle). Every tile spreads
// these handlers; no tile keeps a timer of its own.
//   - Only the primary pointer's main button arms it. A move of more than 8 px, the pointer up before 450 ms (a click),
//     a cancel or a leave disarms it.
//   - The click that follows a completed hold (or a drag past 8 px) is swallowed in the capture phase. The flag dies on
//     the next press, or HOLD_CLICK_MS after the release (a long touch often sends no click).
//   - `contextmenu` is prevented while armed or held (Android's long-press menu); iOS's callout, text selection and
//     image drag are the tiles' CSS (-webkit-touch-callout, user-select, -webkit-user-drag).
//   - `onHold` may answer false (the page would not pick that tile): then the release clicks as usual.
//   - No onHold: inert. Keyboard: untouched (Enter / Space are the tile's own).
// Paint: a MOUSE press on a pickable tile that moves past 8 px starts PAINTING — the tile runs its hold's action at once
// and opens the grid's paint (usePaint) with the value that action set; every pickable tile the pointer then ENTERS takes
// that value (set, never toggled; each tile once per paint). The pressed tile holds the pointer (setPointerCapture), so
// the grid finds the tile under it with document.elementFromPoint; the window listeners live for the paint only. Touch
// and pen never paint (a drag scrolls). The empty set leaves Select mode (selectModeOn).
// SD1 (2026-12-14): where a tile also DRAGS onto a folder (Saved), one rule says which a mouse press is — `dragAction`: a
// selected tile's picture drags (the whole selection, at once or after a hold), its checkbox paints, an unselected tile
// paints before HOLD_MS and drags after it. There a mouse hold in Select mode changes nothing by itself (`holdOnDragTile`).
// The machines (holdMachine, paintMachine) are pure — timers come in as a scheduler — so scripts/feed-ui-golden.mts
// drives them with a fake clock.

import { useEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";

/** how long a press must stay put to be a hold */
export const HOLD_MS = 450;
/** how far it may wander (px) and still be one */
export const HOLD_MOVE = 8;
/** after a held (or dragged) release, how long its click is still swallowed */
export const HOLD_CLICK_MS = 600;

/** `pointerType`: "mouse" may paint; touch / pen never (absent = not a mouse) */
export type HoldPointer = { pointerId: number; isPrimary: boolean; button: number; clientX: number; clientY: number; pointerType?: string };
export type HoldEvent = { preventDefault(): void; stopPropagation(): void };
/** the press: idle · armed (the timer runs) · held (onHold took it; until the release) · moved (a drag; until the
 *  release) · painting (a mouse drag that paints the selection; until the release) */
export type HoldPhase = "idle" | "armed" | "held" | "moved" | "painting";
/** what a completed hold did: taken (the release's click is swallowed) · false = nothing (the press is over, its release
 *  clicks as usual) · "wait" = nothing, and the press may still paint (the release clicks as usual) */
export type HoldAnswer = () => boolean | void | "wait";
/** `onPaint`: a mouse press moved past `move` — the tile starts a paint (false: it would not — a plain drag) */
export type HoldConfig = { onHold: HoldAnswer | null; ms: number; move: number; onPaint: ((p: HoldPointer) => boolean | void) | null };
export type HoldTimers = { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void };

export type HoldMachine = {
  down(p: HoldPointer): void;
  move(p: HoldPointer): void;
  /** pointerup / pointercancel: the press ends */
  end(p: Pick<HoldPointer, "pointerId">): void;
  /** pointerleave: the press ends — unless the pointer left past the slack with a paint to start (a fast drag that leaves
   *  the tile before a move inside it crossed the 8 px) or already painting (the pointer is held then) */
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
    // a mouse drag paints (the tile's onPaint takes it); touch / pen, or a tile that would not: a plain drag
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
        const got = cfg.onHold ? cfg.onHold() : false;
        if (got === "wait") return;
        const took = got !== false;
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

/** the value a paint from this tile sets on every tile it enters — the opposite of the tile's state; null = no paint from
 *  here (not pickable, or a page without the mode). */
export function paintAction({ select, may, enter, picked }: { select: boolean; may: boolean; enter: boolean; picked: boolean }): boolean | null {
  const a = holdAction({ select, may, enter });
  if (a === "toggle") return !picked;
  return a === "enter" ? true : null;
}

// ── SD1: a tile that also drags onto a folder ──
/** a mouse press on such a tile's picture: when it began, whether the tile was selected then, whether it was on Select
 *  mode's checkbox (SELECT_BOX) */
export type DragPress = { at: number; picked: boolean; box: boolean };
/** Select mode's checkbox on a tile that drags (the tile wears the attribute only then; `.hov`, the hover box, is not it) */
export const SELECT_BOX = "[data-selbox]";
/** the press to keep for `dragAction` — null = not a mouse's (touch / pen: the page's own rules, as before) */
export const dragPressOf = (e: { pointerType?: string; target: EventTarget | null }, picked: boolean, now: number): DragPress | null =>
  e.pointerType === "mouse" ? { at: now, picked, box: picked && !!(e.target as Element | null)?.closest?.(SELECT_BOX) } : null;
/** What moving that press does — the one rule of every tile that has both gestures:
 *    the picture of a SELECTED tile → "drag" (the whole selection), at once or after a hold
 *    a selected tile's checkbox → "paint" (unselects), whenever it moves
 *    an UNSELECTED tile → "paint" (selects) before the hold's HOLD_MS, "drag" (that tile alone) after it
 *    no press kept (the line under the picture, a tile that cannot be picked) → "drag" */
export function dragAction(press: DragPress | null, now: number): "drag" | "paint" {
  if (!press) return "drag";
  if (press.box) return "paint";
  return press.picked || now - press.at >= HOLD_MS ? "drag" : "paint";
}
/** the hold of such a tile in Select mode: a mouse's changes nothing (the set is whole when the drag starts; the release
 *  toggles as a click) — on the checkbox the press may still paint. `toggle` = touch / pen, as before */
export const holdOnDragTile = (press: DragPress | null, toggle: () => boolean | void): ReturnType<HoldAnswer> => (!press ? toggle() : press.box ? "wait" : false);

/** the empty set leaves Select mode: a page with a mode is in it only while its set holds something. */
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

/** the grid's paint — pure (the golden drives it with fake pointers): each tile it enters takes the paint's value once (a
 *  tile left and entered again is not set again; a tile it may not set is skipped). */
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

/** The pointer handlers to spread on a tile: `onHold` after `ms` held still (null / undefined = no hold); `paint` when a
 *  mouse press moves past `move` (null / undefined = a drag does nothing). */
export function useHold(
  onHold: HoldAnswer | null | undefined,
  { ms = HOLD_MS, move = HOLD_MOVE, paint = null }: { ms?: number; move?: number; paint?: ((p: HoldPointer) => boolean | void) | null } = {},
): HoldHandlers {
  const [m] = useState(() => holdMachine(BROWSER_TIMERS));
  // the latest onHold / ms / move / paint (read when the timer fires or the press moves, never during render)
  useEffect(() => {
    m.configure({ onHold: onHold ?? null, ms, move, onPaint: paint ?? null });
  });
  useEffect(() => () => m.dispose(), [m]);
  const [handlers] = useState<HoldHandlers>(() => {
    // a paint holds the pointer on the pressed tile (its release and its click land there; it never "leaves")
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

/** the grid's paint, for its tiles' `useHold(…, { paint })`: `start` opens a paint (the window's pointer moves then set
 *  every tile the pointer enters — `keyOf` names the tile under it — and the release, a cancel, a move with the button
 *  up or the window losing focus end it). Null when the grid has no `apply` (no Select mode: nothing paints). */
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

/** Select mode's drag on a whole AREA of tiles (the Studio's tries — a strip of tiles of many kinds, no per-tile hold):
 *  the same paint as the grids' (usePaint), wired once on the container. While `on` (Select is on):
 *    - a MOUSE press on a tile (`keyOf` names it) that moves past HOLD_MOVE px sets that tile to the opposite of its state
 *      (`isPicked`) and every tile the pointer then enters to the same value (`apply`; each once per paint);
 *    - the press is the area's: the tiles' own pointer handlers (a drag into the Studio's bar) never see it, and the
 *      browser's image drag and text selection are refused;
 *    - the click that ends a paint is swallowed (`onClickCapture` — call it first from the container's own click capture).
 *  Off: inert (the tiles' own drags work as before). Touch / pen: inert (a drag scrolls); their taps stay the page's. */
export type AreaPaintHandlers = {
  onPointerDownCapture: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMoveCapture: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUpCapture: (e: ReactPointerEvent<HTMLElement>) => void;
  onMouseDownCapture: (e: ReactMouseEvent<HTMLElement>) => void;
  onDragStartCapture: (e: { preventDefault(): void }) => void;
  onClickCapture: (e: ReactMouseEvent<HTMLElement>) => void;
};
export function useAreaPaint({ on, keyOf, isPicked, apply }: {
  on: boolean;
  keyOf: (el: Element) => string | null;
  isPicked: (key: string) => boolean;
  apply: (key: string, value: boolean) => void;
}): AreaPaintHandlers {
  const paint = usePaint(on ? apply : null, () => true, keyOf);
  // the latest props (read when the pointer moves, never during render)
  const ref = useRef({ on, keyOf, isPicked, apply, paint });
  useEffect(() => {
    ref.current = { on, keyOf, isPicked, apply, paint };
  });
  const [handlers] = useState<AreaPaintHandlers>(() => {
    const latest = () => ref.current;
    let press: { id: number; key: string; x: number; y: number } | null = null;
    let swallow = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tileOf = (t: EventTarget | null) => (t instanceof Element ? latest().keyOf(t) : null);
    const mine = (e: { pointerType?: string; button: number; isPrimary?: boolean; target: EventTarget | null }) =>
      latest().on && e.pointerType === "mouse" && e.button === 0 && e.isPrimary !== false && !!tileOf(e.target);
    return {
      onPointerDownCapture: (e) => {
        swallow = false;
        if (timer) clearTimeout(timer);
        press = null;
        if (!mine(e)) return;
        press = { id: e.pointerId, key: tileOf(e.target)!, x: e.clientX, y: e.clientY };
        e.stopPropagation();
      },
      onPointerMoveCapture: (e) => {
        const { on: live, paint: area, isPicked: picked, apply: set } = latest();
        if (!press || e.pointerId !== press.id || !live || !area) return;
        if ((e.buttons & 1) === 0) return void (press = null);
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) <= HOLD_MOVE) return;
        const { key } = press;
        press = null;
        const value = !picked(key);
        set(key, value);
        area.start(key, value, e);
        swallow = true;
      },
      onPointerUpCapture: () => {
        press = null;
        if (!swallow) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => (swallow = false), HOLD_CLICK_MS);
      },
      onMouseDownCapture: (e) => {
        // no text selection while a paint may start (the focus a press gives is not needed: Select's tiles toggle on click)
        if (latest().on && e.button === 0 && tileOf(e.target)) e.preventDefault();
      },
      onDragStartCapture: (e) => {
        if (latest().on) e.preventDefault();
      },
      onClickCapture: (e) => {
        if (!swallow) return;
        swallow = false;
        e.preventDefault();
        e.stopPropagation();
      },
    };
  });
  return handlers;
}
