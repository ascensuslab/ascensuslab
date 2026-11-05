// The strip's tabs, strings and the route → tab rule (slice U0, 2026-10-12 — round 7 CHANGES §1 "Copy (strip)"; the
// Hairline README "History — Runs merged in"). Pure, shared by the desktop strip (Strip.tsx) and the phone kit.
// ST1 (2026-10-17 — round 10 CHANGES §1, Daniel's pick "next to Feed"): the Studio sits second; the Agent tab is gone —
// its reviews live at /reviews (slice R2), which lights History, and old /agent links do too.
// SV1 (2026-10-19, docs/SAVED.md): Saved — the user's own folders of agency reels — sits between Trending and History.
// Studio round 11 (SR1, 2026-10-31 — CHANGES §1.1, Daniel): Workflows moved from third to last.
// LB1 (2026-11-04, Daniel: "we need library for clothing / background / misc items"): Library — the wardrobe as a page —
// right after Saved.
//
// NV1 (2026-11-05 — Daniel: "we have a lot of tabs on the top right now … group them together … library, saved, characters
// … are like media, and even history could go there … generation would be like studio, playground, and workflows. And then
// trending hub is its own hub. And maybe add icons for those … you hover, and then they display under them"). THE CONTRACT:
// - STRIP_GROUPS = the strip's four TOP tabs, in order: **Feed** (a plain tab → /feed) · **Create** (a group: Studio ·
//   Playground · Workflows) · **Media** (a group: Characters · Saved · Library · History) · **Trending Hub** (a plain tab →
//   /trending). A group's items ARE the STRIP_TABS entries (STRIP_TABS stays the flat list of the nine pages — the palette
//   and the goldens read it; destOf is unchanged).
// - groupOf(dest) = the top tab that holds the page ("feed" · "create" · "media" · "trending"; null = none — `/`, Costs,
//   Settings). groupTitleOf(dest) = what that top tab reads on the page: "Media · Library" inside a group, the plain label
//   for Feed / Trending Hub ("" for none). GROUP_SEP is the " · " between the two.
// - Each top tab carries a `mark`: one hairline glyph, a stroke path in the phone bar's 24-unit box (no fill; currentColor,
//   round caps) — 16 px / stroke 1.6 before the word on the desktop strip, 22 px / 1.7 over the label in the phone bar. The
//   group menus' and the sheets' items carry none.
// - The desktop (Strip.tsx): a plain tab is a link (`a.hl-tab`, `data-tab=<dest>`); a group tab is `a.hl-tab.hl-group`
//   (`data-group=<key>`, aria-haspopup="menu", aria-expanded) reading groupTitleOf inside the group, the group's label
//   outside; lit (`.on`, the inset underline, aria-current) while the page is one of its items. A mouse hover opens its menu
//   (`.hl-gmenu`, role="menu") after GROUP_HOVER.open ms and a leave closes it after GROUP_HOVER.close ms (the pointer
//   travels into it); a click / Enter / Space toggles it (the keyboard and touch path), ↓ opens it on the first item, ↑ / ↓ /
//   Home / End move inside, Escape, a click outside, focus leaving and a navigation close it. Its items are links
//   (role="menuitem", `data-tab=<dest>`, aria-current + lit on the current page). History's count (the reviews waiting)
//   sits on the Media tab and on the History item.
// - The phone (TabBar.tsx): the bar = the same four (Feed · Create · Media · Trending Hub); phoneTabOf(dest) = groupOf(dest)
//   (none on a pushed screen); a tap on Create or Media opens a bottom sheet with the group's pages (the current one ticked;
//   a tap navigates and closes); History's count rides on the Media label. The root strip's title is the page's own name
//   (rootTitleOf — the old Feed · Trending Hub · Saved and Workflows · Models switches are retired). The Library is a tab
//   root under Media (it was a pushed screen from the account menu in LB1; the menu's Library row stays).

import { BRAND } from "@/lib/brand";

export type StripDest = "feed" | "studio" | "workflows" | "playground" | "characters" | "trending" | "saved" | "library" | "history";

/** One page of the strip (a plain tab's page, or an item of a group). */
export type StripTab = { dest: StripDest; label: string; href: string };

/** The pages, flat, in their old strip order (round 11 CHANGES §1.1: Feed · Studio · Playground · Characters · Trending ·
 *  Saved · History · Workflows — Workflows last; SV1 added Saved after Trending; LB1 Library after Saved). NV1: the strip
 *  draws STRIP_GROUPS; this list stays the pages' one source (their labels and hrefs) — the palette and the goldens read it. */
export const STRIP_TABS: StripTab[] = [
  { dest: "feed", label: "Feed", href: "/feed" },
  { dest: "studio", label: "Studio", href: "/studio" },
  { dest: "playground", label: "Playground", href: "/playground" }, // U4 (2026-10-12): /models redirects here
  { dest: "characters", label: "Characters", href: "/characters" },
  { dest: "trending", label: "Trending Hub", href: "/trending" }, // LT1 (2026-11-04, Daniel): the page's name
  { dest: "saved", label: "Saved", href: "/saved" }, // SV1 (2026-10-19)
  { dest: "library", label: "Library", href: "/library" }, // LB1 (2026-11-04)
  { dest: "history", label: "History", href: "/history" },
  { dest: "workflows", label: "Workflows", href: "/workflows" }, // round 11: last
];

const tab = (dest: StripDest): StripTab => STRIP_TABS.find((t) => t.dest === dest)!;

/** NV1: a top tab's key — the two plain tabs are named after their page, the groups after what they hold. */
export type StripGroupKey = "feed" | "create" | "media" | "trending";

/** NV1: a top tab — a plain one (`href`, its one page) or a group (`items`, its pages in the menu's order). */
export type StripTop = {
  key: StripGroupKey;
  label: string;
  /** the pages it lights (a plain tab's own; a group's = its items') */
  dests: StripDest[];
  /** the hairline glyph — a stroke path in a 24-unit box (no fill), as TabBar's icons */
  mark: string;
} & ({ href: string; items?: undefined } | { items: StripTab[]; href?: undefined });

/** NV1 marks (24-unit box; stroked, never filled). */
export const STRIP_MARKS = {
  // Lucide icons (MIT — lucide.dev), as single paths: Daniel, 2026-11-05: "use some already established icons from a library …
  // i need simpler icons". The outlines are Lucide's 24-px shapes verbatim (rects / circles / polylines written as path arcs
  // and lines); our stroke 1.6 instead of Lucide's 2.
  /** lucide `layout-grid` — four rounded squares */
  feed: "M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z M4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z",
  /** lucide `sparkles` — the four-point star with two small ones */
  create: "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z M20 3v4 M22 5h-4 M4 17v2 M5 18H3",
  /** lucide `image` — a frame, a sun, a hill */
  media: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M9 7a2 2 0 1 1 0 4a2 2 0 1 1 0-4z M21 15l-3.086-3.086a2 2 0 0 0-2.828 0L6 21",
  /** lucide `trending-up` */
  trending: "M22 7l-8.5 8.5-5-5L2 17 M16 7h6v6",
} as const;

const groupOfItems = (items: StripTab[]) => ({ items, dests: items.map((t) => t.dest) });

/** NV1: the strip's four top tabs, in order — Feed · Create · Media · Trending Hub (Daniel, 2026-11-05). */
export const STRIP_GROUPS: StripTop[] = [
  { key: "feed", label: tab("feed").label, href: tab("feed").href, dests: ["feed"], mark: STRIP_MARKS.feed },
  { key: "create", label: "Create", ...groupOfItems([tab("studio"), tab("playground"), tab("workflows")]), mark: STRIP_MARKS.create },
  { key: "media", label: "Media", ...groupOfItems([tab("characters"), tab("saved"), tab("library"), tab("history")]), mark: STRIP_MARKS.media },
  { key: "trending", label: tab("trending").label, href: tab("trending").href, dests: ["trending"], mark: STRIP_MARKS.trending },
];

/** NV1: between a group's name and its current page ("Media · Library"). */
export const GROUP_SEP = " · ";

/** NV1: a group's menu on the desktop — a mouse hover opens it after `open` ms; a leave closes it after `close` ms. */
export const GROUP_HOVER = { open: 120, close: 200 } as const;

/** NV1: the top tab that holds a page (null = none: `/`, Costs, Settings). */
export function groupOf(dest: StripDest | null): StripGroupKey | null {
  if (!dest) return null;
  return STRIP_GROUPS.find((g) => g.dests.includes(dest))?.key ?? null;
}

/** NV1: what the top tab reads on a page — "Media · Library" inside a group, the plain label for Feed / Trending Hub, "" for
 *  none. */
export function groupTitleOf(dest: StripDest | null): string {
  const g = STRIP_GROUPS.find((x) => !!dest && x.dests.includes(dest));
  if (!g || !dest) return "";
  return g.items ? `${g.label}${GROUP_SEP}${tab(dest).label}` : g.label;
}

/** The strip's strings (CHANGES §1 "Copy (strip)"; the field's accessible name from Main's inline copy). */
export const STRIP_COPY = {
  logo: BRAND.name, // BR1: the brand's name
  field: "Search or jump to…",
  fieldKey: "⌘K",
  fieldTitle: "Search or jump to · ⌘K",
  fieldLabel: "Search or jump to",
  account: "Account",
  running: (n: number) => `${n} running`,
} as const;

/** History filtered to Running (D13) — the "{n} running" link. */
export const RUNNING_HREF = "/history?status=running";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The tab a path lights; null = none (`/` — it redirects to the Feed since U8 —, Costs `/credits`, Settings `/settings`). Runs merged into History
 *  (Hairline README "History — Runs merged in"), so `/runs*` lights History; so do the agent's reviews (`/reviews*`, and
 *  the old `/agent*` links that redirect there — ST1). Exported for the goldens. */
export function destOf(path: string): StripDest | null {
  const p = path.split("?")[0].split("#")[0] || "/";
  if (under(p, "/feed")) return "feed";
  if (under(p, "/studio")) return "studio";
  if (under(p, "/workflows")) return "workflows";
  if (under(p, "/models") || under(p, "/playground")) return "playground";
  if (under(p, "/characters")) return "characters";
  if (under(p, "/trending")) return "trending";
  if (under(p, "/saved")) return "saved";
  if (under(p, "/library")) return "library";
  if (under(p, "/history") || under(p, "/runs") || under(p, "/reviews") || under(p, "/agent")) return "history";
  return null;
}
