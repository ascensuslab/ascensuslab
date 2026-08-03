"use client";

// PREVIEW route: the redesigned Batch monitor. Legacy /bulk/[batchId] stays
// untouched until the R4 flip — both open the same batch.

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RailShell from "@/components/rail/RailShell";
import BatchMonitor from "@/components/bulk/BatchMonitor";

export default function BatchMonitorPreview() {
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
