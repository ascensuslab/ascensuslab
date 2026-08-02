"use client";

// The Studio+Bulk shell (Phase C): BOTH workspaces stay mounted for the whole
// session — the inactive one is display:none — so settings, staged uploads,
// in-flight cards and Realtime subscriptions survive tab switches. The tab is
// synced to the URL (/ vs /bulk) with history.pushState so bookmarks and the
// back button behave; Next never navigates between the two, which is exactly
// why nothing unmounts. Header links drive this via src/lib/shell-tabs.

import { useEffect, useRef, useState } from "react";
import StudioWorkspace from "@/components/StudioWorkspace";
import BulkWorkspace from "@/components/BulkWorkspace";
import { registerShell, announceShellTab, type ShellTab } from "@/lib/shell-tabs";

export default function AppShell({ initialTab }: { initialTab: ShellTab }) {
  const [tab, setTab] = useState<ShellTab>(initialTab);
  const rootRef = useRef<HTMLDivElement>(null);

  function activate(next: ShellTab, push: boolean) {
    setTab(next);
    announceShellTab(next);
    if (push) window.history.pushState({}, "", next === "bulk" ? "/bulk" : "/");
    // A hidden pane must not keep playing media.
    requestAnimationFrame(() => {
      rootRef.current
        ?.querySelectorAll<HTMLVideoElement>('[data-pane][data-hidden="true"] video')
        .forEach((v) => v.pause());
    });
  }

  useEffect(() => {
    announceShellTab(initialTab);
    const unregister = registerShell((t) => activate(t, true));
    const onPop = () => {
      activate(window.location.pathname.startsWith("/bulk") ? "bulk" : "studio", false);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      unregister();
      window.removeEventListener("popstate", onPop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // display:contents keeps the visible pane transparent to the body's flex
  // layout — the workspaces render exactly as they did as standalone pages.
  return (
    <div ref={rootRef} style={{ display: "contents" }}>
      <div
        data-pane="studio"
        data-hidden={tab !== "studio"}
        style={{ display: tab === "studio" ? "contents" : "none" }}
      >
        <StudioWorkspace />
      </div>
      <div
        data-pane="bulk"
        data-hidden={tab !== "bulk"}
        style={{ display: tab === "bulk" ? "contents" : "none" }}
      >
        <BulkWorkspace />
      </div>
    </div>
  );
}
