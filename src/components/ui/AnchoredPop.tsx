"use client";

// A popup on the popup glass (.hl-pop), anchored to a button. A popup never sits inside an element with its own backdrop
// blur, so it is portalled to <body> at fixed coordinates under its anchor (flipped above when there is no room below);
// no scroll container clips it. An outside pointer or Esc closes it. The caller's className styles the menu.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { menuKeyTo } from "@/components/blueprints/menuKeys";
import { popFitOf } from "@/components/ui/popFit";

const rowsIn = (menu: HTMLElement) => Array.from(menu.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)'));

export default function AnchoredPop({
  anchor,
  open,
  onClose,
  align = "left",
  gap = 4,
  className = "",
  role = "menu",
  label,
  fit,
  z = 60,
  keys = false,
  children,
}: {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  align?: "left" | "right";
  gap?: number;
  className?: string;
  role?: string;
  label?: string;
  /** stands for a form control's list: at least as wide as its anchor, at most this tall, its height held to the room on
   *  the side it opens (popFit.ts) */
  fit?: number;
  /** its layer (over a dialog's scrim, .rs-modal-ov 90, when its anchor sits in one) */
  z?: number;
  /** a menu of rows (role menuitem…): the picked one takes the keyboard as it opens, ↑ ↓ Home End step, Tab goes on from
   *  the anchor, which takes the keyboard back as it closes */
  keys?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const el = ref.current;
      if (fit && el) {
        el.style.minWidth = `${r.width}px`;
        const b = popFitOf({ anchorTop: r.top, anchorBottom: r.bottom, natural: el.scrollHeight, tallest: fit, viewport: window.innerHeight, gap });
        el.style.maxHeight = `${b.maxHeight}px`;
        const left = align === "right" ? r.right - el.offsetWidth : r.left;
        setAt({ top: b.top, left: Math.max(8, Math.min(left, window.innerWidth - el.offsetWidth - 8)) });
        return;
      }
      const w = ref.current?.offsetWidth ?? 0;
      const h = ref.current?.offsetHeight ?? 0;
      let left = align === "right" ? r.right - w : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      let top = r.bottom + gap;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - gap - h);
      setAt({ top, left });
    };
    place();
    const raf = requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    // a popup that changes size while open (the engine menu's variants column) is placed again
    const grow = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (ref.current) grow?.observe(ref.current);
    return () => {
      grow?.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, anchor, align, gap, fit]);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      // RD4: an Esc in a non-empty field marked data-esc-clear (« Search models ») clears that field first
      const t = e.target;
      if (e.key === "Escape" && t instanceof HTMLInputElement && t.hasAttribute("data-esc-clear") && t.value !== "") return;
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", off, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose, anchor]);
  useEffect(() => {
    const menu = ref.current;
    const from = anchor.current;
    if (!open || !keys || !menu) return;
    const rows = rowsIn(menu);
    const row = rows.find((r) => r.getAttribute("aria-checked") === "true") ?? rows[0];
    row?.focus({ preventScroll: true });
    if (row) menu.scrollTop = row.offsetTop - (menu.clientHeight - row.offsetHeight) / 2;
    return () => {
      if (!document.activeElement || document.activeElement === document.body) from?.focus({ preventScroll: true });
    };
  }, [open, keys, anchor]);
  const onKeys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Tab") {
      // the focus goes back to the anchor first: the browser's own Tab moves on from there
      anchor.current?.focus({ preventScroll: true });
      onClose();
      return;
    }
    const rows = rowsIn(e.currentTarget);
    const to = menuKeyTo(e.key, rows.indexOf(document.activeElement as HTMLElement), rows.length);
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    rows[to].focus();
  };
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={ref}
      className={`hl-pop ${className}`}
      role={role}
      aria-label={label}
      style={{ position: "fixed", top: at?.top ?? -9999, left: at?.left ?? -9999, zIndex: z }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={keys ? onKeys : undefined}
    >
      {children}
    </div>,
    document.body,
  );
}
