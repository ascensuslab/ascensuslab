// The live progress bar (slice PG1, 2026-10-19) — Hairline's own element: 2 px, `--m-ink` filling `--m-edge`; on media
// (a blurred card, a tile) white filling white at .3 (the designer's on-media bar, as the clip's "uses 0:00–0:14" bar).
// It fills by a REAL number only (src/lib/progressView.ts: the Qwen worker's percent, the carousel's slides made of
// planned): pct null and no sweep → nothing at all (Wan, Seedance — never a bar that pretends). `sweep` = work under way
// without a number yet (the prompt being written): the fast shimmer. Width transitions 300 ms. Styles: hairline.css "PG1".
// Pure markup from its props; scripts/progress-golden.mts renders it.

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
