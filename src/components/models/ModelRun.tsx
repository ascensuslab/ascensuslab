"use client";

// The run column (2026-10-07, docs/MODELS.md §5 "As built — F"; CHANGES.md "Models › Estimate", the look Models.dc.html):
// the Studio's .st-run geometry, 196 px, a line on its left. "N price tiers" with the tier the estimate matched lit
// (from the estimate route's `row`), then — at the bottom — the cost in 16 px mono ("≈ " when the tier is an estimate,
// "≤ " when the length is smart), the note "1080P · Sound enabled · $0.143 / s × 5 s" and "on your key"; while Run
// cannot go, the reasons REPLACE the note, in the design's order (modelsView.blockedReasons: Pick a model · Fill in
// <labels> · No key saved · add one in Costs › Keys) — a reason is a button (the page shows where it is fixed: the key
// reason opens the key dialog). "Run ⌘⏎" always at the bottom, at .45 while blocked.
// Phone (1c): the cost and the first reason (else the note) and Run, pinned above the tab bar.
// Presentational; renders on the server too (the golden).

import type { CatalogModel, ModelEstimate } from "@/lib/models/types";
import { WORDS, costView, tierHead, tierRows, type FormValues } from "@/components/models/modelsView";

export default function ModelRun({
  model,
  picked,
  estimate,
  values,
  reasons,
  onRun,
  onReason,
  phone,
}: {
  /** the picked model with its inputs (null: none picked, or its inputs still being read) */
  model: CatalogModel | null;
  /** a model is picked */
  picked: boolean;
  estimate: ModelEstimate | null;
  values: FormValues;
  /** blockedReasons(); [] = Run goes */
  reasons: readonly string[];
  onRun: () => void;
  onReason: (reason: string) => void;
  phone?: boolean;
}) {
  const tiers = tierRows(model, estimate);
  const { big, note } = costView(model, estimate, values);
  const blocked = reasons.length > 0 || !model;
  const cost = picked ? big : "—";

  if (phone) {
    const line = reasons.length ? reasons[0] : note ? `${note} · ${WORDS.onKey}` : WORDS.onKey;
    return (
      <div className="md-pbar">
        <div className="c">
          <span className="b num">{cost}</span>
          {reasons.length ? (
            <button type="button" className="l why" onClick={() => onReason(reasons[0])}>
              {line}
            </button>
          ) : (
            <span className="l">{line}</span>
          )}
        </div>
        <button type="button" className="st-primary md-pgo" aria-disabled={blocked || undefined} title={reasons[0]} onClick={onRun}>
          Run
        </button>
      </div>
    );
  }

  return (
    <div className="st-run md-run">
      {tiers.length > 0 && <span className="md-tierh">{tierHead(tiers.length)}</span>}
      <div className="md-tiers">
        {tiers.map((t, i) => (
          <div key={`${t.label}-${i}`} className={`md-tier${t.on ? " on" : ""}`} title={t.full} aria-current={t.on || undefined}>
            <span className="l">{t.label}</span>
            <span className="p num">{t.price}</span>
          </div>
        ))}
      </div>
      <span className="md-cost num">{cost}</span>
      <div className="md-lines">
        {reasons.length > 0 ? (
          reasons.map((r) => (
            <button key={r} type="button" className="why" onClick={() => onReason(r)}>
              {r}
            </button>
          ))
        ) : (
          <>
            {note && <span>{note}</span>}
            <span className="k">{WORDS.onKey}</span>
          </>
        )}
      </div>
      <button type="button" className="st-primary md-go" aria-disabled={blocked || undefined} title={reasons[0]} onClick={onRun}>
        Run <span className="k">⌘⏎</span>
      </button>
    </div>
  );
}
