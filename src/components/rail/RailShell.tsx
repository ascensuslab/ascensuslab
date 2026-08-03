"use client";

// The 54px nav rail from design 3a (README §Column 1 + Addendum 02).
// PREVIEW PHASE: only the /next route renders this; ST points at /next and
// the other items jump out to the legacy pages. At the R4 flip the rail
// replaces StudioHeader app-wide and ST/BK adopt the shell-tab interception.
//
// Bottom slot: the tri-state theme toggle (AU follows OS · LT · DK — faint
// while following, filled when overridden), then the avatar with a minimal
// account popover (credits · buy · sign out).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { useTheme } from "@/lib/theme";

export type RailDest = "studio" | "bulk" | "batch" | "describe" | "history";

const ITEMS: { dest: RailDest; label: string; title: string; href: string | null }[] = [
  { dest: "studio", label: "ST", title: "Studio", href: "/next" },
  { dest: "bulk", label: "BK", title: "Bulk", href: "/bulk" },
  { dest: "batch", label: "BT", title: "Batch monitor — open a batch from Bulk", href: null },
  { dest: "describe", label: "DS", title: "Describe", href: "/describe" },
  { dest: "history", label: "HS", title: "History", href: "/history" },
];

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

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <nav className="rs-rail">
      <div className="rs-mark">RS</div>
      {ITEMS.map((it) => (
        <button
          key={it.dest}
          type="button"
          className={`rs-rail-item ${active === it.dest ? "on" : ""}`}
          title={it.title}
          disabled={it.href === null}
          onClick={() => {
            if (it.href && active !== it.dest) router.push(it.href);
          }}
        >
          {it.label}
        </button>
      ))}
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
          <span className="rs-mono cr">
            <b>{credits ?? "—"}</b> credits
          </span>
          <button type="button" onClick={() => router.push("/credits")}>
            Buy credits
          </button>
          <button type="button" onClick={signOut}>
            Sign out
          </button>
        </div>
      )}
    </nav>
  );
}
