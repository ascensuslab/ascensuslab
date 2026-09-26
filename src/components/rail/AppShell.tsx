"use client";

// ONE shell for every app route (2026-08-13; Stone since 2026-09-26): the dock mounts once
// and stops remounting per navigation, and each page renders into the main panel
// (<main class="st-panel">) — its body directly, its right-hand panel through <SidePanel>.
//
// Split out of the (app) layout on 2026-09-26: the layout is now a server component that
// checks the user, reads the dev-mode flag and the Atlas key meta in one server pass, and
// hands both in here. So the providers start with the real answers — no mount fetches, no
// "hold the page until dev mode answered" gate, no client-side getUser (middleware.ts gates
// every request; the layout redirects as a belt-and-braces).

import { usePathname } from "next/navigation";
import Dock, { type RailDest } from "@/components/rail/Dock";
import { KeyMetaProvider } from "@/components/rail/AccountPopover";
import type { KeyMeta } from "@/components/ui/AtlasKeyPanel";
import { DevModeProvider, type DevModeFlag } from "@/lib/useDevMode";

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

export default function AppShell({ initialDevMode, initialKeyMeta, children }: {
  /** The dev-mode flag as the server read it (fail closed: {allowed:false, on:false}). */
  initialDevMode: DevModeFlag;
  /** The Atlas key status as the server read it (on error: not set). */
  initialKeyMeta: KeyMeta;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <DevModeProvider initial={initialDevMode}>
      <KeyMetaProvider initial={initialKeyMeta}>
        <div className="st-app">
          <Dock active={destOf(pathname ?? "/")} />
          <main className="st-panel">{children}</main>
        </div>
      </KeyMetaProvider>
    </DevModeProvider>
  );
}
