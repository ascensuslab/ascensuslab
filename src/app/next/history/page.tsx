"use client";

// PREVIEW route: the redesigned History screen. Legacy /history stays
// untouched until the R4 flip.

import { Suspense, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import HistoryNext from "@/components/history/HistoryNext";

export default function HistoryPreview() {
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
