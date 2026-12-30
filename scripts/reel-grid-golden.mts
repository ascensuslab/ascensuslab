// RG1 (2026-12-30) — the Reel grids stay whole in Safari and their pictures come before they are seen (npm run reel-grid:golden).
// 1. content-visibility only behind the Chrome-only guard, in every stylesheet (Safari leaves such a tile half painted).
// 2. src/lib/ui/loadAhead.ts with a small fake of the page: what is near turns eager (what is on screen first), what is far
//    rests where the browser does not do it by itself, and a tile that goes away is let go of.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadAhead } from "../src/lib/ui/loadAhead";

let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};

// ── 1 · the stylesheets ──
const GUARD = "@supports (not (font:-apple-system-body)) and (not (-moz-appearance:none)){";
const sheets = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".css")).map((f) => join("src", f));
const bare: string[] = [];
let guarded = 0;
for (const f of sheets) {
  const css = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const line of css.split("\n")) {
    if (!/content-visibility\s*:/.test(line)) continue;
    if (line.startsWith(GUARD)) guarded++;
    else bare.push(`${f}: ${line.slice(0, 80)}`);
  }
}
check("content-visibility is never written outside the Chrome-only guard", bare, []);
check("the three tiles keep it in Chrome", guarded, 3);
const trending = readFileSync("src/components/trending/trending.css", "utf8");
check("a tile at rest draws nothing inside its box", trending.includes(".tr-tile[data-far]>*{display:none}"), true);
for (const [f, n] of [["src/components/ui/VideoStill.tsx", 1], ["src/components/trending/TrendingReels.tsx", 2], ["src/components/feed/FeedGrid.tsx", 1]] as const)
  check(`${f}: its grid pictures load ahead`, readFileSync(f, "utf8").split("ref={loadAhead}").length - 1, n);

// ── 2 · loadAhead ──
type El = { cls: string; parent: El | null; attrs: Set<string>; loading?: string; fetchPriority?: string; scrolls?: boolean };
type Entry = { target: El; isIntersecting: boolean; rootBounds: { top: number; bottom: number; height: number } | null; boundingClientRect: { top: number; bottom: number } };
const el = (cls: string, parent: El | null, more: Partial<El> = {}): El => {
  const e: El = { cls, parent, attrs: new Set(), ...more };
  return Object.assign(e, {
    get parentElement() { return e.parent; },
    closest: (sel: string) => { for (let k: El | null = e; k; k = k.parent) if (sel.split(",").includes(`.${k.cls}`)) return k; return null; },
    toggleAttribute: (a: string, on: boolean) => void (on ? e.attrs.add(a) : e.attrs.delete(a)),
    removeAttribute: (a: string) => void e.attrs.delete(a),
  });
};
class FakeIO {
  static made: FakeIO[] = [];
  watched = new Set<El>();
  constructor(public cb: (e: Entry[]) => void, public opts: { root: El | null; rootMargin: string }) { FakeIO.made.push(this); }
  observe(t: El) { this.watched.add(t); }
  unobserve(t: El) { this.watched.delete(t); }
  /** a tile at `top`…`bottom` of a scroller 0…800 high (the zone carries the margin: 2 000 px above and below) */
  say(target: El, top: number, bottom: number) {
    const zone = { top: -2000, bottom: 2800, height: 4800 };
    this.cb([{ target, isIntersecting: bottom > zone.top && top < zone.bottom, rootBounds: zone, boundingClientRect: { top, bottom } }]);
  }
}
let engine: "chrome" | "safari" = "chrome";
Object.assign(globalThis, {
  IntersectionObserver: FakeIO,
  document: { body: null },
  getComputedStyle: (e: El) => ({ overflowY: e.scrolls ? "auto" : "visible" }),
  CSS: { supports: (p: string) => (engine === "safari" ? p !== "-moz-appearance" : p === "content-visibility") },
});
const attach = loadAhead as unknown as (img: El | null) => (() => void) | undefined;
const grid = () => {
  const pane = el("pane", null, { scrolls: true });
  const scroller = el("tr-scroll", pane, { scrolls: true });
  const tile = (n = 0) => { const t = el("tr-tile", scroller); return { t, img: el(`img${n}`, t, { loading: "lazy" }) }; };
  return { pane, scroller, tile };
};

for (const which of ["chrome", "safari"] as const) {
  engine = which;
  FakeIO.made = [];
  const g = grid();
  const a = g.tile(1), b = g.tile(2), c = g.tile(3);
  const off = [a, b, c].map((x) => attach(x.img));
  const io = FakeIO.made[0];
  check(`${which}: one observer for the whole grid, on its scroller`, [FakeIO.made.length, io.opts.root === g.scroller, io.opts.rootMargin], [1, true, "250% 0px"]);
  check(`${which}: it watches the tiles`, [a.t, b.t, c.t].every((t) => io.watched.has(t)), true);
  io.say(a.t, 100, 500);
  io.say(b.t, 1500, 1900);
  io.say(c.t, 9000, 9400);
  check(`${which}: on screen → asked for first`, [a.img.loading, a.img.fetchPriority ?? "auto"], ["eager", "auto"]);
  check(`${which}: two screens below → asked for, after`, [b.img.loading, b.img.fetchPriority], ["eager", "low"]);
  check(`${which}: far below → still lazy`, c.img.loading, "lazy");
  check(`${which}: far tiles rest only where the browser does not do it`, [a, b, c].map((x) => x.t.attrs.has("data-far")), which === "safari" ? [false, false, true] : [false, false, false]);
  check(`${which}: a tile already loaded is let go of in Chrome, kept where it must rest again`, io.watched.has(a.t), which === "safari");
  if (which === "safari") {
    io.say(c.t, 2000, 2400);
    io.say(a.t, -5000, -4600);
    check("safari: it wakes before it is seen, and the one left behind rests", [c.t.attrs.has("data-far"), c.img.loading, a.t.attrs.has("data-far")], [false, "eager", true]);
  }
  off.forEach((f) => f?.());
  check(`${which}: gone tiles are let go of, unmarked`, [io.watched.size, a.t.attrs.size], [0, 0]);
}

// the Hub inside the Studio: its own scroller does not scroll, the pane around it does
{
  FakeIO.made = [];
  const g = grid();
  g.scroller.scrolls = false;
  attach(g.tile().img);
  check("a grid that does not scroll itself follows the pane that does", FakeIO.made[0].opts.root === g.pane, true);
}
// a tile whose picture changes (a new video): the old one's clean-up leaves the new one watched
{
  FakeIO.made = [];
  const g = grid();
  const x = g.tile(1);
  const next = el("img2", x.t, { loading: "lazy" });
  const offOld = attach(x.img);
  attach(next);
  offOld?.();
  FakeIO.made[0].say(x.t, 100, 500);
  check("a tile's next picture is the one that loads", [x.img.loading, next.loading], ["lazy", "eager"]);
}
check("outside the grids nothing is touched", attach(el("img", el("box", null), { loading: "lazy" })), undefined);
check("no element, nothing", attach(null), undefined);

console.log(`\n${pass}/${pass + fail} ${fail ? "FAILED" : "passed"}`);
process.exit(fail ? 1 : 0);
