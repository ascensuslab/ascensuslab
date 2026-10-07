"use client";

// One step of a workflow as a chip (slice U1, 2026-10-07; the designer's handoff
// design/handoff-workflows-2026-10-07/CHANGES.md "Workflows library › Row", the look Workflows Library.dc.html): a step
// that calls a model sits on `--surface-3` by the MODEL'S NAME ("Gemini 3.8 Flash", "Wan 3.0", "Nano Banana 2 × n"); a
// workflow used as a step is outlined ("Video · Wan 3.0"). A free step has no chip (FR, 2026-10-07 — Daniel: "if it's
// free just don't display").
// `StepChipLine` = the chips with "→" between. Styled inline on the Stone tokens so any surface can use it (the library,
// the Run sheet's header, the run view) without loading a page's stylesheet; `className` reaches each chip for a page's
// own sizes (`.st-stepchip` + `.model` / `.workflow`). The words come from libraryView.stepChips.

import { Fragment, type CSSProperties, type ReactNode } from "react";

export type StepChipKind = "model" | "workflow";

const BASE: CSSProperties = {
  height: 22,
  boxSizing: "border-box",
  borderRadius: "var(--r-pill)",
  fontSize: 12,
  display: "inline-flex",
  alignItems: "center",
  whiteSpace: "nowrap",
  flex: "none",
};
const LOOK: Record<StepChipKind, CSSProperties> = {
  model: { ...BASE, padding: "0 9px", background: "var(--surface-3)", color: "var(--text)" },
  workflow: { ...BASE, padding: "0 9px", background: "var(--surface-3)", color: "var(--text)", boxShadow: "inset 0 0 0 1px var(--line-strong)" },
};

export default function StepChip({ kind, className, children }: { kind: StepChipKind; className?: string; children: ReactNode }) {
  return (
    <span className={["st-stepchip", kind, className].filter(Boolean).join(" ")} style={LOOK[kind]}>
      {children}
    </span>
  );
}

const ARROW: CSSProperties = { fontSize: 11, color: "var(--text-3)", flex: "none" };
const LINE: CSSProperties = { display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", minWidth: 0 };

/** the chips in a line, "→" between them */
export function StepChipLine({ chips, className }: { chips: readonly { text: string; kind: StepChipKind }[]; className?: string }) {
  return (
    <span className={["st-stepchips", className].filter(Boolean).join(" ")} style={LINE}>
      {chips.map((c, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <span style={ARROW} aria-hidden>
              →
            </span>
          )}
          <StepChip kind={c.kind}>{c.text}</StepChip>
        </Fragment>
      ))}
    </span>
  );
}
