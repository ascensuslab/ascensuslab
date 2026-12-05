"use client";
// A tip on hover (mouse only: a finger's tap applies the setting), from the CRM editor's Retouch panel. Rendered in
// <body>, fixed, so the scrolling panel never cuts it; hidden as soon as the pointer presses. Placed as the photo
// retouch's tips (LE3): under its target when there is room, else above; shifted sideways and clamped so it always
// stays 8 px inside the viewport. The Lab's solid popup.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const DELAY_MS = 350;
/** the room kept between a tip and its target, and between a tip and the viewport's edges */
const GAP = 8;

export function Hint({ text, children, className }: { text?: string | null; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [at, setAt] = useState<DOMRect | null>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // measured before paint: below if it fits, else above; left / top clamped inside the viewport
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el || !at) return;
    const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    const below = at.bottom + GAP + h <= vh - GAP;
    const top = below ? at.bottom + GAP : at.top - GAP - h;
    el.style.left = `${Math.max(GAP, Math.min(vw - GAP - w, at.left + at.width / 2 - w / 2))}px`;
    el.style.top = `${Math.max(GAP, Math.min(vh - GAP - h, top))}px`;
    el.style.visibility = "visible";
  }, [at]);
  if (!text) return <>{children}</>;
  const hide = () => { window.clearTimeout(timer.current); setAt(null); };
  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = ref.current?.getBoundingClientRect();
      if (r) setAt(r);
    }, DELAY_MS);
  };
  return (
    <span
      ref={ref}
      className={className ? `vr-hint-at ${className}` : "vr-hint-at"}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") show(); }}
      onPointerLeave={hide}
      onPointerDown={hide}
    >
      {children}
      {at && typeof document !== "undefined" && createPortal(
        <div ref={tipRef} role="tooltip" className="vr-hint">
          {text}
        </div>,
        document.body,
      )}
    </span>
  );
}
