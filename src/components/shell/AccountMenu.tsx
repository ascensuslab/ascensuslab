"use client";

// The account menu (slice U0, 2026-10-12 — round 7 CHANGES §1 "Account menu" + HairHeader.dc.html; the theme seg is
// D3's toggle, Connect the U0 brief's row): opens from the strip's account button at top 46 / right 10, 280 wide, on
// the popup glass. Identity · This week › (→ Costs) · the active key + its balance (→ the key dialog, as the old
// popover's "Change" did) · a hairline · System · Light · Dark · Costs · Connect (→ the Costs page's
// Claude connector box, /credits#connect — R2 moved it there; ST1 owns the shell, 2026-10-17) · Sign out.
// LB1 (2026-11-04): the phone's popover leads its rows with Library (→ /library) — then the phone's one way there (the strip's
// Feed switch had no room for it at 390). NV1 (2026-11-05): the phone bar's Media tab reaches it too (the Library is a tab root
// under Media now); the row stays. The desktop reaches it from the strip's Media menu.
// Click outside and Esc close it (the design leaves both open — CHANGES §1 "Open / not drawn"; the brief closes them).
// Mounted only while open, so the spend and balance reads stay off every strip render.
// TM1 (2026-11-04 — docs/TEAM.md): in TEAM MODE (useTeam().mode — ≥ 2 people on the account) the identity reads
// "<person> · <account>" (the owner: their name alone) and the role (Owner / Member) under it, in place of the e-mail; an
// individual account looks exactly as before.
// TM1e (2026-11-04 late — personal / team, docs/TEAM.md "Personal and team"): under the identity, one row per OTHER workspace
// the person can act for (team.ts switchRowsOf — in personal each team "Ascensus Lab · team", in a team "Daniel · personal";
// `data-switch-to` = the team's id / "personal"); none for a solo person. A click → POST /api/account/switch → on ok a full
// reload to /feed (window.location.assign — the keys, the Realtime filters and the team are seeded again by the layout; never
// re-seeded in place); a refusal → a toast in its words. Desktop and phone: the same markup (MenuBody).
// ST1 (2026-11-05 — Costs splits into Costs and Settings, docs/SETTINGS.md): the rows read Costs (→ /credits, the spend) ·
// Settings (→ /settings — the keys, the connectors, the team; `data-menu-settings`) · Connect (→ /settings#connect, the Claude
// connector box moved with Settings) · Sign out; "This week" stays → /credits; the key row stays the dialog.

import { useEffect, useRef, useState, type Ref } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { initialOf, openAtlasKeyDialog, useKeyMeta } from "@/components/shell/KeyMeta";
import { PopoverMenuView } from "@/components/shell/Sheet";
import { createClient } from "@/lib/supabase/client";
import { BILLING_MODE, fmtUsd } from "@/lib/pricing";
import { useTheme, type ThemePref } from "@/lib/theme";
import { useCredits } from "@/lib/useCredits";
import { useSpend } from "@/lib/useSpend";
import { balanceText, balanceTitle, loadAtlasBalancesIfStale, useAtlasBalances } from "@/lib/useAtlasBalances";
import { toast } from "@/components/ui/feedback";
import { TEAM_COPY, switchRowsOf, teamLineOf, type SwitchRow } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";

/** The menu's strings (CHANGES §1 "Copy (strip)"; Connect and the theme seg from the U0 brief). The key row says
 *  "Atlas key" as the design does (Fable's review: keys keep their stored name — Daniel, 2026-10-07). */
export const MENU_COPY = {
  week: "This week",
  credits: "Credits",
  keyLabel: "Atlas key",
  noKey: "not saved",
  costs: "Costs",
  /** ST1: the keys, the connectors, the team */
  settings: "Settings",
  library: "Library",
  buyCredits: "Buy credits",
  connect: "Connect",
  signOut: "Sign out",
} as const;

export const THEMES: { v: ThemePref; label: string }[] = [
  { v: "system", label: "System" },
  { v: "light", label: "Light" },
  { v: "dark", label: "Dark" },
];

function Chevron() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export type MenuViewProps = {
  name: string;
  email: string | null;
  /** the spend row's value: "$98.83" (or the credits in the credits billing mode), "$—" while it loads */
  spend: string;
  /** the active key's last four; null = no key saved; undefined = still reading */
  keyLast4: string | null | undefined;
  keyId?: string;
  keyTitle?: string;
  /** the active key's balance, when it was read */
  balance?: { text: string; title: string };
  themePref: ThemePref;
  onTheme?: (t: ThemePref) => void;
  onKey?: () => void;
  onSignOut?: () => void;
  onClose?: () => void;
  menuRef?: Ref<HTMLDivElement>;
  /** TM1: team mode's identity — "<person> · <account>" and the role, + `tag` "TEAM" while acting in a team (2026-11-05 — a small
   *  pill after the line) (null / absent = an individual account: the name and
   *  the e-mail as before) */
  team?: { line: string; role: string; tag?: string } | null;
  /** TM1e: the switch rows (team.ts switchRowsOf — one per OTHER workspace); empty / absent = none (a solo person) */
  switches?: readonly SwitchRow[];
  /** TM1e: a switch row clicked → its `to` ("personal" or the team's id) */
  onSwitch?: (to: string) => void;
  /** TM1e: the row whose switch is in flight (every row off meanwhile); null / absent = none */
  switching?: string | null;
  /** the phone's popover (U0 phone follow-up — the phone CHANGES §1 "Account popover"): the same contents at phone
   *  sizes (avatar 36, the spend row 44, the key line 13, rows 44) in the PopoverMenu at right 8 / top 50, 300 wide,
   *  over a transparent scrim (a tap anywhere else closes it) */
  phone?: boolean;
};

/** The menu's markup, pure (no hooks) — AccountMenu wires it; the shell golden renders it. */
export function MenuView({ phone = false, ...props }: MenuViewProps) {
  if (!phone) return <MenuBody {...props} className="hl-menu hl-pop" />;
  return (
    <PopoverMenuView label="Account" closeLabel={MENU_PHONE_COPY.close} onClose={props.onClose}>
      <MenuBody {...props} className="hl-menu phone" library />
    </PopoverMenuView>
  );
}

/** The phone popover's own string (the scrim's accessible name, P-Feed.dc.html). */
export const MENU_PHONE_COPY = { close: "Close the menu" } as const;

function MenuBody({ name, email, team = null, switches = [], onSwitch, switching = null, spend, keyLast4, keyId, keyTitle, balance, themePref, onTheme, onKey, onSignOut, onClose, menuRef, className, library = false }: Omit<MenuViewProps, "phone"> & { className: string; library?: boolean }) {
  const usd = BILLING_MODE === "usd";
  return (
    <div ref={menuRef} className={className} role="dialog" aria-label="Account">
      <div className="who">
        <span className="av" aria-hidden>{initialOf(name)}</span>
        <div className="id">
          <b data-team-line={team ? "" : undefined}>
            {team ? team.line : name}
            {team?.tag ? <i className="tag" data-team-tag>{team.tag}</i> : null}
          </b>
          {team ? <span data-team-role>{team.role}</span> : email && email !== name && <span>{email}</span>}
        </div>
      </div>
      {switches.length > 0 && (
        <div className="ws" role="group" aria-label={TEAM_COPY.switchGroup}>
          {switches.map((s) => (
            <button key={s.to} type="button" data-switch-to={s.to} disabled={!!switching} aria-busy={switching === s.to || undefined} onClick={() => onSwitch?.(s.to)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      <Link href="/credits" className="spend" onClick={onClose}>
        <span className="l">{usd ? MENU_COPY.week : MENU_COPY.credits}</span>
        {spend ? <b>{spend}</b> : null}
        <Chevron />
      </Link>
      <button type="button" className="key" data-acct-key={keyId ?? ""} title={keyTitle} onClick={onKey}>
        <span className="l">{MENU_COPY.keyLabel}</span>
        {keyLast4 ? <span className="m">····{keyLast4}</span> : keyLast4 === null ? <span className="l">{MENU_COPY.noKey}</span> : null}
        <span className="hl-spacer" />
        {balance && (
          <b data-acct-key-balance title={balance.title}>
            {balance.text}
          </b>
        )}
      </button>
      <span className="rule" />
      <div className="hl-seg" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => (
          <button
            key={t.v}
            type="button"
            role="radio"
            aria-checked={themePref === t.v}
            className={themePref === t.v ? "on" : undefined}
            onClick={() => onTheme?.(t.v)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="rows">
        {library && (
          <Link href="/library" onClick={onClose}>
            {MENU_COPY.library}
          </Link>
        )}
        <Link href="/credits" onClick={onClose}>
          {usd ? MENU_COPY.costs : MENU_COPY.buyCredits}
        </Link>
        <Link href="/settings" onClick={onClose} data-menu-settings>
          {MENU_COPY.settings}
        </Link>
        <Link href="/settings#connect" onClick={onClose}>
          {MENU_COPY.connect}
        </Link>
        <button type="button" className="dim" onClick={onSignOut}>
          {MENU_COPY.signOut}
        </button>
      </div>
    </div>
  );
}

export default function AccountMenu({ name, email, onClose, phone = false }: {
  /** the phone's popover (below 700 px) */
  phone?: boolean;
  /** the account's name (the profile's username, else the email — the (app) layout's read) */
  name: string;
  email: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const theme = useTheme();
  const seed = useTeam();
  const team = teamLineOf(seed);
  // TM1e: the other workspaces (personal / the teams) and the one being switched to
  const switches = switchRowsOf(seed);
  const [switching, setSwitching] = useState<string | null>(null);
  const { meta } = useKeyMeta();
  const spend = useSpend();
  const { credits } = useCredits();
  const ref = useRef<HTMLDivElement>(null);
  // the active key's balance: the same read as Costs › Keys — re-read on open only when there is none yet or it is
  // older than a minute (as the old popover)
  const bal = useAtlasBalances();
  const activeBal = meta?.active ? bal.byId[meta.active.id] : undefined;
  const hasKeys = (meta?.keys.length ?? 0) > 0;
  useEffect(() => {
    if (hasKeys) loadAtlasBalancesIfStale();
  }, [hasKeys]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const el = ref.current;
      // the account button toggles the menu itself — let its click through
      if (el && !el.contains(e.target as Node) && !(e.target as Element | null)?.closest?.("[data-account-trigger]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  // TM1e: POST /api/account/switch → a full reload on ok (the layout seeds the new account: keys, Realtime, team); a refusal → its words
  async function switchTo(to: string) {
    if (switching) return;
    setSwitching(to);
    let words: string | null = null;
    try {
      const r = await fetch("/api/account/switch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: to }) });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: string; account?: { name?: string } } | null;
      if (r.ok && j?.ok) {
        toast({ kind: "ok", title: TEAM_COPY.switched(j.account?.name || (to === "personal" ? TEAM_COPY.personalWord : TEAM_COPY.teamWord)) });
        window.location.assign("/feed");
        return;
      }
      words = j?.error || `${TEAM_COPY.couldNotSwitch} (${r.status})`;
    } catch (e) {
      words = `${TEAM_COPY.couldNotSwitch}: ${e instanceof Error ? e.message : String(e)}`;
    }
    setSwitching(null);
    toast({ kind: "err", title: words });
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  // app + every key, as the old popover's "This week" (2026-09-26)
  // a zero price is never displayed (Hairline rule, 2026-10-12): nothing spent this week → the row shows no amount
  const spendText =
    BILLING_MODE === "usd" ? (spend.loaded ? (spend.combinedUsd > 0 ? fmtUsd(spend.combinedUsd) : "") : "$—") : String(credits ?? "—");
  return (
    <MenuView
      phone={phone}
      menuRef={ref}
      name={name}
      email={email}
      team={team}
      switches={switches}
      switching={switching}
      onSwitch={(to) => void switchTo(to)}
      spend={spendText}
      keyLast4={meta === null ? undefined : (meta.active?.last4 ?? null)}
      keyId={meta?.active?.id}
      keyTitle={meta?.active ? `${meta.active.name} ····${meta.active.last4} — new videos use this key` : undefined}
      balance={activeBal?.ok ? { text: balanceText(activeBal), title: balanceTitle(activeBal, bal.at) } : undefined}
      themePref={theme.pref}
      onTheme={(t) => theme.set(t)}
      onKey={() => {
        openAtlasKeyDialog();
        onClose();
      }}
      onSignOut={() => void signOut()}
      onClose={onClose}
    />
  );
}
