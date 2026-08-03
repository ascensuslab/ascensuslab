"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { requestShellTab, watchShellTab, type ShellTab } from "@/lib/shell-tabs";

export default function StudioHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const { credits, displayName } = useCredits();

  // Studio ↔ Bulk switch inside the mounted AppShell (no navigation, no
  // state loss); pushState doesn't update usePathname, so active styling
  // follows the shell's announcements while a shell is up.
  const [shellTab, setShellTab] = useState<ShellTab | null>(null);
  useEffect(() => watchShellTab((t) => setShellTab(t)), []);

  const onShellRoute = pathname === "/" || pathname.startsWith("/bulk");
  const activeTab: ShellTab | null = onShellRoute
    ? (shellTab ?? (pathname.startsWith("/bulk") ? "bulk" : "studio"))
    : null;

  function goTab(t: ShellTab) {
    if (!requestShellTab(t)) router.push(t === "bulk" ? "/bulk" : "/");
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  // Mounted once from the root layout (Phase 0) — persists across
  // navigations. Auth pages render without chrome; /next is the redesign
  // preview, which brings its own nav rail.
  if (
    pathname.startsWith("/login") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/next")
  )
    return null;

  return (
    <header>
      <h1>
        <Link
          href="/"
          onClick={(e) => {
            e.preventDefault();
            goTab("studio");
          }}
        >
          Realstagram<span className="brand-dot">·</span>studio
        </Link>
      </h1>
      <span className="tag">krea2 · runpod serverless · r2</span>
      <nav className="header-nav">
        <Link
          href="/credits"
          className={`credits ${pathname === "/credits" ? "active" : ""}`}
          title="your credits"
        >
          <b>{credits ?? "—"}</b> credits
        </Link>
        <Link
          href="/bulk"
          className={activeTab === "bulk" ? "active" : ""}
          onClick={(e) => {
            e.preventDefault();
            goTab("bulk");
          }}
        >
          Bulk
        </Link>
        <Link href="/describe" className={pathname === "/describe" ? "active" : ""}>
          Describe
        </Link>
        <Link href="/history" className={pathname === "/history" ? "active" : ""}>
          History
        </Link>
        <span className="who">{displayName}</span>
        <button type="button" onClick={signOut}>
          Sign out
        </button>
      </nav>
    </header>
  );
}
