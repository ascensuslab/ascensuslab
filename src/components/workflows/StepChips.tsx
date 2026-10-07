"use client";

// A workflow's steps as chips (slice U1, 2026-10-07; CHANGES.md "Workflows library › Row"): `chips` already made, or
// `steps` + `names` turned into chips here (libraryView.stepChips — the steps that call a model by the model's name,
// consecutive LLM steps on one model folded "Gemini 3.8 Flash × 2", a workflow-as-step outlined, "→" between; a free step
// is never shown — FR, 2026-10-07, Daniel: "if it's free just don't display"; a workflow of free steps only: nothing).
// `line` = the phone's one line of text instead ("Gemini 3.8 Flash × 2 → Wan 3.0"). `ChipRow` is the row the library's
// rows draw.
// Exported for the Run sheet's header and the run view: `stepChips` / `chipLine` come with it.

import { StepChipLine } from "@/components/ui/StepChip";
import { chipLine, stepChips, type Names, type StepChipView, type StepLike } from "@/components/workflows/libraryView";

export { chipLine, stepChips };

/** the chips with "→" between — nothing at all for a workflow of free steps only */
export function ChipRow({ chips, className }: { chips: readonly StepChipView[]; className?: string }) {
  if (!chips.length) return null;
  return <StepChipLine chips={chips} className={className} />;
}

export default function StepChips({
  chips,
  steps,
  names,
  line,
  className,
}: {
  chips?: readonly StepChipView[];
  steps?: readonly StepLike[];
  names?: Names;
  /** one line of text (the phone row) */
  line?: boolean;
  className?: string;
}) {
  const list = chips ?? stepChips(steps ?? [], names);
  if (line) return list.length ? <span className={className}>{chipLine(list)}</span> : null;
  return <ChipRow chips={list} className={className} />;
}
