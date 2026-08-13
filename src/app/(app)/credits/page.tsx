"use client";

// Costs ($-transparency in usd billing mode; the designed packs page in
// credits mode) — bare route since the R4 flip. Shell + auth live in
// (app)/layout.tsx.

import CostsNext from "@/components/costs/CostsNext";

export default function CostsPage() {
  return <CostsNext />;
}
