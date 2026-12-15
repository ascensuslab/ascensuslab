"use client";

// Settings `/settings` (docs/SETTINGS.md; the 2026-12-15 redesign, SR1): the page's FRAME. A left sidebar ("Settings" in
// the 60 px title row, then one 32 px row per section — a seat without the Costs section gets a last row Costs → /credits)
// and the active section filling the rest. Each section draws its own head and body (SectionHead.tsx); the frame only
// picks which one is mounted.
//   #account  (the default with no hash)  AccountSection      everyone
//   #keys                                 KeysSection         everyone (a manager reads them)
//   #connect  (also #hub)                 ConnectionsSection  everyone (each person's own connector + Trend Hub)
//   #members  (also #team)                TeamSection         an OWNER seat inside a team (team mode + the role)
//   #activity                             ActivitySection     an owner (the account's own, or an owner seat)
//   #costs                                CostsSection        an owner (SR4: what the app costs — the month, the services,
//                                                             the keys the app uses; a manager keeps the row → /credits)
// A hash a seat may not open (a manager's #members / #activity / #costs) or does not know opens Account. The hash is the section, so
// every link that points here keeps working (the no-key words' /settings#keys, the 428's /settings#hub, the Trend Hub
// sign-in's /settings?hub=<notice>#hub, an old /credits#… sent on by Costs). A hash change switches the section in place.
// The phone (useIsPhone): no sidebar — /settings with no hash is the list of sections (44 px rows); a section is a pushed
// screen (usePushedStrip: Back · the section's name; Back → the list). Styles: settings.css (+ section.css, the heads).

import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AccountSection } from "@/components/settings/AccountSection";
import { KeysSection } from "@/components/settings/KeysSection";
import { ConnectionsSection } from "@/components/settings/ConnectionsSection";
import { TeamSection } from "@/components/settings/team/TeamSection";
import { ActivitySection } from "@/components/settings/activity/ActivitySection";
import { CostsSection } from "@/components/settings/costs/CostsSection";
import { usePushedStrip } from "@/components/shell/phoneSlots";
import type { TeamRole } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";
import { useIsPhone } from "@/lib/useIsPhone";

export const SETTINGS_COPY = {
  title: "Settings",
  costs: "Costs",
} as const;

export type SectionId = "account" | "keys" | "connect" | "members" | "activity" | "costs";

/** The sections in the sidebar's order: the hashes that open each (the first is its own; the rest older words that still
 *  land on it), the label, who sees it. */
export const SETTINGS_SECTIONS: readonly { id: SectionId; hashes: readonly string[]; label: string; owner?: true; team?: true }[] = [
  { id: "account", hashes: ["account"], label: "Account" },
  { id: "keys", hashes: ["keys"], label: "API keys" },
  { id: "connect", hashes: ["connect", "hub"], label: "Connections" },
  { id: "members", hashes: ["members", "team"], label: "Team", owner: true, team: true },
  { id: "activity", hashes: ["activity"], label: "Activity", owner: true },
  { id: "costs", hashes: ["costs"], label: "Costs", owner: true },
];

type Seat = { role: TeamRole; mode: boolean };

/** The sections a seat sees: a manager Account · API keys · Connections; an owner those + Activity and Costs, + Team in a
 *  team. */
export function sectionsFor(seat: Seat): SectionId[] {
  const owner = seat.role === "owner";
  return SETTINGS_SECTIONS.filter((s) => (!s.owner || owner) && (!s.team || seat.mode)).map((s) => s.id);
}

/** The section a URL hash opens for this seat: none named → null (the phone's list; the desktop shows Account); a hash
 *  the seat may not open, or one nobody knows → Account. */
export function sectionOf(hash: string, seat: Seat): SectionId | null {
  const h = hash.replace(/^#/, "").trim().toLowerCase();
  if (!h) return null;
  const s = SETTINGS_SECTIONS.find((x) => x.hashes.includes(h));
  return s && sectionsFor(seat).includes(s.id) ? s.id : "account";
}

const hrefOf = (id: SectionId) => `/settings#${SETTINGS_SECTIONS.find((s) => s.id === id)?.hashes[0] ?? id}`;
const labelOf = (id: SectionId) => SETTINGS_SECTIONS.find((s) => s.id === id)?.label ?? id;

// ── the hash, as the page sees it ──
// The browser's own changes (Back / Forward, a typed #) fire hashchange / popstate. A Next.js navigation (a <Link> to
// /settings#keys from here or from the account menu, the pushed strip's Back) updates the URL with history.pushState,
// which fires neither — but it hands the router a new URL, so useSearchParams() answers a new object: the effect below
// reads the hash again after that commit (the URL is written by then).
const hashSubs = new Set<() => void>();
function subscribeHash(cb: () => void): () => void {
  hashSubs.add(cb);
  window.addEventListener("hashchange", cb);
  window.addEventListener("popstate", cb);
  return () => {
    hashSubs.delete(cb);
    window.removeEventListener("hashchange", cb);
    window.removeEventListener("popstate", cb);
  };
}
const hashNow = () => window.location.hash;
// null on the server and while hydrating: no section is mounted until the hash is known (no wrong section's reads)
const hashUnknown = () => null;

function useHash(): string | null {
  const search = useSearchParams();
  useEffect(() => {
    hashSubs.forEach((f) => f());
  }, [search]);
  return useSyncExternalStore(subscribeHash, hashNow, hashUnknown);
}

// ── the icons (16 px strokes) ──
const ICONS: Record<SectionId | "costs", ReactNode> = {
  account: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </>
  ),
  keys: (
    <>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M11 12l9-9M16 7l3 3M14 9l2 2" />
    </>
  ),
  connect: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  members: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .7 3.2 2.6 3.8 5.5" />
    </>
  ),
  activity: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  costs: <path d="M12 3v18M16.5 7.5c-.8-1.3-2.5-2-4.5-2-2.5 0-4.5 1.3-4.5 3.3 0 4.7 9.5 2.4 9.5 7 0 2-2 3.4-5 3.4-2.2 0-4-.8-5-2.2" />,
};

function Icon({ of }: { of: SectionId | "costs" }) {
  return (
    <svg className="se-ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[of]}
    </svg>
  );
}

function Chevron() {
  return (
    <svg className="se-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** One row per section the seat sees — Costs last (an owner's section; a seat without it: the link to /credits). The
 *  sidebar's (desktop, 32 px) and the phone's list (44 px) alike. */
function Rows({ ids, current, count, phone }: { ids: SectionId[]; current: SectionId | null; count: number | null; phone: boolean }) {
  return (
    <>
      {ids.map((id) => (
        <Link key={id} href={hrefOf(id)} scroll={false} prefetch={false} className="se-row" aria-current={id === current ? "page" : undefined} data-settings-row={id}>
          <Icon of={id} />
          <span className="se-label">{labelOf(id)}</span>
          {id === "members" && count !== null ? <span className="se-count">{count}</span> : null}
          {phone ? <Chevron /> : null}
        </Link>
      ))}
      {!ids.includes("costs") && (
        <Link href="/credits" className="se-row" data-settings-row="costs">
          <Icon of="costs" />
          <span className="se-label">{SETTINGS_COPY.costs}</span>
          {phone ? <Chevron /> : null}
        </Link>
      )}
    </>
  );
}

/** The active section (each draws its own head + body). */
function Section({ id, meId }: { id: SectionId; meId: string }) {
  if (id === "keys") return <KeysSection />;
  if (id === "connect") return <ConnectionsSection />;
  if (id === "members") return <TeamSection meId={meId} />;
  if (id === "activity") return <ActivitySection />;
  if (id === "costs") return <CostsSection />;
  return <AccountSection />;
}

export default function SettingsPage() {
  const phone = useIsPhone();
  const team = useTeam();
  const hash = useHash();
  const seat = { role: team.role, mode: team.mode };
  const ids = sectionsFor(seat);
  const named = hash === null ? null : sectionOf(hash, seat);
  // the desktop opens Account with no hash; the phone shows the list
  const current: SectionId | null = hash === null ? null : (named ?? (phone ? null : "account"));
  // Team's count beside its row: the account's live people (the shell's seed — no read)
  const count = team.mode ? team.people.length : null;
  // the phone: a section is a pushed screen (Back · its name → the list); the list itself is /settings' own pushed strip
  const pushed = useMemo(() => (phone && current ? { title: labelOf(current), back: "/settings" } : null), [phone, current]);
  usePushedStrip(pushed);
  return (
    <div className={`se-page${phone ? " phone" : ""}`} data-settings data-phone={phone ? "" : undefined}>
      {!phone && (
        <nav className="se-side" aria-label={SETTINGS_COPY.title}>
          <div className="se-sidetitle">{SETTINGS_COPY.title}</div>
          <div className="se-rows">
            <Rows ids={ids} current={current} count={count} phone={false} />
          </div>
        </nav>
      )}
      {current ? (
        // the section's own scroller, keyed by the section (a new one starts at the top); the same place in both layouts, so
        // crossing the phone breakpoint keeps the section (and its state) mounted
        <div key={current} className="se-main" data-settings-section={current}>
          <Section id={current} meId={team.actor.id} />
        </div>
      ) : phone && hash !== null ? (
        <nav className="se-list" aria-label={SETTINGS_COPY.title}>
          <Rows ids={ids} current={null} count={count} phone />
        </nav>
      ) : null}
    </div>
  );
}
