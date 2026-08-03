"use client";

// Describe — bare route since the R4 flip; /next/describe redirects here.

import { Suspense, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import DescribeNext from "@/components/describe/DescribeNext";

export default function DescribePage() {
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
      <DescribeNext />
    </Suspense>
  );
}
