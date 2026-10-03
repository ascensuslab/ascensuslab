"use client";

// The dock (Stone app shell, REDESIGN_2026-09 §2–§3 · README "App shell"): 60 px, inset 8,
// radius 20, --surface. The lens logo swaps to an expand icon on hover; a click opens the
// 212 px labelled sidebar (a collapse button sits next to "Realstagram"), persisted per
// device in localStorage["rs.dock"]. The avatar at the bottom opens the Account popover.
// Replaces RailShell (2026-09-26): same destinations, same batch-monitor link logic.

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import AccountPopover, { initialOf } from "@/components/rail/AccountPopover";
import { useIsPhone } from "@/lib/useIsPhone";
import { AscensusGlyph } from "@/components/trending/icons";

// "costs" has no dock item (reached via the spend chip / Account popover) — passing it just
// means nothing highlights.
export type RailDest =
  | "studio"
  | "board"
  | "characters"
  | "bulk"
  | "batch"
  | "describe"
  | "history"
  | "trending"
  | "agent"
  | "costs";

// The README's icon paths (24 grid, drawn at 19 px, stroke 1.7). `costs` (the receipt) is the
// phone tab bar's (2026-09-27, design/handoff-mobile-2026-09-27 "Shell" — the only new icon).
const ICON: Record<RailDest, string> = {
  studio: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z",
  characters: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20.5c1.2-3.8 4.2-5.5 7.5-5.5s6.3 1.7 7.5 5.5",
  bulk: "M4 4h6.5v6.5H4z M13.5 4H20v6.5h-6.5z M4 13.5h6.5V20H4z M13.5 13.5H20V20h-6.5z",
  batch: "M3 12h4l3-7.5 4 15 3-7.5h4",
  board:
    "M6 3.5h12A2.5 2.5 0 0 1 20.5 6v12a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6A2.5 2.5 0 0 1 6 3.5z M8.5 8.5h.01 M12 8.5h.01 M15.5 8.5h.01 M8.5 12h.01 M12 12h.01 M15.5 12h.01 M8.5 15.5h.01 M12 15.5h.01 M15.5 15.5h.01",
  describe: "M5 6h14 M5 11h14 M5 16h8",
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

type Item = {
  dest: Exclude<RailDest, "costs">;
  label: string;
  title: string;
  href: string | null;
  /** BETA tag (Daniel, 2026-09-26): Board and Describe are not useful yet — they come into their own
   *  with the next big update, once images are relevant again. Shown next to the label in the open
   *  dock, in the title when collapsed. */
  beta?: true;
  /** Trending (2026-09-30): the Ascensus mark in the BETA tag's place — "this page is the agency's feed" */
  ascensus?: true;
};

const DOCK_KEY = "rs.dock";

/** The phone's bottom tab bar (≤ 700 px, design/handoff-mobile-2026-09-27 "Shell"): Studio ·
 *  Characters · History · Costs · Account — an icon in a 52×28 pill (active --surface-3) over a
 *  12 px label; Account is the avatar and opens the Account popover as a sheet above the bar.
 *  Bulk, the batch monitor, Board and Describe are not in it (the monitor is reached from History ›
 *  Batches). */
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

  const items: Item[] = [
    { dest: "studio", label: "Studio", title: "Studio", href: "/" },
    { dest: "characters", label: "Characters", title: "Characters", href: "/characters" },
    { dest: "bulk", label: "Bulk", title: "Bulk", href: "/bulk" },
    {
      dest: "batch",
      label: "Batch monitor",
      title: batchHref ? "Batch monitor — latest batch" : "Batch monitor — open a batch from Bulk",
      href: batchHref,
    },
    { dest: "trending", label: "Trending", title: "Trending — connected to Ascensus", href: "/trending", ascensus: true },
    { dest: "agent", label: "Agent", title: "Agent — connect Claude to Realstagram", href: "/agent" },
    { dest: "board", label: "Board", title: "Board (beta) — pair driving videos with character refs", href: "/board", beta: true },
    { dest: "describe", label: "Describe", title: "Describe (beta)", href: "/describe", beta: true },
    { dest: "history", label: "History", title: "History", href: "/history" },
  ];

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
            aria-label={it.label}
            aria-current={active === it.dest ? "page" : undefined}
          >
            <Icon d={ICON[it.dest]} />
            <span className="lbl">{it.label}</span>
            {it.beta && <span className="beta">BETA</span>}
            {it.ascensus && (
              <span className="beta" title="Connected to Ascensus" style={{ justifyContent: "center", alignItems: "center", width: 24, height: 16, marginRight: 6, padding: 0, boxSizing: "border-box" }} /* a smaller pill whose centre = the BETA pill's (36 wide, right-aligned) */>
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
