"use client";

// The top strip (slice U0, 2026-10-12): the one glass strip on every screen. Source of truth HairHeader.dc.html +
// round 7 CHANGES §1 (the Agent tab, the Search field, the layering fix, the popup glass, the Copy table) + the
// Hairline README "App shell: top strip". 48 px, full width, fixed on top (z 20).
// - Layering (CHANGES §1 "Layering"): the glass is the header's first child span (z -1); the header is its own
//   stacking context and carries no backdrop-filter, so the account menu that opens from it blurs the page.
// - Tabs (NV1, 2026-11-05 — the contract at the top of dest.ts): four top tabs, Feed · Create · Media · Trending Hub, each
//   with its 16 px mark before the word. Feed and Trending Hub are links; Create (Studio · Playground · Workflows) and Media
//   (Characters · Saved · Library · History) are group tabs reading "Media · Library" while one of their pages is open (lit,
//   the inset underline), "Media" otherwise; a mouse hover opens the group's menu under it (120 ms; a leave closes it
//   after 200 ms), a click / Enter / Space toggles it, Escape / a click outside / focus leaving / a navigation close it.
//   destOf → groupOf decides the lit one. The reviews waiting for the user (A1) — History's count since ST1 — ride on the
//   Media tab and on the menu's History item, only when there is a count (round 7 CHANGES §1 "Open / not drawn": the
//   empty span the prototype leaves would add 6 px to every tab). Until NV1 the strip drew the nine pages flat.
// - Right group (gap 14): "{n} running" (the runs in flight, the dock's old source; hidden at 0) → History filtered to
//   Running (D13), the Search field (a button → the palette; ⌘K / Ctrl-K too), the account button → the account menu.
//   VT2 (2026-10-25 — round 11, design/handoff-view-tools-2026-10-25/CHANGES.md §1): the header is the SAME on every page —
//   logo · tabs · spacer · search · account; the page's view tools left it (they float bottom-right: ViewTools.tsx), so
//   the search box's left edge is the viewport − 352 (x 1088 at 1440) everywhere; the running link sits LEFT of the box
//   (the spacer absorbs it — the box never moves). Narrow desktop (open point 1): the box shrinks to a 200 px minimum.
// - Phone (below 700 px; the phone package, design/handoff-phone-2026-10-12): the desktop strip is hidden and the phone
//   kit's strip is drawn instead (PhoneStrip.tsx: the 52 px root strip with the tab's switch / title, or the pushed
//   strip), Search opens full screen (PhoneSearch.tsx) and the account menu is the 300 px popover; the tabs are the
//   TabBar (AppShell).
// StripView is the pure markup (the shell golden renders it); Strip is the stateful shell around it.

import { useCallback, useEffect, useRef, useState, type Dispatch, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type SetStateAction } from "react";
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

// the tabs, the groups, the strings and destOf live in dest.ts (the phone kit reads them too, without importing the strip)
export { destOf, groupOf, groupTitleOf, RUNNING_HREF, STRIP_COPY, STRIP_GROUPS, STRIP_TABS, type StripDest, type StripGroupKey } from "@/components/shell/dest";
import { destOf, GROUP_HOVER, groupOf, groupTitleOf, RUNNING_HREF, STRIP_COPY, STRIP_GROUPS, type StripDest, type StripGroupKey, type StripTop } from "@/components/shell/dest";

// ── the marks ──
function Logo() {
  // the Ascensus Lab mark (BrandMark — the agency chevron since BM1, 2026-10-30; before it Realstagram's soft square, and the handoff's phone outline as a placeholder)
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

/** NV1: a top tab's mark — 16 px, stroke 1.6, round caps, currentColor (the tab's colour: --m-mute, --m-ink when lit). */
export function TabMark({ d, size = 16, stroke = 1.6 }: { d: string; size?: number; stroke?: number }) {
  return (
    <svg className="mk" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** NV1: what a group tab's pointer, click and keys report (Strip wires them; StripView stays pure). */
export type GroupEvents = {
  /** a mouse entered the group (its tab or its menu) */
  onEnter?: (key: StripGroupKey) => void;
  /** a mouse left the group */
  onLeave?: (key: StripGroupKey) => void;
  /** a click on the group tab (the mouse and touch path) */
  onToggle?: (key: StripGroupKey) => void;
  /** a key on the group tab or inside its menu */
  onKey?: (key: StripGroupKey, e: ReactKeyboardEvent<HTMLElement>) => void;
  /** focus left an element of the group */
  onBlur?: (key: StripGroupKey, e: FocusEvent<HTMLElement>) => void;
  /** an item of the menu clicked */
  onPick?: () => void;
};

/** NV1: the id of a group's menu (the tab's aria-controls). */
export const groupMenuId = (key: StripGroupKey) => `hl-gmenu-${key}`;

/** NV1: one group tab and, while open, its menu (pure). */
function GroupTab({ g, active, open, reviewsWaiting, ev }: { g: StripTop & { items: NonNullable<StripTop["items"]> }; active: StripDest | null; open: boolean; reviewsWaiting: number; ev: GroupEvents }) {
  const on = groupOf(active) === g.key;
  const here = on ? g.items.find((t) => t.dest === active) : undefined;
  const mouse = (e: ReactPointerEvent) => e.pointerType === "mouse";
  return (
    <div
      className="hl-gwrap"
      data-gwrap={g.key}
      onPointerEnter={(e) => mouse(e) && ev.onEnter?.(g.key)}
      onPointerLeave={(e) => mouse(e) && ev.onLeave?.(g.key)}
      onKeyDown={(e) => ev.onKey?.(g.key, e)}
      onBlur={(e) => ev.onBlur?.(g.key, e)}
    >
      <Link
        href={(here ?? g.items[0]).href}
        className={`hl-tab hl-group${on ? " on" : ""}${open ? " open" : ""}`}
        aria-current={on ? "page" : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? groupMenuId(g.key) : undefined}
        data-group={g.key}
        onClick={(e: ReactMouseEvent) => {
          // the tab never navigates (a modified click opens its page in a new tab, as a link does)
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          ev.onToggle?.(g.key);
        }}
      >
        <TabMark d={g.mark} />
        {on ? groupTitleOf(active) : g.label}
        {g.key === "media" && reviewsWaiting > 0 && <span className="hl-badge">{reviewsWaiting}</span>}
      </Link>
      {open && (
        <div className="hl-gmenu hl-pop" id={groupMenuId(g.key)} role="menu" aria-label={g.label} data-gmenu={g.key}>
          {g.items.map((t) => {
            const cur = active === t.dest;
            return (
              <Link key={t.dest} href={t.href} role="menuitem" className={cur ? "on" : undefined} aria-current={cur ? "page" : undefined} data-tab={t.dest} onClick={ev.onPick}>
                {t.label}
                {t.dest === "history" && reviewsWaiting > 0 && <span className="hl-badge">{reviewsWaiting}</span>}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export type StripViewProps = {
  active: StripDest | null;
  /** the account's name (its initial is the button's letter) */
  name: string;
  /** the runs in flight; "{n} running" only when > 0 */
  running: number;
  /** History's badge — reviews waiting for the user (A1; on the Agent tab until ST1; NV1: on the Media tab and the menu's
   *  History item); none at 0 */
  reviewsWaiting?: number;
  /** NV1: the group whose menu is open (Create / Media); null = none */
  group?: StripGroupKey | null;
  /** NV1: the group tabs' pointer, click and key reports */
  groupEvents?: GroupEvents;
  menuOpen?: boolean;
  /** the open account menu (rendered inside the header, at top 46 / right 10) */
  menu?: ReactNode;
  onSearch?: () => void;
  onMenu?: () => void;
};

/** The strip's markup, pure (no hooks) — Strip wires it; the shell golden renders it. */
export function StripView({ active, name, running, reviewsWaiting = 0, group = null, groupEvents = {}, menuOpen = false, menu = null, onSearch, onMenu }: StripViewProps) {
  return (
    <div className="hl-stripwrap">
      <header className="hl-strip">
        <span className="hl-glass" aria-hidden="true" />
        <Link href="/feed" className="hl-logo" title={STRIP_COPY.logo} aria-label={STRIP_COPY.logo}>
          <Logo />
        </Link>
        <nav className="hl-nav" aria-label={STRIP_COPY.logo}>
          {STRIP_GROUPS.map((g) => {
            if (g.items) return <GroupTab key={g.key} g={g} active={active} open={group === g.key} reviewsWaiting={reviewsWaiting} ev={groupEvents} />;
            const on = groupOf(active) === g.key;
            return (
              <Link key={g.key} href={g.href} className={`hl-tab${on ? " on" : ""}`} aria-current={on ? "page" : undefined} data-tab={g.dests[0]}>
                <TabMark d={g.mark} />
                {g.label}
              </Link>
            );
          })}
        </nav>
        <span className="hl-spacer" />
        <div className="hl-right">
          {running > 0 && (
            <Link href={RUNNING_HREF} className="hl-run" data-strip-running>
              <Ring />
              {STRIP_COPY.running(running)}
            </Link>
          )}
          <button type="button" className="hl-field" aria-label={STRIP_COPY.fieldLabel} title={STRIP_COPY.fieldTitle} onClick={onSearch}>
            <SearchIcon size={13} stroke={2.2} />
            <span className="ph">{STRIP_COPY.field}</span>
            <span className="k">{STRIP_COPY.fieldKey}</span>
          </button>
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
  const phone = useIsPhone();
  const slots = usePhoneSlots();
  const [menuOpen, setMenuOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  // the text Search opens with (openSearch(prefill)); "" from the field / ⌘K
  const [prefill, setPrefill] = useState("");
  const [openId, setOpenId] = useState(0); // a new open with new text remounts it
  // NV1: the open group menu (Create / Media) on the desktop
  const [group, setGroup] = useState<StripGroupKey | null>(null);
  // a navigation closes them all (state adjusted while rendering, React's "storing information from previous renders")
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMenuOpen(false);
    setPalette(false);
    setGroup(null);
  }

  // ⌘K / Ctrl-K opens the palette from any screen (CHANGES §2 "Behaviour")
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMenuOpen(false);
        setGroup(null);
        setPrefill("");
        setPalette(true);
      }
    };
    // openSearch(prefill) from any screen (A2): reopened with the new text even when it is open
    const onOpen = (e: Event) => {
      const q = (e as CustomEvent<{ q?: string }>).detail?.q;
      setMenuOpen(false);
      setGroup(null);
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
  const groupEvents = useGroupMenus(group, setGroup, () => setMenuOpen(false));
  const openSearch = () => {
    setMenuOpen(false);
    setGroup(null);
    setPrefill("");
    setPalette(true);
  };
  const toggleMenu = () => {
    setGroup(null);
    setMenuOpen((o) => !o);
  };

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
        group={phone ? null : group}
        groupEvents={groupEvents}
        menuOpen={menuOpen}
        menu={menuOpen && !phone ? <AccountMenu name={name} email={email} onClose={closeMenu} /> : null}
        onSearch={openSearch}
        onMenu={toggleMenu}
      />
      {palette && (phone ? <PhoneSearch key={openId} onClose={closePalette} initial={prefill} /> : <Palette key={openId} onClose={closePalette} initial={prefill} />)}
    </>
  );
}

// ── NV1: the group menus' behaviour (the desktop) ──
const ITEM_SEL = '[role="menuitem"]';
const wrapOf = (key: StripGroupKey) => document.querySelector<HTMLElement>(`[data-gwrap="${key}"]`);
const itemsOf = (key: StripGroupKey) => [...(wrapOf(key)?.querySelectorAll<HTMLElement>(ITEM_SEL) ?? [])];
const tabOf = (key: StripGroupKey) => wrapOf(key)?.querySelector<HTMLElement>("[data-group]") ?? null;

/** The menu item a key moves the focus to (↓ / ↑ wrap; Home / End the ends); null = not a move key. Exported for the golden. */
export function menuMoveOf(at: number, n: number, key: string): number | null {
  if (n <= 0) return null;
  if (key === "ArrowDown") return at < 0 ? 0 : (at + 1) % n;
  if (key === "ArrowUp") return at < 0 ? n - 1 : (at - 1 + n) % n;
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  return null;
}

/** The hover delays, the toggle, the keys and the closers of the group menus; `closeOthers` shuts the account menu. */
function useGroupMenus(open: StripGroupKey | null, setOpen: Dispatch<SetStateAction<StripGroupKey | null>>, closeOthers: () => void): GroupEvents {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // a keyboard open lands on the first item once the menu is drawn (set by the key, consumed by the effect below)
  const focusFirst = useRef(false);
  const clear = () => {
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = undefined;
  };
  useEffect(() => {
    const t = timer;
    return () => {
      if (t.current !== undefined) clearTimeout(t.current);
    };
  }, []);

  useEffect(() => {
    if (!open || !focusFirst.current) return;
    focusFirst.current = false;
    itemsOf(open)[0]?.focus();
  }, [open]);

  // while a menu is open: a press outside the group closes it; Escape closes it (and hands the focus back to its tab)
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest?.(`[data-gwrap="${open}"]`)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const inside = !!wrapOf(open)?.contains(document.activeElement);
      setOpen(null);
      if (inside) tabOf(open)?.focus();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  const show = (key: StripGroupKey) => {
    closeOthers();
    setOpen(key);
  };
  return {
    onEnter: (key) => {
      clear();
      if (open === key) return;
      // another menu already open → switch at once; else the hover delay
      if (open) show(key);
      else timer.current = setTimeout(() => show(key), GROUP_HOVER.open);
    },
    onLeave: (key) => {
      clear();
      timer.current = setTimeout(() => setOpen((o) => (o === key ? null : o)), GROUP_HOVER.close);
    },
    onToggle: (key) => {
      clear();
      if (open === key) setOpen(null);
      else show(key);
    },
    onKey: (key, e) => {
      const target = e.target as HTMLElement;
      const onTab = target.matches("[data-group]");
      if (onTab && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        clear();
        if (open === key) setOpen(null);
        else {
          focusFirst.current = true;
          show(key);
        }
        return;
      }
      if (onTab && e.key === "ArrowDown" && open !== key) {
        e.preventDefault();
        clear();
        focusFirst.current = true;
        show(key);
        return;
      }
      if (open !== key) return;
      const items = itemsOf(key);
      const to = menuMoveOf(onTab ? -1 : items.indexOf(target), items.length, e.key);
      if (to === null) return;
      e.preventDefault();
      items[to]?.focus();
    },
    onBlur: (key, e) => {
      // focus moved to something outside the group → close; nowhere (a click on the page, Safari's links) → the press
      // outside decides
      const next = e.relatedTarget as Node | null;
      if (next && !e.currentTarget.contains(next)) setOpen((o) => (o === key ? null : o));
    },
    onPick: () => {
      clear();
      setOpen(null);
    },
  };
}
