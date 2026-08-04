"use client";

// Imports — the social media Library (Phase S).

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ImportsNext from "@/components/imports/ImportsNext";

export default function ImportsPage() {
  const router = useRouter();

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!data.user) router.replace("/login");
      });
  }, [router]);

  return <ImportsNext />;
}
