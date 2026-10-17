"use client";

// The top strip (slice U0, 2026-10-12): the one glass strip on every screen. Source of truth HairHeader.dc.html +
// round 7 CHANGES §1 (the Agent tab, the Search field, the layering fix, the popup glass, the Copy table) + the
// Hairline README "App shell: top strip". 48 px, full width, fixed on top (z 20).
// - Layering (CHANGES §1 "Layering"): the glass is the header's first child span (z -1); the header is its own
//   stacking context and carries no backdrop-filter, so the account menu that opens from it blurs the page.
// - Tabs (round 10 CHANGES §1, ST1 2026-10-17): Feed · Studio · Workflows · Playground · Characters · Trending · History;
//   destOf decides the lit one. The Agent tab is gone: its badge — the reviews waiting for the user (A1) — sits on
//   History, where the reviews now live (/reviews lights History), and renders only when there is a count (round 7
//   CHANGES §1 "Open / not drawn": the empty span the prototype leaves would add 6 px to every tab).
// - Right group (gap 14): the Search field (a button → the palette; ⌘K / Ctrl-K too), "{n} running" (the runs in flight,
//   the dock's old source; hidden at 0) → History filtered to Running (D13), the view-tools slot a page fills through
//   useStripTools(node) (empty in U0), the account button → the account menu.
// - Phone (below 700 px; the phone package, design/handoff-phone-2026-10-12): the desktop strip is hidden and the phone
//   kit's strip is drawn instead (PhoneStrip.tsx: the 52 px root strip with the tab's switch / title, or the pushed
//   strip), Search opens full screen (PhoneSearch.tsx) and the account menu is the 300 px popover; the tabs are the
//   TabBar (AppShell).
// StripView is the pure markup (the shell golden renders it); Strip is the stateful shell around it.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { BrandMark } from "@/components/shell/BrandMark";
import Link from "next/link";
import AccountMenu from "@/components/shell/AccountMenu";
import Palette, { SearchIcon } from "@/components/shell/Palette";
import PhoneSearch from "@/components/shell/PhoneSearch";
import { OPEN_SEARCH_EVENT } from "@/components/search/useSearch";
import { noteInAppNavigation, PhoneStripView, PushedStrip, pushedOf, rootTitleOf } from "@/components/shell/PhoneStrip";
import { usePhoneSlots } from "@/components/shell/phoneSlots";
import { initialOf } from "@/components/shell/KeyMeta";
import { useRunsInFlight } from "@/components/runs/useRunData";
import { useIsPhone } from "@/lib/useIsPhone";

// the tabs, the strings and destOf live in dest.ts (the phone kit reads them too, without importing the strip)
export { destOf, RUNNING_HREF, STRIP_COPY, STRIP_TABS, type StripDest } from "@/components/shell/dest";
import { destOf, RUNNING_HREF, STRIP_COPY, STRIP_TABS, type StripDest } from "@/components/shell/dest";

// ── the view-tools slot: a page puts its own controls (shape, − / +, Filter) in the strip ──
const SetToolsCtx = createContext<(n: ReactNode) => void>(() => {});
const ToolsCtx = createContext<ReactNode>(null);

/** Put `node` in the strip's view-tools slot while the calling page is mounted. The setter lives in its own context,
 *  so the page never re-renders from the slot (no loop when `node` is a new element every render). */
export function useStripTools(node: ReactNode): void {
  const set = useContext(SetToolsCtx);
  useEffect(() => {
    set(node);
  }, [node, set]);
  useEffect(() => () => set(null), [set]);
}

export function StripToolsProvider({ children }: { children: ReactNode }) {
  const [node, setNode] = useState<ReactNode>(null);
  return (
    <SetToolsCtx.Provider value={setNode}>
      <ToolsCtx.Provider value={node}>{children}</ToolsCtx.Provider>
    </SetToolsCtx.Provider>
  );
}

// ── the marks ──
function Logo() {
  // the Realstagram mark (BrandMark) — the handoff's phone outline was a placeholder (Daniel, 2026-10-12)
  return (
    <BrandMark size={22} />
  );
}

function Ring() {
  // static: an arc over a faint circle — nothing animates (CHANGES §1 "Running status"; no spinners)
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="8.5" opacity=".3" />
      <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" />
    </svg>
  );
}

export type StripViewProps = {
  active: StripDest | null;
  /** the account's name (its initial is the button's letter) */
  name: string;
  /** the runs in flight; "{n} running" only when > 0 */
  running: number;
  /** History's badge — reviews waiting for the user (A1; on the Agent tab until ST1); none at 0 */
  reviewsWaiting?: number;
  menuOpen?: boolean;
  /** the page's view tools (useStripTools) */
  tools?: ReactNode;
  /** the open account menu (rendered inside the header, at top 46 / right 10) */
  menu?: ReactNode;
  onSearch?: () => void;
  onMenu?: () => void;
};

/** The strip's markup, pure (no hooks) — Strip wires it; the shell golden renders it. */
export function StripView({ active, name, running, reviewsWaiting = 0, menuOpen = false, tools = null, menu = null, onSearch, onMenu }: StripViewProps) {
  return (
    <div className="hl-stripwrap">
      <header className="hl-strip">
        <span className="hl-glass" aria-hidden="true" />
        <Link href="/feed" className="hl-logo" title={STRIP_COPY.logo} aria-label={STRIP_COPY.logo}>
          <Logo />
        </Link>
        <nav className="hl-nav" aria-label={STRIP_COPY.logo}>
          {STRIP_TABS.map((t) => {
            const on = active === t.dest;
            return (
              <Link key={t.dest} href={t.href} className={`hl-tab${on ? " on" : ""}`} aria-current={on ? "page" : undefined} data-tab={t.dest}>
                {t.label}
                {t.dest === "history" && reviewsWaiting > 0 && <span className="hl-badge">{reviewsWaiting}</span>}
              </Link>
            );
          })}
        </nav>
        <span className="hl-spacer" />
        <div className="hl-right">
          <button type="button" className="hl-field" aria-label={STRIP_COPY.fieldLabel} title={STRIP_COPY.fieldTitle} onClick={onSearch}>
            <SearchIcon size={13} stroke={2.2} />
            <span className="ph">{STRIP_COPY.field}</span>
            <span className="k">{STRIP_COPY.fieldKey}</span>
          </button>
          {running > 0 && (
            <Link href={RUNNING_HREF} className="hl-run" data-strip-running>
              <Ring />
              {STRIP_COPY.running(running)}
            </Link>
          )}
          <div className="hl-tools">{tools}</div>
          <button
            type="button"
            className={`hl-me${menuOpen ? " open" : ""}`}
            data-account-trigger
            title={STRIP_COPY.account}
            aria-label={STRIP_COPY.account}
            aria-expanded={menuOpen}
            onClick={onMenu}
          >
            {initialOf(name)}
          </button>
        </div>
        {menu}
      </header>
    </div>
  );
}

export default function Strip({ pathname, name, email, reviewsWaiting = 0 }: {
  pathname: string;
  name: string;
  email: string | null;
  reviewsWaiting?: number;
}) {
  const { inFlight } = useRunsInFlight();
  const tools = useContext(ToolsCtx);
  const phone = useIsPhone();
  const slots = usePhoneSlots();
  const [menuOpen, setMenuOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  // the text Search opens with (openSearch(prefill)); "" from the field / ⌘K
  const [prefill, setPrefill] = useState("");
  const [openId, setOpenId] = useState(0); // a new open with new text remounts it
  // a navigation closes both (state adjusted while rendering, React's "storing information from previous renders")
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMenuOpen(false);
    setPalette(false);
  }

  // ⌘K / Ctrl-K opens the palette from any screen (CHANGES §2 "Behaviour")
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMenuOpen(false);
        setPrefill("");
        setPalette(true);
      }
    };
    // openSearch(prefill) from any screen (A2): reopened with the new text even when it is open
    const onOpen = (e: Event) => {
      const q = (e as CustomEvent<{ q?: string }>).detail?.q;
      setMenuOpen(false);
      setPrefill(typeof q === "string" ? q : "");
      setOpenId((n) => n + 1);
      setPalette(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
    };
  }, []);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const closePalette = useCallback(() => setPalette(false), []);
  // Back on a pushed screen may use the history only after an in-app navigation (PhoneStrip)
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (pathname !== firstPath.current) noteInAppNavigation();
  }, [pathname]);

  const active = destOf(pathname);
  const pushed = slots.pushed ?? pushedOf(pathname);
  const openSearch = () => {
    setMenuOpen(false);
    setPrefill("");
    setPalette(true);
  };
  const toggleMenu = () => setMenuOpen((o) => !o);

  return (
    <>
      {/* the phone kit's strip (CSS shows it below 700 px only; the desktop strip is hidden there) */}
      {pushed ? (
        <PushedStrip {...pushed} />
      ) : (
        <PhoneStripView
          name={name}
          running={inFlight}
          title={slots.switchNode ?? rootTitleOf(active)}
          tools={tools}
          menuOpen={menuOpen && phone}
          onSearch={openSearch}
          onMenu={toggleMenu}
        />
      )}
      {menuOpen && phone && <AccountMenu phone name={name} email={email} onClose={closeMenu} />}
      <StripView
        active={active}
        name={name}
        running={inFlight}
        reviewsWaiting={reviewsWaiting}
        menuOpen={menuOpen}
        tools={tools}
        menu={menuOpen && !phone ? <AccountMenu name={name} email={email} onClose={closeMenu} /> : null}
        onSearch={openSearch}
        onMenu={toggleMenu}
      />
      {palette && (phone ? <PhoneSearch key={openId} onClose={closePalette} initial={prefill} /> : <Palette key={openId} onClose={closePalette} initial={prefill} />)}
    </>
  );
}
