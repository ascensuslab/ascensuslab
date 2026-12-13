"use client";

// The account menu: opens from the strip's account button at top 46 / right 10, 280 wide, on the popup glass.
// Identity · the workspace switch rows · This week › (→ /credits) · the active key + its balance (→ the key dialog) ·
// a hairline · System · Light · Dark · Costs (→ /credits) · Settings (→ /settings — the keys, the connectors, the team)
// · Connect (→ /settings#connect, the Claude connector box) · Sign out. The phone's popover leads with Library.
// DB1 (2026-12-12): Dubbing (→ /dubbing) leads the rows for a login on the RealVoice preview gate only (`dubbing`).
// Click outside and Esc close it. Mounted only while open, so the spend and balance reads stay off every strip render.
// Team mode (useTeam().mode — ≥ 2 people on the account, docs/TEAM.md): the identity reads "<person> · <account>" (the
// owner: their name alone) and the role under it, in place of the e-mail. Under it, one row per OTHER workspace the
// person can act for (team.ts switchRowsOf; `data-switch-to` = the team's id / "personal"); none for a solo person. A
// click → POST /api/account/switch → on ok a full reload to /feed (window.location.assign — the layout seeds the keys,
// the Realtime filters and the team again; never re-seeded in place); a refusal → a toast in its words.
// VA1 (2026-12-12): the last row of that group, for the agency's owners (AccountInfo.viewAs): "View as a manager" — the
// site as a manager on the team sees it (lib/viewAs.ts); while on it reads "Back to owner view". A click sets the
// browser's cookie and loads the page again (ViewAsNotice.tsx setViewAs).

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
import { HOME_HREF } from "@/components/shell/dest";
import { clearStudioHint } from "@/lib/studio/studioEarly";
import { clearOpenKept } from "@/components/studio/play/openKept";
import { dropTrendingEarly } from "@/lib/early/trendingEarly";
import { dropLibraryEarly } from "@/lib/early/libraryEarly";
import { dropSavedEarly } from "@/lib/early/savedEarly";
import { dropCharacterEarly } from "@/lib/early/characterEarly";
import { clearHistoryKept } from "@/components/history/historyKept";
import { clearTrendingKept } from "@/components/trending/trendingKept";
import { clearProfilesCopy } from "@/components/trending/profilesCopy";
import { dropProfilesEarly } from "@/lib/early/profilesEarly";
import { dropFeedEarly } from "@/lib/early/feedEarly";
import { setViewAs } from "@/components/shell/ViewAsNotice";
import { VIEW_AS_COPY, type ViewAsState } from "@/lib/viewAs";

/** The menu's strings. The key row says "Atlas key" (keys keep their stored name). */
export const MENU_COPY = {
  week: "This week",
  credits: "Credits",
  keyLabel: "Atlas key",
  noKey: "not saved",
  costs: "Costs",
  /** the keys, the connectors, the team */
  settings: "Settings",
  library: "Library",
  dubbing: "Dubbing",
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
  /** team mode's identity — "<person> · <account>" and the role, + `tag` "TEAM" (a small pill after the line) while
   *  acting in a team; null / absent = an individual account: the name and the e-mail */
  team?: { line: string; role: string; tag?: string } | null;
  /** the switch rows (team.ts switchRowsOf — one per OTHER workspace); empty / absent = none (a solo person) */
  switches?: readonly SwitchRow[];
  /** a switch row clicked → its `to` ("personal" or the team's id) */
  onSwitch?: (to: string) => void;
  /** the row whose switch is in flight (every row off meanwhile); null / absent = none */
  switching?: string | null;
  /** the phone's popover: the same contents at phone sizes (avatar 36, the spend row 44, the key line 13, rows 44) in the
   *  PopoverMenu at right 8 / top 50, 300 wide, over a transparent scrim (a tap anywhere else closes it) */
  phone?: boolean;
  /** DB1: the Dubbing row (→ /dubbing) — only a login on the RealVoice preview gate (AccountInfo.rv) */
  dubbing?: boolean;
  /** VA1: "View as a manager" is offered (AccountInfo.viewAs) and whether it is on; absent = no row */
  viewAs?: ViewAsState;
  /** VA1: the row clicked → the mode wanted (true = view as a manager) */
  onViewAs?: (on: boolean) => void;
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

/** The phone popover's own string (the scrim's accessible name). */
export const MENU_PHONE_COPY = { close: "Close the menu" } as const;

function MenuBody({ name, email, team = null, switches = [], onSwitch, switching = null, spend, keyLast4, keyId, keyTitle, balance, themePref, onTheme, onKey, onSignOut, onClose, menuRef, className, library = false, dubbing = false, viewAs, onViewAs }: Omit<MenuViewProps, "phone"> & { className: string; library?: boolean }) {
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
      {(switches.length > 0 || viewAs) && (
        <div className="ws" role="group" aria-label={TEAM_COPY.switchGroup}>
          {switches.map((s) => (
            <button key={s.to} type="button" data-switch-to={s.to} disabled={!!switching} aria-busy={switching === s.to || undefined} onClick={() => onSwitch?.(s.to)}>
              {s.label}
            </button>
          ))}
          {viewAs && (
            <button type="button" data-view-as-toggle={viewAs.on ? "on" : "off"} disabled={!!switching} title={viewAs.on ? VIEW_AS_COPY.noticeTitle : VIEW_AS_COPY.menuOnTitle} onClick={() => onViewAs?.(!viewAs.on)}>
              {viewAs.on ? VIEW_AS_COPY.back : VIEW_AS_COPY.menuOn}
            </button>
          )}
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
        {dubbing && (
          <Link href="/dubbing" onClick={onClose} data-menu-dubbing title="Translate a video's speech into another language, in the speaker's own voice">
            {MENU_COPY.dubbing}
          </Link>
        )}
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

export default function AccountMenu({ name, email, onClose, phone = false, dubbing = false, viewAs }: {
  /** the phone's popover (below 700 px) */
  phone?: boolean;
  /** DB1: offer Dubbing (the RealVoice preview gate) */
  dubbing?: boolean;
  /** VA1: offer "View as a manager" (AccountInfo.viewAs) */
  viewAs?: ViewAsState;
  /** the account's name (the profile's username, else the email — the (app) layout's read) */
  name: string;
  email: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const theme = useTheme();
  const seed = useTeam();
  const team = teamLineOf(seed);
  // the other workspaces (personal / the teams) and the one being switched to
  const switches = switchRowsOf(seed);
  const [switching, setSwitching] = useState<string | null>(null);
  const { meta } = useKeyMeta();
  const spend = useSpend();
  const { credits } = useCredits();
  const ref = useRef<HTMLDivElement>(null);
  // the active key's balance: the same read as Costs › Keys — re-read on open only when there is none yet or it is
  // older than a minute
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

  // POST /api/account/switch → a full reload on ok (the layout seeds the new account: keys, Realtime, team); a refusal → its words
  async function switchTo(to: string) {
    if (switching) return;
    setSwitching(to);
    let words: string | null = null;
    try {
      const r = await fetch("/api/account/switch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: to }) });
      const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: string; account?: { name?: string } } | null;
      if (r.ok && j?.ok) {
        toast({ kind: "ok", title: TEAM_COPY.switched(j.account?.name || (to === "personal" ? TEAM_COPY.personalWord : TEAM_COPY.teamWord)) });
        window.location.assign(HOME_HREF);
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
    clearStudioHint(); // OP9: no Studio early-read hint left behind (lib/studio/studioEarly.ts)
    clearOpenKept(); // OP9 (vi): nor the Studio's kept open answer (studio/play/openKept.ts)
    dropTrendingEarly(); // SP-W5 6: nor a Trending view read for this session (lib/early/trendingEarly.ts)
    dropLibraryEarly(); // SP-W5 7: nor a Library list read (lib/early/libraryEarly.ts)
    dropSavedEarly(); // SP-W5 16: nor Saved's first list page and tree (lib/early/savedEarly.ts)
    dropCharacterEarly(); // C1 / C2: nor a character's Made with page or the character list (lib/early/characterEarly.ts)
    clearHistoryKept(); // HK1: nor History's kept list (history/historyKept.ts)
    clearTrendingKept(); // HK1: nor Trending's kept view (trending/trendingKept.ts)
    clearProfilesCopy(); // HK1b: nor the followed profiles' minute-old copy (trending/profilesCopy.ts)
    dropProfilesEarly(); // P1b: nor the document's early profiles read (lib/early/profilesEarly.ts)
    dropFeedEarly(); // F2: nor All generations' early first screen (lib/early/feedEarly.ts)
    router.push("/login");
    router.refresh();
  }

  // app + every key; a zero price is never displayed: nothing spent this week → the row shows no amount
  const spendText =
    BILLING_MODE === "usd" ? (spend.loaded ? (spend.combinedUsd > 0 ? fmtUsd(spend.combinedUsd) : "") : "$—") : String(credits ?? "—");
  return (
    <MenuView
      phone={phone}
      dubbing={dubbing}
      viewAs={viewAs}
      onViewAs={(on) => {
        setSwitching("view-as");
        setViewAs(on);
      }}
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
