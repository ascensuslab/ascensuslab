"use client";

// Bulk staging — bare route since the R4 flip; /next/bulk redirects here.
// Shell + auth live in (app)/layout.tsx.

import BulkNext from "@/components/bulk/BulkNext";

export default function BulkPage() {
  return <BulkNext />;
}
