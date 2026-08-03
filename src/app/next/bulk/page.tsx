"use client";

// PREVIEW route: the redesigned Bulk staging screen. Legacy /bulk stays
// untouched until the R4 flip.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RailShell from "@/components/rail/RailShell";
import BulkNext from "@/components/bulk/BulkNext";

export default function BulkPreview() {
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
