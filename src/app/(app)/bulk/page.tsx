"use client";

// Bulk staging — bare route since the R4 flip; /next/bulk redirects here.
// Shell + auth live in (app)/layout.tsx.

import BulkNext from "@/components/bulk/BulkNext";
import { PhoneGate } from "@/components/ui/DesktopOnly";

export default function BulkPage() {
  // desktop only at phone width (2026-09-27): the title + "Open this on a desktop"
  return (
    <PhoneGate title="Bulk">
      <BulkNext />
    </PhoneGate>
  );
}
