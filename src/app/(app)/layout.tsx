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
import { DevModeProvider, useDevMode } from "@/lib/useDevMode";

function destOf(path: string): RailDest {
  if (path.startsWith("/bulk/")) return "batch";
  if (path.startsWith("/bulk")) return "bulk";
  if (path.startsWith("/board")) return "board";
  if (path.startsWith("/characters")) return "characters";
  if (path.startsWith("/carousels")) return "carousel";
  if (path.startsWith("/describe")) return "describe";
  if (path.startsWith("/history")) return "history";
  if (path.startsWith("/credits")) return "costs";
  return "studio";
}

// Pages mount only once the dev-mode flag answered (fail closed): Studio/Bulk
// mount effects (?reuse=, Board seeds, the templates fetch) must see the real
// flag, not a transient "off". The rail renders meanwhile.
function DevModeGate({ children }: { children: React.ReactNode }) {
  const { loaded } = useDevMode();
  if (!loaded) return <main aria-busy="true" />;
  return <>{children}</>;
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
    <DevModeProvider>
      <div className="rs-app">
        <RailShell active={destOf(pathname ?? "/")} />
        <DevModeGate>{children}</DevModeGate>
      </div>
    </DevModeProvider>
  );
}
