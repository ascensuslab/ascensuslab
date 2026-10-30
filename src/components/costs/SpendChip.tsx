"use client";

// The header's money chip (Stone .st-spend, REDESIGN_2026-09 §2), billing-mode aware: usd
// mode shows "$2.05 this week · Costs" — since 2026-09-26 the COMBINED last 7 days (Daniel: "the total combined");
// PK1 (2026-10-30): every part of it is on the user's own keys (Atlas Cloud · OpenRouter · RunPod — Costs breaks it
// down per provider); credits mode keeps the balance + Buy more.

import Link from "next/link";
import { BILLING_MODE, fmtUsd } from "@/lib/pricing";
import { useSpend } from "@/lib/useSpend";
import { useCredits } from "@/lib/useCredits";

function UsdChip() {
  const spend = useSpend();
  return (
    <span
      className="st-spend"
      data-usd={spend.loaded ? spend.combinedUsd : undefined}
      title={spend.loaded ? `last 7 days: ${fmtUsd(spend.combinedUsd)} on your keys` : "last 7 days: on your keys"}
    >
      <b>{spend.loaded ? fmtUsd(spend.combinedUsd) : "$—"}</b> <span className="d">this week ·</span>{" "}
      <Link href="/credits">Costs</Link>
    </span>
  );
}

function CreditsChip() {
  const { credits } = useCredits();
  return (
    <span className="st-spend">
      <b>{credits ?? "—"}</b> <span className="d">credits ·</span> <Link href="/credits">Buy more</Link>
    </span>
  );
}

export default function SpendChip() {
  return BILLING_MODE === "usd" ? <UsdChip /> : <CreditsChip />;
}
