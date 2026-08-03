"use client";

// Top-bar money chip, billing-mode aware (Daniel's 2026-08-03 pivot): usd
// mode shows real spend this week + a Costs link; credits mode restores the
// legacy balance + Buy more. Shared by every rs top bar.

import Link from "next/link";
import { BILLING_MODE, fmtUsd } from "@/lib/pricing";
import { useSpend } from "@/lib/useSpend";
import { useCredits } from "@/lib/useCredits";

function UsdChip() {
  const spend = useSpend();
  return (
    <>
      <span className="rs-credits rs-mono" title="real GPU + describe spend, last 7 days">
        <b>{spend.loaded ? fmtUsd(spend.totalUsd) : "$—"}</b> this week
      </span>
      <Link href="/next/credits" style={{ fontSize: "var(--rs-t-small)" }}>
        Costs
      </Link>
    </>
  );
}

function CreditsChip() {
  const { credits } = useCredits();
  return (
    <>
      <span className="rs-credits rs-mono">
        <b>{credits ?? "—"}</b> credits
      </span>
      <Link href="/credits" style={{ fontSize: "var(--rs-t-small)" }}>
        Buy more
      </Link>
    </>
  );
}

export default function SpendChip() {
  return BILLING_MODE === "usd" ? <UsdChip /> : <CreditsChip />;
}
