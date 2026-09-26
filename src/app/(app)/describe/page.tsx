"use client";

// Describe — bare route since the R4 flip; /next/describe redirects here.
// Shell + auth live in (app)/layout.tsx.

import { Suspense } from "react";
import DescribeNext from "@/components/describe/DescribeNext";
import { PhoneGate } from "@/components/ui/DesktopOnly";

export default function DescribePage() {
  return (
    // desktop only at phone width (2026-09-27): the title + "Open this on a desktop"
    <PhoneGate title="Describe">
      <Suspense>
        <DescribeNext />
      </Suspense>
    </PhoneGate>
  );
}
