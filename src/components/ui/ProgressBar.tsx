// The live progress bar: 2 px, `--m-ink` filling `--m-edge`; on media, white filling white at .3. It fills by a REAL
// number only (src/lib/progressView.ts): pct null and no sweep → nothing at all (never a bar that pretends). `sweep` =
// work under way without a number yet: the fast shimmer. Styles: hairline.css "PG1". Pure markup from its props.

import type { ReactNode } from "react";

export function ProgressBar({ pct, sweep = false, media = false, label }: {
  pct: number | null;
  sweep?: boolean;
  /** on a picture: white on white .3 */
  media?: boolean;
  /** the words (the accessible name; a tile's tooltip carries the same) */
  label?: string;
}) {
  if (pct === null && !sweep) return null;
  const w = sweep ? null : Math.round(Math.max(0, Math.min(100, pct ?? 0)));
  return (
    <span
      className={`pg-bar${media ? " media" : ""}${sweep ? " sweep" : ""}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      {...(w !== null ? { "aria-valuenow": w } : {})}
      {...(label ? { "aria-label": label } : {})}
      data-pct={w === null ? "sweep" : String(w)}
    >
      <span style={w === null ? undefined : { width: `${w}%` }} />
    </span>
  );
}

const NUM_RE = /(\d+(?:[:.]\d+)*(?:\s?%)?)/;
/** The words with every number set mono (tabular): "sampling 42 of 80 · 0:48". */
export function MonoNums({ text }: { text: string }): ReactNode {
  const parts = text.split(NUM_RE);
  return parts.map((p, i) => (i % 2 === 1 ? <span key={i} className="pg-n">{p}</span> : p));
}
