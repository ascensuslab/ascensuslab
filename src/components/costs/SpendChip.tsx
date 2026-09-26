"use client";

// The header's money chip (Stone .st-spend, REDESIGN_2026-09 §2), billing-mode aware: usd
// mode shows "$2.05 this week · Costs" (real app spend, last 7 days — Wan videos on the
// user's Atlas key are never in it); credits mode keeps the balance + Buy more.

import Link from "next/link";
import { BILLING_MODE, fmtUsd } from "@/lib/pricing";
import { useSpend } from "@/lib/useSpend";
import { useCredits } from "@/lib/useCredits";

function UsdChip() {
  const spend = useSpend();
  return (
    <span className="st-spend" title="app spend, last 7 days — Wan videos on your Atlas key are not in it">
      <b>{spend.loaded ? fmtUsd(spend.totalUsd) : "$—"}</b> <span className="d">this week ·</span>{" "}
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
