// The strip's tabs, strings and the route → tab rule. Pure, shared by the desktop strip (Strip.tsx) and the phone kit.
// THE CONTRACT:
// - STRIP_GROUPS = the strip's five TOP tabs, in order (NV2, 2026-12-01): **Trending Hub** (a plain tab → /trending, the
//   app's home, HOME_HREF) · **Create** (a group in two
//   sections — SP1, 2026-11-27, Bartolic: "When you go to Create, you either want to do Image or Video": **Image** (Image
//   Studio · Edit · Carousel) and **Video** (Video Studio · Blueprints · Tutorials — TU1, kept through the 2026-12-01
//   rollback of the one-Studio redesign); the menu lists the two, a hover on one opens its
//   pages beside it) · **Media** (a group: Characters · Saved · Library · History · Trash) · **Playground** (a plain tab →
//   /playground) · **All generations** (a plain tab → /feed, the old Feed). A group's items ARE the STRIP_TABS entries (STRIP_TABS is the flat list of the eight pages — the palette
//   and the goldens read it; destOf maps a path to one).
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
//   (role="menuitem", `data-tab=<dest>`, aria-current + lit on the current page).
// - The phone (TabBar.tsx): the bar = the same five; phoneTabOf(dest) = groupOf(dest)
//   (none on a pushed screen); a tap on Create or Media opens a bottom sheet with the group's pages (the current one ticked;
//   a tap navigates and closes). The root strip's title is the page's own name
//   (rootTitleOf). The Library is a tab root under Media (the account menu's Library row stays).

import { BRAND } from "@/lib/brand";

export type StripDest = "feed" | "studio" | "studio-video" | "edit" | "carousel" | "playground" | "blueprints" | "tutorials" | "characters" | "trending" | "saved" | "library" | "history" | "trash";

/** One page of the strip (a plain tab's page, or an item of a group). */
export type StripTab = { dest: StripDest; label: string; href: string };

/** The pages, flat (Feed · Studio · Playground · Characters · Trending · Saved · Library · History). The strip
 *  draws STRIP_GROUPS; this list is the pages' one source (their labels and hrefs) — the palette and the goldens read it. */
export const STRIP_TABS: StripTab[] = [
  // NV2 (2026-12-01 — Bartolic: "put trending hub first … don't call it feed … all generations"): the Feed is named
  // "All generations" and sits last; its URL stays /feed
  { dest: "feed", label: "All generations", href: "/feed" },
  // SP1 (2026-11-27 — Bartolic: "studio for video and studio for images seperately, same app same everything just
  // organized better"): the same Studio page, one for picture models and one for video models
  { dest: "studio", label: "Image Studio", href: "/studio/images" },
  { dest: "studio-video", label: "Video Studio", href: "/studio/videos" },
  { dest: "edit", label: "Edit", href: "/edit" }, // a picture, marks drawn on it, one prompt (docs/changes/2026-11-27-edit-page.md)
  { dest: "carousel", label: "Carousel", href: "/studio/carousel" }, // the old Studio's carousel mode, kept (ST1b, 2026-11-26)
  { dest: "playground", label: "Playground", href: "/playground" }, // /models redirects here
  { dest: "blueprints", label: "Blueprints", href: "/blueprints" }, // the video recipe on many reels (CSW5, 2026-12-01)
  { dest: "tutorials", label: "Tutorials", href: "/tutorials" }, // read-only: every real recipe, step by step, on one page (docs/changes/2026-11-30-tutorials-tu1.md)
  { dest: "characters", label: "Characters", href: "/characters" },
  { dest: "trending", label: "Trending Hub", href: "/trending" },
  { dest: "saved", label: "Saved", href: "/saved" },
  { dest: "library", label: "Library", href: "/library" },
  { dest: "history", label: "History", href: "/history" },
  { dest: "trash", label: "Trash", href: "/trash" }, // everything deleted, until an owner deletes it for good (2026-11-25, docs/TRASH.md)
];

const tab = (dest: StripDest): StripTab => STRIP_TABS.find((t) => t.dest === dest)!;

/** a top tab's key — the plain tabs are named after their page, the groups after what they hold. */
export type StripGroupKey = "feed" | "create" | "media" | "playground" | "trending";

/** a part of a group's menu (Create's Image and Video): a row that opens its pages beside it; the row itself goes to
 *  its first page */
export type StripSection = { key: "image" | "video"; label: string; items: StripTab[] };

/** a top tab — a plain one (`href`, its one page) or a group (`items`, its pages in the menu's order). */
export type StripTop = {
  key: StripGroupKey;
  label: string;
  /** the pages it lights (a plain tab's own; a group's = its items') */
  dests: StripDest[];
  /** the hairline glyph — a stroke path in a 24-unit box (no fill), as TabBar's icons */
  mark: string;
  /** the phone bar's word when the label does not fit a fifth of 390 px */
  short?: string;
  /** a group in parts (Create: Image · Video); its `items` are the parts' pages in order */
  sections?: StripSection[];
} & ({ href: string; items?: undefined } | { items: StripTab[]; href?: undefined });

/** The top tabs' marks (24-unit box; stroked, never filled). */
export const STRIP_MARKS = {
  // Lucide icons (MIT — lucide.dev), as single paths: the outlines are Lucide's 24-px shapes verbatim (rects / circles /
  // polylines written as path arcs and lines); our stroke 1.6 instead of Lucide's 2.
  /** lucide `layout-grid` — four rounded squares */
  feed: "M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z M4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z",
  /** lucide `square-plus` — a plus in a rounded square */
  create: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8 12h8 M12 8v8",
  /** lucide `image` — a frame, a sun, a hill */
  media: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M9 7a2 2 0 1 1 0 4a2 2 0 1 1 0-4z M21 15l-3.086-3.086a2 2 0 0 0-2.828 0L6 21",
  /** lucide `flask-conical` — the Playground's flask */
  playground: "M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2 M6.453 15h11.094 M8.5 2h7",
  /** lucide `signal` — the rising bars */
  trending: "M2 20h.01 M7 20v-4 M12 20v-8 M17 20V8 M22 4v16",
} as const;

const groupOfItems = (items: StripTab[]) => ({ items, dests: items.map((t) => t.dest) });
const groupOfSections = (sections: StripSection[]) => ({ sections, ...groupOfItems(sections.flatMap((x) => x.items)) });

/** Create's two parts (SP1): what you make — a picture or a video — and the pages for it */
export const CREATE_SECTIONS: StripSection[] = [
  { key: "image", label: "Image", items: [tab("studio"), tab("edit"), tab("carousel")] },
  { key: "video", label: "Video", items: [tab("studio-video"), tab("blueprints"), tab("tutorials")] },
];
/** the part of Create a page sits in (null = none) */
export const sectionOf = (dest: StripDest | null): StripSection | null => CREATE_SECTIONS.find((x) => x.items.some((t) => t.dest === dest)) ?? null;

/** the strip's five top tabs, in order — Trending Hub · Create · Media · Playground · All generations (NV2). */
export const STRIP_GROUPS: StripTop[] = [
  { key: "trending", label: tab("trending").label, href: tab("trending").href, dests: ["trending"], mark: STRIP_MARKS.trending },
  { key: "create", label: "Create", ...groupOfSections(CREATE_SECTIONS), mark: STRIP_MARKS.create },
  { key: "media", label: "Media", ...groupOfItems([tab("characters"), tab("saved"), tab("library"), tab("history"), tab("trash")]), mark: STRIP_MARKS.media },
  { key: "playground", label: tab("playground").label, href: tab("playground").href, dests: ["playground"], mark: STRIP_MARKS.playground },
  { key: "feed", label: tab("feed").label, short: "Generations", href: tab("feed").href, dests: ["feed"], mark: STRIP_MARKS.feed },
];

/** Where the app opens: `/`, a sign-in, the logo, Costs' and Settings' back (NV2: the Trending Hub, the first tab). */
export const HOME_HREF = "/trending";

/** between a group's name and its current page ("Media · Library"). */
export const GROUP_SEP = " · ";

/** a group's menu on the desktop — a mouse hover opens it after `open` ms; a leave closes it after `close` ms. */
export const GROUP_HOVER = { open: 120, close: 200 } as const;

/** the top tab that holds a page (null = none: `/`, Costs, Settings). */
export function groupOf(dest: StripDest | null): StripGroupKey | null {
  if (!dest) return null;
  return STRIP_GROUPS.find((g) => g.dests.includes(dest))?.key ?? null;
}

/** what the top tab reads on a page — "Media · Library" inside a group, the plain label for Feed / Trending Hub, "" for
 *  none. */
export function groupTitleOf(dest: StripDest | null): string {
  const g = STRIP_GROUPS.find((x) => !!dest && x.dests.includes(dest));
  if (!g || !dest) return "";
  return g.items ? `${g.label}${GROUP_SEP}${tab(dest).label}` : g.label;
}

/** The strip's strings. */
export const STRIP_COPY = {
  logo: BRAND.name, // the brand's name
  field: "Search or jump to…",
  fieldKey: "⌘K",
  fieldTitle: "Search or jump to · ⌘K",
  fieldLabel: "Search or jump to",
  account: "Account",
  running: (n: number) => `${n} running`,
} as const;

/** History filtered to Running — the "{n} running" link. */
export const RUNNING_HREF = "/history?status=running";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The tab a path lights; null = none (`/` — it redirects to the Feed —, Costs `/credits`, Settings `/settings`).
 *  `/runs*` lights History.
 *  Exported for the goldens. */
export function destOf(path: string): StripDest | null {
  const p = path.split("?")[0].split("#")[0] || "/";
  if (under(p, "/feed")) return "feed";
  if (under(p, "/studio/carousel")) return "carousel";
  if (under(p, "/studio/videos")) return "studio-video";
  if (under(p, "/studio")) return "studio";
  if (under(p, "/edit")) return "edit";
  if (under(p, "/models") || under(p, "/playground")) return "playground";
  if (under(p, "/blueprints")) return "blueprints";
  if (under(p, "/tutorials")) return "tutorials";
  if (under(p, "/characters")) return "characters";
  if (under(p, "/trending")) return "trending";
  if (under(p, "/saved")) return "saved";
  if (under(p, "/library")) return "library";
  if (under(p, "/history") || under(p, "/runs")) return "history";
  if (under(p, "/trash")) return "trash";
  return null;
}
