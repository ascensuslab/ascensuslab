"use client";

// Job-state pill — sheet.css .rs-status. The ONLY place green/red may appear
// (design rule: colour = job state, nothing else). 5px currentColor dot + label.

import type { ReactNode } from "react";

export type PillState = "done" | "running" | "queued" | "failed";

export default function StatusPill({
  state,
  children,
}: {
  state: PillState;
  children?: ReactNode;
}) {
  return (
    <span className={`rs-status ${state}`}>
      <i />
      {children ?? state}
    </span>
  );
}
