"use client";

// The phone layout's "desktop only" surfaces (2026-09-27, design/handoff-mobile-2026-09-27 M11):
// Bulk staging, the wardrobe MANAGER and the character page's editing panel are desktop work
// (Board and Describe were too, until they were removed on 2026-10-06). At phone width the page
// shows its title + one centred line "Open this on a desktop" (PhoneGate), the wardrobe manager
// shows the same line inside a sheet (DesktopOnlySheet), and SidePanel phone="desktop" puts it
// where the panel was. Above 700 px PhoneGate renders its children untouched.

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useIsPhone } from "@/lib/useIsPhone";

export const DESKTOP_ONLY = "Open this on a desktop";

/** The one centred line (16 px, --text-2). */
export function DesktopOnlyLine() {
  return (
    <div className="st-deskonly">
      <span>{DESKTOP_ONLY}</span>
    </div>
  );
}

/** A route that is desktop only: at phone width, the title + the line instead of the page. */
export function PhoneGate({ title, children }: { title: string; children: ReactNode }) {
  const phone = useIsPhone();
  if (!phone) return <>{children}</>;
  return (
    <>
      <div className="st-head">
        <span className="st-title">{title}</span>
      </div>
      <div className="st-body">
        <DesktopOnlyLine />
      </div>
    </>
  );
}

/** The line inside a bottom sheet (the Wardrobe finder at phone width). Esc / the scrim / ✕ close. */
export function DesktopOnlySheet({ title, onClose }: { title: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return createPortal(
    <div className="rs-modal-ov" onClick={onClose}>
      <div className="rs-dialog st-deskonly-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
        <h3>{title}</h3>
        <DesktopOnlyLine />
      </div>
    </div>,
    document.body,
  );
}
