"use client";

// The dock (Stone app shell, REDESIGN_2026-09 §2–§3 · README "App shell"): 60 px, inset 8,
// radius 20, --surface. The lens logo swaps to an expand icon on hover; a click opens the
// 212 px labelled sidebar (a collapse button sits next to "Realstagram"), persisted per
// device in localStorage["rs.dock"]. The avatar at the bottom opens the Account popover.
// Replaces RailShell (2026-09-26): same destinations, same batch-monitor link logic.
// Board and Describe (and their BETA tag) were removed on 2026-10-06 (Daniel: "completely
// remove the Describe and Board features … they are useless").
// Models (2026-10-07, design/handoff-agentic-2026-10-06 CHANGES.md "Shell"): between Batch monitor and
// Trending — three stacked layers; on the phone it is a row in the Account sheet (the tab bar is unchanged).
// Workflows round (slice U3, 2026-10-07 — design/handoff-workflows-2026-10-07/CHANGES.md "Shell"): Feed (the old Bulk
// 2×2 grid), Workflows (two boxes joined by an elbow wire) and Runs (three lines and a play triangle) join the dock;
// Runs carries the 16 px mono count badge = the runs in flight (listRuns running,queued) and a click opens the latest
// run. The final dock is seven items — Feed · Characters · Workflows · Runs · Trending · Agent · History — and is
// ONE edit away (drop Studio · Bulk · Batch monitor · Models from dockItems): Daniel retires the old surfaces only
// after he confirms the new ones, so they stay for now. The phone tab bar is unchanged for now.

import { useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import AccountPopover, { initialOf } from "@/components/rail/AccountPopover";
import { useIsPhone } from "@/lib/useIsPhone";
import { AscensusGlyph } from "@/components/trending/icons";
import { useRunsInFlight } from "@/components/runs/useRunData";

// "costs" has no dock item (reached via the spend chip / Account popover) — passing it just
// means nothing highlights.
export type RailDest =
  | "feed"
  | "workflows"
  | "runs"
  | "studio"
  | "characters"
  | "bulk"
  | "batch"
  | "models"
  | "history"
  | "trending"
  | "agent"
  | "costs";

// The README's icon paths (24 grid, drawn at 19 px, stroke 1.7). `costs` (the receipt) is the
// phone tab bar's (2026-09-27, design/handoff-mobile-2026-09-27 "Shell" — the only new icon).
const ICON: Record<RailDest, string> = {
  feed: "M4 4h6.5v6.5H4z M13.5 4H20v6.5h-6.5z M4 13.5h6.5V20H4z M13.5 13.5H20V20h-6.5z", // the old Bulk 2×2 grid (2026-10-07)
  workflows: "M4 4.5h6.5v5H4z M13.5 14.5H20v5h-6.5z M7.25 9.5v4.5a3 3 0 0 0 3 3h3.25", // two boxes joined by an elbow wire
  runs: "M4 6h12 M4 11.5h7 M4 17h5 M14 13v7.5l6-3.75z", // three lines and a play triangle
  studio: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z",
  characters: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20.5c1.2-3.8 4.2-5.5 7.5-5.5s6.3 1.7 7.5 5.5",
  bulk: "M4 4h6.5v6.5H4z M13.5 4H20v6.5h-6.5z M4 13.5h6.5V20H4z M13.5 13.5H20V20h-6.5z",
  batch: "M3 12h4l3-7.5 4 15 3-7.5h4",
  models: "M12 3.5l8 4.5-8 4.5-8-4.5z M4 12.5l8 4.5 8-4.5 M4 16.5l8 4.5 8-4.5", // the Models page (2026-10-07): three stacked layers
  history: "M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z M12 7.5V12l3 2",
  trending: "M3.5 16.5l5.5-5.5 4 4 7.5-7.5 M15 7.5h5.5V13", // the agency feed (2026-09-30)
  agent: "M9 3.5v4 M15 3.5v4 M6.5 7.5h11v3a5.5 5.5 0 0 1-11 0z M12 16v4.5", // the Agent page (2026-10-02): a plug
  costs: "M6.5 3.5h11v17l-2.75-1.8-2.75 1.8-2.75-1.8-2.75 1.8z M9.5 8.5h5 M9.5 12h5 M9.5 15.5h2.5",
};

function Icon({ d, size = 19 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** The lens mark: four rounded corner brackets (the favicon's glyph) — "RS" sits inside. */
function Lens() {
  return (
    <svg className="lens" width="30" height="30" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 9V6a4 4 0 0 1 4-4h3 M19 2h3a4 4 0 0 1 4 4v3 M26 19v3a4 4 0 0 1-4 4h-3 M9 26H6a4 4 0 0 1-4-4v-3" />
    </svg>
  );
}

/** Sidebar toggle (expand when collapsed, collapse when open). */
function SidebarIcon({ open }: { open?: boolean }) {
  return (
    <svg className={open ? undefined : "exp"} width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d={open ? "M9.5 4.5v15 M16 10l-2 2 2 2" : "M9.5 4.5v15 M14 10l2 2-2 2"} />
    </svg>
  );
}

export type Item = {
  dest: Exclude<RailDest, "costs">;
  label: string;
  title: string;
  href: string | null;
  /** Trending (2026-09-30): the Ascensus mark in a small pill after the label, open dock only —
   *  "this page is the agency's feed" */
  ascensus?: true;
  /** Runs (2026-10-07): the 16 px mono count badge — the runs in flight (none when 0) */
  badge?: number;
};

const DOCK_KEY = "rs.dock";
/** the Runs badge: 16 px, --text on --surface, mono 10 (inline — the dock's stylesheet is stone.css, not edited here) */
const BADGE: CSSProperties = {
  position: "absolute",
  top: 2,
  right: 1,
  minWidth: 16,
  height: 16,
  padding: "0 4px",
  boxSizing: "border-box",
  borderRadius: 8,
  background: "var(--text)",
  color: "var(--surface)",
  fontFamily: "var(--font-num)",
  fontSize: 10,
  fontWeight: 500,
  lineHeight: "16px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  pointerEvents: "none",
};

/** The dock's destinations, top to bottom (`batchHref` null = no batch yet: the monitor item is disabled; `runs`:
 *  the runs in flight + the latest run — a click on Runs opens it, else the Runs list). */
export function dockItems(batchHref: string | null, runs: { inFlight: number; latestId: string | null } = { inFlight: 0, latestId: null }): Item[] {
  return [
    { dest: "feed", label: "Feed", title: "Feed", href: "/feed" },
    { dest: "studio", label: "Studio", title: "Studio", href: "/" },
    { dest: "characters", label: "Characters", title: "Characters", href: "/characters" },
    { dest: "workflows", label: "Workflows", title: "Workflows", href: "/workflows" },
    {
      dest: "runs",
      label: "Runs",
      title: runs.inFlight > 0 ? `Runs — ${runs.inFlight} in flight · opens the latest run` : "Runs — opens the latest run",
      href: runs.latestId ? `/runs/${runs.latestId}` : "/runs",
      ...(runs.inFlight > 0 ? { badge: runs.inFlight } : {}),
    },
    { dest: "bulk", label: "Bulk", title: "Bulk", href: "/bulk" },
    {
      dest: "batch",
      label: "Batch monitor",
      title: batchHref ? "Batch monitor — latest batch" : "Batch monitor — open a batch from Bulk",
      href: batchHref,
    },
    { dest: "models", label: "Models", title: "Models — the models the agent can run", href: "/models" },
    { dest: "trending", label: "Trending", title: "Trending — connected to Ascensus", href: "/trending", ascensus: true },
    { dest: "agent", label: "Agent", title: "Agent — connect Claude to Realstagram", href: "/agent" },
    { dest: "history", label: "History", title: "History", href: "/history" },
  ];
}

/** The phone's bottom tab bar (≤ 700 px, design/handoff-mobile-2026-09-27 "Shell"): Studio ·
 *  Characters · History · Costs · Account — an icon in a 52×28 pill (active --surface-3) over a
 *  12 px label; Account is the avatar and opens the Account popover as a sheet above the bar.
 *  Bulk and the batch monitor are not in it (the monitor is reached from History › Batches). */
function TabBar({ active, name }: { active: RailDest; name: string }) {
  const [popOpen, setPopOpen] = useState(false);
  const tabs: { dest: "studio" | "characters" | "history" | "costs"; label: string; href: string }[] = [
    { dest: "studio", label: "Studio", href: "/" },
    { dest: "characters", label: "Characters", href: "/characters" },
    { dest: "history", label: "History", href: "/history" },
    { dest: "costs", label: "Costs", href: "/credits" },
  ];
  return (
    <nav className="st-tabbar" aria-label="Realstagram">
      {tabs.map((t) => (
        <Link
          key={t.dest}
          href={t.href}
          className={`st-tab${active === t.dest ? " on" : ""}`}
          aria-current={active === t.dest ? "page" : undefined}
        >
          <span className="pill">
            <Icon d={ICON[t.dest]} size={20} />
          </span>
          <span className="lbl">{t.label}</span>
        </Link>
      ))}
      <button
        type="button"
        className={`st-tab${popOpen ? " on" : ""}`}
        data-account-trigger
        title={name || "Account"}
        aria-label="Account"
        aria-expanded={popOpen}
        onClick={() => setPopOpen((o) => !o)}
      >
        <span className="pill">
          <span className="st-avatar">{initialOf(name)}</span>
        </span>
        <span className="lbl">Account</span>
      </button>
      {popOpen && <AccountPopover onClose={() => setPopOpen(false)} />}
    </nav>
  );
}

export default function Dock({ active }: { active: RailDest }) {
  const phone = useIsPhone();
  if (phone) return <PhoneTabBar active={active} />;
  return <DeskDock active={active} />;
}

function PhoneTabBar({ active }: { active: RailDest }) {
  const { displayName, email } = useCredits();
  return <TabBar active={active} name={displayName || email || ""} />;
}

function DeskDock({ active }: { active: RailDest }) {
  const { displayName, email } = useCredits();
  const [open, setOpen] = useState(false);
  const [popOpen, setPopOpen] = useState(false);
  // Batch monitor destination: the last batch this browser opened, else the newest one.
  const [batchHref, setBatchHref] = useState<string | null>(null);

  useEffect(() => {
    let on = true;
    queueMicrotask(() => {
      try {
        if (on && localStorage.getItem(DOCK_KEY) === "open") setOpen(true);
      } catch {}
    });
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
        .is("archived_at", null) // the newest LIVE batch (phase-ag, 2026-09-26)
        .order("created_at", { ascending: false })
        .limit(1);
      if (on && data?.[0]) setBatchHref(`/bulk/${data[0].id}`);
    })();
    return () => {
      on = false;
    };
  }, []);

  function toggle(next: boolean) {
    setOpen(next);
    try {
      localStorage.setItem(DOCK_KEY, next ? "open" : "closed");
    } catch {}
  }

  const runs = useRunsInFlight();
  const items = dockItems(batchHref, runs);

  const name = displayName || email || "";
  return (
    <nav className={`st-dock${open ? " open" : ""}`} aria-label="Realstagram">
      <div className="st-dock-head">
        <button
          type="button"
          className="st-logo"
          title={open ? "Realstagram" : "Expand sidebar"}
          aria-label={open ? "Realstagram" : "Expand sidebar"}
          onClick={() => {
            if (!open) toggle(true);
          }}
        >
          <Lens />
          <span className="rs">RS</span>
          <SidebarIcon />
        </button>
        {open && (
          <>
            <span className="st-dock-name">Realstagram</span>
            <button type="button" className="st-dock-collapse" title="Collapse sidebar" aria-label="Collapse sidebar" onClick={() => toggle(false)}>
              <SidebarIcon open />
            </button>
          </>
        )}
      </div>
      {items.map((it) =>
        it.href === null ? (
          <button key={it.dest} type="button" className="st-dock-item" title={it.title} aria-label={it.label} disabled>
            <Icon d={ICON[it.dest]} />
            <span className="lbl">{it.label}</span>
          </button>
        ) : (
          // <Link> so destinations prefetch on hover/viewport
          <Link
            key={it.dest}
            href={it.href}
            className={`st-dock-item${active === it.dest ? " on" : ""}`}
            title={open ? undefined : it.title}
            aria-label={it.badge ? `${it.label} — ${it.badge} in flight` : it.label}
            aria-current={active === it.dest ? "page" : undefined}
            style={it.badge ? { position: "relative" } : undefined}
          >
            <Icon d={ICON[it.dest]} />
            <span className="lbl">{it.label}</span>
            {it.badge ? (
              <span className="badge" style={open ? { ...BADGE, position: "static", marginLeft: "auto", marginRight: 6 } : BADGE} /* the 16 px mono count (the designer's Run View 2c dock) */>
                {it.badge}
              </span>
            ) : null}
            {it.ascensus && (
              <span className="tag" title="Connected to Ascensus" style={{ justifyContent: "center", alignItems: "center", width: 24, height: 16, marginRight: 6, padding: 0, boxSizing: "border-box" }} /* a 24-wide pill centred where the old 36-wide BETA pill's centre sat (right-aligned) */>
                <AscensusGlyph size={8} />
              </span>
            )}
          </Link>
        ),
      )}
      <div className="st-dock-spacer" />
      <button
        type="button"
        className="st-dock-me"
        data-account-trigger
        title={name || "Account"}
        aria-label="Account"
        aria-expanded={popOpen}
        onClick={() => setPopOpen((o) => !o)}
      >
        <span className="st-avatar">{initialOf(name)}</span>
        {open && <span className="nm">{name}</span>}
      </button>
      {popOpen && <AccountPopover onClose={() => setPopOpen(false)} />}
    </nav>
  );
}
