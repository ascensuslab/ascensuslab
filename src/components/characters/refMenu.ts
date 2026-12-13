"use client";

// The character page's tile menus (References' slot and extra menus, Candid photos'): Esc and a click outside close one,
// its first row is focused on open, ↑ ↓ step between its rows. Moved out of References.tsx (CA1) so both share it.

import { useEffect, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";

/** A menu's Esc and click outside (both close it; Esc gives the focus back to its Options), its first row focused on open,
 *  ↑ ↓ between its rows. */
export function useMenu(ref: RefObject<HTMLDivElement | null>, onClose: () => void) {
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus({ preventScroll: true });
  }, [ref]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      const opener = ref.current?.parentElement?.querySelector<HTMLElement>("[data-ref-menu]");
      onClose();
      opener?.focus({ preventScroll: true });
    };
    const onDown = (e: MouseEvent) => {
      const host = ref.current?.parentElement;
      if (host && !host.contains(e.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown);
    };
  }, [ref, onClose]);
}
export const menuKeys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)'));
  if (!rows.length) return;
  e.preventDefault();
  const i = rows.indexOf(document.activeElement as HTMLElement);
  rows[(i + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length].focus();
};
