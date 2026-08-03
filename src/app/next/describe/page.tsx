"use client";

// PREVIEW route: the redesigned Describe screen. Legacy /describe stays
// untouched until the R4 flip.

import { Suspense, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import DescribeNext from "@/components/describe/DescribeNext";

export default function DescribePreview() {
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
