"use client";

// History — bare route since the R4 flip; /next/history redirects here.

import { Suspense, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import HistoryNext from "@/components/history/HistoryNext";

export default function HistoryPage() {
  const router = useRouter();

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!data.user) router.replace("/login");
      });
  }, [router]);

  return (
    <Suspense>
      <HistoryNext />
    </Suspense>
  );
}
