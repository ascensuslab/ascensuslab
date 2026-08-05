"use client";

// Models — bundles of a character's media (design drop 9).

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ModelsNext from "@/components/models/ModelsNext";

export default function ModelsPage() {
  const router = useRouter();

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!data.user) router.replace("/login");
      });
  }, [router]);

  return <ModelsNext />;
}
