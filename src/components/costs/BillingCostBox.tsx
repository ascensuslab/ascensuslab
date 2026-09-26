"use client";

// Billing-mode-aware cost preflight: usd mode shows the real-dollar estimate
// (RunPod list price; the credit charge still runs server-side underneath),
// credits mode renders the classic balance math unchanged. Image renders only (the dev-mode Image
// panel and Bulk's images / frames footer) since the Stone redesign: Wan video prices itself in the
// bar's run column, on the user's Atlas key.

import type { ReactNode } from "react";
import CostBox from "@/components/ui/CostBox";
import { BILLING_MODE, estImageUsd, fmtUsd } from "@/lib/pricing";

export default function BillingCostBox({
  what,
  count,
  totalCredits,
  credits,
}: {
  /** e.g. "4 × 1288×1712 · raw" */
  what: ReactNode;
  /** number of renders */
  count: number;
  /** total credit charge (credits mode math + the internal short check) */
  totalCredits: number;
  /** current balance (null while loading) */
  credits: number | null;
}) {
  const total = totalCredits;
  const balance = credits ?? 0;
  const short = credits !== null && balance < total;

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

  const est = count * estImageUsd();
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
