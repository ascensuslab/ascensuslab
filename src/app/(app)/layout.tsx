"use client";

// ONE shell for every app route (2026-08-13; Stone since 2026-09-26): the dock mounts once
// and stops remounting per navigation, the client auth check runs once instead of per page,
// and each page renders into the main panel (<main class="st-panel">) — its body directly,
// its right-hand panel through <SidePanel>. (Server-side gating is middleware.ts — this is
// the same belt-and-braces client check the pages used to duplicate.) Login/signup/auth live
// outside this group and keep their own chrome.

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Dock, { type RailDest } from "@/components/rail/Dock";
import { KeyMetaProvider } from "@/components/rail/AccountPopover";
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
// flag, not a transient "off". The dock renders meanwhile.
function DevModeGate({ children }: { children: React.ReactNode }) {
  const { loaded } = useDevMode();
  if (!loaded) return <div aria-busy="true" />;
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
      <KeyMetaProvider>
        <div className="st-app">
          <Dock active={destOf(pathname ?? "/")} />
          <main className="st-panel">
            <DevModeGate>{children}</DevModeGate>
          </main>
        </div>
      </KeyMetaProvider>
    </DevModeProvider>
  );
}
