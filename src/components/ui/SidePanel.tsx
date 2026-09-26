"use client";

// The floating right panel of the Stone shell (REDESIGN_2026-09 §2–§3): 360 px, radius 22,
// --raised + --shadow-pop, 72 px from the top of the main panel. Render it as a direct child
// of the page (the panel's <main>); the page's scroll region leaves room for it.
//
// Default: the children go in a scrolling body (padding 18), with an optional title row and
// a footer (12/18, top --line). `bare`: the children are laid out as-is — the un-rebuilt
// screens' old inspectors bring their own scroll body and footer (R0 migration).
//
// Phone (≤ 700 px, 2026-09-27 — design/handoff-mobile-2026-09-27 "Shell"): `phone` says what the
// panel becomes. { open, onClose } = a bottom sheet (stone.css .ph-sheet: 62 vh, the grabber, a ✕,
// a scrim that closes it), shown only while `open`; "inline" (the default) = it flows below the
// page's body; "hide" = not shown; "desktop" = the "Open this on a desktop" line in its place (the
// character page's editing panel). Above 700 px `phone` is ignored and nothing changes.

import type { ReactNode } from "react";
import { useIsPhone } from "@/lib/useIsPhone";
import { DesktopOnlyLine } from "@/components/ui/DesktopOnly";

export type SidePanelPhone = { open: boolean; onClose: () => void } | "inline" | "hide" | "desktop";

export default function SidePanel({
  title,
  foot,
  bare,
  className,
  phone,
  children,
}: {
  title?: ReactNode;
  foot?: ReactNode;
  bare?: boolean;
  className?: string;
  /** what the panel is at phone width (see the header); default "inline" */
  phone?: SidePanelPhone;
  children?: ReactNode;
}) {
  const isPhone = useIsPhone();
  const mode = phone ?? "inline";
  const sheet = typeof mode === "object" ? mode : null;
  if (isPhone && mode === "desktop") {
    return (
      <div className="st-deskonly-inline">
        <DesktopOnlyLine />
      </div>
    );
  }
  const phoneCls = !isPhone ? null : sheet ? `ph-sheet${sheet.open ? " open" : ""}` : `ph-${mode}`;
  return (
    <>
      {isPhone && sheet?.open && <div className="st-sheet-scrim" onClick={sheet.onClose} aria-hidden />}
      <aside className={["st-side", className, phoneCls].filter(Boolean).join(" ")}>
        {isPhone && sheet && (
          <button type="button" className="st-x plain st-sheet-x" title="Close" aria-label="Close" onClick={sheet.onClose}>
            ✕
          </button>
        )}
        {title != null && <div className="st-side-head">{title}</div>}
        {bare ? children : <div className="st-side-body">{children}</div>}
        {foot != null && <div className="st-side-foot">{foot}</div>}
      </aside>
    </>
  );
}
