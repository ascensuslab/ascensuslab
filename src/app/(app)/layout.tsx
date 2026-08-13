"use client";

// ONE shell for every app route (2026-08-13): the rail mounts once and stops
// remounting per navigation, the client auth check runs once instead of per
// page, and each page renders only its own columns into the .rs-app grid.
// (Server-side gating is middleware.ts — this is the same belt-and-braces
// client check the pages used to duplicate.) Login/signup/auth live outside
// this group and keep their own chrome.

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import RailShell, { type RailDest } from "@/components/rail/RailShell";

function destOf(path: string): RailDest {
  if (path.startsWith("/bulk/")) return "batch";
  if (path.startsWith("/bulk")) return "bulk";
  if (path.startsWith("/imports")) return "imports";
  if (path.startsWith("/carousels")) return "carousel";
  if (path.startsWith("/describe")) return "describe";
  if (path.startsWith("/history")) return "history";
  if (path.startsWith("/credits")) return "costs";
  return "studio";
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!data.user) router.replace("/login");
      });
  }, [router]);

  return (
    <div className="rs-app">
      <RailShell active={destOf(pathname ?? "/")} />
      {children}
    </div>
  );
}
