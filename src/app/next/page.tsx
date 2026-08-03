"use client";

// PREVIEW route for the Studio redesign (design 3a "Gallery"). Real users
// keep the old studio at / — this page is where the new one is built and
// E2E'd; the R4 flip swaps it into / and redirects this route home.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RailShell from "@/components/rail/RailShell";
import StudioNext from "@/components/studio/StudioNext";

export default function StudioNextPreview() {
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
