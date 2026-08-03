"use client";

// Costs ($-transparency in usd billing mode; the designed packs page in
// credits mode) — bare route since the R4 flip.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import CostsNext from "@/components/costs/CostsNext";

export default function CostsPage() {
  const router = useRouter();

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!data.user) router.replace("/login");
      });
  }, [router]);

  return <CostsNext />;
}
