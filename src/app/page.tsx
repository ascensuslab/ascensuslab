"use client";

// The Studio (design 3a "Gallery") — home since the R4 flip; /next
// redirects here.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RailShell from "@/components/rail/RailShell";
import StudioNext from "@/components/studio/StudioNext";

export default function StudioPage() {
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
      <RailShell active="studio" />
      <StudioNext />
    </div>
  );
}
