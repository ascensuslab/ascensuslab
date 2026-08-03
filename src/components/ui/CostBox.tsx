"use client";

// Cost preflight box — sheet.css .rs-cost (+ .short for the 402 state, which
// should come with a disabled primary CTA).

import type { ReactNode } from "react";

export default function CostBox({
  what,
  cost,
  balanceLeft,
  balanceRight,
  short,
}: {
  /** e.g. "4 × 1288×1712 · turbo" */
  what: ReactNode;
  /** e.g. "16 cr" — or "short 40 cr" when short */
  cost: ReactNode;
  /** e.g. "balance 1,240" */
  balanceLeft: ReactNode;
  /** e.g. "→ 1,224" */
  balanceRight: ReactNode;
  short?: boolean;
}) {
  return (
    <div className={`rs-cost ${short ? "short" : ""}`}>
      <div className="a">
        <span>{what}</span>
        <span>{cost}</span>
      </div>
      <div className="b">
        <span>{balanceLeft}</span>
        <span>{balanceRight}</span>
      </div>
    </div>
  );
}
