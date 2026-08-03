"use client";

// Bulk staging — bare route since the R4 flip; /next/bulk redirects here.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RailShell from "@/components/rail/RailShell";
import BulkNext from "@/components/bulk/BulkNext";

export default function BulkPage() {
  const router = useRouter();

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!data.user) router.replace("/login");
      });
  }, [router]);

  return (
    <div className="rs-app">
      <RailShell active="bulk" />
      <BulkNext />
    </div>
  );
}
