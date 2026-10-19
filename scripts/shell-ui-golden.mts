// The shell golden (slice U0, 2026-10-12 — the Hairline strip; design/handoff-agent-2026-10-12/CHANGES.md §1 + §2,
// HairHeader.dc.html): offline (fetch blocked), no browser. The strip, the account menu, the palette frame and the
// phone bar rendered to a string (react-dom/server — effects never run: what the shell paints first):
//   A  destOf: every route → the tab it lights (`/`, `/bulk*`, `/credits` light nothing; `/runs*` lights History;
//      `/models` lights Playground until U4)
//   B  StripView: the eight tabs in order with their hrefs (ST1, round 10 §1: Feed · Studio · Workflows · Playground ·
//      Characters · Trending · History — the Agent gone; SV1, 2026-10-19: Saved after Trending), the one lit per route (class "on" + aria-current, nothing
//      else lit; /studio lights Studio, /reviews and the old /agent light History), the reviews badge on History — absent
//      at 0, "3" at 3 —, "2 running" → History filtered to Running (D13) and nothing
//      at 0, the field's strings (text, ⌘K, title, aria-label), the logo (title, → /feed, the Realstagram mark), the account
//      button's letter + its ring only while open, the view-tools slot (empty → nothing inside; a node → rendered)
//   C  MenuView: the identity, "This week" + the spend → /credits, the key row (label, ····last4, the balance; no key →
//      "not saved"), the theme seg (System · Light · Dark, the pref checked), Costs → /credits, Connect → /credits#connect (R2 moved the box to Costs),
//      Sign out; no host name in any menu or strip string
//   D  Palette (A2 filled it, 2026-10-13 — CHANGES §2): the dialog label, the placeholder + the input's label, "esc", the
//      footer; the groups in order with their labels, the first row selected, ids in mono, the 18 × 32 crop, a failed row
//      (grey still + red sub-line), "Running" on the right, a note match's marked words, "Show more" past 8, the Ask row
//      (always last; the chip = the selected row's words — a review's "Plan 2 · 28 clips for Elena" — or the typed text
//      in the system font when the Ask row is selected; none on an empty query), the no-match line, the scrim a sibling
//   E  the phone kit (U0 phone follow-up; design/handoff-phone-2026-10-12): the root strip (the switch slot — the page's
//      node, else the route's default: Feed | Trending, Workflows | Models, a 17/600 title — the running link "2" with
//      aria-label "2 running" → History filtered to Running, hidden at 0; Search + Account 44 × 44), the pushed strip
//      (Back → the fallback, the title, a meta, a state word or the actions; /credits pushed by default), the TabBar
//      (the five tabs — Feed · Workflows · Studio (the frame + play icon) · History · Characters —, Trending → Feed / Models
//      → Workflows, none on a pushed screen, the reviews count on History only > 0), the
//      ActionBar's label rules (count + ≈ price, never a zero), the Sheet (grabber, title, Done, the scrim's label),
//      the Segmented (links vs buttons, the lit one, the count), the phone account popover (scrim + 300 px menu, the
//      same contents), the full-screen Search (placeholder, Cancel, Clear only with text, Results; A2: the same groups as
//      sections, two-line rows, stills at their real shapes, no selection, the Ask row as the list's last row with the
//      typed text as its chip — mono for an id — the no-match line)
//   F  the theme default (D3): theme.ts and the layout's boot script both fall back to light, in sync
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
const MenuView = named<AnyComp>(MenuMod, "MenuView");
const PaletteView = named<AnyComp>(PaletteMod, "PaletteView");
const SM = await import("@/lib/search/model");
const TabBar = comp(TabMod);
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
/** the visible text of a render (tags out, entities back) */
const text = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const RENDERS: { name: string; html: string }[] = [];
const render = (name: string, C: AnyComp, props: Record<string, unknown>): string => {
  const html = renderToStaticMarkup(h(C as never, props as never));
  RENDERS.push({ name, html });
  return html;
};
/** the strip's tabs as rendered: [label, href, lit] */
const tabsOf = (html: string) =>
  [...html.matchAll(/<a [^>]*class="hl-tab( on)?"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => {
    const href = /href="([^"]+)"/.exec(m[0])?.[1] ?? "";
    return [text(m[2]), href, !!m[1] && m[0].includes('aria-current="page"')];
  });

// ── A · destOf ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const routes = ["/feed", "/studio", "/studio?mode=carousel", "/workflows", "/workflows/abc", "/models", "/models?model=x", "/playground", "/characters", "/characters/57ca70db", "/trending", "/history", "/runs", "/runs/fde5da06", "/reviews", "/reviews/x", "/agent", "/agent/reviews/x", "/", "/bulk", "/bulk/b1", "/credits", "/feedback", "/studios", "/saved", "/saved?folder=x", "/savedx"];
  check("destOf per route (ST1: /studio → Studio; the reviews and the old /agent links → History; SV1: /saved → Saved)", routes.map((r) => destOf(r)), ["feed", "studio", "studio", "workflows", "workflows", "playground", "playground", "playground", "characters", "characters", "trending", "history", "history", "history", "history", "history", "history", "history", null, null, null, null, null, null, "saved", "saved", null]);
}

// ── B · the strip ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  check("the eight tabs, in order (round 10 §1: the Studio next to Feed; no Agent; SV1: Saved after Trending)", STRIP_TABS.map((t) => [t.label, t.href]), [
    ["Feed", "/feed"], ["Studio", "/studio"], ["Workflows", "/workflows"], ["Playground", "/playground"], ["Characters", "/characters"], ["Trending", "/trending"], ["Saved", "/saved"], ["History", "/history"],
  ]);
  const base = { name: "daniel", running: 0 };
  // the lit tab per route, through destOf
  const perRoute: Record<string, string | null> = {};
  for (const r of ["/feed", "/studio", "/workflows", "/models", "/characters", "/trending", "/saved", "/history", "/runs/x", "/reviews", "/agent", "/", "/bulk", "/credits"]) {
    const tabs = tabsOf(render(`strip ${r}`, StripView, { ...base, active: destOf(r) }));
    const lit = tabs.filter((t) => t[2]).map((t) => t[0] as string);
    perRoute[r] = lit.length === 1 ? lit[0] : lit.length === 0 ? null : lit.join("+");
  }
  check("one tab lit per route (class on + aria-current), none on / · /bulk · /credits", perRoute, {
    "/feed": "Feed", "/studio": "Studio", "/workflows": "Workflows", "/models": "Playground", "/characters": "Characters", "/trending": "Trending", "/saved": "Saved", "/history": "History",
    "/runs/x": "History", "/reviews": "History", "/agent": "History", "/": null, "/bulk": null, "/credits": null,
  });
  const feed = render("strip feed", StripView, { ...base, active: "feed" });
  check("rendered tabs: labels + hrefs", tabsOf(feed).map((t) => [t[0], t[1]]), STRIP_TABS.map((t) => [t.label, t.href]));
  check("the badge: absent at 0 (no empty span)", count(feed, "hl-badge"), 0);
  const three = render("strip badge 3", StripView, { ...base, active: "history", reviewsWaiting: 3 });
  check("the badge: 3 on History only (the reviews live there since ST1)", [count(three, "hl-badge"), tabsOf(three).find((t) => t[0] === "History3")?.[1] ?? null], [1, "/history"]);
  check("the badge: inside the History link; no Agent tab anywhere", [/<a [^>]*href="\/history"[^>]*>History<span class="hl-badge">3<\/span><\/a>/.test(three), /href="\/agent"|>Agent</.test(three)], [true, false]);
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
  check("the logo: → /feed, titled, the Realstagram mark (the soft square, one path, currentColor — handoff-logo-2026-10-13)", [/href="\/feed"/.test(logo), /title="Realstagram"/.test(logo), /viewBox="0 0 32 32"[^>]*fill="currentColor"[\s\S]*?fill-rule="evenodd"/.test(feed)], [true, true, true]);
  check("the glass is the header's first child span (the layering fix)", /<header class="hl-strip"><span class="hl-glass" aria-hidden="true"><\/span>/.test(feed), true);
  check("the account button: the initial, no ring while closed", [/<button[^>]*class="hl-me"[^>]*>D<\/button>/.test(feed), /aria-expanded="false"/.test(feed)], [true, true]);
  const open = render("strip menu open", StripView, { ...base, active: "feed", menuOpen: true });
  check("the account button: the ring while open", [/class="hl-me open"/.test(open), /aria-expanded="true"/.test(open)], [true, true]);
  check("the tools slot: empty in U0", /<div class="hl-tools"><\/div>/.test(feed), true);
  const tooled = render("strip tools", StripView, { ...base, active: "feed", tools: h("button", { title: "Filter" }, "F") });
  check("the tools slot: a page's node renders inside", /<div class="hl-tools"><button title="Filter">F<\/button><\/div>/.test(tooled), true);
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
  check("menu: the rows", [/<a href="\/credits">Costs<\/a>/.test(menu), /<a href="\/credits#connect">Connect<\/a>/.test(menu), /<button type="button" class="dim">Sign out<\/button>/.test(menu)], [true, true, true]);
  check("menu: the strings in order", t, "Ddanieldaniel@clients.realstagram.aiThis week$98.83Atlas key····f3a1$16.34SystemLightDarkCostsConnectSign out");
  const nokey = render("menu no key", MenuView, { name: "daniel", email: null, spend: "$—", keyLast4: null, themePref: "system" });
  check("menu: no key → \"not saved\", no balance; no email line", [text(nokey).includes("Atlas keynot saved"), count(nokey, "data-acct-key-balance"), count(nokey, "daniel@")], [true, 0, 0]);
  const reading = render("menu reading", MenuView, { name: "daniel", email: null, spend: "$—", keyLast4: undefined, themePref: "dark" });
  check("menu: the key still reading → the label alone", /<span class="l">Atlas key<\/span><span class="hl-spacer">/.test(reading), true);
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
  { key: "reviews", label: "Reviews", more: false, rows: [ROW({ key: "v1", kind: "review", label: "Plan 2", sub: "28 clips for Elena · Done · run fde5", chip: SM.rowChip("review", "Plan 2", "28 clips for Elena · Done · run fde5"), href: "/agent/reviews/x", at: "2026-10-13T09:05:00" })] },
  { key: "workflows", label: "Workflows", more: false, rows: [ROW({ key: "w1", kind: "workflow", label: "Wan 3.0 · one call", sub: "Yours · Gemini 3.8 Flash → Wan 3.0 · ran fde5", href: "/workflows/w1", lead: { type: "icon", icon: "workflow" } })] },
  { key: "text", label: "In notes and prompts", more: false, rows: [ROW({ key: "t1", kind: "text", label: "fde5/c-003", mono: true, sub: "…walks down the street in…", parts: [{ t: "…walks down the ", hit: false }, { t: "street", hit: true }, { t: " in…", hit: false }], href: "/history/fde5da06" })] },
];
{
  const view = (props: Record<string, unknown>) => render("palette", PaletteView, { q: "fde5", groups: GROUPS, sel: 0, now: NOW, settled: true, onClose: () => {}, ...props });
  const pal = view({});
  check("palette: the dialog", /role="dialog" aria-modal="true" aria-label="Search"/.test(pal), true);
  check("palette: the input", /<input type="text" aria-label="Search ids, runs, characters, models and workflows" placeholder="Search ids, runs, characters, models, workflows"[^>]*value="fde5"/.test(pal), true);
  check("palette: the scrim is outside the box (a sibling)", /^<div class="hl-scrim"[^>]*><\/div><div class="hl-pal hl-pop"/.test(pal), true);
  check("palette: the groups in their order", [...pal.matchAll(/<span class="gl">([^<]+)<\/span>/g)].map((m) => m[1]), ["Runs", "Outputs", "Reviews", "Workflows", "In notes and prompts"]);
  check("palette: the first row selected, one selection", [/<a href="\/history\/fde5da06-1561-40dd-895b-802e50eb08f7" class="row sel"/.test(pal), count(pal, 'class="row sel'), count(pal, 'class="ask sel"')], [true, 1, 0]);
  check("palette: ids in mono, names not", [count(pal, 'class="lb mono">fde5<'), count(pal, 'class="lb mono">fde5/c-008<'), count(pal, 'class="lb">Plan 2<')], [1, 1, 1]);
  check("palette: the desktop still is the 18 × 32 crop (class st, no inline width), through the 200 px thumb", [count(pal, '<img class="st" src="https://storage.realstagram.ai/cdn-cgi/image/width=200,quality=78,format=auto/a.jpg" alt="" loading="lazy"/>') >= 1, /class="st"[^>]*style=/.test(pal)], [true, false]);
  check("palette: a failed output — the red row, the grey still", [/class="row failed" data-kind="output"/.test(pal), count(pal, 'class="st fail none"')], [true, 1]);
  check("palette: the right column — the viewer's time, Running, a time today", [...pal.matchAll(/<span class="rt">([^<]*)<\/span>/g)].map((m) => m[1]), ["Yesterday", "Running", "", "", "09:05", "", ""]);
  check("palette: a note match marks the words", /<span>…walks down the <\/span><mark>street<\/mark><span> in…<\/span>/.test(pal), true);
  check("palette: Show more past 8 (a button, after the group's rows)", [count(pal, 'class="row more"'), /fde5\/c-005[\s\S]*Show more[\s\S]*Plan 2/.test(text(pal))], [1, true]);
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
  check("palette: the model's stops — rows and a Show more — no Ask stop", SM.stopsOf(GROUPS).map((x) => (x.type === "row" ? x.row.label : x.type)), ["fde5", "c1e4", "fde5/c-008", "fde5/c-005", "more", "Plan 2", "Wan 3.0 · one call", "fde5/c-003"]);
}

// ── E · the phone kit ────────────────────────────────────────────────────────────────────────────────────────────────
{
  const strip = (title: unknown, extra: Record<string, unknown> = {}) => render("phone strip", PhoneStripView, { name: "daniel", running: 0, title, ...extra });
  // the switch slot: the route's defaults
  const feedSw = strip(rootTitleOf("feed"));
  const segOf = (html: string) => [...html.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].map((m) => [m[2], /href="([^"]+)"/.exec(m[1])?.[1], /aria-current="page"/.test(m[1])]);
  check("phone strip: the Feed | Trending | Saved switch on /feed (SV1)", [/<nav class="hl-segc s32" aria-label="Feed, Trending or Saved">/.test(feedSw), segOf(feedSw).filter((x) => x[1] === "/feed" || x[1] === "/trending" || x[1] === "/saved")], [true, [["Feed", "/feed", true], ["Trending", "/trending", false], ["Saved", "/saved", false]]]);
  const trSw = strip(rootTitleOf("trending"));
  check("phone strip: Trending lit on /trending", segOf(trSw).filter((x) => x[2]).map((x) => x[0]), ["Trending"]);
  const svSw = strip(rootTitleOf("saved"));
  check("phone strip: Saved lit on /saved — the same switch (SV1)", [segOf(svSw).filter((x) => x[2]).map((x) => x[0]), segOf(svSw).length], [["Saved"], 3]);
  const wfSw = strip(rootTitleOf("playground"));
  check("phone strip: the Workflows | Models switch, Models lit on /models", [/aria-label="Workflows or Models"/.test(wfSw), segOf(wfSw).filter((x) => x[1] === "/workflows" || x[1] === "/models")], [true, [["Workflows", "/workflows", false], ["Models", "/models", true]]]);
  check("phone strip: a 17/600 title on the other roots (the Studio's default until its page puts the Video ∣ Carousel switch)", ["studio", "history", "characters", null].map((d) => { const t = strip(rootTitleOf(d)); return /<span class="hl-ptitle">([^<]+)<\/span>/.exec(t)?.[1] ?? null; }), ["Studio", "History", "Characters", null]);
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
  const tooled = strip(null, { tools: h("button", { "aria-label": "Filter" }, "F") });
  check("phone strip: the tools slot before Search", /<div class="hl-ptools"><button aria-label="Filter">F<\/button><\/div><button type="button" class="hl-p44" aria-label="Search or jump to">/.test(tooled), true);

  // the pushed strip
  check("pushedOf: /credits is pushed (Costs → the Feed); the roots are not", [pushedOf("/credits"), pushedOf("/credits?x=1"), pushedOf("/feed"), pushedOf("/history")], [{ title: "Costs", back: "/feed" }, { title: "Costs", back: "/feed" }, null, null]);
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

  // the tab bar
  const bar = render("tab bar", TabBar, { active: "history" });
  const tabs = [...bar.matchAll(/<a ([^>]*)>[\s\S]*?<span class="l">([\s\S]*?)<\/span><\/a>/g)].map((m) => [text(m[2]), /href="([^"]+)"/.exec(m[1])?.[1], /class="on"/.test(m[1])]);
  check("tab bar: Feed · Workflows · Studio · History · Characters, History lit (round 10 §1: the Studio in the middle)", tabs, [
    ["Feed", "/feed", false], ["Workflows", "/workflows", false], ["Studio", "/studio", false], ["History", "/history", true], ["Characters", "/characters", false],
  ]);
  check("tab bar: the Studio's icon — a 17 × 13 frame with a play triangle (round 10 §1)", bar.includes('<path d="M3.5 5.5h17v13h-17z M10 9.25v5.5l4.75-2.75z"></path>'), true);
  check("tab bar: 22 px icons, the glass span", [count(bar, 'width="22" height="22"'), /<nav class="hl-tabbar" aria-label="Tabs"><span class="hl-glass up" aria-hidden="true"><\/span>/.test(bar)], [5, true]);
  check("tab bar: no count at 0", count(bar, 'class="n"'), 0);
  const bar1 = render("tab bar 1", TabBar, { active: "studio", reviewsWaiting: 1 });
  check("tab bar: the History label carries the reviews count; the Studio lit", [/<span class="l">History<span class="n">1<\/span><\/span>/.test(bar1), /class="on" aria-current="page" data-tab="studio"/.test(bar1)], [true, true]);
  check("tab bar: the lit tab per route (Trending and Saved → Feed, Models → Workflows, a pushed screen → none)", [
    phoneTabOf("feed"), phoneTabOf("trending"), phoneTabOf("workflows"), phoneTabOf("playground"), phoneTabOf("studio"), phoneTabOf("history"), phoneTabOf("characters"), phoneTabOf(null), phoneTabOf("feed", true), phoneTabOf("saved"),
  ], ["feed", "feed", "workflows", "workflows", "studio", "history", "characters", null, null, "feed"]);
  const none = render("tab bar none", TabBar, { active: null });
  check("tab bar: nothing lit on Costs", count(none, 'class="on"'), 0);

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
  check("phone menu: the scrim, the popover, the same contents", [
    /^<button type="button" class="hl-popm-scrim" aria-label="Close the menu"><\/button><section class="hl-popm hl-pop" aria-label="Account"><div class="hl-menu phone"/.test(pm),
    text(pm),
  ], [true, "Ddanieldaniel@clients.realstagram.aiThis week$98.83Atlas key····f3a1$16.34SystemLightDarkCostsConnectSign out"]);

  // Search, full screen
  const ps = render("phone search", PhoneSearchView, { query: "", ambient: null });
  check("phone search: the field, Cancel, no Clear when empty, the Results region", [
    /placeholder="Search ids, runs, characters…"/.test(ps), /aria-label="Search ids, runs, characters, models and workflows"/.test(ps), /enterKeyHint="search"|enterkeyhint="search"/i.test(ps),
    /<button type="button" class="cancel">Cancel<\/button>/.test(ps), count(ps, 'aria-label="Clear"'), /role="region" aria-label="Results"/.test(ps), /class="hl-amb"/.test(ps),
  ], [true, true, true, true, 0, true, false]);
  const ps2 = render("phone search typed", PhoneSearchView, { query: "fde5", ambient: "https://storage.realstagram.ai/a.jpg" });
  check("phone search: Clear with text; the ambient drawn inside the layer", [count(ps2, 'aria-label="Clear"'), /class="hl-amb"/.test(ps2), /value="fde5"/.test(ps2)], [1, true, true]);
  // A2: the same groups, as the phone draws them
  const ps3 = render("phone search groups", PhoneSearchView, { query: "fde5", ambient: null, groups: GROUPS, now: NOW, settled: true });
  check("phone search: sections with their labels, two-line rows, no selection", [
    [...ps3.matchAll(/<section aria-label="([^"]+)" class="grp">/g)].map((m) => m[1]),
    count(ps3, '<span class="l1">') >= 7, count(ps3, " sel"),
  ], [["Runs", "Outputs", "Reviews", "Workflows", "In notes and prompts"], true, 0]);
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
  check("layout: the title", /title: "Realstagram",/.test(layout), true);
}

// ── every render: no host name in a shown string ─────────────────────────────────────────────────────────────────────
{
  // "Atlas key" is the key's stored name (Daniel, 2026-10-07: keys keep it) — the one allowed phrase; any other host word fails
  const hosts = RENDERS.filter((r) => /atlas|openrouter|runpod/i.test(text(r.html).replace(/Atlas key/g, ""))).map((r) => r.name);
  check("no host name in any shell string", hosts, []);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
