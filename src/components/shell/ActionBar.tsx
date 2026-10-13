"use client";

// The phone's bottom action bar on task screens (U0 phone follow-up, 2026-10-12 — design/handoff-phone-2026-10-12/
// README.md "Bottom action bar"): 80 px (+ env(safe-area-inset-bottom)), padding 12px 16px 20px, the glass on a child
// span, a hairline on top. An optional 44 × 48 outlined secondary button (radius 6), then the primary: flex 1, 48 px,
// radius 6, --m-btn / --m-on-btn, 15/600; disabled at opacity .35. A screen that shows it hides the tab bar
// (useHideTabBar).
// The live label (actionLabel): the verb + its count + the price — "Queue 10 · ≈ $6.86", "Run · ≈ $0.76" — and NEVER a
// zero: nothing to act on reads just "Queue" / "Run" (a zero price is never displayed — the Hairline rule).

import type { ReactNode } from "react";
import { fmtUsd, fmtUsdFlat } from "@/lib/pricing";

/** A price as the bar shows it: cents (two decimals) from a cent up, the sub-cent tail below. */
export function actionPrice(usd: number): string {
  return usd >= 0.01 ? fmtUsdFlat(usd) : fmtUsd(usd);
}

/** The primary's live label. `count` = the items it acts on (omit for a single run); `usd` = the price (≈ unless
 *  `exact`). A zero count reads the verb alone; a zero / unknown price is left out. */
export function actionLabel(verb: string, count?: number | null, usd?: number | null, exact = false): string {
  if (count === 0) return verb;
  const head = count != null && count > 0 ? `${verb} ${count}` : verb;
  if (usd == null || !Number.isFinite(usd) || usd <= 0) return head;
  return `${head} · ${exact ? "" : "≈ "}${actionPrice(usd)}`;
}

export default function ActionBar({ primary, secondary }: {
  primary: { verb: string; count?: number | null; usd?: number | null; exact?: boolean; disabled?: boolean; onClick?: () => void };
  /** the optional outlined 44 × 48 button (an icon; its label is the accessible name) */
  secondary?: { label: string; icon: ReactNode; onClick?: () => void; disabled?: boolean };
}) {
  return (
    <div className="hl-abar" role="toolbar" aria-label="Actions">
      <span className="hl-glass up" aria-hidden="true" />
      {secondary && (
        <button type="button" className="sec" aria-label={secondary.label} title={secondary.label} disabled={secondary.disabled} onClick={secondary.onClick}>
          {secondary.icon}
        </button>
      )}
      <button type="button" className="pri" disabled={primary.disabled} onClick={primary.onClick}>
        {actionLabel(primary.verb, primary.count, primary.usd, primary.exact)}
      </button>
    </div>
  );
}
