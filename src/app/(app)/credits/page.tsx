"use client";

// Costs `/credits` (slice U2, 2026-10-12 — Hairline README §9; opened from the account menu). The page is
// src/components/costs/CostsNext.tsx; its stylesheet is loaded here (the pure goldens import the components, tsx loads
// no CSS). Shell + auth live in (app)/layout.tsx.

import CostsNext from "@/components/costs/CostsNext";
import "@/components/costs/costs.css";

export default function CostsPage() {
  return <CostsNext />;
}
