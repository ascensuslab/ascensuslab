"use client";

// PREVIEW route: the Costs page ($-transparency in usd billing mode; the
// designed packs page in credits mode). Legacy /credits stays untouched
// until the R4 flip.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import CostsNext from "@/components/costs/CostsNext";

export default function CostsPreview() {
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
