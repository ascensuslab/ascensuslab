// KS1 (2026-12-17, Bartolic: "make sure the scroll position is saved wherever it was, so we don't have to scroll again if
// we go back"): a scroller's place kept and put back (lib/scrollPlace.ts, lib/ui/useScrollPlace.ts).
// `npm run scroll-place:golden`.
//   (a) the store: keep / place / age cap / the newest 60 / through the tab's storage
//   (b) returns: a Back / Forward (popstate) or an in-app Back marks the address it goes to, for 10 s
//   (c) useScrollPlace by behaviour under a real React 19 client render (a fake box): "always" puts back each time the key
//       comes (a key with none: the top); "back" only when the key comes again or the page is come back to; a null key
//       and a hidden box keep nothing; the box's own putting back is not kept
//   (d) the wiring: the shell notes returns; the Studio's Sessions view and the pages use the hook
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 500)}\n  want ${w?.slice(0, 500)}`);
  }
}
const storeOf = () => {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

const P = await import("@/lib/scrollPlace");

// ── (a) the store ──
{
  P.resetScrollPlaces();
  const s = storeOf();
  const t0 = 1_000_000;
  P.keepPlace("feed:newest", 1234.6, { now: t0, store: s, soon: false });
  check("(a) kept, rounded", P.placeOf("feed:newest", { now: t0 + 1, store: s }), 1235);
  check("(a) another key: none", P.placeOf("feed:original", { now: t0 + 1, store: s }), null);
  P.keepPlace("neg", -40, { now: t0, store: s, soon: false });
  check("(a) never below 0", P.placeOf("neg", { now: t0, store: s }), 0);
  check("(a) under the cap: kept", P.placeOf("feed:newest", { now: t0 + P.PLACE_MAX_MS, store: s }), 1235);
  check("(a) past the cap: none", P.placeOf("feed:newest", { now: t0 + P.PLACE_MAX_MS + 1, store: s }), null);
  check("(a) from the future: none", P.placeOf("feed:newest", { now: t0 - 1, store: s }), null);
  check("(a) an empty key keeps nothing", (P.keepPlace("", 50, { now: t0, store: s, soon: false }), P.placeOf("", { now: t0, store: s })), null);
  // through storage: a document load finds it
  P.resetScrollPlaces();
  check("(a) a new document reads the tab's storage", P.placeOf("feed:newest", { now: t0 + 5, store: s }), 1235);
  // the newest PLACE_KEEP_MAX
  P.resetScrollPlaces();
  const s2 = storeOf();
  for (let i = 0; i < P.PLACE_KEEP_MAX + 5; i++) P.keepPlace(`k${i}`, i * 10, { now: t0 + i, store: s2, soon: false });
  const stored = JSON.parse(s2.m.get("rs.scrollPlace:v1") ?? "{}") as Record<string, unknown>;
  check("(a) the tab keeps the newest 60", [Object.keys(stored).length, "k0" in stored, "k4" in stored, "k5" in stored, `k${P.PLACE_KEEP_MAX + 4}` in stored], [60, false, false, true, true]);
  check("(a) a key kept again is the newest", (P.keepPlace("k5", 7, { now: t0 + 999, store: s2, soon: false }), P.placeOf("k5", { now: t0 + 999, store: s2 })), 7);
  // storage that throws: memory only
  P.resetScrollPlaces();
  const bad = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
  P.keepPlace("m", 300, { now: t0, store: bad, soon: false });
  check("(a) storage that throws: this document only", P.placeOf("m", { now: t0, store: bad }), 300);
}

// ── (b) returns ──
{
  P.resetScrollPlaces();
  const loc = (pathname: string, search = "") => ({ pathname, search });
  check("(b) nothing marked: no return", P.cameBack(loc("/history"), 5), false);
  P.markReturn("/history", 1000);
  check("(b) marked: a return for that address", P.cameBack(loc("/history"), 1000 + P.RETURN_MS), true);
  check("(b) past RETURN_MS: not", P.cameBack(loc("/history"), 1001 + P.RETURN_MS), false);
  check("(b) another address: not", P.cameBack(loc("/history", "?status=failed"), 1001), false);
  P.markReturn("/trending?view=profiles", 2000);
  check("(b) path + query", [P.cameBack(loc("/trending", "?view=profiles"), 2001), P.cameBack(loc("/trending"), 2001)], [true, false]);
  check("(b) no location: not", P.cameBack(null, 2001), false);
}

// ── (c) useScrollPlace by behaviour ──
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const doc = { nodeType: 9, activeElement: null, body: null, visibilityState: "visible", addEventListener: noop, removeEventListener: noop };
g.window ??= globalThis;
g.document ??= doc;
g.HTMLIFrameElement ??= class {};
const tab = storeOf();
g.sessionStorage = tab;
let href = { pathname: "/feed", search: "" };
g.location = new Proxy({}, { get: (_t, k) => (href as Record<string | symbol, unknown>)[k] });
const container = () => ({ nodeType: 1, tagName: "DIV", nodeName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: doc, addEventListener: noop, removeEventListener: noop });
/** a scroller: `max` = how far it can scroll (its content), `clientHeight` 0 = hidden */
function box(max = 10_000, clientHeight = 600) {
  const ls = new Set<() => void>();
  let top = 0;
  const b = {
    max,
    clientHeight,
    children: [] as unknown[],
    get scrollTop() {
      return top;
    },
    set scrollTop(v: number) {
      top = Math.max(0, Math.min(b.max, v));
    },
    addEventListener: (e: string, f: () => void) => void (e === "scroll" && ls.add(f)),
    removeEventListener: (e: string, f: () => void) => void (e === "scroll" && ls.delete(f)),
    /** the person scrolls to `v` (the browser fires scroll after the move) */
    scrollBy(v: number) {
      b.scrollTop = v;
      ls.forEach((f) => f());
    },
    /** the browser's scroll event (a move the page made) */
    fire: () => ls.forEach((f) => f()),
  };
  return b;
}
{
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useScrollPlace } = await import("@/lib/ui/useScrollPlace");
  type Box = ReturnType<typeof box>;
  let ref: ((el: HTMLElement | null) => void) | null = null;
  function Probe({ k, when }: { k: string | null; when: "back" | "always" }) {
    ref = useScrollPlace(k, when) as (el: HTMLElement | null) => void;
    return null;
  }
  const root = () => createRoot(container() as unknown as Element);
  const show = async (r: ReturnType<typeof root>, k: string | null, when: "back" | "always", el?: Box | null) => {
    await act(async () => r.render(h(Probe, { k, when })));
    if (el !== undefined) await act(async () => ref!(el as unknown as HTMLElement));
  };
  const flush = () => act(async () => new Promise((res) => setTimeout(res, 350)));

  // "always" — the Studio's Sessions view
  P.resetScrollPlaces();
  {
    const r = root();
    const b = box();
    await show(r, "studio-sess:image:s1:", "always", b);
    check("(c) always: a key with no place starts at the top", b.scrollTop, 0);
    b.scrollBy(4200);
    await show(r, null, "always");
    b.scrollTop = 0; // the strip under the output: drawn sideways, its top 0
    b.fire();
    check("(c) a null key keeps nothing (the strip's 0 is not the place)", P.placeOf("studio-sess:image:s1:"), 4200);
    await show(r, "studio-sess:image:s1:", "always");
    check("(c) always: the key comes back → its place", b.scrollTop, 4200);
    await show(r, "studio-sess:image:s2:", "always");
    check("(c) always: another session with none → the top", b.scrollTop, 0);
    b.scrollBy(900);
    await show(r, "studio-sess:image:s1:", "always");
    check("(c) always: back to the first session → its place", b.scrollTop, 4200);
    check("(c) the second kept its own", P.placeOf("studio-sess:image:s2:"), 900);
    await act(async () => r.unmount());
    // a new visit (a remount): "always" puts it back too
    const r2 = root();
    const b2 = box();
    await show(r2, "studio-sess:image:s1:", "always", b2);
    check("(c) always: a new visit → its place", b2.scrollTop, 4200);
    // the box's own putting back fires a scroll: kept as the same place, nothing else
    b2.fire();
    check("(c) its own putting back keeps the same place", P.placeOf("studio-sess:image:s1:"), 4200);
    await act(async () => r2.unmount());
  }

  // "back" — a page
  P.resetScrollPlaces();
  {
    href = { pathname: "/feed", search: "" };
    const r = root();
    const b = box();
    await show(r, "feed:newest", "back", b);
    b.scrollBy(3000);
    await act(async () => r.unmount());
    // a fresh visit (a top-bar link): the top
    const r2 = root();
    const b2 = box();
    await show(r2, "feed:newest", "back", b2);
    check("(c) back: a fresh visit starts at the top", b2.scrollTop, 0);
    check("(c) …and its place is still kept until it scrolls", P.placeOf("feed:newest"), 3000);
    await act(async () => r2.unmount());
    // the browser's Back: popstate marks the address, the page mounts
    P.markReturn("/feed");
    const r3 = root();
    const b3 = box();
    await show(r3, "feed:newest", "back", b3);
    check("(c) back: Back to the page → its place", b3.scrollTop, 3000);
    // a view inside the page: another key, then the first again
    await show(r3, "feed:original", "back");
    b3.scrollBy(120);
    check("(c) back: a new key keeps its own", P.placeOf("feed:original"), 120);
    await show(r3, "feed:newest", "back");
    check("(c) back: a key that comes again → its place", b3.scrollTop, 3000);
    await act(async () => r3.unmount());
    // the same key in a new box (a page's loading box, then its own): not "again" on a fresh visit
    href = { pathname: "/characters/x", search: "" };
    const r4 = root();
    const loading = box(0);
    await show(r4, "character:x", "back", loading);
    loading.scrollBy(0);
    const full = box();
    await show(r4, "character:x", "back", full);
    full.scrollBy(2500);
    const full2 = box();
    await show(r4, "character:x", "back", full2);
    check("(c) back: the same key in a new box on a fresh visit → the top", full2.scrollTop, 0);
    await act(async () => r4.unmount());
    // …and on a Back, both the loading box and its own box are put back
    P.markReturn("/characters/x");
    const r5 = root();
    const l2 = box(50);
    await show(r5, "character:x", "back", l2);
    const f2 = box();
    await show(r5, "character:x", "back", f2);
    check("(c) back: on a Back the page's own box gets the place", f2.scrollTop, 2500);
    await act(async () => r5.unmount());
    // a hidden box (display: none reads 0) keeps nothing
    const r6 = root();
    const hid = box(10_000, 0);
    await show(r6, "hidden", "back", hid);
    hid.scrollBy(800);
    check("(c) a hidden box keeps nothing", P.placeOf("hidden"), null);
    await act(async () => r6.unmount());
  }
  await flush();
  check("(c) the tab's storage holds the places a moment after the last scroll", typeof JSON.parse(tab.m.get("rs.scrollPlace:v1") ?? "{}")["feed:newest"], "object");
}

// ── (d) the wiring ──
{
  const shell = src("src/components/shell/AppShell.tsx");
  check("(d) the shell notes Back / Forward once", /useEffect\(\(\) => noteReturns\(\), \[\]\)/.test(shell), true);
  const play = src("src/components/studio/play/StudioPlay.tsx");
  check("(d) Studio: the session in full keeps its place per session, always (desktop only)", /useScrollPlace\(sessFull && !phone && sessOpenId \? `studio-sess:\$\{engineKind\}:\$\{sessOpenId\}:\$\{tplOn \?\? ""\}` : null, "always"\)/.test(play), true);
  check("(d) Studio: on the strip's box", /ref=\{sessPlace\}\s+className=\{`bp-strip/.test(play), true);
  const pages: [string, RegExp][] = [
    ["src/components/feed/FeedNext.tsx", /useScrollPlace\(`feed:\$\{order\}\$\{url\.original \? `:\$\{url\.original\}` : ""\}`\)[\s\S]*className="fd-scroll" data-flush="1" ref=\{placeRef\}/],
    ["src/components/saved/SavedPage.tsx", /useScrollPlace\(embedded \? null : `saved:/],
    ["src/components/trending/TrendingPage.tsx", /useScrollPlace\(embed \? null : `trending:\$\{qs\}`\)/],
    ["src/components/history/HistoryPage.tsx", /useScrollPlace\(`history:/],
    ["src/components/characters/Characters.tsx", /useScrollPlace\("characters"\)/],
    ["src/components/characters/CharacterPage.tsx", /useScrollPlace\(`character:\$\{id\}`\)/],
    ["src/components/library/LibraryPage.tsx", /useScrollPlace\(`library:/],
  ];
  for (const [f, re] of pages) check(`(d) ${f.split("/").pop()} keeps its place`, re.test(src(f)), true);
  check("(d) Trending's own All content scroll is gone (one way)", /contentScroll/.test(src("src/components/trending/TrendingPage.tsx")), false);
  // BK1 REPIN (2026-12-31): the list as it was left (its filters: listLeftAt), one handler for the arrow and the crumb
  check("(d) History's run page Back marks the return", [/listLeftAt\("\/history"\)[\s\S]{0,120}markReturn\(to\);/.test(src("src/components/history/run/RunView.tsx")), (src("src/components/history/run/RunView.tsx").match(/onClick=\{backToList\}/g) ?? []).length], [true, 2]);
}

console.log(`scroll-place golden: ${pass}/${pass + fail}${fail ? " — FAILED" : " passed"}`);
process.exit(fail ? 1 : 0);
