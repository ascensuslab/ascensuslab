"use client";

// Batch monitor — bare route since the R4 flip; /next/bulk/[id] redirects
// here. Shell + auth live in (app)/layout.tsx.

import { useParams } from "next/navigation";
import BatchMonitor from "@/components/bulk/BatchMonitor";

export default function BatchMonitorPage() {
  const { batchId } = useParams<{ batchId: string }>();
  return <BatchMonitor batchId={batchId} />;
}
