"use client";

// Describe — bare route since the R4 flip; /next/describe redirects here.
// Shell + auth live in (app)/layout.tsx.

import { Suspense } from "react";
import DescribeNext from "@/components/describe/DescribeNext";

export default function DescribePage() {
  return (
    <Suspense>
      <DescribeNext />
    </Suspense>
  );
}
