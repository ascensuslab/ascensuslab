"use client";

// The phone's bottom sheet and popover menu (U0 phone follow-up, 2026-10-12 — design/handoff-phone-2026-10-12/README.md
// "Bottom sheet" / "Popover menu"; P-Feed.dc.html's filter sheet and account popover are the reference).
// - Sheet: a full-screen scrim BUTTON behind it (--m-scrim; a tap closes), the sheet fixed to the bottom, radius
//   8px 8px 0 0, padding 8px 16px 24px (+ the bottom safe area), gap 16, the popup glass with the UPWARD shadow
//   (inset 0 0 0 1px --m-edge-2, 0 -20px 60px -20px rgba(0,0,0,.35)); inside: the 36 × 4 grabber (radius 2,
//   --m-edge-2), the title row (17/600) with "Done" on the right (44 tall, 15/600), then the content. `tall` sheets
//   (Library, Change inputs, Add a node) start at top 52 and scroll inside. z 30 (scrim) / 31 (sheet).
// - PopoverMenu: a transparent full-screen scrim button (a tap anywhere else closes), the menu at right 8 / top 50,
//   300 wide, radius 8, padding 12, gap 10, the popup glass (the downward shadow, as the desktop menu), rows 44.
// Esc closes both (a keyboard on a tablet).

import { useEffect, type ReactNode, type Ref } from "react";

export const SHEET_COPY = { done: "Done", close: "Close" } as const;

function useEsc(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}

export function SheetView({ title, onClose, closeLabel = SHEET_COPY.close, done = SHEET_COPY.done, tall = false, children }: {
  title: string;
  onClose?: () => void;
  /** the scrim's accessible name ("Close the filter") */
  closeLabel?: string;
  done?: string;
  tall?: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      <button type="button" className="hl-sheet-scrim" aria-label={closeLabel} onClick={onClose} />
      <section className={`hl-sheet${tall ? " tall" : ""}`} aria-label={title}>
        <span className="grab" aria-hidden="true" />
        <div className="head">
          <span className="t">{title}</span>
          <button type="button" className="done" onClick={onClose}>
            {done}
          </button>
        </div>
        <div className="body">{children}</div>
      </section>
    </>
  );
}

/** A bottom sheet (mount it while open). */
export default function Sheet(props: Parameters<typeof SheetView>[0] & { onClose: () => void }) {
  useEsc(props.onClose);
  return <SheetView {...props} />;
}

export function PopoverMenuView({ label, onClose, closeLabel, children, menuRef }: {
  label: string;
  onClose?: () => void;
  /** the scrim's accessible name ("Close the menu") */
  closeLabel: string;
  children?: ReactNode;
  menuRef?: Ref<HTMLElement>;
}) {
  return (
    <>
      <button type="button" className="hl-popm-scrim" aria-label={closeLabel} onClick={onClose} />
      <section ref={menuRef} className="hl-popm hl-pop" aria-label={label}>
        {children}
      </section>
    </>
  );
}

/** The phone's popover menu (mount it while open). */
export function PopoverMenu(props: Parameters<typeof PopoverMenuView>[0] & { onClose: () => void }) {
  useEsc(props.onClose);
  return <PopoverMenuView {...props} />;
}
