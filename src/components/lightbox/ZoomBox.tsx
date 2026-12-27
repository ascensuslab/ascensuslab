"use client";
// The Lightbox's zoom, on a picture or a video.
// PZ1 (12-04, the owner: "if the mouse cursor is inside the image, only the image should be zoomed in … not the operating
// system default"): a trackpad pinch (the browser's ctrl + wheel; Safari's gesture events) or a mouse wheel zooms the
// picture round the pointer, 1×–8×, never the page.
// PZ3 (2026-12-22, Bartolic: "the image needs move not zoom inside the image", "zoom should work on videos and when we have
// compare on it should zoom only one"):
//   - the picture grows OUT of its frame, over the whole stage, and is moved anywhere on it (a drag, or two fingers); it is
//     not cropped to the frame any more. A double click, or zooming back out, brings it home.
//   - the stage is the element marked `data-zoom-room` round it. A pinch anywhere on the stage counts, not only on the
//     picture. With two on a stage (Side by side) each has its own half and neither covers the other.
//   - `grid` (the Compare grid): the tile under the pointer alone, over its neighbours; a second one sends the first home.
//     The plain wheel scrolls the grid until the tile is zoomed.
//   - `link` = one motion given to several boxes: they zoom and move as one, each cut to its own half (Side by side, ZL1).
//   - each frame is written straight to the element (zoomMotion), no React render; the layer is the compositor's while it
//     moves and drawn sharp again once it rests.
// Re-mount per item (key) = each opens whole. What lies over the picture (a video's controls, the tags, the arrows) stays
// where it is: put it beside this box, not in it.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { panBy, transformOf, wheelFactorOf, wheelKindOf, zoomAt, ZOOM_WHOLE, type At, type Room, type Zoom } from "@/components/lightbox/zoomModel";
import { zoomMotion, type ZoomMotion } from "@/components/lightbox/zoomMotion";

/** the glide of a mouse notch and of the way home (ms) */
const GLIDE_MS = 55;
/** still for this long = at rest: drawn sharp at its new size */
const REST_MS = 140;
/** a press that moved less than this is a click (a video plays / pauses, a Compare tile opens) */
const CLICK_PX = 4;
/** the grid's tiles tell each other which one is zoomed */
const ALONE = "lb-zoom-alone";

type Pane = { box: DOMRect; left: number; right: number; top: number; bottom: number };

/** the room of this box on the stage: all of it, or its side of the middle of the gap to the other one */
function paneOf(el: HTMLElement, room: HTMLElement | null, grid: boolean): Pane {
  const box = el.getBoundingClientRect();
  const r = room?.getBoundingClientRect() ?? box;
  let { left, right } = r;
  if (room && !grid) {
    for (const other of room.querySelectorAll(".lb-zoom")) {
      if (other === el) continue;
      const o = other.getBoundingClientRect();
      if (o.left >= box.right) right = Math.min(right, (box.right + o.left) / 2);
      else if (o.right <= box.left) left = Math.max(left, (o.right + box.left) / 2);
    }
  }
  return { box, left, right, top: r.top, bottom: r.bottom };
}
/** a place on the screen, in frames */
const xOf = (p: Pane, x: number) => (x - p.box.left) / Math.max(1, p.box.width);
const yOf = (p: Pane, y: number) => (y - p.box.top) / Math.max(1, p.box.height);
const roomOf = (p: Pane): Room => ({ l: xOf(p, p.left), t: yOf(p, p.top), r: xOf(p, p.right), b: yOf(p, p.bottom) });
/** the room two linked boxes share: what both have, so neither picture is moved out of its own half */
function sharedRoomOf(el: HTMLElement, room: HTMLElement | null, p: Pane): Room {
  const all = [...(room?.querySelectorAll<HTMLElement>(".lb-zoom") ?? [])].filter((o) => o !== el).map((o) => roomOf(paneOf(o, room, false)));
  return all.reduce((a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) }), roomOf(p));
}
const atOf = (p: Pane, e: { clientX: number; clientY: number }): At => ({ x: xOf(p, e.clientX), y: yOf(p, e.clientY) });

export default function ZoomBox({
  children,
  link,
  grid = false,
  className,
  onZoomed,
}: {
  children: ReactNode;
  link?: ZoomMotion;
  grid?: boolean;
  className?: string;
  /** zoomed in / back home */
  onZoomed?: (on: boolean) => void;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const layer = useRef<HTMLDivElement | null>(null);
  const [own] = useState(zoomMotion);
  const motion = link ?? own;
  const linked = !!link;
  const onZoomedRef = useRef(onZoomed);
  // the zoomed picture is cut at its room's edges (the top bar, the strip, the panel, the other half)
  const cut = useRef(() => {});
  useLayoutEffect(() => {
    onZoomedRef.current = onZoomed;
    cut.current();
  });
  const drag = useRef<{ x: number; y: number; far: number; pane: Pane; reach: Room } | null>(null);

  useEffect(() => {
    const el = box.current;
    const pic = layer.current;
    if (!el || !pic) return;
    const room = el.closest<HTMLElement>("[data-zoom-room]");
    const pane = () => paneOf(el, room, grid);
    const reach = (p: Pane) => (linked ? sharedRoomOf(el, room, p) : roomOf(p));

    cut.current = () => {
      if (grid) return;
      if (!el.hasAttribute("data-zoom")) return void (el.style.clipPath = "");
      const p = pane();
      el.style.clipPath = `inset(${[p.top - p.box.top, p.box.right - p.right, p.box.bottom - p.bottom, p.left - p.box.left].map((v) => `${v}px`).join(" ")})`;
    };
    let rest = 0;
    const settle = () => {
      el.removeAttribute("data-moving");
      const { s } = motion.goal();
      if (s > 1) el.setAttribute("data-zoom", s.toFixed(2));
    };
    const draw = (z: Zoom) => {
      const on = z.s > 1;
      pic.style.transform = transformOf(z);
      el.toggleAttribute("data-moving", true);
      window.clearTimeout(rest);
      rest = window.setTimeout(settle, REST_MS);
      if (on === el.hasAttribute("data-zoom")) return;
      el.toggleAttribute("data-zoom", on);
      cut.current();
      if (on && grid) room?.dispatchEvent(new CustomEvent(ALONE, { detail: el }));
      onZoomedRef.current?.(on);
    };
    const unwatch = motion.watch(draw);
    const alone = (e: Event) => {
      if ((e as CustomEvent).detail !== el) motion.to(ZOOM_WHOLE, GLIDE_MS);
    };
    if (grid) room?.addEventListener(ALONE, alone);
    const sized = new ResizeObserver(() => cut.current());
    if (room) sized.observe(room);

    // on the stage, or on the tile alone; non-passive: React's onWheel is passive, so it cannot stop the browser's zoom
    const field = grid || !room ? el : room;
    const mine = (p: Pane, e: { clientX: number }) => field === el || (e.clientX >= p.left && e.clientX < p.right);
    const onWheel = (e: WheelEvent) => {
      const p = pane();
      if (!mine(p, e)) return;
      const z = motion.goal();
      const w = e as WheelEvent & { wheelDeltaY?: number };
      const kind = wheelKindOf(w);
      if (kind === "pinch" || (kind === "notch" && (!grid || z.s > 1))) {
        e.preventDefault();
        motion.to(zoomAt(z, wheelFactorOf(w), atOf(p, e), reach(p)), kind === "notch" ? GLIDE_MS : 0);
      } else if (kind === "scroll" && z.s > 1) {
        e.preventDefault();
        motion.to(panBy(z, -e.deltaX / Math.max(1, p.box.width), -e.deltaY / Math.max(1, p.box.height), reach(p)));
      }
    };
    // Safari (macOS): a pinch is a gesture, not a ctrl + wheel
    let last = 1;
    const onGesture = (e: Event) => {
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      const p = pane();
      if (!mine(p, g)) return;
      e.preventDefault();
      if (e.type === "gesturechange") motion.to(zoomAt(motion.goal(), g.scale / last, atOf(p, g), reach(p)));
      last = e.type === "gesturechange" ? g.scale : 1;
    };
    const opts = { passive: false } as AddEventListenerOptions;
    const gestures = ["gesturestart", "gesturechange", "gestureend"];
    field.addEventListener("wheel", onWheel, opts);
    gestures.forEach((g) => field.addEventListener(g, onGesture, opts));
    return () => {
      unwatch();
      window.clearTimeout(rest);
      sized.disconnect();
      room?.removeEventListener(ALONE, alone);
      field.removeEventListener("wheel", onWheel);
      gestures.forEach((g) => field.removeEventListener(g, onGesture));
    };
  }, [motion, grid, linked]);

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (motion.goal().s <= 1 || e.button !== 0) return;
    const el = e.currentTarget;
    const room = el.closest<HTMLElement>("[data-zoom-room]");
    const pane = paneOf(el, room, grid);
    drag.current = { x: e.clientX, y: e.clientY, far: 0, pane, reach: linked ? sharedRoomOf(el, room, pane) : roomOf(pane) };
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // let go outside before it was held
    if (!(e.buttons & 1)) return void (drag.current = null);
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    const was = d.far;
    d.far += Math.abs(dx) + Math.abs(dy);
    // held from here on: the drag goes on outside the picture. Not on the press: a captured click never reaches the video
    if (was < CLICK_PX && d.far >= CLICK_PX) e.currentTarget.setPointerCapture(e.pointerId);
    motion.to(panBy(motion.goal(), dx / Math.max(1, d.pane.box.width), dy / Math.max(1, d.pane.box.height), d.reach));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.far < CLICK_PX) return;
    // the click that ends a drag is not one, wherever it lands (beside the picture it would close the Lightbox)
    const stop = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener("click", stop, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", stop, true), 0);
  };

  return (
    <div
      ref={box}
      className={`lb-zoom${className ? ` ${className}` : ""}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => motion.to(ZOOM_WHOLE, GLIDE_MS)}
    >
      <div ref={layer} className="lb-zoom-in">
        {children}
      </div>
    </div>
  );
}
