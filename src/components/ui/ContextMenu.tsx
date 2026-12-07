"use client";

// RD5a (2026-12-07): the site's right-click menu, on the popup glass (.hl-pop) — portalled to <body> at the pointer (fixed
// coordinates, kept inside the window: moved left / up when it would cross an edge, placed again when a section unfolds).
// It closes on Esc, an outside press, a scroll outside it, the window losing focus or resizing. The keyboard: ↑ ↓ Home End
// move between the rows, Enter / Space run the focused one, → unfolds a row's section, ← folds it back. A row can be off
// (its reason in the hover tip), dangerous (red), a separator, or carry ONE inline section that unfolds under it (a list
// of check boxes and its own go button — simpler than a flying submenu, and it never leaves the window). Rows the caller
// draws inside a section join the keyboard order by carrying `data-cm-item`.
// Styles: library.css « .ctx-menu » (the Library's menu rows; no new colours). The caller suppresses the browser's own
// menu on its tiles only (preventDefault in its onContextMenu) and opens this one at the event's clientX / clientY.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { tipAttrs, type HoverTip } from "@/components/ui/HoverTips";

export type ContextMenuItem =
  | { type: "sep"; key: string }
  | {
      type: "row";
      key: string;
      label: ReactNode;
      /** its hover explanation (every row has one) */
      tip: HoverTip;
      /** something before the label (a model's photo, an icon) */
      icon?: ReactNode;
      danger?: boolean;
      /** off, with this reason as its hover tip */
      off?: string | null;
      /** run on click / Enter; the menu closes after unless `keepOpen` */
      onRun?: () => void;
      keepOpen?: boolean;
      /** an inline section unfolding under the row (a click on the row folds / unfolds it) */
      section?: ReactNode;
      /** extra data-* attributes (the goldens / walks find rows by them) */
      data?: Record<string, string>;
    };

export const CONTEXT_MENU_ITEM = "data-cm-item";
const ITEM_SEL = `[${CONTEXT_MENU_ITEM}]:not([aria-disabled="true"]):not(:disabled)`;
const EDGE = 8;

/** where a menu of size w × h opened at (x, y) sits inside a vw × vh window (EDGE px from every side when it can) */
export function placeMenu(x: number, y: number, w: number, h: number, vw: number, vh: number): { left: number; top: number } {
  const left = Math.max(EDGE, Math.min(x, vw - w - EDGE));
  let top = y;
  if (top + h > vh - EDGE) top = y - h >= EDGE ? y - h : vh - EDGE - h;
  return { left, top: Math.max(EDGE, top) };
}

export function ContextMenu({
  at,
  onClose,
  header,
  items,
  label,
  className = "",
}: {
  /** the pointer (clientX / clientY); null = closed */
  at: { x: number; y: number } | null;
  onClose: () => void;
  header?: ReactNode;
  items: readonly ContextMenuItem[];
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [unfolded, setUnfolded] = useState<string | null>(null);
  // a new opening (another place) starts folded
  const [seen, setSeen] = useState(at);
  if (at !== seen) {
    setSeen(at);
    setUnfolded(null);
    setPos(null);
  }
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useLayoutEffect(() => {
    if (!at) return;
    const place = () => {
      const el = ref.current;
      if (!el) return;
      setPos(placeMenu(at.x, at.y, el.offsetWidth, el.offsetHeight, window.innerWidth, window.innerHeight));
    };
    place();
    const grow = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (ref.current) grow?.observe(ref.current);
    return () => grow?.disconnect();
  }, [at]);

  useEffect(() => {
    if (!at) return;
    // the keyboard starts in the menu (↓ reaches the first row)
    ref.current?.focus({ preventScroll: true });
    const shut = () => close.current();
    const off = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) shut();
    };
    const scroll = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) shut();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // an Esc in a non-empty « Search models » field clears that field first (ModelList.tsx)
      const t = e.target;
      if (t instanceof HTMLInputElement && t.hasAttribute("data-esc-clear") && t.value !== "") return;
      e.preventDefault();
      e.stopPropagation();
      shut();
    };
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", shut);
    window.addEventListener("resize", shut);
    return () => {
      window.removeEventListener("pointerdown", off, true);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", shut);
      window.removeEventListener("resize", shut);
    };
  }, [at]);

  if (!at || typeof document === "undefined") return null;

  const keys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const menu = ref.current;
    if (!menu) return;
    const t = e.target as HTMLElement;
    // typing in a field (« Search models ») keeps its own keys, ↑ ↓ aside
    const inField = t instanceof HTMLInputElement;
    const list = Array.from(menu.querySelectorAll<HTMLElement>(ITEM_SEL));
    const i = list.indexOf(t.closest<HTMLElement>(`[${CONTEXT_MENU_ITEM}]`) ?? t);
    const go = (k: number) => {
      if (!list.length) return;
      list[(k + list.length) % list.length].focus();
    };
    if (e.key === "ArrowDown") go(i < 0 ? 0 : i + 1);
    else if (e.key === "ArrowUp") go(i < 0 ? list.length - 1 : i - 1);
    else if (e.key === "Home" && !inField) go(0);
    else if (e.key === "End" && !inField) go(list.length - 1);
    else if (e.key === "ArrowRight" && !inField) {
      const k = t.getAttribute("data-cm-row");
      if (k && items.some((x) => x.type === "row" && x.key === k && x.section)) setUnfolded(k);
      else return;
    } else if (e.key === "ArrowLeft" && !inField) {
      if (!unfolded) return;
      const row = menu.querySelector<HTMLElement>(`[data-cm-row="${CSS.escape(unfolded)}"]`);
      setUnfolded(null);
      row?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return createPortal(
    <div
      ref={ref}
      className={`lib-menu hl-pop ctx-menu ${className}`}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={{ position: "fixed", left: pos?.left ?? at.x, top: pos?.top ?? at.y, visibility: pos ? "visible" : "hidden" }}
      onKeyDown={keys}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {header && <div className="ctx-head">{header}</div>}
      {items.map((it) => {
        if (it.type === "sep") return <div key={it.key} className="ctx-sep" role="separator" />;
        const open = unfolded === it.key;
        const off = !!it.off;
        return (
          <div key={it.key} className="ctx-grp">
            <button
              type="button"
              role="menuitem"
              className={`row${it.danger ? " danger" : ""}${open ? " on" : ""}`}
              aria-disabled={off || undefined}
              aria-haspopup={it.section ? "true" : undefined}
              aria-expanded={it.section ? open : undefined}
              data-cm-item=""
              data-cm-row={it.key}
              {...(it.data ?? {})}
              {...tipAttrs(off ? { name: it.tip.name, say: it.off ?? undefined } : it.tip)}
              onClick={() => {
                if (off) return;
                if (it.section) {
                  setUnfolded(open ? null : it.key);
                  return;
                }
                it.onRun?.();
                if (!it.keepOpen) close.current();
              }}
            >
              {it.icon}
              <span className="n">{it.label}</span>
              {it.section && (
                <span className="ctx-chev" aria-hidden="true">
                  {open ? "▾" : "▸"}
                </span>
              )}
            </button>
            {open && it.section && <div className="ctx-sec">{it.section}</div>}
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
