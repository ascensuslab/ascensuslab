"use client";

// ONE shell for every app route (2026-08-13; Stone since 2026-09-26): the dock mounts once
// and stops remounting per navigation, and each page renders into the main panel
// (<main class="st-panel">) — its body directly, its right-hand panel through <SidePanel>.
//
// Split out of the (app) layout on 2026-09-26: the layout is now a server component that
// checks the user and reads the Atlas key meta in one server pass, and hands it in here. So the
// provider starts with the real answer — no mount fetch, no client-side getUser (middleware.ts
// gates every request; the layout redirects as a belt-and-braces). The dev-mode provider that
// sat here went with the image pipeline (2026-09-26); the Board and Describe destinations went
// with those pages (Daniel's decision, 2026-10-06).

import { usePathname } from "next/navigation";
import Dock, { type RailDest } from "@/components/rail/Dock";
import { RunSheet } from "@/components/run/RunSheet";
import { ToastHost } from "@/components/ui/feedback";
import { KeyMetaProvider } from "@/components/rail/AccountPopover";
import type { KeyState } from "@/lib/atlasKeys";

/** The dock item a path lights (exported for the Models page golden). */
export function destOf(path: string): RailDest {
  // the Workflows UI (2026-10-08, design/handoff-workflows-2026-10-07): the Feed, the library + editor, the runs
  if (path.startsWith("/feed")) return "feed";
  if (path.startsWith("/workflows")) return "workflows";
  if (path.startsWith("/runs")) return "runs";
  if (path.startsWith("/bulk/")) return "batch";
  if (path.startsWith("/bulk")) return "bulk";
  if (path.startsWith("/characters")) return "characters";
  if (path.startsWith("/history")) return "history";
  if (path.startsWith("/models")) return "models";
  if (path.startsWith("/trending")) return "trending";
  if (path.startsWith("/agent")) return "agent";
  if (path.startsWith("/credits")) return "costs";
  return "studio";
}

export default function AppShell({ initialKeyMeta, children }: {
  /** The Atlas key state as the server read it (on error: no keys). */
  initialKeyMeta: KeyState;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <KeyMetaProvider initial={initialKeyMeta}>
      <div className="st-app">
        <Dock active={destOf(pathname ?? "/")} />
        <main className="st-panel">{children}</main>
        {/* the ONE Run sheet (every surface opens it through useRunSheet) and the ONE toast host — mounted once here,
            2026-10-08; the pages that carried their own ToastHost lost it (two hosts show every toast twice) */}
        <RunSheet />
        <ToastHost />
      </div>
    </KeyMetaProvider>
  );
}
