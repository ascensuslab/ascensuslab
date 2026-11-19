"use client";

// The floating right panel of the shell: 360 px, radius 22, 72 px from the top of the main panel. Render it as a direct
// child of the page's <main>; the page's scroll region leaves room for it.
// Default: the children go in a scrolling body with an optional title row and footer. `bare`: the children are laid out
// as-is (they bring their own scroll body and footer).
// Phone (≤ 700 px): `phone` says what it becomes — { open, onClose } = a bottom sheet (stone.css .ph-sheet), shown only
// while `open`; "inline" (default) = flows below the page's body; "hide" = not shown; "desktop" = the "Open this on a
// desktop" line in its place. Above 700 px `phone` is ignored.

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
