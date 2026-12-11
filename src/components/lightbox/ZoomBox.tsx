"use client";
// PZ1 · the Lightbox picture zooms by itself (the owner, 12-04: "if the mouse cursor is inside the image, only the image
// should be zoomed in … not the operating system default"). A trackpad pinch (the browser's ctrl + wheel; Safari's
// gesture events) or ctrl + wheel over the picture zooms the picture around the cursor, 1×–8×, and never the page.
// Zoomed in: drag or a two-finger scroll moves it, a double click goes back to the whole picture. Outside the picture
// the browser keeps its own zoom. Re-mount per item (key) = each picture opens whole.
// PZ2 (12-11, the owner: "if there's a side-by-side view … it should zoom on both the same, at the same time"):
//   - a mouse wheel's plain notch zooms too (`wheel="zoom"`; a trackpad's two-finger scroll still moves) — the Compare
//     grid keeps the plain wheel for scrolling the grid (`wheel="page"`);
//   - `zoom` + `onZoom` make it controlled: Side by side and the Compare grid hold ONE zoom for all their pictures, so a
//     pinch / drag on one zooms and moves every one the same (the offset is a fraction of each box: zoomModel);
//   - a drag that moved swallows the click that ends it (a Compare tile's click opens it alone).
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { isMouseWheel, panBy, transformOf, wheelFactorOf, zoomAt, ZOOM_WHOLE, type Zoom } from "@/components/lightbox/zoomModel";

/** the stage's picture (an <img>, or a display variant's Still) inside: it is scaled and moved as one */
export default function ZoomBox({
  children,
  zoom,
  onZoom,
  wheel = "zoom",
  className,
}: {
  children: ReactNode;
  /** controlled: the zoom shared with other boxes (with onZoom) */
  zoom?: Zoom;
  onZoom?: (z: Zoom) => void;
  /** a plain mouse wheel: "zoom" (the stage) or "page" (left to the page — the Compare grid scrolls) */
  wheel?: "zoom" | "page";
  className?: string;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const [own, setOwn] = useState<Zoom>(ZOOM_WHOLE);
  const z = zoom ?? own;
  // the latest zoom, read by the listeners: set at once on every change (several wheel events land between renders)
  const cur = useRef(z);
  const onZoomRef = useRef(onZoom);
  useLayoutEffect(() => {
    cur.current = z;
    onZoomRef.current = onZoom;
  });
  const setRef = useRef((n: Zoom) => {
    if (n === cur.current) return;
    cur.current = n;
    const f = onZoomRef.current;
    if (f) f(n);
    else setOwn(n);
  });
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const swallow = useRef(false);

  // non-passive listeners: React's onWheel is passive, so it cannot stop the browser's zoom
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const at = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) };
    };
    const set = (n: Zoom) => setRef.current(n);
    const onWheel = (e: WheelEvent) => {
      const mouse = isMouseWheel(e as WheelEvent & { wheelDeltaY?: number });
      const o = cur.current;
      if (e.ctrlKey || e.metaKey || (mouse && wheel === "zoom")) {
        e.preventDefault();
        set(zoomAt(o, wheelFactorOf(e.deltaY, e.deltaMode, mouse), at(e)));
      } else if (o.s > 1 && wheel === "zoom") {
        e.preventDefault();
        set(panBy(o, -e.deltaX / Math.max(1, el.clientWidth), -e.deltaY / Math.max(1, el.clientHeight)));
      }
    };
    // Safari (macOS): a pinch is a gesture, not a ctrl + wheel
    let last = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      last = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      const factor = g.scale / last;
      last = g.scale;
      set(zoomAt(cur.current, factor, at(g)));
    };
    const onGestureEnd = (e: Event) => e.preventDefault();
    const opts = { passive: false } as AddEventListenerOptions;
    el.addEventListener("wheel", onWheel, opts);
    el.addEventListener("gesturestart", onGestureStart, opts);
    el.addEventListener("gesturechange", onGestureChange, opts);
    el.addEventListener("gestureend", onGestureEnd, opts);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
      el.removeEventListener("gestureend", onGestureEnd);
    };
  }, [wheel]);

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    swallow.current = false;
    if (cur.current.s <= 1 || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = box.current;
    if (!d || !el) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (dx === 0 && dy === 0) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: true };
    setRef.current(panBy(cur.current, dx / Math.max(1, el.clientWidth), dy / Math.max(1, el.clientHeight)));
  };
  const up = () => {
    if (drag.current?.moved) swallow.current = true;
    drag.current = null;
  };

  const zoomed = z.s > 1;
  return (
    <div
      ref={box}
      className={`lb-zoom${zoomed ? " on" : ""}${className ? ` ${className}` : ""}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClickCapture={(e) => {
        if (!swallow.current) return;
        swallow.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
      onDoubleClick={() => setRef.current(ZOOM_WHOLE)}
      data-zoom={zoomed ? z.s.toFixed(2) : undefined}
    >
      <div className="lb-zoom-in" style={zoomed ? { transform: transformOf(z), transformOrigin: "0 0" } : undefined}>
        {children}
      </div>
    </div>
  );
}
