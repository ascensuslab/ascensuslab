"use client";

// The floating right panel of the Stone shell (REDESIGN_2026-09 §2–§3): 360 px, radius 22,
// --raised + --shadow-pop, 72 px from the top of the main panel. Render it as a direct child
// of the page (the panel's <main>); the page's scroll region leaves room for it.
//
// Default: the children go in a scrolling body (padding 18), with an optional title row and
// a footer (12/18, top --line). `bare`: the children are laid out as-is — the un-rebuilt
// screens' old inspectors bring their own scroll body and footer (R0 migration).

import type { ReactNode } from "react";

export default function SidePanel({
  title,
  foot,
  bare,
  className,
  children,
}: {
  title?: ReactNode;
  foot?: ReactNode;
  bare?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <aside className={["st-side", className].filter(Boolean).join(" ")}>
      {title != null && <div className="st-side-head">{title}</div>}
      {bare ? children : <div className="st-side-body">{children}</div>}
      {foot != null && <div className="st-side-foot">{foot}</div>}
    </aside>
  );
}
