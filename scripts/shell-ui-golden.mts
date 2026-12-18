// The shell golden (slice U0, 2026-10-12 — the Hairline strip; design/handoff-agent-2026-10-12/CHANGES.md §1 + §2,
// HairHeader.dc.html): offline (fetch blocked), no browser. The strip, the account menu, the palette frame and the
// phone bar rendered to a string (react-dom/server — effects never run: what the shell paints first):
//   A  destOf: every route → the tab it lights (`/`, `/bulk*`, `/credits` light nothing; `/runs*` lights History;
//      `/models` lights Playground until U4)
//   B  StripView: the nine pages in order with their hrefs (STRIP_TABS, the flat list: ST1, round 10 §1 — the Agent gone;
//      SV1, 2026-10-19: Saved after Trending; LB1, 2026-11-04: Library after Saved); NV1 (2026-11-05) the strip draws FOUR top
//      tabs — Feed · Create (Studio · Playground) · Media (Characters · Saved · Library · History) · Trending Hub —
//      each with its 16 px mark, groupOf / groupTitleOf, the group tab reading "Media · Library" inside and "Media" outside,
//      the one lit per route (class "on" + aria-current, nothing else lit), the open menu (role menu, the items as menuitems with data-tab, the current one lit), the hover delays and
//      the keys' moves, no count badge anywhere, "2
//      running" → History filtered to Running (D13) and nothing
//      at 0, the field's strings (text, ⌘K, title, aria-label), the logo (title, → /feed, the Realstagram mark), the account
//      button's letter + its ring only while open, the view-tools slot (empty → nothing inside; a node → rendered)
//   C  MenuView: the identity (TM1: in team mode "<person> · <account>" + the role), "This week" + the spend → /credits, the key row (label, ····last4, the balance; no key →
//      "not saved"), the theme seg (System · Light · Dark, the pref checked), Costs → /credits, Settings → /settings (ST1, 2026-11-05),
//      Connect → /settings#connect (R2 moved the box to Costs; ST1 to Settings — SR1, 2026-12-15: the row went, Connect
//      lives in Settings only), Sign out; no host name in any menu or strip string
//   D  Palette (A2 filled it, 2026-10-13 — CHANGES §2): the dialog label, the placeholder + the input's label, "esc", the
//      footer; the groups in order with their labels, the first row selected, ids in mono, the 18 × 32 crop, a failed row
//      (grey still + red sub-line), "Running" on the right, a note match's marked words, "Show more" past 8, the Ask row
//      (always last; the chip = the selected row's words or the typed text
//      in the system font when the Ask row is selected; none on an empty query), the no-match line, the scrim a sibling
//   E  the phone kit (U0 phone follow-up; design/handoff-phone-2026-10-12): the root strip (the switch slot — the page's
//      node, else the page's own name, 17/600 — NV1 retired the Feed | Trending Hub | Saved and Workflows | Models switches —
//      the running link "2" with aria-label "2 running" → History filtered to Running, hidden at 0; Search + Account 44 × 44),
//      the pushed strip (Back → the fallback, the title, a meta, a state word or the actions; /credits and /settings pushed by
//      default — NV1: the Library no longer), the TabBar (NV1: the four top tabs — Feed · Create · Media · Trending Hub — with
//      the strip's marks at 22 px, the lit tab = the page's group, none on a pushed screen, no count on the Media
//      label; Create / Media open a sheet of their pages, the current one ticked), the
//      ActionBar's label rules (count + ≈ price, never a zero), the Sheet (grabber, title, Done, the scrim's label),
//      the Segmented (links vs buttons, the lit one, the count), the phone account popover (scrim + 300 px menu, the
//      same contents), the full-screen Search (placeholder, Cancel, Clear only with text, Results; A2: the same groups as
//      sections, two-line rows, stills at their real shapes, no selection, the Ask row as the list's last row with the
//      typed text as its chip — mono for an id — the no-match line)
//   F  the theme default (D3): theme.ts and the layout's boot script both fall back to light, in sync
//   (TM1e, 2026-11-04 late — personal / team) the account menu's switch rows: one per OTHER workspace right under the identity
//   (in personal the team, in the team "<person> · personal"), desktop (C) and the phone's popover (E); none for a solo person
//   npm run shell:golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`shell golden is offline: fetch ${url}`);
}) as typeof fetch;

const StripMod = await import("@/components/shell/Strip");
const MenuMod = await import("@/components/shell/AccountMenu");
const PaletteMod = await import("@/components/shell/Palette");
const TabMod = await import("@/components/shell/TabBar");
const PStripMod = await import("@/components/shell/PhoneStrip");
const ABarMod = await import("@/components/shell/ActionBar");
const SheetMod = await import("@/components/shell/Sheet");
const SegMod = await import("@/components/shell/Segmented");
const PSearchMod = await import("@/components/shell/PhoneSearch");
const { destOf } = await import("@/components/shell/AppShell");

// tsx loads the .tsx components as CommonJS: a default import is then the whole module — take its `default`
type AnyComp = (props: never) => ReactElement | null;
const comp = (m: unknown): AnyComp => {
  const d = (m as { default?: unknown }).default;
  return (typeof d === "function" ? d : (d as { default: unknown }).default) as AnyComp;
};
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
const StripView = named<AnyComp>(StripMod, "StripView");
const STRIP_TABS = named<{ dest: string; label: string; href: string }[]>(StripMod, "STRIP_TABS");
type Top = { key: string; label: string; href?: string; dests: string[]; items?: { dest: string; label: string; href: string }[]; mark: string };
const STRIP_GROUPS = named<Top[]>(StripMod, "STRIP_GROUPS");
const groupOf = named<(d: string | null) => string | null>(StripMod, "groupOf");
const groupTitleOf = named<(d: string | null) => string>(StripMod, "groupTitleOf");
const menuMoveOf = named<(at: number, n: number, key: string) => number | null>(StripMod, "menuMoveOf");
const DestMod = await import("@/components/shell/dest");
const STRIP_MARKS = named<Record<string, string>>(DestMod, "STRIP_MARKS");
const GROUP_HOVER = named<{ open: number; close: number }>(DestMod, "GROUP_HOVER");
const MenuView = named<AnyComp>(MenuMod, "MenuView");
const PaletteView = named<AnyComp>(PaletteMod, "PaletteView");
const SM = await import("@/lib/search/model");
const TabBar = comp(TabMod);
const TabBarView = named<AnyComp>(TabMod, "TabBarView");
const GroupSheetView = named<AnyComp>(TabMod, "GroupSheetView");
const TAB_BAR = named<{ tab: string; label: string; href?: string; d: string }[]>(TabMod, "TAB_BAR");
const phoneTabOf = named<(d: string | null, pushed?: boolean) => string | null>(TabMod, "phoneTabOf");
const PhoneStripView = named<AnyComp>(PStripMod, "PhoneStripView");
const PushedStripView = named<AnyComp>(PStripMod, "PushedStripView");
const pushedOf = named<(p: string) => unknown>(PStripMod, "pushedOf");
const rootTitleOf = named<(d: string | null) => ReactElement | null>(PStripMod, "rootTitleOf");
const ActionBar = comp(ABarMod);
const actionLabel = named<(v: string, c?: number | null, u?: number | null, exact?: boolean) => string>(ABarMod, "actionLabel");
const SheetView = named<AnyComp>(SheetMod, "SheetView");
const Segmented = comp(SegMod);
const PhoneSearchView = named<AnyComp>(PSearchMod, "PhoneSearchView");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const count = (html: string, needle: string) => html.split(needle).length - 1;
/** TM1e: a team's account id (the switch rows' data-switch-to) */
const TEAM_ID = "55555555-5555-4555-8555-555555555555";
/** the visible text of a render (tags out, entities back) */
const text = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const RENDERS: { name: string; html: string }[] = [];
const render = (name: string, C: AnyComp, props: Record<string, unknown>): string => {
  const html = renderToStaticMarkup(h(C as never, props as never));
  RENDERS.push({ name, html });
  return html;
};
/** the strip's top tabs as rendered: [label, href, lit] (NV1: a group tab is `hl-tab hl-group`, `open` while its menu is) */
const tabsOf = (html: string) =>
  [...html.matchAll(/<a [^>]*class="hl-tab( hl-group)?( on)?( open)?"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => {
    const head = /^<a [^>]*>/.exec(m[0])?.[0] ?? "";
    const href = /href="([^"]+)"/.exec(head)?.[1] ?? "";
    return [text(m[4]), href, !!m[2] && head.includes('aria-current="page"')];
  });
/** NV1: an open group menu's items as rendered: [label, href, lit, data-tab] */
const itemsOf = (html: string) =>
  [...html.matchAll(/<a ([^>]*role="menuitem"[^>]*)>([\s\S]*?)<\/a>/g)].map((m) => [text(m[2]), /href="([^"]+)"/.exec(m[1])?.[1] ?? "", /class="on"/.test(m[1]) && /aria-current="page"/.test(m[1]), /data-tab="([^"]+)"/.exec(m[1])?.[1] ?? null]);

// ── A · destOf ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const routes = ["/feed", "/studio", "/studio?mode=carousel", "/workflows", "/workflows/abc", "/models", "/models?model=x", "/playground", "/characters", "/characters/57ca70db", "/trending", "/history", "/runs", "/runs/fde5da06", "/", "/bulk", "/bulk/b1", "/credits", "/settings", "/settings#keys", "/feedback", "/studios", "/saved", "/saved?folder=x", "/savedx"];
  // ST1 (2026-11-05 — Settings): /settings lights no tab, as Costs
  check("destOf per route (ST1: /studio → Studio; SV1: /saved → Saved; /workflows redirects to the Studio: none)", routes.map((r) => destOf(r)), ["feed", "studio", "studio", null, null, "playground", "playground", "playground", "characters", "characters", "trending", "history", "history", "history", null, null, null, null, null, null, null, null, "saved", "saved", null]);
  // LB1 (2026-11-04): the Library page lights its tab; a look-alike path does not
  check("destOf: /library, its folder + search URL → Library; /libraryx → none (LB1)", ["/library", "/library?folder=outfits%2Fstreet&q=red", "/library#x", "/libraryx"].map((r) => destOf(r)), ["library", "library", "library", null]);
}

// ── B · the strip ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  // round 11 (SR1, 2026-10-31 — CHANGES §1.1) REPIN: Workflows last; LT1 (2026-11-04, Daniel) REPIN: "Trending Hub"; LB1 (2026-11-04) REPIN: Library after Saved
  // TR1 REPIN (2026-11-25): Trash after History (Media › Trash — docs/TRASH.md)
  // TU1 REPIN (2026-12-01, kept through the rollback of the one-Studio redesign): Tutorials after Blueprints (Create › Video)
  // DT1 REPIN (2026-12-01, the owner: "remove the old one completely and just make the draw"): no Edit page, no Edit tab
  // BK1 REPIN (2026-12-01, the owner: "remove blueprint entirely and just use that engine but in like bulk mode"): no
  // Blueprints tab (/blueprints redirects to the Video Studio's Character swap)
  // TU2 REPIN (2026-12-01, the owner: "ok remove tutorials too now"): no Tutorials tab (/tutorials redirects to the Video Studio)
  // CB1 REPIN (2026-12-01, the owner: "i think we should move the carousel to a engine inside image studio"): no Carousels
  // tab (the Carousel is an engine of the Image Studio; /studio/carousel redirects there)
  // US1 REPIN (2026-12-05 — Daniel: "i wanna merge video and image studio"): Image Studio and Video Studio merged into one
  // plain Studio tab → /studio (/studio/images and /studio/videos redirect there)
  check("the nine tabs, in order (US1: one Studio tab → /studio; CB1: no Carousels; BK1: no Blueprints; TU2: no Tutorials; no Agent; SV1: Saved after Trending; LB1: Library after Saved; TR1: Trash after History; no Workflows)", STRIP_TABS.map((t) => [t.label, t.href]), [
    ["All generations", "/feed"], ["Studio", "/studio"], ["Playground", "/playground"], ["Characters", "/characters"], ["Trending Hub", "/trending"], ["Saved", "/saved"], ["Library", "/library"], ["History", "/history"], ["Trash", "/trash"], ["Tutorials", "/tutorials"],
  ]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  // NV1 + US1: the four top tabs (dest.ts STRIP_GROUPS); Studio is now a plain tab → /studio
  check("US1 the four top tabs, in order: Trending Hub · Studio · Media (Characters · Saved · Library · History · All generations · Trash) · Playground", STRIP_GROUPS.map((g) => [g.key, g.label, g.href ?? null, (g.items ?? []).map((t) => t.dest), g.dests]), [
    ["trending", "Trending Hub", "/trending", [], ["trending"]],
    ["studio", "Studio", "/studio", [], ["studio"]],
    ["media", "Media", null, ["characters", "saved", "library", "history", "feed", "trash"], ["characters", "saved", "library", "history", "feed", "trash"]],
    ["playground", "Playground", "/playground", [], ["playground"]],
    ["tutorials", "Tutorials", "/tutorials", [], ["tutorials"]],
  ]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  check("NV1 every page sits in exactly one top tab; the items are STRIP_TABS' own entries (label + href)", [
    STRIP_TABS.map((t) => STRIP_GROUPS.filter((g) => g.dests.includes(t.dest)).length),
    STRIP_GROUPS.flatMap((g) => g.items ?? []).every((it) => STRIP_TABS.some((t) => t.dest === it.dest && t.label === it.label && t.href === it.href)),
  ], [[1, 1, 1, 1, 1, 1, 1, 1, 1, 1], true]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  const DESTS = ["feed", "studio", "playground", "characters", "saved", "library", "history", "trending", null];
  check("TU3 /tutorials lights the Tutorials tab (desktop and phone); its title is its own name", [destOf("/tutorials"), groupOf("tutorials"), groupTitleOf("tutorials")], ["tutorials", "tutorials", "Tutorials"]);
  check("NV1 groupOf: each page → its top tab; none → null", DESTS.map((d) => groupOf(d)), ["media", "studio", "playground", "media", "media", "media", "media", "trending", null]);
  check("NV1 groupTitleOf: \"<group> · <page>\" inside a group, the plain label for plain tabs, \"\" for none", DESTS.map((d) => groupTitleOf(d)), [
    "Media · All generations", "Studio", "Playground", "Media · Characters", "Media · Saved", "Media · Library", "Media · History", "Trending Hub", "",
  ]);
  const base = { name: "daniel", running: 0 };
  // the lit tab per route, through destOf
  const perRoute: Record<string, string | null> = {};
  for (const r of ["/feed", "/studio", "/studio/images", "/studio/videos", "/models", "/characters", "/trending", "/saved", "/library", "/history", "/runs/x", "/", "/bulk", "/credits", "/settings"]) {
    const tabs = tabsOf(render(`strip ${r}`, StripView, { ...base, active: destOf(r) }));
    const lit = tabs.filter((t) => t[2]).map((t) => t[0] as string);
    perRoute[r] = lit.length === 1 ? lit[0] : lit.length === 0 ? null : lit.join("+");
  }
  check("one tab lit per route (class on + aria-current), none on / · /bulk · /credits · /settings (US1: /studio, /studio/images, /studio/videos all light Studio)", perRoute, {
    "/feed": "Media · All generations", "/studio": "Studio", "/studio/images": "Studio", "/studio/videos": "Studio", "/models": "Playground", "/characters": "Media · Characters", "/trending": "Trending Hub", "/saved": "Media · Saved", "/library": "Media · Library", "/history": "Media · History",
    "/runs/x": "Media · History", "/": null, "/bulk": null, "/credits": null, "/settings": null,
  });
  const feed = render("strip feed", StripView, { ...base, active: "feed" });
  check("rendered tabs: labels + hrefs (US1: four — Studio → /studio, Media links to its first page)", tabsOf(feed).map((t) => [t[0], t[1]]), [["Trending Hub", "/trending"], ["Studio", "/studio"], ["Media · All generations", "/characters"], ["Playground", "/playground"], ["Tutorials", "/tutorials"]]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  const lib = render("strip library", StripView, { ...base, active: "library" });
  check("NV1 inside a group: the tab reads \"Media · Library\" and links to its first page (TB1); the others read their names", tabsOf(lib).map((t) => [t[0], t[1], t[2]]), [["Trending Hub", "/trending", false], ["Studio", "/studio", false], ["Media · Library", "/characters", true], ["Playground", "/playground", false], ["Tutorials", "/tutorials", false]]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  check("US1 the plain tabs carry data-tab (trending, studio, playground); Media carries data-group + aria-haspopup=menu + aria-expanded=false; no menu while closed", [
    [...feed.matchAll(/class="hl-tab[^"]*"[^>]*data-tab="([^"]+)"/g)].map((m) => m[1]),
    [...feed.matchAll(/<a [^>]*class="hl-tab hl-group"[^>]*aria-haspopup="menu" aria-expanded="false" data-group="([^"]+)"/g)].map((m) => m[1]),
    count(feed, "hl-gmenu"), count(feed, 'role="menuitem"'), count(feed, "aria-controls"),
  ], [["trending", "studio", "playground", "tutorials"], [], 0, 0, 0]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  check("NV1 a group sits in its wrapper (the hover's box — the menu opens inside it)", [...feed.matchAll(/<div class="hl-gwrap" data-gwrap="([^"]+)"><a /g)].map((m) => m[1]), ["media"]);
  // the marks: one per top tab, before the word — 16 px, stroke 1.6, round caps + joins, currentColor, no fill
  const marks = [...feed.matchAll(/<a [^>]*class="hl-tab[^"]*"[^>]*><svg class="mk" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="([^"]+)"><\/path><\/svg>([^<]+)/g)].map((m) => [m[2], m[1]]);
  check("NV1 the marks: one per top tab, first in the link, 16 px / 1.6 / round, no fill — the grid, the sparkle, the picture stack, the rising line", marks, [
    ["Trending Hub", STRIP_MARKS.trending], ["Studio", STRIP_MARKS.studio], ["Media · All generations", STRIP_MARKS.media], ["Playground", STRIP_MARKS.playground],
    ["Tutorials", STRIP_MARKS.tutorials], // TU3 REPIN: lucide circle-play
  ]);
  check("NV1 the marks are hairline paths (no fill, no circle / rect / image); Lucide's shapes since 2026-11-05 (Daniel's picks) — Studio = square-plus, Media = image, Trending Hub = signal (CB1: the Carousels mark went with its tab)", [
    count(feed, 'class="mk"'), /<svg class="mk"[^>]*fill="(?!none)/.test(feed), /<svg class="mk"[^>]*>(?:(?!<\/svg>)[\s\S])*<(circle|rect|image)/.test(feed),
    !("carousel" in STRIP_MARKS), STRIP_MARKS.studio, STRIP_MARKS.media.startsWith("M5 3h14a2 2 0 0 1 2 2v14"), STRIP_MARKS.trending,
  ], [5, false, false, true, "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8 12h8 M12 8v8", true, "M2 20h.01 M7 20v-4 M12 20v-8 M17 20V8 M22 4v16"]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  // the open menu
  const mOpen = render("strip media menu", StripView, { ...base, active: "library", group: "media" });
  check("NV1 the open menu: under the Media tab (inside its wrapper), role menu + its label + id, the tab expanded + .open + aria-controls; one menu", [
    /<div class="hl-gwrap" data-gwrap="media"><a [^>]*class="hl-tab hl-group on open"[^>]*aria-expanded="true" aria-controls="hl-gmenu-media" data-group="media" href="\/characters">[\s\S]*?<\/a><div class="hl-gmenu hl-pop" id="hl-gmenu-media" role="menu" aria-label="Media" data-gmenu="media">/.test(mOpen),
    count(mOpen, 'role="menu"'), count(mOpen, "hl-gmenu hl-pop"),
  ], [true, 1, 1]);
  check("NV1 the menu's items: the group's pages as menuitem links with data-tab, the current one lit (class on + aria-current); no marks in the menu", [itemsOf(mOpen), /<div class="hl-gmenu[\s\S]*?<\/div>/.exec(mOpen)?.[0].includes("<svg")], [
    [["Characters", "/characters", false, "characters"], ["Saved", "/saved", false, "saved"], ["Library", "/library", true, "library"], ["History", "/history", false, "history"], ["All generations", "/feed", false, "feed"], ["Trash", "/trash", false, "trash"]], false,
  ]);
  const cOpen = render("strip media menu from studio", StripView, { ...base, active: "studio", group: "media" });
  check("NV1 a group opened from outside: the tab reads its name, not lit, .open; its items, none lit; Studio stays lit", [
    tabsOf(cOpen).map((t) => [t[0], t[2]]), /class="hl-tab hl-group open"[^>]*data-group="media"/.test(cOpen), itemsOf(cOpen),
  ], [[["Trending Hub", false], ["Studio", true], ["Media", false], ["Playground", false], ["Tutorials", false]], true, [ // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground

    ["Characters", "/characters", false, "characters"],
    ["Saved", "/saved", false, "saved"],
    ["Library", "/library", false, "library"],
    ["History", "/history", false, "history"],
    ["All generations", "/feed", false, "feed"],
    ["Trash", "/trash", false, "trash"],
  ]]);
  check("NV1 no menu drawn while `group` is null (the phone always passes null — the bar's sheets are its way in)", count(render("strip no group", StripView, { ...base, active: "studio", group: null }), "hl-gmenu"), 0);
  const hist = render("strip on history", StripView, { ...base, active: "history" });
  const histOpen = render("strip media open", StripView, { ...base, active: "feed", group: "media" });
  check("no count badge on the Media tab or History (the Reviews board was removed 2026-11-19); no Agent tab", [
    count(feed, "hl-badge"), count(mOpen, "hl-badge"), count(hist, "hl-badge"), count(histOpen, "hl-badge"),
    tabsOf(hist).find((t) => t[0] === "Media · History")?.[1] ?? null, /href="\/agent"|>Agent</.test(hist),
  ], [0, 0, 0, 0, "/characters", false]);
  // the behaviour: the hover delays, the keys' moves, the wiring in Strip.tsx
  check("NV1 the hover: opens after 120 ms, a leave closes after 200 ms (dest.ts GROUP_HOVER)", GROUP_HOVER, { open: 120, close: 200 });
  check("NV1 the keys inside a menu: ↓ / ↑ wrap, Home / End the ends; from the tab (-1) ↓ → the first, ↑ → the last; any other key → none", [
    menuMoveOf(-1, 4, "ArrowDown"), menuMoveOf(0, 4, "ArrowDown"), menuMoveOf(3, 4, "ArrowDown"), menuMoveOf(-1, 4, "ArrowUp"), menuMoveOf(0, 4, "ArrowUp"), menuMoveOf(2, 4, "Home"), menuMoveOf(1, 4, "End"), menuMoveOf(1, 4, "a"), menuMoveOf(0, 0, "ArrowDown"),
  ], [0, 1, 0, 3, 3, 0, 3, null, null]);
  const stripSrc = readFileSync("src/components/shell/Strip.tsx", "utf8");
  check("NV1 the wiring: a MOUSE hover only (pointerType), the delays from GROUP_HOVER, TB1: a mouse click / Enter goes to the first page, a tap / Space toggles, Escape and a press outside close, a navigation closes", [
    /e\.pointerType === "mouse"/.test(stripSrc), /setTimeout\(\(\) => show\(key\), GROUP_HOVER\.open\)/.test(stripSrc), /GROUP_HOVER\.close\)/.test(stripSrc),
    /pointerType === "touch"\) \{\s*e\.preventDefault\(\);\s*ev\.onToggle\?\.\(g\.key\);\s*return;\s*\}\s*ev\.onPick\?\.\(\);/.test(stripSrc),
    /onTab && e\.key === " "\)/.test(stripSrc), /if \(e\.key !== "Escape"\) return;/.test(stripSrc), /document\.addEventListener\("mousedown", onDown\)/.test(stripSrc),
    /setPalette\(false\);\s*setGroup\(null\);/.test(stripSrc),
  ], [true, true, true, true, true, true, true, true]);
  const hcssB = readFileSync("src/app/hairline.css", "utf8");
  check("NV1 the CSS: the mark mute → ink when lit (and while open); the wrapper relative; the menu absolute at top 46 / z 50 (no layout shift), the lit item --m-sel + 600", [
    hcssB.includes(".hl-strip a.hl-tab .mk{flex:none;color:var(--m-mute)}"), hcssB.includes(".hl-strip a.hl-tab.on .mk,.hl-strip a.hl-tab.open .mk,.hl-strip a.hl-tab.open{color:var(--m-ink)}"),
    hcssB.includes(".hl-gwrap{position:relative;display:flex;align-items:stretch}"), /\.hl-gmenu\{position:absolute;left:0;top:46px;z-index:50;/.test(hcssB),
    hcssB.includes(".hl-strip .hl-gmenu a.on{background:var(--m-sel);color:var(--m-ink);font-weight:600}"), /\.hl-strip a\.hl-tab\{[^}]*gap:6px/.test(hcssB),
  ], [true, true, true, true, true, true]);
  check("running: hidden at 0", [count(feed, "data-strip-running"), text(feed).includes("running")], [0, false]);
  const two = render("strip running 2", StripView, { ...base, active: "feed", running: 2 });
  const runLink = /<a ([^>]*data-strip-running[^>]*)>([\s\S]*?)<\/a>/.exec(two);
  check("running: \"2 running\" → History filtered to Running", [/href="\/history\?status=running"/.test(runLink?.[1] ?? ""), text(runLink?.[2] ?? "")], [true, "2 running"]);
  check("running: the ring is static (no animation)", /hl-run[\s\S]*?<svg[^>]*>[\s\S]*?<\/svg>/.test(two) && !/animate/.test(two), true);
  check("the field: a button with its strings", [
    /<button type="button" class="hl-field" aria-label="Search or jump to" title="Search or jump to · ⌘K">/.test(feed),
    text(feed).includes("Search or jump to…⌘K"),
  ], [true, true]);
  const logo = /<a ([^>]*class="hl-logo"[^>]*)>/.exec(feed)?.[1] ?? "";
  check("the logo: → /trending (NV2), titled, the mark (the Ascensus chevron, one path, currentColor — BM1 2026-10-30)", [/href="\/trending"/.test(logo), /title="Realstagram"/.test(logo), /viewBox="0 0 32 32"[^>]*fill="currentColor"[\s\S]*?fill-rule="evenodd"/.test(feed)], [true, true, true]);
  check("the glass is the header's first child span (the layering fix)", /<header class="hl-strip"><span class="hl-glass" aria-hidden="true"><\/span>/.test(feed), true);
  check("the account button: the initial, no ring while closed", [/<button[^>]*class="hl-me"[^>]*>D<\/button>/.test(feed), /aria-expanded="false"/.test(feed)], [true, true]);
  const open = render("strip menu open", StripView, { ...base, active: "feed", menuOpen: true });
  check("the account button: the ring while open", [/class="hl-me open"/.test(open), /aria-expanded="true"/.test(open)], [true, true]);
  // VT2 (2026-10-25 — round 11 §1; repinned: the view-tools slot left the header, the tools float — ViewTools.tsx)
  check("VT2 the header has no tools slot (round 11 §1: the view tools left it)", [count(feed, "hl-tools"), count(two, "hl-tools")], [0, 0]);
  check("VT2 the right group: running · search · account — the running link LEFT of the box (the spacer absorbs it)", [
    /<div class="hl-right"><a [^>]*data-strip-running[^>]*>[\s\S]*?<\/a><button type="button" class="hl-field"[\s\S]*?<\/button><button type="button" class="hl-me"/.test(two),
    /<div class="hl-right"><button type="button" class="hl-field"[\s\S]*?<\/button><button type="button" class="hl-me"/.test(feed),
  ], [true, true]);
}

// ── C · the account menu ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const menu = render("menu", MenuView, {
    name: "daniel", email: "daniel@clients.realstagram.ai", spend: "$98.83", keyLast4: "f3a1", keyId: "k1",
    balance: { text: "$16.34", title: "balance" }, themePref: "light",
  });
  const t = text(menu);
  check("menu: the identity", [/<span class="av" aria-hidden="true">D<\/span>/.test(menu), menu.includes("<b>daniel</b>"), menu.includes("<span>daniel@clients.realstagram.ai</span>")], [true, true, true]);
  check("menu: This week + the spend → /credits", /<a class="spend" href="\/credits"><span class="l">This week<\/span><b>\$98\.83<\/b><svg/.test(menu), true);
  check("menu: the key row (label, ····last4, the balance)", /<button type="button" class="key" data-acct-key="k1"><span class="l">Atlas key<\/span><span class="m">····f3a1<\/span><span class="hl-spacer"><\/span><b data-acct-key-balance="true" title="balance">\$16\.34<\/b><\/button>/.test(menu), true);
  check("menu: the theme seg, the pref checked", [...menu.matchAll(/<button type="button" role="radio" aria-checked="(true|false)"[^>]*>(\w+)<\/button>/g)].map((m) => [m[2], m[1]]), [["System", "false"], ["Light", "true"], ["Dark", "false"]]);
  // ST1 REPIN (2026-11-05 — Costs splits into Costs and Settings): the rows read Costs → /credits · Settings → /settings (new,
  // data-menu-settings) · Connect → /settings#connect (the Claude connector box moved with Settings; was /credits#connect) · Sign out
  // SR1 REPIN (2026-12-15 — Bartolic's pick: Connect lives in Settings only): the Connect row went — Costs · Settings · Sign out;
  // /settings#connect still opens Settings › Connections (SettingsPage.sectionOf)
  check("menu: the rows", [/<div class="rows"><a href="\/credits">Costs<\/a><a data-menu-settings="true" href="\/settings">Settings<\/a><button type="button" class="dim">Sign out<\/button><\/div>/.test(menu), count(menu, "/credits#connect"), count(menu, "/settings#connect"), count(menu, "data-menu-settings")], [true, 0, 0, 1]);
  check("menu: the strings in order", t, "Ddanieldaniel@clients.realstagram.aiThis week$98.83Atlas key····f3a1$16.34SystemLightDarkCostsSettingsSign out");
  const nokey = render("menu no key", MenuView, { name: "daniel", email: null, spend: "$—", keyLast4: null, themePref: "system" });
  check("menu: no key → \"not saved\", no balance; no email line", [text(nokey).includes("Atlas keynot saved"), count(nokey, "data-acct-key-balance"), count(nokey, "daniel@")], [true, 0, 0]);
  const reading = render("menu reading", MenuView, { name: "daniel", email: null, spend: "$—", keyLast4: undefined, themePref: "dark" });
  check("menu: the key still reading → the label alone", /<span class="l">Atlas key<\/span><span class="hl-spacer">/.test(reading), true);
  // TM1 (2026-11-04 — docs/TEAM.md): team mode's identity — "<person> · <account>" + the role in place of the e-mail; the
  // menus above (no `team`) are the individual account's, byte for byte as before
  const team = render("menu team (TM1)", MenuView, { name: "mia", email: "mia@clients.ascensuslab.com", spend: "$—", keyLast4: "f3a1", themePref: "light", team: { line: "Mia K. · Daniel", role: "Member" } });
  check("menu (TM1): team mode → \"Mia K. · Daniel\" + Member, no e-mail line; the avatar stays the person's", [
    /<div class="id"><b data-team-line="">Mia K\. · Daniel<\/b><span data-team-role="true">Member<\/span><\/div>/.test(team), count(team, "mia@clients"), /<span class="av" aria-hidden="true">M<\/span>/.test(team),
  ], [true, 0, true]);
  check("menu (TM1): an individual account renders no team line", [count(menu, "data-team"), count(nokey, "data-team")], [0, 0]);
  // TM1e (2026-11-04 late — personal / team): one switch row per OTHER workspace, right under the identity (team.ts switchRowsOf
  // makes the list); the menus above carry none — a solo person's menu is byte for byte as before
  const me = { name: "daniel", email: "daniel@ascensuslab.com", spend: "$—", keyLast4: "f3a1", themePref: "light" };
  const inPersonal = render("menu personal + a team (TM1e)", MenuView, { ...me, switches: [{ to: TEAM_ID, label: "Ascensus Lab · team" }] });
  const inTeam = render("menu in the team (TM1e)", MenuView, { ...me, team: { line: "Daniel · Ascensus Lab", role: "Owner" }, switches: [{ to: "personal", label: "Daniel · personal" }] });
  check("menu (TM1e): in personal → one row \"Ascensus Lab · team\" (data-switch-to = the team's id) right under the identity, before This week; the e-mail line as before", [
    /<span>daniel@ascensuslab\.com<\/span><\/div><\/div><div class="ws" role="group" aria-label="Switch account"><button type="button" data-switch-to="55555555-5555-4555-8555-555555555555">Ascensus Lab · team<\/button><\/div><a class="spend"/.test(inPersonal),
    count(inPersonal, "data-switch-to"), count(inPersonal, "data-team"),
  ], [true, 1, 0]);
  check("menu (TM1e): in the team → the team line + the role, then \"Daniel · personal\" (data-switch-to=\"personal\")", [
    /<b data-team-line="">Daniel · Ascensus Lab<\/b><span data-team-role="true">Owner<\/span><\/div><\/div><div class="ws" role="group" aria-label="Switch account"><button type="button" data-switch-to="personal">Daniel · personal<\/button><\/div><a class="spend"/.test(inTeam),
    text(inTeam).startsWith("DDaniel · Ascensus LabOwnerDaniel · personalThis week"),
  ], [true, true]);
  const tagged = render("menu in the team, the TEAM tag (2026-11-05)", MenuView, { ...me, team: { line: "Daniel · Ascensus Lab", role: "Owner", tag: "TEAM" }, switches: [{ to: "personal", label: "Daniel · personal" }] });
  check("menu: acting in a team → the TEAM pill right after the line, inside the <b> (Daniel: \"Ascensus Lab [TEAM]\"); none without the tag", [
    /<b data-team-line="">Daniel · Ascensus Lab<i class="tag" data-team-tag="true">TEAM<\/i><\/b><span data-team-role="true">Owner<\/span>/.test(tagged),
    count(inTeam, "data-team-tag"), count(menu, "data-team-tag"),
  ], [true, 0, 0]);
  const soloEmpty = render("menu solo, empty switches (TM1e)", MenuView, { ...me, switches: [] });
  check("menu (TM1e): a solo person (no switches, or an empty list) → no row, no group", [count(menu, "data-switch-to"), count(menu, 'class="ws"'), count(nokey, 'class="ws"'), count(soloEmpty, 'class="ws"')], [0, 0, 0, 0]);
  const busy = render("menu switching (TM1e)", MenuView, { ...me, switches: [{ to: TEAM_ID, label: "Ascensus Lab · team" }, { to: "personal", label: "Daniel · personal" }], switching: TEAM_ID });
  check("menu (TM1e): a switch in flight → every row off, the clicked one busy", [count(busy, 'disabled=""'), /data-switch-to="55555555-5555-4555-8555-555555555555" disabled="" aria-busy="true"/.test(busy), count(busy, "aria-busy")], [2, true, 1]);
  const hcss = readFileSync("src/app/hairline.css", "utf8");
  check("menu (TM1e): the rows' CSS beside the menu's rows (32 px; the phone's 44 px)", [
    hcss.includes(".hl-menu .ws{display:flex;flex-direction:column;margin:-4px}"), /\.hl-menu \.ws>button\{[^}]*height:32px/.test(hcss),
    hcss.includes(".hl-menu.phone .rows>a,.hl-menu.phone .rows>button,.hl-menu.phone .ws>button{height:44px;border-radius:6px}"),
  ], [true, true, true]);
}

// ── D · the palette ──────────────────────────────────────────────────────────────────────────────────────────────────
type Row = import("@/lib/search/model").SearchRow;
type Group = import("@/lib/search/model").SearchGroup;
const still = (src: string | null, ar = 9 / 16, failed = false) => ({ type: "still" as const, src, ar, failed });
const ROW = (o: Partial<Row> & Pick<Row, "key" | "kind" | "label" | "sub" | "href">): Row => ({ mono: false, failed: false, lead: still("https://storage.realstagram.ai/a.jpg"), chip: o.label, ...o });
const NOW = Date.parse("2026-10-13T12:00:00");
const GROUPS: Group[] = [
  { key: "runs", label: "Runs", more: false, rows: [ROW({ key: "r1", kind: "run", label: "fde5", mono: true, sub: "Wan 3.0 · one call · Elena/Valentine · 28 clips · 26 finished · 2 failed · $19.84", href: "/history/fde5da06-1561-40dd-895b-802e50eb08f7", at: "2026-10-12T21:13:00" }), ROW({ key: "r2", kind: "run", label: "c1e4", mono: true, sub: "Video · Wan 3.0 · Elena/Valentine · 1 of 3 finished", href: "/history/c1e4", running: true })] },
  { key: "outputs", label: "Outputs", more: true, rows: [ROW({ key: "o1", kind: "output", label: "fde5/c-008", mono: true, sub: "Wan 3.0 · one call · 9:16", href: "/history/fde5da06-1561-40dd-895b-802e50eb08f7/c-008" }), ROW({ key: "o2", kind: "output", label: "fde5/c-005", mono: true, failed: true, lead: still(null, 9 / 16, true), sub: "Failed · Ran out of time sending the files; nothing was generated.", href: "/history/fde5da06-1561-40dd-895b-802e50eb08f7/c-005" })] },
  { key: "models", label: "Models", more: false, rows: [ROW({ key: "m1", kind: "model", label: "Wan 3.0 Prime", sub: "Reference to video · $0.0612 / s", href: "/playground/m1", lead: { type: "icon", icon: "model" } })] },
  { key: "text", label: "In notes and prompts", more: false, rows: [ROW({ key: "t1", kind: "text", label: "fde5/c-003", mono: true, sub: "…walks down the street in…", parts: [{ t: "…walks down the ", hit: false }, { t: "street", hit: true }, { t: " in…", hit: false }], href: "/history/fde5da06" })] },
];
{
  const view = (props: Record<string, unknown>) => render("palette", PaletteView, { q: "fde5", groups: GROUPS, sel: 0, now: NOW, settled: true, onClose: () => {}, ...props });
  const pal = view({});
  check("palette: the dialog", /role="dialog" aria-modal="true" aria-label="Search"/.test(pal), true);
  check("palette: the input", /<input type="text" aria-label="Search ids, runs, characters and models" placeholder="Search ids, runs, characters, models"[^>]*value="fde5"/.test(pal), true);
  check("palette: the scrim is outside the box (a sibling)", /^<div class="hl-scrim"[^>]*><\/div><div class="hl-pal hl-pop"/.test(pal), true);
  check("palette: the groups in their order", [...pal.matchAll(/<span class="gl">([^<]+)<\/span>/g)].map((m) => m[1]), ["Runs", "Outputs", "Models", "In notes and prompts"]);
  check("palette: the first row selected, one selection", [/<a href="\/history\/fde5da06-1561-40dd-895b-802e50eb08f7" class="row sel"/.test(pal), count(pal, 'class="row sel'), count(pal, 'class="ask sel"')], [true, 1, 0]);
  check("palette: ids in mono, names not", [count(pal, 'class="lb mono">fde5<'), count(pal, 'class="lb mono">fde5/c-008<'), count(pal, 'class="lb">Wan 3.0 Prime<')], [1, 1, 1]);
  check("palette: the desktop still is the 18 × 32 crop (class st, no inline width), through the 200 px thumb", [count(pal, '<img class="st" src="https://storage.realstagram.ai/cdn-cgi/image/width=200,quality=78,format=auto/a.jpg" alt="" loading="lazy"/>') >= 1, /class="st"[^>]*style=/.test(pal)], [true, false]);
  check("palette: a failed output — the red row, the grey still", [/class="row failed" data-kind="output"/.test(pal), count(pal, 'class="st fail none"')], [true, 1]);
  check("palette: the right column — the viewer's time, Running, a time today", [...pal.matchAll(/<span class="rt">([^<]*)<\/span>/g)].map((m) => m[1]), ["Yesterday", "Running", "", "", "", ""]);
  check("palette: a note match marks the words", /<span>…walks down the <\/span><mark>street<\/mark><span> in…<\/span>/.test(pal), true);
  check("palette: Show more past 8 (a button, after the group's rows)", [count(pal, 'class="row more"'), /fde5\/c-005[\s\S]*Show more[\s\S]*Wan 3\.0 Prime/.test(text(pal))], [1, true]);
  check("palette: no Ask row — the footer is the moves, open and the note", text(pal.slice(pal.indexOf('<div class="foot">'))), "↑↓ move↵ openSearch and jump only");
  check("palette: no Ask row (no .ask, no data-ask)", [/class="ask/.test(pal), /data-ask/.test(pal)], [false, false]);
  check("palette: no /agent?ask link and no Ask the agent words", [pal.includes("/agent?ask"), text(pal).includes("Ask the agent"), text(pal).includes("⌘↵")], [false, false, false]);
  // a review selected (stops: r1 r2 o1 o2 more v1 …)
  const rv = view({ sel: 5 });
  check("palette: a review selected → one selected row, no chip", [/class="chip/.test(rv), count(rv, 'class="row sel"')], [false, 1]);
  // the last stop selected (no Ask row after it): the last row
  const stops = SM.stopsOf(GROUPS).length;
  const ask = view({ sel: stops - 1 });
  check("palette: the last stop selected → the last row, no Ask row, no chip", [count(ask, 'class="ask'), /class="chip/.test(ask), count(ask, 'class="row sel')], [0, false, 1]);
  const none = view({ q: "zzz", groups: [], sel: 0 });
  check("palette: no match — the line, no Ask row, no chip", [text(none).includes("Nothing matches “zzz”."), count(none, 'class="ask'), /class="chip/.test(none)], [true, 0, false]);
  const waiting = view({ q: "zzz", groups: [], settled: false });
  check("palette: no line before the answer lands (nothing spins either)", [text(waiting).includes("Nothing matches"), /spin|loading/i.test(waiting)], [false, false]);
  const empty = view({ q: "", groups: [], sel: 0 });
  check("palette: empty — no chip, no no-match line", [count(empty, 'class="chip'), text(empty).includes("Nothing matches")], [0, false]);
  check("palette: the model's stops — rows and a Show more — no Ask stop", SM.stopsOf(GROUPS).map((x) => (x.type === "row" ? x.row.label : x.type)), ["fde5", "c1e4", "fde5/c-008", "fde5/c-005", "more", "Wan 3.0 Prime", "fde5/c-003"]);
}

// ── E · the phone kit ────────────────────────────────────────────────────────────────────────────────────────────────
{
  const strip = (title: unknown, extra: Record<string, unknown> = {}) => render("phone strip", PhoneStripView, { name: "daniel", running: 0, title, ...extra });
  // the switch slot: the route's defaults — NV1 REPIN (2026-11-05): the page's own name everywhere; the Feed | Trending Hub |
  // Saved (SV1) and the Workflows | Models switches are retired (the bar's Create / Media sheets reach those pages)
  const feedSw = strip(rootTitleOf("feed"));
  const ALL = ["feed", "studio", "playground", "characters", "saved", "library", "history", "trending"];
  check("phone strip: the page's own name, 17/600, on every root (US1: Studio)", ALL.map((d) => /<span class="hl-ptitle">([^<]+)<\/span>/.exec(strip(rootTitleOf(d)))?.[1] ?? null), [
    "All generations", "Studio", "Playground", "Characters", "Saved", "Library", "History", "Trending Hub",
  ]);
  check("phone strip: no switch by default on any root (NV1 — the Workflows | Models switch retired too; a page's own switch still replaces the title)", ALL.map((d) => count(strip(rootTitleOf(d)), "hl-segc")), [0, 0, 0, 0, 0, 0, 0, 0]);
  check("phone strip: a 17/600 title on the other roots (US1: Studio)", ["studio", "history", "characters", null].map((d) => { const t = strip(rootTitleOf(d)); return /<span class="hl-ptitle">([^<]+)<\/span>/.exec(t)?.[1] ?? null; }), ["Studio", "History", "Characters", null]);
  const own = strip(h("nav", { className: "mine" }, "Thread | Reviews 8"));
  check("phone strip: a page's switch node replaces the default", /<nav class="mine">Thread \| Reviews 8<\/nav>/.test(own), true);
  check("phone strip: the glass on a child span; logo → /feed; Search + Account", [
    /<header class="hl-pstrip"><span class="hl-glass" aria-hidden="true"><\/span>/.test(feedSw),
    /<a class="hl-plogo" href="\/feed" aria-label="Realstagram">|<a [^>]*class="hl-plogo"[^>]*>/.test(feedSw),
    /<button type="button" class="hl-p44" aria-label="Search or jump to">/.test(feedSw),
    /<button type="button" class="hl-p44" data-account-trigger="true" aria-label="Account" aria-expanded="false"><span class="hl-pme">D<\/span><\/button>/.test(feedSw),
  ], [true, true, true, true]);
  check("phone strip: no running link at 0", count(feedSw, "hl-prun"), 0);
  const run2 = strip(rootTitleOf("feed"), { running: 2 });
  const rl = /<a ([^>]*hl-prun[^>]*)>([\s\S]*?)<\/a>/.exec(run2);
  check("phone strip: the ring + \"2\", aria-label \"2 running\" → /history?status=running", [/href="\/history\?status=running"/.test(rl?.[1] ?? ""), /aria-label="2 running"/.test(rl?.[1] ?? ""), text(rl?.[2] ?? ""), /width="14"/.test(rl?.[2] ?? "")], [true, true, "2", true]);
  const openM = strip(null, { menuOpen: true });
  check("phone strip: the ring on the account visual while open", /<span class="hl-pme open">D<\/span>/.test(openM), true);
  // VT2 (round 11 §4; repinned: the tools slot left the phone header — Search at x 298, Account at x 342 on every root)
  check("VT2 phone strip: no tools slot — spacer · Search · Account (the same on every tab root)", [count(feedSw, "hl-ptools"), /<span class="hl-spacer"><\/span><button type="button" class="hl-p44" aria-label="Search or jump to">[\s\S]*?<\/button><button type="button" class="hl-p44" data-account-trigger/.test(feedSw)], [0, true]);

  // the pushed strip
  check("pushedOf: /credits is pushed (Costs → the Feed); the roots are not", [pushedOf("/credits"), pushedOf("/credits?x=1"), pushedOf("/feed"), pushedOf("/history")], [{ title: "Costs", back: "/trending" }, { title: "Costs", back: "/trending" }, null, null]);
  // NV1 REPIN (2026-11-05): the Library is a tab root under the bar's Media tab, as Saved (LB1 pushed it from the account menu)
  check("pushedOf: /library is a tab root on the phone (NV1 — under Media, as Saved; LB1 pushed it, from the account menu)", [pushedOf("/library"), pushedOf("/library?folder=outfits"), pushedOf("/libraryx"), pushedOf("/saved")], [null, null, null, null]);
  // ST1 (2026-11-05): Settings is a pushed screen too — the account menu opens it; Back → the Feed, as Costs
  check("pushedOf: /settings is pushed on the phone (Settings → the Feed — the account menu opens it, as Costs; ST1)", [pushedOf("/settings"), pushedOf("/settings?hub=connected#hub"), pushedOf("/settingsx")], [{ title: "Settings", back: "/trending" }, { title: "Settings", back: "/trending" }, null]);
  const costs = render("pushed costs", PushedStripView, { title: "Costs", back: "/feed" });
  check("pushed strip: Back (the chevron) → the fallback, the title, nothing on the right", [
    /<header class="hl-pstrip pushed"><span class="hl-glass" aria-hidden="true"><\/span>/.test(costs),
    /<a class="hl-p44" aria-label="Back" href="\/feed">|<a [^>]*aria-label="Back"[^>]*>/.test(costs) && /href="\/feed"/.test(costs),
    costs.includes('d="M15 5l-7 7 7 7"'),
    /<span class="hl-ptitle push">Costs<\/span><span class="hl-spacer"><\/span><\/header>/.test(costs),
  ], [true, true, true, true]);
  const runv = render("pushed run", PushedStripView, { title: "fde5/c-005", mono: true, back: "/history", meta: "5 of 28", state: { word: "Failed", tone: "red" } });
  check("pushed strip: a mono id title, the meta, a red state word", text(runv), "fde5/c-0055 of 28Failed");
  check("pushed strip: classes", [/hl-ptitle push mono/.test(runv), /<span class="hl-pstate red">Failed<\/span>/.test(runv)], [true, true]);
  const acts = render("pushed actions", PushedStripView, { title: "Elena/Valentine", back: "/characters", actions: h("button", { className: "hl-p44", "aria-label": "More" }, "…") });
  check("pushed strip: the actions on the right", /<span class="hl-spacer"><\/span><button class="hl-p44" aria-label="More">…<\/button><\/header>/.test(acts), true);

  // the tab bar — NV1 REPIN (2026-11-05): the strip's four top tabs (was Feed · Workflows · Studio · History · Characters)
  const bar = render("tab bar", TabBar, { active: "media", current: "history" });
  const tabs = [...bar.matchAll(/<a ([^>]*)>[\s\S]*?<span class="l">([\s\S]*?)<\/span><\/a>/g)].map((m) => [text(m[2]), /href="([^"]+)"/.exec(m[1])?.[1], /class="on"/.test(m[1])]);
  check("tab bar: Trending Hub · Studio · Media · Playground, Media lit on /history (US1: Studio → /studio)", tabs, [
    ["Trending Hub", "/trending", false], ["Studio", "/studio", false], ["Media", "/history", true], ["Playground", "/playground", false], ["Tutorials", "/tutorials", false],
  ]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  check("tab bar: the strip's marks as the icons (NV1 — the grid, the sparkle, the picture stack, the rising line; the Studio's frame + play gone)", [
    [...bar.matchAll(/<path d="([^"]+)"><\/path>/g)].map((m) => m[1]), bar.includes("M3.5 5.5h17v13h-17z M10 9.25v5.5l4.75-2.75z"),
  ], [[STRIP_MARKS.trending, STRIP_MARKS.studio, STRIP_MARKS.media, STRIP_MARKS.playground, STRIP_MARKS.tutorials], false]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  check("tab bar: 22 px icons (1.7), the glass span; five columns in the CSS (NV1; TU3 REPIN: five)", [
    count(bar, 'width="22" height="22"'), count(bar, 'stroke-width="1.7"'), /<nav class="hl-tabbar" aria-label="Tabs"><span class="hl-glass up" aria-hidden="true"><\/span>/.test(bar),
    /\.hl-tabbar\{display:grid;[^}]*grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/.test(readFileSync("src/app/hairline.css", "utf8")),
  ], [5, 5, true, true]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  check("tab bar: no count at 0", count(bar, 'class="n"'), 0);
  const bar1 = render("tab bar 1", TabBar, { active: "studio", current: "studio" });
  check("tab bar: the Media label carries no count; Studio lit as a plain tab on /studio (US1)", [/<span class="l">Media<\/span>/.test(bar1), count(bar1, 'class="n"'), /<a [^>]*class="on" aria-current="page"[^>]*data-tab="studio"/.test(bar1)], [true, 0, true]);
  check("tab bar: the plain tabs are links with data-tab (trending, studio, playground); Media carries data-group + aria-haspopup=dialog + aria-expanded (US1)", [
    [...bar.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]), [...bar.matchAll(/aria-haspopup="dialog" aria-expanded="(true|false)" data-group="([^"]+)"/g)].map((m) => [m[2], m[1]]),
  ], [["trending", "studio", "playground", "tutorials"], [["media", "false"]]]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  const barS = render("tab bar sheet open", TabBarView, { active: "media", current: "library", sheet: "media" });
  check("tab bar: the open sheet's tab is aria-expanded (US1)", [...barS.matchAll(/aria-expanded="(true|false)" data-group="([^"]+)"/g)].map((m) => [m[2], m[1]]), [["media", "true"]]);
  check("tab bar: the lit tab per route = the page's group (NV1 — Playground / Studio → Create; Characters / Saved / History → Media; a pushed screen → none)", [
    phoneTabOf("feed"), phoneTabOf("trending"), phoneTabOf("playground"), phoneTabOf("studio"), phoneTabOf("history"), phoneTabOf("characters"), phoneTabOf(null), phoneTabOf("feed", true), phoneTabOf("saved"),
  ], ["media", "trending", "playground", "studio", "media", "media", null, null, "media"]);
  const none = render("tab bar none", TabBar, { active: null });
  check("tab bar: nothing lit on Costs", count(none, 'class="on"'), 0);
  check("tab bar: the Library lights Media (NV1 — a tab root now; LB1 lit none); four tabs; TAB_BAR = the strip's top tabs (US1: Studio → /studio)", [phoneTabOf("library"), phoneTabOf("library", true), tabs.length, TAB_BAR.map((t) => [t.tab, t.label, t.href ?? null])], [
    "media", null, 5, [["trending", "Trending Hub", "/trending"], ["studio", "Studio", "/studio"], ["media", "Media", null], ["playground", "Playground", "/playground"], ["tutorials", "Tutorials", "/tutorials"]],
  ]); // TU3 REPIN (2026-12-15): + Tutorials, the fifth top tab after the Playground
  // NV1: a group's sheet (a tap on Media)
  const gs = render("group sheet media", GroupSheetView, { group: "media", current: "library" });
  const rows = [...gs.matchAll(/<a ([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => [text(m[2]), /href="([^"]+)"/.exec(m[1])?.[1], /class="on"/.test(m[1]) && /aria-current="page"/.test(m[1]), /data-tab="([^"]+)"/.exec(m[1])?.[1], m[2].includes('d="M5 12.5l4.5 4.5L19 7.5"')]);
  check("NV1 sheet: the Sheet (scrim, grabber, the group's name, Done) over the group's pages", /^<button type="button" class="hl-sheet-scrim" aria-label="Close"><\/button><section class="hl-sheet" aria-label="Media"><span class="grab" aria-hidden="true"><\/span><div class="head"><span class="t">Media<\/span><button type="button" class="done">Done<\/button><\/div><div class="body"><nav class="hl-grows" aria-label="Media" data-gsheet="media">/.test(gs), true);
  check("NV1 sheet: the rows — Characters · Saved · Library · History · Trash with data-tab, the current one lit + ticked (one tick), no count", rows, [
    ["Characters", "/characters", false, "characters", false], ["Saved", "/saved", false, "saved", false], ["Library", "/library", true, "library", true], ["History", "/history", false, "history", false], ["All generations", "/feed", false, "feed", false], ["Trash", "/trash", false, "trash", false],
  ]);
  const gc = render("group sheet studio", GroupSheetView, { group: "studio", current: null });
  check("US1 sheet: Studio is a plain tab (no rows), Playground is a plain tab (no rows)", [
    [...gc.matchAll(/data-tab="([^"]+)"/g)].map((m) => m[1]), count(gc, 'class="on"'), count(gc, "M5 12.5l4.5 4.5L19 7.5"), count(render("group sheet playground", GroupSheetView, { group: "playground", current: "playground" }), "hl-grows"),
  ], [[], 0, 0, 0]);
  const hcssE = readFileSync("src/app/hairline.css", "utf8");
  check("NV1 sheet: the rows' CSS (48 px, 15 px; the current one 600)", [
    /\.hl-grows a\{min-height:48px;[^}]*font-size:15px/.test(hcssE), hcssE.includes(".hl-grows a.on{font-weight:600}"),
  ], [true, true]);

  // the action bar: the label rules
  check("action bar: the live labels", [
    actionLabel("Queue", 10, 6.86), actionLabel("Run", null, 0.76), actionLabel("Run", 1, 0.0612),
    actionLabel("Queue", 0, 6.86), actionLabel("Queue", 0, 0), actionLabel("Run", null, 0), actionLabel("Run"), actionLabel("Queue", 3, null),
    actionLabel("Run", null, 0.004), actionLabel("Run", null, 1.5, true), actionLabel("Run", null, Number.NaN),
  ], [
    "Queue 10 · ≈ $6.86", "Run · ≈ $0.76", "Run 1 · ≈ $0.06",
    "Queue", "Queue", "Run", "Run", "Queue 3",
    "Run · ≈ $0.0040", "Run · $1.50", "Run",
  ]);
  const ab = render("action bar", ActionBar, { primary: { verb: "Queue", count: 10, usd: 6.86 }, secondary: { label: "Download", icon: h("svg", { width: 18 }) } });
  check("action bar: the secondary then the primary", /<div class="hl-abar" role="toolbar" aria-label="Actions"><span class="hl-glass up" aria-hidden="true"><\/span><button type="button" class="sec" aria-label="Download" title="Download"><svg width="18"><\/svg><\/button><button type="button" class="pri">Queue 10 · ≈ \$6\.86<\/button><\/div>/.test(ab), true);
  const ab0 = render("action bar zero", ActionBar, { primary: { verb: "Queue", count: 0, usd: 0, disabled: true } });
  check("action bar: nothing to act on → \"Queue\" alone, disabled, no secondary", [text(ab0), /disabled=""/.test(ab0), count(ab0, 'class="sec"')], ["Queue", true, 0]);

  // the sheet
  const sh = render("sheet", SheetView, { title: "Filter", closeLabel: "Close the filter" }, );
  check("sheet: the scrim button, the grabber, the title, Done", [
    /^<button type="button" class="hl-sheet-scrim" aria-label="Close the filter"><\/button><section class="hl-sheet" aria-label="Filter"><span class="grab" aria-hidden="true"><\/span><div class="head"><span class="t">Filter<\/span><button type="button" class="done">Done<\/button><\/div><div class="body"><\/div><\/section>$/.test(sh),
  ], [true]);
  const tall = render("sheet tall", SheetView, { title: "Library", tall: true });
  check("sheet: tall; the scrim's default label", [/class="hl-sheet tall"/.test(tall), /aria-label="Close"/.test(tall)], [true, true]);

  // the segmented control
  const segB = render("seg buttons", Segmented, { label: "Range", value: "week", size: 36, items: [{ key: "week", label: "Week" }, { key: "month", label: "Month" }] });
  check("segmented: buttons — role group, aria-pressed, 36 px", [/<div class="hl-segc s36" role="group" aria-label="Range">/.test(segB), [...segB.matchAll(/aria-pressed="(true|false)">(\w+)</g)].map((m) => [m[2], m[1]])], [true, [["Week", "true"], ["Month", "false"]]]);
  const segN = render("seg count", Segmented, { label: "Agent", value: "thread", items: [{ key: "thread", label: "Thread", href: "/agent" }, { key: "reviews", label: "Reviews", count: 8, href: "/agent?view=reviews" }, { key: "x", label: "X", count: 0, href: "/x" }] });
  check("segmented: a count after the label, none at 0", [/>Reviews<span class="n">8<\/span><\/a>/.test(segN), />X<\/a>/.test(segN)], [true, true]);

  // the phone account popover: the same contents in a 300 px popover over a scrim
  const pm = render("phone menu", MenuView, { phone: true, name: "daniel", email: "daniel@clients.realstagram.ai", spend: "$98.83", keyLast4: "f3a1", balance: { text: "$16.34", title: "b" }, themePref: "light" });
  // LB1 (2026-11-04) REPIN: the phone's rows lead with Library (the Feed switch has no room for it at 390); the desktop menu is unchanged (C)
  check("phone menu: the scrim, the popover, the same contents + Library first in the rows (LB1)", [
    /^<button type="button" class="hl-popm-scrim" aria-label="Close the menu"><\/button><section class="hl-popm hl-pop" aria-label="Account"><div class="hl-menu phone"/.test(pm),
    text(pm),
  ], [true, "Ddanieldaniel@clients.realstagram.aiThis week$98.83Atlas key····f3a1$16.34SystemLightDarkLibraryCostsSettingsSign out"]); // ST1 REPIN: + Settings; SR1 REPIN: no Connect
  // TM1e (2026-11-04 late): the same switch rows in the phone's popover (one markup — MenuBody); none for a solo person
  const pmP = render("phone menu personal + a team (TM1e)", MenuView, { phone: true, name: "daniel", email: "daniel@ascensuslab.com", spend: "$—", keyLast4: "f3a1", themePref: "light", switches: [{ to: TEAM_ID, label: "Ascensus Lab · team" }] });
  const pmT = render("phone menu in the team (TM1e)", MenuView, { phone: true, name: "daniel", email: "daniel@ascensuslab.com", spend: "$—", keyLast4: "f3a1", themePref: "light", team: { line: "Daniel · Ascensus Lab", role: "Owner" }, switches: [{ to: "personal", label: "Daniel · personal" }] });
  check("phone menu (TM1e): personal → the team's row, in the team → \"Daniel · personal\", under the identity in the popover; none in the solo popover", [
    /<div class="hl-menu phone"[\s\S]*?<\/div><\/div><div class="ws" role="group" aria-label="Switch account"><button type="button" data-switch-to="55555555-5555-4555-8555-555555555555">Ascensus Lab · team<\/button><\/div><a class="spend"/.test(pmP),
    /<span data-team-role="true">Owner<\/span><\/div><\/div><div class="ws" role="group" aria-label="Switch account"><button type="button" data-switch-to="personal">Daniel · personal<\/button><\/div>/.test(pmT),
    count(pm, "data-switch-to"),
  ], [true, true, 0]);
  check("phone menu: Library → /library, before Costs; none in the desktop menu (LB1)", [
    /<div class="rows"><a href="\/library">Library<\/a><a href="\/credits">Costs<\/a><a data-menu-settings="true" href="\/settings">Settings<\/a><button type="button" class="dim">Sign out<\/button><\/div>/.test(pm), // ST1 REPIN; SR1 REPIN: no Connect
    /href="\/library"/.test(render("menu desktop (LB1)", MenuView, { name: "daniel", email: null, spend: "$—", keyLast4: "f3a1", themePref: "light" })),
  ], [true, false]);

  // Search, full screen
  const ps = render("phone search", PhoneSearchView, { query: "", ambient: null });
  check("phone search: the field, Cancel, no Clear when empty, the Results region", [
    /placeholder="Search ids, runs, characters…"/.test(ps), /aria-label="Search ids, runs, characters and models"/.test(ps), /enterKeyHint="search"|enterkeyhint="search"/i.test(ps),
    /<button type="button" class="cancel">Cancel<\/button>/.test(ps), count(ps, 'aria-label="Clear"'), /role="region" aria-label="Results"/.test(ps), /class="hl-amb"/.test(ps),
  ], [true, true, true, true, 0, true, false]);
  const ps2 = render("phone search typed", PhoneSearchView, { query: "fde5", ambient: "https://storage.realstagram.ai/a.jpg" });
  check("phone search: Clear with text; the ambient drawn inside the layer", [count(ps2, 'aria-label="Clear"'), /class="hl-amb"/.test(ps2), /value="fde5"/.test(ps2)], [1, true, true]);
  // A2: the same groups, as the phone draws them
  const ps3 = render("phone search groups", PhoneSearchView, { query: "fde5", ambient: null, groups: GROUPS, now: NOW, settled: true });
  check("phone search: sections with their labels, two-line rows, no selection", [
    [...ps3.matchAll(/<section aria-label="([^"]+)" class="grp">/g)].map((m) => m[1]),
    count(ps3, '<span class="l1">') >= 6, count(ps3, " sel"),
  ], [["Runs", "Outputs", "Models", "In notes and prompts"], true, 0]);
  check("phone search: stills at their real shape (a clip 25 px wide)", /<img class="st" src="https:\/\/storage.realstagram.ai\/cdn-cgi\/image\/width=200,quality=78,format=auto\/a.jpg" alt="" style="width:25px" loading="lazy"\/>/.test(ps3), true);
  const pic = render("phone search picture", PhoneSearchView, { query: "41d2", ambient: null, now: NOW, groups: [{ key: "outputs", label: "Outputs", more: false, rows: [ROW({ key: "p", kind: "output", label: "41d2/p-041", mono: true, sub: "Image · Qwen 2.1 · 3:4", href: "/history/x/p-041", lead: still("https://storage.realstagram.ai/p.jpg", 3 / 4) })] }] });
  check("phone search: a picture's still 33 px wide (3:4)", /style="width:33px"/.test(pic), true);
  check("phone search: no Ask row — no .ask link, no /agent?ask, no Ask the agent words", [/class="ask/.test(ps3), ps3.includes("/agent?ask"), text(ps3).includes("Ask the agent")], [false, false, false]);
  const ps4 = render("phone search words", PhoneSearchView, { query: "zzz", ambient: null, groups: [], now: NOW, settled: true });
  check("phone search: no match — the line, no chip", [text(ps4).includes("Nothing matches “zzz”."), /class="chip/.test(ps4)], [true, false]);
  check("phone search: empty — no chip", count(ps, 'class="chip'), 0);
}

// ── F · the theme default (D3) ───────────────────────────────────────────────────────────────────────────────────────
{
  const theme = readFileSync("src/lib/theme.ts", "utf8");
  const layout = readFileSync("src/app/layout.tsx", "utf8");
  check("theme.ts: nothing stored → light; no matchMedia → light", [
    /return v === "system" \|\| v === "dark" \? v : "light";/.test(theme),
    /typeof window\.matchMedia !== "function"\) return "light";/.test(theme),
  ], [true, true]);
  // the boot script, run against the three stored values and nothing, with the OS dark and light
  const boot = /const THEME_BOOT = `([^`]+)`/.exec(layout)?.[1] ?? "";
  const run = (stored: string | null, osDark: boolean) => {
    const doc = { documentElement: { dataset: {} as Record<string, string> } };
    const ls = { getItem: () => stored };
    new Function("localStorage", "document", "matchMedia", boot)(ls, doc, () => ({ matches: osDark }));
    return doc.documentElement.dataset.theme;
  };
  check("boot script: none · light · dark · system (OS dark) · system (OS light)", [run(null, true), run("light", true), run("dark", false), run("system", true), run("system", false)], ["light", "light", "dark", "dark", "light"]);
  check("layout: no web fonts", [/next\/font/.test(layout.replace(/\/\/.*$/gm, "")), /figtree|jbmono/i.test(layout.replace(/\/\/.*$/gm, ""))], [false, false]);
  // BR1 (2026-10-29, docs/BRAND.md): the title is the brand's name — Realstagram with no brand env
  check("layout: the title", [/title: BRAND\.name,/.test(layout), (await import("@/lib/brand")).BRAND.name], [true, "Realstagram"]);
}

// ── G · round 11 (VT2, 2026-10-25): the floating view control, the app's one volume, the CSS that hides / moves it ──────
{
  const VT = await import("@/components/shell/ViewTools");
  const VolMod = await import("@/lib/ui/volume");
  const vt = <T,>(k: string) => named<T>(VT, k);
  const vo = <T,>(k: string) => named<T>(VolMod, k);
  const ViewToolsView = vt<AnyComp>("ViewToolsView");
  const ShapeZoomTools = vt<AnyComp>("ShapeZoomTools");
  const CycleTool = vt<AnyComp>("CycleTool");
  const FilterTool = vt<AnyComp>("FilterTool");
  const SoundTool = vt<AnyComp>("SoundTool");
  const VtDivider = vt<AnyComp>("VtDivider");
  const HIDE = vt<readonly string[]>("VT_HIDE_UNDER");
  const noop = () => {};
  const desk = render("vt desk", ViewToolsView as AnyComp, {
    children: [h(ShapeZoomTools as never, { key: "z", square: false, onShape: noop, onSmaller: noop, onBigger: noop } as never), h(VtDivider as never, { key: "d" } as never), h(SoundTool as never, { key: "s" } as never)],
  });
  const tools = [...desk.matchAll(/data-tool="([a-z]+)"/g)].map((m) => m[1]);
  check("VT2 the control: one group \"View\", the glass on a child span; shape · | · − · + · | · sound (CHANGES §2)", [
    /^<div class="vt" role="group" aria-label="View"><span class="vt-glass" aria-hidden="true"><\/span>/.test(desk), tools, count(desk, 'class="vt-div"'),
  ], [true, ["shape", "smaller", "bigger", "sound"], 2]);
  check("VT2 the glyphs and titles (the header's: rows 17 / 1.6, − + 15 / 2; the copy)", [
    /<button type="button" class="vt-b" aria-label="Rows · switch to squares" title="Rows · switch to squares" data-tool="shape"><svg width="17" height="17"[^>]*stroke-width="1.6"[^>]*><path d="M3 5h5v6H3z M10 5h11v6H10z M3 13h10v6H3z M15 13h6v6h-6z">/.test(desk),
    /aria-label="Smaller" title="Smaller" data-tool="smaller"><svg width="15" height="15"[^>]*stroke-width="2"[^>]*><path d="M5 12h14">/.test(desk),
    /aria-label="Bigger" title="Bigger" data-tool="bigger"><svg width="15"[^>]*><path d="M12 5v14 M5 12h14">/.test(desk),
  ], [true, true, true]);
  const sq = render("vt squares ends", ShapeZoomTools as AnyComp, { square: true, onShape: noop, onSmaller: noop, onBigger: noop, atMin: true });
  check("VT2 the shape glyph is the state (squares); the smallest step: − at .35 with aria-disabled, + live", [
    sq.includes('aria-label="Squares · switch to rows"'), sq.includes('d="M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z"'),
    /<button type="button" class="vt-b off" aria-label="Smaller" title="Smaller" aria-disabled="true"/.test(sq), /<button type="button" class="vt-b" aria-label="Bigger"/.test(sq),
  ], [true, true, true, true]);
  const big = render("vt max", ShapeZoomTools as AnyComp, { square: false, onShape: noop, onSmaller: noop, onBigger: noop, atMax: true });
  check("VT2 the biggest step: + off", [/class="vt-b off" aria-label="Bigger"/.test(big), /class="vt-b" aria-label="Smaller"/.test(big)], [true, true]);
  const ph = render("vt phone", ViewToolsView as AnyComp, { phone: true, children: [h(FilterTool as never, { key: "f", count: 2, onFilter: noop } as never), h(VtDivider as never, { key: "d" } as never), h(ShapeZoomTools as never, { key: "z", phone: true, square: false, onShape: noop, onSmaller: noop, onBigger: noop } as never)] });
  check("VT2 the phone: 48 high (.vt.ph); Filter · 2 on (its badge) · | · Rows/Squares — no − / + (open point 2)", [
    /^<div class="vt ph"/.test(ph), [...ph.matchAll(/data-tool="([a-z]+)"/g)].map((m) => m[1]), /aria-label="Filter · 2 on"[^>]*><svg width="19"[\s\S]*?<span class="vt-bdg">2<\/span>/.test(ph), /<svg width="20" height="20"[^>]*><path d="M3 5h5v6H3z/.test(ph),
  ], [true, ["filter", "shape"], true, true]);
  const f0 = render("vt filter 0", FilterTool as AnyComp, { onFilter: noop });
  check("VT2 the phone's Filter with nothing on: no badge", [f0.includes('aria-label="Filter"'), count(f0, "vt-bdg")], [true, 0]);
  // VT3 (2026-10-26 — Daniel: "put the filter also in the bottom right like the + − sound and view"): the desktop Feed's
  // control leads with Filter — the same FilterTool (19 px glyph, its badge), open = aria-expanded
  const deskF = render("vt desk filter", ViewToolsView as AnyComp, {
    children: [
      h(FilterTool as never, { key: "f", count: 1, open: true, onFilter: noop } as never), h(VtDivider as never, { key: "d1" } as never),
      h(ShapeZoomTools as never, { key: "z", square: false, onShape: noop, onSmaller: noop, onBigger: noop } as never), h(VtDivider as never, { key: "d2" } as never), h(SoundTool as never, { key: "s" } as never),
    ],
  });
  check("VT3 the desktop Feed's control: Filter · | · shape · | · − · + · | · sound (36 high — no .ph; ShapeZoomTools keeps its own divider); Filter · 1 on with its badge, aria-expanded while open", [
    /^<div class="vt" role="group"/.test(deskF), [...deskF.matchAll(/data-tool="([a-z]+)"/g)].map((m) => m[1]), count(deskF, 'class="vt-div"'),
    /<button type="button" class="vt-b" aria-label="Filter · 1 on" title="Filter · 1 on" aria-expanded="true" data-tool="filter"><svg width="19"[\s\S]*?<span class="vt-bdg">1<\/span><\/button>/.test(deskF),
  ], [true, ["filter", "shape", "smaller", "bigger", "sound"], 3, true]);
  const cyc = render("vt cycle", CycleTool as AnyComp, { d: "M4 6h16 M4 12h16 M4 18h16", label: "List · click for Board", onCycle: noop, view: "list" });
  check("VT2 History: the one cycling glyph (open point 3: kept) — 17 px, its title, data-layout-btn", [/<span class="vt-cyc" data-layout-btn="list"><button type="button" class="vt-b" aria-label="List · click for Board" title="List · click for Board" data-tool="layout"><svg width="17"/.test(cyc)], [true]);
  // the sound — the app's one volume (the module's state: no window here, the golden sets it)
  const sound0 = render("vt sound default", SoundTool as AnyComp, {});
  check("VT2 the sound button: \"Sound · 30 %\" at the default (◆ 0.3), the speaker with its waves, aria-pressed false", [
    /<span class="vt-snd" data-sound="on"><button type="button" class="vt-b" aria-label="Sound · 30 %" title="Sound · 30 %" aria-pressed="false" data-tool="sound"/.test(sound0),
    sound0.includes('d="M4 9.5h4l5-4v13l-5-4H4z M16.5 9a4 4 0 0 1 0 6 M19 6.5a7.5 7.5 0 0 1 0 11"'), count(sound0, "data-vol-pop"),
  ], [true, true, 0]);
  const pop = render("vt sound popover", SoundTool as AnyComp, { initialOpen: true });
  check("VT2 the popover: \"30 %\", a vertical slider 0–100 (aria), the fill and the knob at 30 %, the mute glyph at its foot", [
    /<span class="vt-vol" data-vol-pop="true"><span class="pct" data-vol-level="true">30 %<\/span><span class="trk" role="slider" tabindex="0" aria-label="Volume" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow="30" aria-valuetext="30 %"/.test(pop),
    pop.includes("height:calc((100% - 12px) * 0.3)"), pop.includes("bottom:calc((100% - 12px) * 0.3)"),
    /<button type="button" class="mute" aria-label="Mute" title="Mute" data-vol-mute="true"><svg width="14"[^>]*><path d="M4 9.5h4l5-4v13l-5-4H4z M17 9.5l5 5 M22 9.5l-5 5">/.test(pop),
  ], [true, true, true, true]);
  vo<(m: boolean) => void>("setVolumeMuted")(true);
  const muted = render("vt sound muted", SoundTool as AnyComp, {});
  check("VT2 muted: \"Muted\", the speaker with the slash, aria-pressed true", [/data-sound="off"><button type="button" class="vt-b" aria-label="Muted" title="Muted" aria-pressed="true"/.test(muted), muted.includes('d="M4 9.5h4l5-4v13l-5-4H4z M17 9.5l5 5 M22 9.5l-5 5"')], [true, true]);
  const get = vo<() => { level: number; muted: boolean }>("getVolume");
  vo<() => void>("toggleVolumeMuted")();
  const afterToggle = get();
  vo<(n: number) => void>("setVolumeLevel")(0.6);
  const sixty = get();
  vo<(d: 1 | -1) => void>("stepVolume")(1);
  const step = get();
  vo<(n: number) => void>("setVolumeLevel")(7);
  const clampedHi = get().level;
  vo<(n: number) => void>("setVolumeLevel")(-1);
  const zero = get();
  vo<() => void>("toggleVolumeMuted")();
  const fromZero = get();
  check("VT2 the store: toggle unmutes · a level 0.6 · +5 % → 0.65 · clamped to 1 · at 0 not heard · unmuting at 0 brings 0.3 back", [afterToggle, sixty, step.level, clampedHi, vo<(v: { level: number; muted: boolean }) => boolean>("audibleOf")(zero), fromZero], [
    { level: 0.3, muted: false }, { level: 0.6, muted: false }, 0.65, 1, false, { level: 0.3, muted: false },
  ]);
  const readVolume = vo<(raw: string | null) => unknown>("readVolume");
  const seedOf = vo<(l: string | null) => unknown>("seedOf");
  const clampLevel = vo<(n: unknown) => number>("clampLevel");
  check("VT2 the stored value: read + clamped; junk → null (the caller seeds)", [readVolume('{"level":0.42,"muted":true}'), readVolume('{"level":3}'), readVolume('{"level":"x"}'), readVolume("nope"), readVolume(null)], [
    { level: 0.42, muted: true }, { level: 1, muted: false }, { level: 0.3, muted: false }, null, null,
  ]);
  check("VT2 the first run seeds from the old Sound pref: \"on\" → heard, \"off\" → muted, none → the default (0.3)", [seedOf("on"), seedOf("off"), seedOf(null)], [{ level: 0.3, muted: false }, { level: 0.3, muted: true }, { level: 0.3, muted: false }]);
  check("VT2 clampLevel: 0–1, two decimals, NaN → 0.3", [clampLevel(0.333), clampLevel(-2), clampLevel(1.5), clampLevel("0.5"), clampLevel(Number.NaN)], [0.33, 0, 1, 0.5, 0.3]);
  // applyVolume on a stand-in element
  const el = { volume: 1, muted: false } as unknown as HTMLVideoElement;
  vo<(v: HTMLVideoElement, x?: unknown) => void>("applyVolume")(el, { level: 0.6, muted: false });
  const a1 = [el.volume, el.muted];
  vo<(v: HTMLVideoElement, x?: unknown) => void>("applyVolume")(el, { level: 0, muted: false });
  const a2 = [el.volume, el.muted];
  vo<(v: HTMLVideoElement, x?: unknown) => void>("applyVolume")(el, { level: 0.5, muted: true });
  check("VT2 applyVolume: volume = level; muted when muted or at 0", [a1, a2, [el.volume, el.muted]], [[0.6, false], [0, true], [0.5, true]]);
  // a followed video takes a change at once
  const fv = { volume: 1, muted: true } as unknown as HTMLVideoElement;
  const unfollow = vo<(v: HTMLVideoElement) => () => void>("followVolume")(fv);
  vo<(n: number) => void>("setVolumeLevel")(0.6);
  const followed = [fv.volume, fv.muted];
  unfollow();
  vo<(n: number) => void>("setVolumeLevel")(0.2);
  check("VT2 followVolume: a playing video follows the slider at once (0.6, heard); unfollowed it stays", [followed, [fv.volume, fv.muted]], [[0.6, false], [0.6, false]]);
  vo<(n: number) => void>("setVolumeLevel")(0.3);

  // the CSS: the tokens, the place, the hidden rules (one per VT_HIDE_UNDER entry), the phone's place / hide / step-up
  const css = readFileSync("src/app/hairline.css", "utf8");
  check("VT2 tokens: --m-press / --m-float-sh in both themes (CHANGES §5)", [
    css.includes("--m-press:rgba(0,0,0,.13);--m-float-sh:0 12px 30px -12px rgba(40,30,30,.32)"), css.includes("--m-press:rgba(255,255,255,.26);--m-float-sh:0 12px 32px -10px rgba(0,0,0,.6)"),
  ], [true, true]);
  check("VT2 the place: fixed right 16 / bottom 16, z 25; 36 high, buttons 32 radius 4; hover --m-sel, pressed --m-press, focus the 1.5 ink ring, the ends .35", [
    css.includes(".vt-float{position:fixed;right:16px;bottom:16px;z-index:25;"), /\.vt\{[^}]*height:36px;padding:2px;[^}]*border-radius:6px/.test(css),
    /\.vt-b\{[^}]*width:32px;height:32px;[^}]*border-radius:4px/.test(css), css.includes(".vt-b:hover{background:var(--m-sel)}"), css.includes(".vt-b:active{background:var(--m-press)}"),
    css.includes(".vt-b:focus-visible{outline:none;box-shadow:inset 0 0 0 1.5px var(--m-ink)}"), css.includes(".vt-b.off{opacity:.35;"),
  ], [true, true, true, true, true, true, true]);
  check("VT2 hidden under every layer in VT_HIDE_UNDER (display:none — the lightbox, the sheets, the Library window, Search, the palette, the dialogs)", HIDE.filter((sel) => !css.includes(`.st-app:has(${sel}) .vt-float`)), []);
  check("VT2 VT_HIDE_UNDER names the lightbox (both), the sheets (the shell's, Copy / Recreate) and the Library window", [".lb-root", ".plb-root", ".hl-sheet", ".cs-sheet", ".cs-phone", ".lib-root"].every((x) => HIDE.includes(x)), true);
  const phoneCss = css.slice(css.indexOf("@media (max-width:700px){"));
  check("VT2 the phone: right 12 / bottom 76; hidden in Select mode / under an action bar / with the tab bar off; a toast up → bottom 132 over 120 ms", [
    phoneCss.includes(".vt-float{right:12px;bottom:calc(76px + env(safe-area-inset-bottom))}"),
    phoneCss.includes(".st-app:has([data-select]) .vt-float,.st-app:has(.hl-abar) .vt-float,.st-app[data-tabbar=\"off\"] .vt-float{display:none}"),
    phoneCss.includes(".st-app:has(.rs-toast) .vt-float,.st-app:has(.tr-toast) .vt-float{bottom:calc(132px + env(safe-area-inset-bottom))}"),
    css.includes("transition:bottom 120ms ease-out"),
  ], [true, true, true, true]);
  check("VT2 the desktop's toasts sit above the control (bottom 68)", css.includes("@media (min-width:701px){.st-app:has(.vt-float) .rs-toasthost{bottom:68px}}"), true);
  check("VT3 the desktop's Filter badge: 14 × 14 in the 32 px button's top-right corner (the phone's 16 at right 4 / top 5 kept); the button held at --m-sel while its popover is open", [
    css.includes(".vt:not(.ph) .vt-bdg{right:0;top:0;min-width:14px;height:14px;padding:0 3px;font-size:9.5px}"), /\.vt-bdg\{position:absolute;right:4px;top:5px;min-width:16px;height:16px;/.test(css),
    css.includes('.vt-b[aria-expanded="true"]{background:var(--m-sel)}'),
  ], [true, true, true]);
  check("VT2 the header: the box 300 shrinking to 200 (open point 1); no .hl-tools rule left", [/\.hl-field\{[^}]*width:300px;flex:0 1 300px;min-width:200px/.test(css), css.includes(".hl-tools")], [true, false]);
}

// ── every render: no host name in a shown string ─────────────────────────────────────────────────────────────────────
{
  // "Atlas key" is the key's stored name (Daniel, 2026-10-07: keys keep it) — the one allowed phrase; any other host word fails
  const hosts = RENDERS.filter((r) => /atlas|openrouter|runpod/i.test(text(r.html).replace(/Atlas key/g, ""))).map((r) => r.name);
  check("no host name in any shell string", hosts, []);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
