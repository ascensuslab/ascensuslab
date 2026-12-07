"use client";
// PZ1 · the Lightbox picture zooms by itself (the owner, 12-04: "if the mouse cursor is inside the image, only the image
// should be zoomed in … not the operating system default"). A trackpad pinch (the browser's ctrl + wheel; Safari's
// gesture events) or ctrl + wheel over the picture zooms the picture around the cursor, 1×–8×, and never the page.
// Zoomed in: drag or a two-finger scroll moves it, a double click goes back to the whole picture. Outside the picture
// the browser keeps its own zoom. Re-mount per item (key) = each picture opens whole.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { zoomAt, panBy, ZOOM_WHOLE, type Zoom } from "@/components/lightbox/zoomModel";

/** the stage's picture (an <img>, or a display variant's Still) inside: it is scaled and moved as one */
export default function ZoomBox({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement | null>(null);
  const [z, setZ] = useState<Zoom>(ZOOM_WHOLE);
  const drag = useRef<{ x: number; y: number } | null>(null);

  // non-passive listeners: React's onWheel is passive, so it cannot stop the browser's zoom
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const size = () => ({ w: el.clientWidth, h: el.clientHeight });
    const at = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        // a pinch sends small deltas, a mouse wheel's notch ~100: the same curve suits both
        const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.01));
        setZ((o) => zoomAt(o, factor, at(e), size()));
      } else {
        setZ((o) => {
          if (o.s <= 1) return o;
          e.preventDefault();
          return panBy(o, -e.deltaX, -e.deltaY, size());
        });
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
      setZ((o) => zoomAt(o, factor, at(g), size()));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart, { passive: false } as AddEventListenerOptions);
    el.addEventListener("gesturechange", onGestureChange, { passive: false } as AddEventListenerOptions);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
    };
  }, []);

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (z.s <= 1 || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = box.current;
    if (!d || !el) return;
    drag.current = { x: e.clientX, y: e.clientY };
    setZ((o) => panBy(o, e.clientX - d.x, e.clientY - d.y, { w: el.clientWidth, h: el.clientHeight }));
  };
  const up = () => {
    drag.current = null;
  };

  const zoomed = z.s > 1;
  return (
    <div
      ref={box}
      className={`lb-zoom${zoomed ? " on" : ""}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={() => setZ(ZOOM_WHOLE)}
      data-zoom={zoomed ? z.s.toFixed(2) : undefined}
    >
      <div className="lb-zoom-in" style={zoomed ? { transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})`, transformOrigin: "0 0" } : undefined}>
        {children}
      </div>
    </div>
  );
}
