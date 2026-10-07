"use client";

// One step cell of a run view row (slice U3, 2026-10-07 — CHANGES.md "Run view", `.st-mrow` line 2): a 24 px pill per
// step that takes time or money — the step's own title, its model after a "·" ("Who is who · Gemini 3.8 Flash"), then
// the time in mono ("✓ 0:06"; running = the live clock inside a 1.5 px --text ring; failed --bad-soft + --bad "✕ 0:05";
// skipped outlined --text-3). A free step (a helper, a script) has no cell unless it failed (FR, 2026-10-07 — Daniel: "if
// it's free just don't display"). `short` (the phone's 22 px cards) drops the model. The words come from
// runModel.cellsOf. With `onPick` (RAW, slice S4a) a cell is a button: the item opens with that step's "what went in /
// what came out" unfolded.

import type { CSSProperties } from "react";
import { StepChipLine } from "@/components/ui/StepChip";
import type { Cell } from "@/components/runs/runModel";

export default function StepCell({ c, short, onPick }: { c: Cell; short?: boolean; onPick?: () => void }) {
  const title = [c.model ? `${c.name} · ${c.model}` : c.name, c.count, c.time].filter(Boolean).join(" ");
  const inner = (
    <>
      <span className="nm">{c.name}</span>
      {c.model && !short && <span className="md">· {c.model}</span>}
      {c.count && <span className="num">{c.count}</span>}
      {c.time && <span className="num">{c.time}</span>}
    </>
  );
  const cls = `st-rv-cell ${c.tone}${short ? " sm" : ""}`;
  if (onPick)
    return (
      <button type="button" className={`${cls} pick`} title={title} data-row-stop="" onClick={onPick}>
        {inner}
      </button>
    );
  return (
    <span className={cls} title={title}>
      {inner}
    </span>
  );
}

/** a row of cells (wraps); `onPick`: a cell opens the item on that step */
export function StepCells({ cells, short, onPick }: { cells: Cell[]; short?: boolean; onPick?: (key: string | null) => void }) {
  return (
    <span className="st-rv-cells">
      {cells.map((c) => (
        <StepCell key={c.key} c={c} short={short} onPick={onPick ? () => onPick(c.key) : undefined} />
      ))}
    </span>
  );
}

/** History › Runs / the Runs list: the definition's steps as chips — slice U1's StepChip (`StepChipLine`, "→"
 *  between): the steps that take time or money in the run view's words ("Gemini 3.8 Flash × 2" → "Wan 3.0"); the free
 *  steps are not shown (FR) — a workflow of free steps only: no row. Styled inline by StepChip (History loads no
 *  runs.css). */
const ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", minWidth: 0, marginTop: 4 };
export function StepChipRow({ chips }: { chips: string[] }) {
  if (!chips.length) return null;
  return (
    <span className="st-rv-chips" style={ROW}>
      <StepChipLine chips={chips.map((text) => ({ text, kind: "model" as const }))} />
    </span>
  );
}
