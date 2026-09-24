"use client";

// Billing-mode-aware cost preflight: usd mode shows the real-dollar estimate
// (RunPod list price; the credit charge still runs server-side underneath),
// credits mode renders the classic balance math unchanged. A `byok` item
// (Wan 3.0 video on the user's own Atlas key, like carousels) is never app
// spend or credits: it shows the Atlas estimate in either mode.

import type { ReactNode } from "react";
import CostBox from "@/components/ui/CostBox";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd, fmtUsdFlat } from "@/lib/pricing";

export default function BillingCostBox({
  what,
  count,
  video,
  totalCredits,
  credits,
  byok,
}: {
  /** e.g. "4 × 1288×1712 · raw" */
  what: ReactNode;
  /** number of renders */
  count: number;
  video?: boolean;
  /** total credit charge (credits mode math + the internal short check) */
  totalCredits: number;
  /** current balance (null while loading) */
  credits: number | null;
  /** billed by Atlas to the user's own key: the estimate + a right-hand note */
  byok?: { usd: number; note: ReactNode };
}) {
  const total = totalCredits;
  const balance = credits ?? 0;
  const short = credits !== null && balance < total;

  if (byok) {
    return (
      <CostBox
        what={what}
        cost={`≈ ${fmtUsdFlat(byok.usd)}`}
        balanceLeft="on your Atlas key"
        balanceRight={byok.note}
      />
    );
  }

  if (BILLING_MODE === "credits") {
    return (
      <CostBox
        what={what}
        cost={short ? `short ${(total - balance).toLocaleString()} cr` : `${total.toLocaleString()} cr`}
        balanceLeft={`balance ${credits?.toLocaleString() ?? "—"}`}
        balanceRight={short ? `needs ${total.toLocaleString()}` : `→ ${(balance - total).toLocaleString()}`}
        short={short}
      />
    );
  }

  const est = count * (video ? estVideoUsd() : estImageUsd());
  return (
    <CostBox
      what={what}
      cost={`≈ ${fmtUsd(est)}`}
      balanceLeft="runpod list price · gpu time only"
      balanceRight={short ? "internal balance low — top up" : "failed runs $0"}
      short={short}
    />
  );
}
