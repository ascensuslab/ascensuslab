"use client";

// The phone's tab bar. Below 700 px only (hairline.css): bottom 0, 64 px with 8 px bottom padding (+
// env(safe-area-inset-bottom)), z 20, the glass on a child span with a hairline on top. Each tab: a 22 px stroke icon
// (1.7) over a 10.5 px label, gap 3; lit --m-ink 600, others --m-mute 500. Shown on tab roots and simple pushed screens
// (Costs: no tab lit); hidden on task screens (useHideTabBar) and under the full-screen layers (Search draws over it).
// FOUR equal columns, the strip's top tabs (the contract at the top of dest.ts) — Feed · Create · Media · Trending Hub —
// with their marks (dest.ts STRIP_MARKS). Feed and Trending Hub are links (`data-tab`); Create and Media (`data-group`)
// open a bottom sheet (Sheet.tsx) with the group's pages as rows — the current one ticked; a tap navigates and closes.
// The lit tab follows the group (phoneTabOf = groupOf: the Playground and Workflows light Create, Saved / the Library /
// History / Characters light Media).

import { useState } from "react";
import Link from "next/link";
import Sheet, { SheetView } from "@/components/shell/Sheet";
import { groupOf, HOME_HREF, STRIP_GROUPS, type StripDest, type StripGroupKey, type StripTab } from "@/components/shell/dest";

export type PhoneTab = StripGroupKey;

/** The bar's tabs, in order: the strip's top tabs (a link for Feed / Trending Hub; a group's pages for Create / Media) and
 *  their marks as the 22 px icons. */
export const TAB_BAR: { tab: PhoneTab; label: string; href?: string; items?: StripTab[]; d: string }[] = STRIP_GROUPS.map((g) => ({
  tab: g.key,
  label: g.short ?? g.label,
  ...(g.href ? { href: g.href } : {}),
  ...(g.items ? { items: g.items } : {}),
  d: g.mark,
}));

/** The tab a strip destination lights on the phone — its group; a pushed screen (Costs, a run) lights none. */
export function phoneTabOf(dest: StripDest | null, pushed = false): PhoneTab | null {
  if (pushed) return null; // a pushed screen (Costs) lights no tab
  return groupOf(dest);
}

/** The check of the current page's row (History's filter sheets' glyph). */
const CHECK_D = "M5 12.5l4.5 4.5L19 7.5";

/** A group's pages as the sheet's rows, pure: the current one 600 + ticked (aria-current),  */
export function GroupRows({ group, current, onPick }: { group: PhoneTab; current: StripDest | null; onPick?: () => void }) {
  const g = STRIP_GROUPS.find((x) => x.key === group);
  if (!g?.items) return null;
  const row = (t: StripTab) => {
    const cur = current === t.dest;
    return (
      <Link key={t.dest} href={t.href} className={cur ? "on" : undefined} aria-current={cur ? "page" : undefined} data-tab={t.dest} onClick={onPick}>
        <span className="n">{t.label}</span>
        <span className="k" aria-hidden="true">
          {cur ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={CHECK_D} />
            </svg>
          ) : null}
        </span>
      </Link>
    );
  };
  return (
    <nav className="hl-grows" aria-label={g.label} data-gsheet={g.key}>
      {/* SP1: a group in parts (Create: Image · Video) — each part's name over its pages */}
      {g.sections
        ? g.sections.flatMap((sec) => [
            <div key={`h:${sec.key}`} className="hl-gsh" data-gsec={sec.key}>
              {sec.label}
            </div>,
            ...sec.items.map(row),
          ])
        : g.items.map(row)}
    </nav>
  );
}

/** A group's sheet, pure (the shell golden renders it; TabBar mounts the live one). */
export function GroupSheetView({ group, current, onClose }: { group: PhoneTab; current: StripDest | null; onClose?: () => void }) {
  const g = STRIP_GROUPS.find((x) => x.key === group);
  return (
    <SheetView title={g?.label ?? ""} onClose={onClose}>
      <GroupRows group={group} current={current} onPick={onClose} />
    </SheetView>
  );
}

export type TabBarViewProps = {
  /** the lit tab (phoneTabOf) */
  active: PhoneTab | null;
  /** the page (destOf) — a group tab's link and the sheet's tick */
  current?: StripDest | null;
  /** the group whose sheet is open */
  sheet?: PhoneTab | null;
  /** a tap on Create / Media */
  onGroup?: (key: PhoneTab) => void;
};

/** The bar's markup, pure (no hooks). */
export function TabBarView({ active, current = null, sheet = null, onGroup }: TabBarViewProps) {
  return (
    <nav className="hl-tabbar" aria-label="Tabs">
      <span className="hl-glass up" aria-hidden="true" />
      {TAB_BAR.map((t) => {
        const on = active === t.tab;
        const body = (
          <>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={t.d} />
            </svg>
            <span className="l">
              {t.label}
            </span>
          </>
        );
        if (!t.items) {
          return (
            <Link key={t.tab} href={t.href ?? HOME_HREF} className={on ? "on" : undefined} aria-current={on ? "page" : undefined} data-tab={t.tab}>
              {body}
            </Link>
          );
        }
        // a group: its page's link (the first page outside it — a long press / a new tab), a tap opens the sheet
        const here = t.items.find((x) => x.dest === current);
        return (
          <Link
            key={t.tab}
            href={(here ?? t.items[0]).href}
            className={on ? "on" : undefined}
            aria-current={on ? "page" : undefined}
            aria-haspopup="dialog"
            aria-expanded={sheet === t.tab}
            data-group={t.tab}
            onClick={(e) => {
              e.preventDefault();
              onGroup?.(t.tab);
            }}
          >
            {body}
          </Link>
        );
      })}
    </nav>
  );
}

export default function TabBar({ active, current = null }: { active: PhoneTab | null; current?: StripDest | null }) {
  const [sheet, setSheet] = useState<PhoneTab | null>(null);
  // a navigation closes the sheet (state adjusted while rendering, as the strip does)
  const [lastAt, setLastAt] = useState(current);
  if (lastAt !== current) {
    setLastAt(current);
    setSheet(null);
  }
  const close = () => setSheet(null);
  const g = sheet ? STRIP_GROUPS.find((x) => x.key === sheet) : undefined;
  return (
    <>
      <TabBarView active={active} current={current} sheet={sheet} onGroup={(k) => setSheet((s) => (s === k ? null : k))} />
      {sheet && g && (
        <Sheet title={g.label} onClose={close}>
          <GroupRows group={sheet} current={current} onPick={close} />
        </Sheet>
      )}
    </>
  );
}
