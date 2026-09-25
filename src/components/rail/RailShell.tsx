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
import type { ComponentType } from "react";
import {
  Activity,
  Coins,
  GalleryHorizontalEnd,
  History,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MessageSquareText,
  Moon,
  Sun,
  SunMoon,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { useSpend } from "@/lib/useSpend";
import { BILLING_MODE, fmtUsd } from "@/lib/pricing";
import { useTheme } from "@/lib/theme";
import { useDevMode } from "@/lib/useDevMode";
import { Check } from "@/components/ui/fields";
import { toast } from "@/components/ui/feedback";

// "costs" has no rail item (reached via the top-bar chip / avatar popover) —
// passing it just means nothing highlights.
export type RailDest =
  | "studio"
  | "board"
  | "characters"
  | "bulk"
  | "batch"
  | "carousel"
  | "describe"
  | "history"
  | "costs";

// The Realstagram mark — the four square corners, same glyph as the favicon
// (src/app/icon.svg) and the rail wordmark's brackets. Drawn on Lucide's 24
// grid with currentColor so it drops into the rail item states like any icon.
type RailIconProps = { size?: number; strokeWidth?: number; "aria-label"?: string };
function RealstagramMark({ size = 17, strokeWidth = 1.75, ...rest }: RailIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="butt"
      role="img"
      {...rest}
    >
      <path d="M2 8.5V2h6.5" />
      <path d="M15.5 2H22v6.5" />
      <path d="M22 15.5V22h-6.5" />
      <path d="M8.5 22H2v-6.5" />
    </svg>
  );
}

// Lucide line icons (17px, 1.75 stroke) — currentColor inherits the item's
// faint/dim/on-solid states, so hover + active + theming need no extra CSS.
const ITEMS: { dest: RailDest; icon: ComponentType<RailIconProps>; title: string; href: string | null }[] = [
  { dest: "studio", icon: RealstagramMark, title: "Studio", href: "/" },
  { dest: "carousel", icon: GalleryHorizontalEnd, title: "Carousels — one photo becomes a four-slide set", href: "/carousels" },
  { dest: "board", icon: LayoutDashboard, title: "Board — pair driving videos with character refs", href: "/board" },
  { dest: "characters", icon: Users, title: "Characters", href: "/characters" },
  { dest: "bulk", icon: LayoutGrid, title: "Bulk", href: "/bulk" },
  { dest: "batch", icon: Activity, title: "Batch monitor — open a batch from Bulk", href: null },
  { dest: "describe", icon: MessageSquareText, title: "Describe", href: "/describe" },
  { dest: "history", icon: History, title: "History", href: "/history" },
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

const TOGGLE_ICON = { system: SunMoon, light: Sun, dark: Moon } as const;
const TOGGLE_TITLE = {
  system: "Theme: follows system — click to override",
  light: "Theme: light — click for dark",
  dark: "Theme: dark — click to follow system",
} as const;

export default function RailShell({ active }: { active: RailDest }) {
  const router = useRouter();
  const { credits, displayName, email } = useCredits();
  const theme = useTheme();
  const dev = useDevMode();
  const [devBusy, setDevBusy] = useState(false);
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

  // Dev mode (2026-09-25c): only allowlisted accounts see the toggle; the
  // server decides and refuses the image routes on its own.
  async function toggleDev(on: boolean) {
    if (devBusy) return;
    setDevBusy(true);
    try {
      await dev.setOn(on);
      toast({ kind: "ok", title: on ? "Dev mode on — reload other tabs" : "Dev mode off — reload other tabs" });
    } catch (e) {
      toast({ title: "Dev mode not changed", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setDevBusy(false);
    }
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <nav className="rs-rail">
      <div className="rs-mark" title="Realstagram">
        <i />
        <i />
        <i />
        <i />
        RS
      </div>
      {ITEMS.filter((it) => dev.images || it.dest !== "carousel").map((it) => {
        const href = it.dest === "batch" ? batchHref : it.href;
        const title = it.dest === "batch" && href ? "Batch monitor — latest batch" : it.title;
        // <Link> so destinations prefetch on hover/viewport — router.push
        // buttons gave navigation zero prefetch (felt slow on every switch)
        return href === null ? (
          <button key={it.dest} type="button" className="rs-rail-item" title={title} disabled>
            <it.icon size={17} strokeWidth={1.75} aria-label={title} />
          </button>
        ) : (
          <Link
            key={it.dest}
            href={href}
            className={`rs-rail-item ${active === it.dest ? "on" : ""}`}
            title={title}
          >
            <it.icon size={17} strokeWidth={1.75} aria-label={title} />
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
        {(() => {
          const ThemeIcon = TOGGLE_ICON[theme.pref];
          return <ThemeIcon size={17} strokeWidth={1.75} aria-label={TOGGLE_TITLE[theme.pref]} />;
        })()}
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
            <Coins size={13} strokeWidth={2} />
            {BILLING_MODE === "usd" ? "Costs" : "Buy credits"}
          </button>
          {dev.allowed && (
            <Check on={dev.on} onChange={(v) => void toggleDev(v)}>
              Dev mode — images, templates, carousels
            </Check>
          )}
          <button type="button" onClick={signOut}>
            <LogOut size={13} strokeWidth={2} />
            Sign out
          </button>
        </div>
      )}
    </nav>
  );
}
