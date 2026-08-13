"use client";

// The 54px nav rail from design 3a (README §Column 1 + Addendum 02).
// PREVIEW PHASE: only the /next route renders this; ST points at /next and
// the other items jump out to the legacy pages. At the R4 flip the rail
// replaces StudioHeader app-wide and ST/BK adopt the shell-tab interception.
//
// Bottom slot: the tri-state theme toggle (AU follows OS · LT · DK — faint
// while following, filled when overridden), then the avatar with a minimal
// account popover (credits · buy · sign out).

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { useSpend } from "@/lib/useSpend";
import { BILLING_MODE, fmtUsd } from "@/lib/pricing";
import { useTheme } from "@/lib/theme";

// "costs" has no rail item (reached via the top-bar chip / avatar popover) —
// passing it just means nothing highlights.
export type RailDest =
  | "studio"
  | "bulk"
  | "batch"
  | "imports"
  | "carousel"
  | "describe"
  | "history"
  | "costs";

// LB sits between ST and BK (design drop 8): source material comes in (LB),
// then gets run (BK/BT).
const ITEMS: { dest: RailDest; label: string; title: string; href: string | null }[] = [
  { dest: "studio", label: "ST", title: "Studio", href: "/" },
  { dest: "imports", label: "LB", title: "Library — imported social media", href: "/imports" },
  { dest: "carousel", label: "CR", title: "Carousels — one photo becomes a four-slide set", href: "/carousels" },
  { dest: "bulk", label: "BK", title: "Bulk", href: "/bulk" },
  { dest: "batch", label: "BT", title: "Batch monitor — open a batch from Bulk", href: null },
  { dest: "describe", label: "DS", title: "Describe", href: "/describe" },
  { dest: "history", label: "HS", title: "History", href: "/history" },
];

// Only mounted while the popover is open in usd mode — keeps the spend
// queries off every rail render.
function PopSpendLine() {
  const spend = useSpend();
  return (
    <span className="rs-mono cr">
      <b>{spend.loaded ? fmtUsd(spend.totalUsd) : "$—"}</b> this week
    </span>
  );
}

const TOGGLE_LABEL = { system: "AU", light: "LT", dark: "DK" } as const;
const TOGGLE_TITLE = {
  system: "Theme: follows system — click to override",
  light: "Theme: light — click for dark",
  dark: "Theme: dark — click to follow system",
} as const;

export default function RailShell({ active }: { active: RailDest }) {
  const router = useRouter();
  const { credits, displayName, email } = useCredits();
  const theme = useTheme();
  const [popOpen, setPopOpen] = useState(false);
  // BT destination: the last batch this browser opened, else the newest one.
  const [batchHref, setBatchHref] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    (async () => {
      try {
        const last = localStorage.getItem("rs.lastBatchId");
        if (last) {
          if (on) setBatchHref(`/bulk/${last}`);
          return;
        }
      } catch {}
      const { data } = await createClient()
        .from("bulk_batches")
        .select("id")
        .order("created_at", { ascending: false })
        .limit(1);
      if (on && data?.[0]) setBatchHref(`/bulk/${data[0].id}`);
    })();
    return () => {
      on = false;
    };
  }, []);

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <nav className="rs-rail">
      <div className="rs-mark">
        <i />
        <i />
        <i />
        <i />
        RS
      </div>
      {ITEMS.map((it) => {
        const href = it.dest === "batch" ? batchHref : it.href;
        const title = it.dest === "batch" && href ? "Batch monitor — latest batch" : it.title;
        // <Link> so destinations prefetch on hover/viewport — router.push
        // buttons gave navigation zero prefetch (felt slow on every switch)
        return href === null ? (
          <button key={it.dest} type="button" className="rs-rail-item" title={title} disabled>
            {it.label}
          </button>
        ) : (
          <Link
            key={it.dest}
            href={href}
            className={`rs-rail-item ${active === it.dest ? "on" : ""}`}
            title={title}
          >
            {it.label}
          </Link>
        );
      })}
      <div className="rs-rail-spacer" />
      <button
        type="button"
        className={`rs-rail-item ${theme.pref !== "system" ? "on" : ""}`}
        title={TOGGLE_TITLE[theme.pref]}
        onClick={theme.cycle}
      >
        {TOGGLE_LABEL[theme.pref]}
      </button>
      <button
        type="button"
        className="rs-avatar"
        title={displayName || "account"}
        onClick={() => setPopOpen((o) => !o)}
      />
      {popOpen && (
        <div className="rs-railpop">
          <span className="who">{email || displayName || "…"}</span>
          {BILLING_MODE === "usd" ? (
            <PopSpendLine />
          ) : (
            <span className="rs-mono cr">
              <b>{credits ?? "—"}</b> credits
            </span>
          )}
          <button
            type="button"
            onClick={() =>
              router.push(BILLING_MODE === "usd" ? "/credits" : "/credits")
            }
          >
            {BILLING_MODE === "usd" ? "Costs" : "Buy credits"}
          </button>
          <button type="button" onClick={signOut}>
            Sign out
          </button>
        </div>
      )}
    </nav>
  );
}
