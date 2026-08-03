"use client";

// Popover shell — sheet.css .rs-popover (+ header/item/footer rows). The
// template picker (R2) composes these. Caller wraps the trigger in a
// position:relative container; the popover anchors below it. Outside-click
// and Esc close.

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

export function Popover({
  open,
  onClose,
  children,
  style,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      ref={ref}
      className="rs-popover"
      style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 50, ...style }}
    >
      {children}
    </div>
  );
}

export function PopoverHeader({ children }: { children: ReactNode }) {
  return <div className="ph">{children}</div>;
}

export function PopoverItem({
  on,
  onClick,
  name,
  meta,
  children,
}: {
  on?: boolean;
  onClick?: () => void;
  name: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={`pi ${on ? "on" : ""}`} onClick={onClick}>
      <span className="nm">{name}</span>
      {meta && <span className="mt">{meta}</span>}
      {children}
    </div>
  );
}

export function PopoverFooter({ children }: { children: ReactNode }) {
  return <div className="pf">{children}</div>;
}
