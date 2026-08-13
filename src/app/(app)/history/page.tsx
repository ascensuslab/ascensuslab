"use client";

// History — bare route since the R4 flip; /next/history redirects here.
// Shell + auth live in (app)/layout.tsx.

import { Suspense } from "react";
import HistoryNext from "@/components/history/HistoryNext";

export default function HistoryPage() {
  return (
    <Suspense>
      <HistoryNext />
    </Suspense>
  );
}
