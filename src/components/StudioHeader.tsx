"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";

export default function StudioHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const { credits, displayName } = useCredits();

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  // Mounted once from the root layout (Phase 0) — persists across
  // navigations. Auth pages render without chrome.
  if (pathname.startsWith("/login") || pathname.startsWith("/auth")) return null;

  return (
    <header>
      <h1>
        <Link href="/">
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
        <Link href="/bulk" className={pathname.startsWith("/bulk") ? "active" : ""}>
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
