"use client";

// The top strip: the one glass strip on every screen. 48 px, full width, fixed on top (z 20).
// - Layering: the glass is the header's first child span (z -1); the header is its own stacking context and carries no
//   backdrop-filter, so the account menu that opens from it blurs the page.
// - Tabs (the contract at the top of dest.ts): four top tabs, Feed · Create · Media · Trending Hub, each with its 16 px
//   mark before the word. Feed and Trending Hub are links; Create (Studio · Playground · Workflows) and Media (Characters
//   · Saved · Library · History) are group tabs reading "Media · Library" while one of their pages is open (lit, the inset
//   underline), "Media" otherwise; a mouse hover opens the group's menu under it (120 ms; a leave closes it after
//   200 ms), a mouse click / Enter goes to the group's first page (TB1), a tap / Space toggles it, Escape / a click outside / focus leaving / a navigation close it.
//   destOf → groupOf decides the lit one.
// - Right group (gap 14): "{n} running" (the runs in flight; hidden at 0) → History filtered to Running, the Search field
//   (a button → the palette; ⌘K / Ctrl-K too), the account button → the account menu. The header is the SAME on every
//   page — logo · tabs · spacer · search · account; page view tools float bottom-right (ViewTools.tsx), so the search
//   box's left edge is the viewport − 352 everywhere; the running link sits LEFT of the box (the spacer absorbs it — the
//   box never moves). Narrow desktop: the box shrinks to a 200 px minimum.
// - Phone (below 700 px): the desktop strip is hidden and the phone kit's strip is drawn instead (PhoneStrip.tsx: the
//   52 px root strip with the tab's switch / title, or the pushed strip), Search opens full screen (PhoneSearch.tsx) and
//   the account menu is the 300 px popover; the tabs are the TabBar (AppShell).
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
import type { ViewAsState } from "@/lib/viewAs";

// the tabs, the groups, the strings and destOf live in dest.ts (the phone kit reads them too, without importing the strip)
export { destOf, groupOf, groupTitleOf, RUNNING_HREF, STRIP_COPY, STRIP_GROUPS, STRIP_TABS, type StripDest, type StripGroupKey } from "@/components/shell/dest";
import { destOf, GROUP_HOVER, groupOf, HOME_HREF, groupTitleOf, RUNNING_HREF, STRIP_COPY, STRIP_GROUPS, STRIP_MARKS, TUTORIALS_HREF, type StripDest, type StripGroupKey, type StripTop } from "@/components/shell/dest";

// ── the marks ──
function Logo() {
  // the brand mark (BrandMark)
  return (
    <BrandMark size={22} />
  );
}

function Ring() {
  // static: an arc over a faint circle — nothing animates (no spinners)
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="8.5" opacity=".3" />
      <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" />
    </svg>
  );
}

/** a top tab's mark — 16 px, stroke 1.6, round caps, currentColor (the tab's colour: --m-mute, --m-ink when lit). */
export function TabMark({ d, size = 16, stroke = 1.6 }: { d: string; size?: number; stroke?: number }) {
  return (
    <svg className="mk" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** what a group tab's pointer, click and keys report (Strip wires them; StripView stays pure). */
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

/** the id of a group's menu (the tab's aria-controls). */
export const groupMenuId = (key: StripGroupKey) => `hl-gmenu-${key}`;

/** one group tab and, while open, its menu (pure). */
function GroupTab({ g, active, open, ev }: { g: StripTop & { items: NonNullable<StripTop["items"]> }; active: StripDest | null; open: boolean; ev: GroupEvents }) {
  const on = groupOf(active) === g.key;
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
        href={g.items[0].href}
        className={`hl-tab hl-group${on ? " on" : ""}${open ? " open" : ""}`}
        aria-current={on ? "page" : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? groupMenuId(g.key) : undefined}
        data-group={g.key}
        onClick={(e: ReactMouseEvent) => {
          // TB1 (2026-12-02, Bartolic: "clicking on Studio gets you on the image row"): a mouse click goes to the group's
          // first page (Studio → Image Studio, Media → Characters), as a link; the hover keeps the menu. A touch has no
          // hover, so a tap toggles the menu instead.
          if ((e.nativeEvent as PointerEvent).pointerType === "touch") {
            e.preventDefault();
            ev.onToggle?.(g.key);
            return;
          }
          ev.onPick?.();
        }}
      >
        <TabMark d={g.mark} />
        {on ? groupTitleOf(active) : g.label}
      </Link>
      {open && g.sections ? (
        // SP1: a group in parts (Create: Image · Video) — each part a row; a hover (or focus) on it opens its pages beside it
        <div className="hl-gmenu hl-pop hl-gparts" id={groupMenuId(g.key)} role="menu" aria-label={g.label} data-gmenu={g.key}>
          {g.sections.map((sec) => {
            const here = sec.items.some((t) => t.dest === active);
            // DT1: a part with one page (Image: the Image Studio) is its row alone, no pages beside it
            const more = sec.items.length > 1;
            return (
              <div key={sec.key} className={`hl-gsec${here ? " here" : ""}`} data-gsec={sec.key}>
                <Link href={sec.items[0].href} role="menuitem" aria-haspopup={more ? "menu" : undefined} className={here ? "on" : undefined} data-sec={sec.key} onClick={ev.onPick}>
                  <span className="n">{sec.label}</span>
                  {more ? (
                    <svg className="cv" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  ) : null}
                </Link>
                {more ? (
                  <div className="hl-gsub hl-pop" role="menu" aria-label={sec.label}>
                    {sec.items.map((t) => {
                      const cur = active === t.dest;
                      return (
                        <Link key={t.dest} href={t.href} role="menuitem" className={cur ? "on" : undefined} aria-current={cur ? "page" : undefined} data-tab={t.dest} onClick={ev.onPick}>
                          {t.label}
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : open ? (
        <div className="hl-gmenu hl-pop" id={groupMenuId(g.key)} role="menu" aria-label={g.label} data-gmenu={g.key}>
          {g.items.map((t) => {
            const cur = active === t.dest;
            return (
              <Link key={t.dest} href={t.href} role="menuitem" className={cur ? "on" : undefined} aria-current={cur ? "page" : undefined} data-tab={t.dest} onClick={ev.onPick}>
                {t.label}
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export type StripViewProps = {
  active: StripDest | null;
  /** the account's name (its initial is the button's letter) */
  name: string;
  /** the runs in flight; "{n} running" only when > 0 */
  running: number;
  /** the group whose menu is open (Create / Media); null = none */
  group?: StripGroupKey | null;
  /** the group tabs' pointer, click and key reports */
  groupEvents?: GroupEvents;
  menuOpen?: boolean;
  /** the open account menu (rendered inside the header, at top 46 / right 10) */
  menu?: ReactNode;
  onSearch?: () => void;
  onMenu?: () => void;
  /** TU3: the page is the Tutorials page (its link on the right is lit) */
  tutorials?: boolean;
};

/** The strip's markup, pure (no hooks) — Strip wires it; the shell golden renders it. */
export function StripView({ active, name, running, group = null, groupEvents = {}, menuOpen = false, menu = null, onSearch, onMenu, tutorials = false }: StripViewProps) {
  return (
    <div className="hl-stripwrap">
      <header className="hl-strip">
        <span className="hl-glass" aria-hidden="true" />
        <Link href={HOME_HREF} className="hl-logo" title={STRIP_COPY.logo} aria-label={STRIP_COPY.logo}>
          <Logo />
        </Link>
        <nav className="hl-nav" aria-label={STRIP_COPY.logo}>
          {STRIP_GROUPS.map((g) => {
            if (g.items) return <GroupTab key={g.key} g={g} active={active} open={group === g.key} ev={groupEvents} />;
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
          {/* TU3: left of the search box, so the box and the account keep their places (VT2) */}
          <Link href={TUTORIALS_HREF} className={`hl-tab hl-tut${tutorials ? " on" : ""}`} aria-current={tutorials ? "page" : undefined} data-tab="tutorials">
            <TabMark d={STRIP_MARKS.tutorials} />
            {STRIP_COPY.tutorials}
          </Link>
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

export default function Strip({ pathname, name, email, viewAs }: {
  pathname: string;
  name: string;
  email: string | null;
  /** VA1: "View as a manager" offered (AccountInfo.viewAs): the account menu's row */
  viewAs?: ViewAsState;
}) {
  const { inFlight } = useRunsInFlight();
  const phone = useIsPhone();
  const slots = usePhoneSlots();
  const [menuOpen, setMenuOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  // the text Search opens with (openSearch(prefill)); "" from the field / ⌘K
  const [prefill, setPrefill] = useState("");
  const [openId, setOpenId] = useState(0); // a new open with new text remounts it
  // the open group menu (Create / Media) on the desktop
  const [group, setGroup] = useState<StripGroupKey | null>(null);
  // a navigation closes them all (state adjusted while rendering, React's "storing information from previous renders")
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMenuOpen(false);
    setPalette(false);
    setGroup(null);
  }

  // ⌘K / Ctrl-K opens the palette from any screen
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
    // openSearch(prefill) from any screen: reopened with the new text even when it is open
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
      {menuOpen && phone && <AccountMenu phone name={name} email={email} viewAs={viewAs} onClose={closeMenu} />}
      <StripView
        active={active}
        name={name}
        running={inFlight}
        group={phone ? null : group}
        groupEvents={groupEvents}
        menuOpen={menuOpen}
        menu={menuOpen && !phone ? <AccountMenu name={name} email={email} viewAs={viewAs} onClose={closeMenu} /> : null}
        onSearch={openSearch}
        onMenu={toggleMenu}
        tutorials={pathname === TUTORIALS_HREF || pathname.startsWith(`${TUTORIALS_HREF}/`)}
      />
      {palette && (phone ? <PhoneSearch key={openId} onClose={closePalette} initial={prefill} /> : <Palette key={openId} onClose={closePalette} initial={prefill} />)}
    </>
  );
}

// ── the group menus' behaviour (the desktop) ──
const ITEM_SEL = '[role="menuitem"]';
const wrapOf = (key: StripGroupKey) => document.querySelector<HTMLElement>(`[data-gwrap="${key}"]`);
// the items the keys move through: the ones shown (a part's pages count only while it is open)
const itemsOf = (key: StripGroupKey) => [...(wrapOf(key)?.querySelectorAll<HTMLElement>(ITEM_SEL) ?? [])].filter((el) => el.getClientRects().length > 0);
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
      if (onTab && e.key === " ") {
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
