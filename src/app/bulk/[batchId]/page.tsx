"use client";

// Batch monitor — bare route since the R4 flip; /next/bulk/[id] redirects
// here.

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RailShell from "@/components/rail/RailShell";
import BatchMonitor from "@/components/bulk/BatchMonitor";

export default function BatchMonitorPage() {
  const router = useRouter();
  const { batchId } = useParams<{ batchId: string }>();

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!data.user) router.replace("/login");
      });
  }, [router]);

  return (
    <div className="rs-app">
      <RailShell active="batch" />
      <BatchMonitor batchId={batchId} />
    </div>
  );
}
