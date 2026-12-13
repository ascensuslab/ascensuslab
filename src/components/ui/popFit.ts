// Where a popup that stands for a form control (AnchoredPop's `fit`) goes: under its anchor when it fits whole, else on the
// side with more room, its height held to that room (the list scrolls inside). Pure — scripts/native-export-golden.mts.

export type PopFit = { top: number; maxHeight: number };

export function popFitOf({ anchorTop, anchorBottom, natural, tallest, viewport, gap = 4, margin = 8 }: {
  anchorTop: number;
  anchorBottom: number;
  /** the popup's whole height, nothing held back */
  natural: number;
  /** never taller than this */
  tallest: number;
  viewport: number;
  gap?: number;
  margin?: number;
}): PopFit {
  const below = viewport - margin - (anchorBottom + gap);
  const above = anchorTop - gap - margin;
  const want = Math.min(natural, tallest);
  if (want <= below || below >= above) return { top: anchorBottom + gap, maxHeight: Math.max(0, Math.min(tallest, below)) };
  const maxHeight = Math.max(0, Math.min(tallest, above));
  return { top: anchorTop - gap - Math.min(want, maxHeight), maxHeight };
}
