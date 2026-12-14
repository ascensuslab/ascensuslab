// FL3 (2026-12-14) — the Library page's Added by dropdown in a real browser, on fake data: scripts/saved-filters-walk.mts' way (the
// app's own /library page bundled by esbuild; every request answered here, anything else refused — no database, no network),
// as a team account whose own row is the shared login « admin ».
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/library-filters-walk.mts [a folder for the screenshots]

import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, type Plugin } from "esbuild";

const at = process.env.PLAYWRIGHT_CORE;
if (!at) {
  console.log("skipped: set PLAYWRIGHT_CORE to an installed playwright-core");
  process.exit(0);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- not a package of the repo: no types here
const { chromium } = createRequire(import.meta.url)(resolve(at)) as any;
const SHOTS = process.argv[2] ?? null;

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const A = uid(8001), E = uid(8002);
const ADAM = uid(7001), DAN = uid(7002), JOR = uid(7003), GONE = uid(7009);
const ADMIN = uid(7000);
const PEOPLE = [{ id: ADMIN, name: "admin" }, { id: ADAM, name: "Adam" }, { id: DAN, name: "Daniel" }, { id: JOR, name: "Joris" }];

// ── the page ──
const NAV = `
import { useMemo, useSyncExternalStore } from "react";
const subs = new Set();
for (const k of ["pushState", "replaceState"]) { const f = history[k].bind(history); history[k] = (...a) => { f(...a); subs.forEach((s) => s()); }; }
addEventListener("popstate", () => subs.forEach((s) => s()));
const useUrl = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => location.href);
export const usePathname = () => (useUrl(), location.pathname);
export const useSearchParams = () => { const u = useUrl(); return useMemo(() => new URL(u).searchParams, [u]); };
const go = (u) => history.pushState(null, "", u);
export const useRouter = () => ROUTER; const ROUTER = { push: go, replace: (u) => history.replaceState(null, "", u), prefetch() {}, back() {}, refresh() {} };
export const useParams = () => ({}); export const redirect = go; export const notFound = () => {};
`;
const ENTRY = `
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css";
import Library from "@/app/(app)/library/page";
import { ToastHost } from "@/components/ui/feedback";
import { TeamProvider } from "@/lib/useTeam";
import { soloSeed } from "@/lib/team";
const people = ${JSON.stringify(PEOPLE)};
const solo = new URL(location.href).searchParams.get("solo");
const seed = solo ? soloSeed(people[1].id, "Adam") : { ...soloSeed(people[0].id, "admin"), actor: people[1], mode: true, people };
createRoot(document.getElementById("root")).render(<TeamProvider team={seed}><Library /><ToastHost /></TeamProvider>);
`;
const stubs: Plugin = {
  name: "stubs",
  setup(b) {
    b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "nav", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: NAV, loader: "js", resolveDir: process.cwd() }));
    b.onResolve({ filter: /^(https?:|data:|\/)/ }, (a) => (a.kind === "url-token" ? { external: true } : undefined));
  },
};
const env = { NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "https://lab.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test" };
const out = await build({
  stdin: { contents: ENTRY, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, write: false, outdir: join(tmpdir(), "library-filters-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/a.css"><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column;background:var(--bg)}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data: eight pictures, by whom, when, and in whose folders ──
const day = (n: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, d.getHours(), Math.min(d.getMinutes(), 1)).toISOString();
};
type Pic = { n: number; by: string | null; days: number; at: Record<string, string>; kind?: string };
const FIRST: Pic[] = [
  { n: 1, by: ADAM, days: 0, at: { [A]: "clean" } },
  { n: 2, by: DAN, days: 3, at: { [A]: "clean", [E]: "clean/gym" } },
  { n: 3, by: JOR, days: 10, at: { [E]: "raw" } },
  { n: 4, by: null, days: 40, at: {} },
  { n: 5, by: DAN, days: 0, at: {}, kind: "background" },
  { n: 6, by: GONE, days: 6, at: { [E]: "raw/done" } },
  { n: 7, by: ADAM, days: 7, at: {} },
  { n: 8, by: DAN, days: 29, at: { [A]: "raw" } },
];
let pics: Pic[] = [];
let calls: string[] = [];
const CHARS = () => [{ id: A, name: "Anna" }, { id: E, name: "Elena" }];
const itemOf = (p: Pic) => ({
  id: uid(p.n), user_id: "u", kind: p.kind ?? "outfit", folder: p.kind === "background" ? "backgrounds" : "outfits", url: `https://lab.test/o/${p.n}.png`, name: `look ${p.n}.png`, width: 90, height: 160, sort: p.n,
  created_at: day(p.days), tags: [], labels: {}, uploaded_by: p.by, characters: Object.keys(p.at), paths: p.at,
});
const svg = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="hsl(${(n * 47) % 360} 45% 50%)"/><text x="45" y="90" font-size="34" text-anchor="middle" fill="#fff">${n < 90 ? n : ""}</text></svg>`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
  if (u.host !== "lab.test") return route.abort();
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  const pic = decodeURIComponent(u.pathname + u.search).match(/\/o\/(\d+)\.png/);
  if (pic && req.method() === "GET") return route.fulfill({ contentType: "image/svg+xml", body: svg(Number(pic[1])) });
  if (u.pathname === "/library") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  if (u.pathname === "/api/characters") return json({ characters: CHARS().map((c, i) => ({ ...c, assets: [], avatar_url: i === 3 ? null : `https://lab.test/o/${90 + i}.png`, created_at: day(60) })) });
  if (u.pathname === "/api/wardrobe/extracted-from") return json({ pairs: [], unlinked: [] });
  if (u.pathname === "/api/wardrobe" && req.method() === "GET") return json({ items: pics.map(itemOf), folders: [] });
  // an upload: presigned here, put here
  if (u.pathname === "/put") return route.fulfill({ status: 200, body: "" });
  if (req.method() !== "POST") return json({}, 404);
  if (u.pathname === "/api/upload/presign") return json({ uploadUrl: "https://lab.test/put", publicUrl: "https://lab.test/o/9.png" });
  if (u.pathname === "/api/wardrobe") {
    pics = [...pics, { n: 9, by: ADAM, days: 0, at: {} }];
    return json({ item: itemOf(pics[pics.length - 1]) });
  }
  if (u.pathname !== "/api/wardrobe/links") return json({}, 404);
  const b = req.postDataJSON();
  calls.push(`${b.on ? "link" : "unlink"} ${b.item_ids.length} ${CHARS().find((c) => c.id === b.character_id)?.name}`);
  pics = pics.map((p) => {
    if (!b.item_ids.includes(uid(p.n))) return p;
    const at = { ...p.at };
    if (b.on) at[b.character_id] = b.path;
    else delete at[b.character_id];
    return { ...p, at };
  });
  return json({ items: pics.filter((p) => b.item_ids.includes(uid(p.n))).map((p) => ({ id: uid(p.n), characters: Object.keys(p.at), paths: p.at })) });
}

// ── the walk ──
let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};
const browser = await chromium.launch({ headless: true });
const errors: string[] = [];
const pageAt = async (width: number, height: number, phone = false) => {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
  await ctx.route("**/*", answer);
  const p = await ctx.newPage();
  p.on("pageerror", (e: Error) => errors.push(e.message));
  return p;
};
const page = await pageAt(1456, 1000);
const wait = (ms: number) => page.waitForTimeout(ms);
const open = async (q = "", theme = "dark", p = page) => {
  pics = FIRST;
  calls = [];
  await p.goto(`https://lab.test/library?${q}${q && "&"}theme=${theme}`);
  await p.waitForSelector(".lib-tile[data-id], [data-filters-none]");
  await p.waitForSelector('[data-folder], .lib-fbtn');
  await p.waitForTimeout(400);
};
/** the pictures on screen */
const shown = async (p = page) => {
  await p.waitForTimeout(250);
  return ((await p.locator(".lib-tile[data-id]").evaluateAll((ts: HTMLElement[]) => ts.map((t) => Number(t.dataset.id!.slice(-4))))) as number[]).sort((a, b) => a - b).join(" ");
};
const menu = page.locator(".tr-menu");
const btn = page.locator('[data-control="added-by"]');
const row = (k: string, p = page) => p.locator(`.tr-menu [data-row="${k}"]`);
const pick = async (k: string, p = page) => {
  await p.locator('[data-control="added-by"]').click();
  await row(k, p).click();
};
/** the closed button's words, and lit or not */
const closed = async (p = page) => [(await p.locator('[data-control="added-by"] .l').innerText()).trim(), await p.locator('[data-control="added-by"]').evaluate((b: HTMLElement) => b.classList.contains("on"))];
const focused = () => page.evaluate(() => { const a = document.activeElement as HTMLElement; return a?.dataset.row ?? a?.dataset.control ?? a?.tagName ?? null; });
const head = () => page.locator(".libp-h2 .c").first().innerText();
const search = (p = page) => decodeURIComponent(new URL(p.url()).search).replace(/[?&]?(theme=\w+|solo=1)/g, "").replace(/^[?&]/, "");
const treeRow = (path: string) => page.locator(`.lib-frow[data-folder="${path}"]`);
const treeCounts = () => page.locator(".lib-tree .lib-frow").allInnerTexts();
const none = page.locator("[data-filters-none]");
const shot = async (n: string, p = page) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });

await open();
const tree = await treeCounts();
const ALL = ["Added by", false];
check("0 no filter: everything; one dropdown, no Filters button", [await shown(), await closed(), await page.locator('[data-control="filters"]').count()], ["1 2 3 4 5 6 7 8", ALL, 0]);
check("0 as tall as Upload, on its line", await btn.evaluate((b: HTMLElement) => {
  const [x, y] = [b, b.nextElementSibling!].map((e) => e.getBoundingClientRect());
  return Math.round(x.top) === Math.round(y.top) && Math.round(x.height) === Math.round(y.height);
}), true);
await btn.click();
await wait(250);
check("1 the list: Everyone, then the people; no admin, no Unknown", await page.locator(".tr-menu [data-row] .l").allInnerTexts(), ["Everyone", "Adam", "Daniel", "Joris"]);
check("1 one is ticked: Everyone", await page.locator('.tr-menu [aria-checked="true"] .l').allInnerTexts(), ["Everyone"]);
await shot("menu-dark-1456");
await row(DAN).click();
check("2 Daniel: the list closes, the button says him; the heading's count, the URL", [await menu.count(), await closed(), await shown(), await head(), search()], [0, ["Daniel", true], "2 5 8", "3 pictures", `who=${DAN}`]);
await shot("picked-dark-1456");
await pick(JOR);
check("2 Joris takes his place: one person at a time", [await closed(), await shown(), search()], [["Joris", true], "3", `who=${JOR}`]);
await pick("all");
check("2 Everyone: back, the URL bare", [await closed(), await shown(), search()], [ALL, "1 2 3 4 5 6 7 8", ""]);

// the keyboard
await btn.focus();
await page.keyboard.press("ArrowDown");
await wait(150);
check("3 ↓ opens it on the ticked row", [await menu.count(), await focused()], [1, "all"]);
await page.keyboard.press("ArrowDown");
await page.keyboard.press("ArrowDown");
check("3 ↓ ↓ steps", await focused(), DAN);
await page.keyboard.press("End");
const last = await focused();
await page.keyboard.press("ArrowUp");
check("3 End, ↑", [last, await focused()], [JOR, DAN]);
await page.keyboard.press("Enter");
await wait(150);
check("3 Enter picks, the button has the keyboard", [await menu.count(), await closed(), await focused()], [0, ["Daniel", true], "added-by"]);
await page.keyboard.press("Enter");
await wait(150);
const on = await focused();
await page.keyboard.press("Escape");
await wait(150);
check("3 Enter opens it on Daniel, Esc closes it, nothing changed", [on, await menu.count(), await focused(), await closed()], [DAN, 0, "added-by", ["Daniel", true]]);
await btn.click();
await page.mouse.click(1200, 900);
await wait(200);
check("3 a click outside closes it", await menu.count(), 0);

check("4 the tree's counts have not moved", await treeCounts(), tree);
await page.locator('.lib-chip[data-kind="background"]').click();
check("5 the kind chip combines", [await shown(), search()], ["5", `kind=background&who=${DAN}`]);
await page.locator(".lib-search input").fill("look 2");
check("5 … and the search: nothing matches, not « nothing here yet »", [await shown(), await none.innerText(), await page.locator(".lib-empty").count()], ["", "Nothing matches\nClear filters", 0]);
await shot("nothing-dark");
await none.locator("button").click();
check("5 Clear filters: everything back", [await shown(), search(), await closed()], ["1 2 3 4 5 6 7 8", "", ALL]);

// the folders: the person follows
await open(`who=${DAN}`);
check("6 a link opens filtered", [await shown(), await closed()], ["2 5 8", ["Daniel", true]]);
await treeRow(`character:${E}`).click();
check("6 in Elena's folder the person stays", [await shown(), await closed(), search()], ["2", ["Daniel", true], `folder=character:${E}&who=${DAN}`]);
await treeRow("").or(page.locator(".lib-tree .lib-frow").last()).last().click();
check("6 back to Pictures: still Daniel", [await shown(), search()], ["2 5 8", `who=${DAN}`]);
await page.goBack();
check("6 the browser's Back: Elena's folder, still Daniel", [await shown(), await closed()], ["2", ["Daniel", true]]);

// addresses of before
for (const [what, q] of [["Unknown", "who=unknown"], ["admin", `who=${ADMIN}`], ["someone gone", `who=${GONE}`], ["a model and a date", `model=${A}&when=today`]]) {
  await open(q);
  check(`7 an old address, ${what}: everyone`, [await shown(), await closed()], ["1 2 3 4 5 6 7 8", ALL]);
}
await open(`who=unknown,${ADMIN},${DAN},${JOR}&model=${A}&when=7d`);
check("7 … several people: the first one in the list", [await shown(), await closed()], ["2 5 8", ["Daniel", true]]);
await page.locator(".lib-search input").fill("look");
check("7 … and the address keeps only what filters", [await shown(), search()], ["2 5 8", `q=look&who=${DAN}`]);
await open(`who=${DAN}&solo=1`);
check("7 alone: no dropdown, a link's person does nothing", [await btn.count(), await shown()], [0, "1 2 3 4 5 6 7 8"]);

// Select all and the drag, on what is shown; a selected picture a filter hides
await open(`who=${DAN}`);
const boxOf = async (n: number) => {
  const b = await page.locator(`.lib-tile[data-id="${uid(n)}"]`).boundingBox();
  return { x: b.x + 17, y: b.y + 17 };
};
const p2 = await boxOf(2);
await page.mouse.move(p2.x, p2.y);
await wait(200);
await page.mouse.click(p2.x, p2.y);
await page.locator("[data-select-all]").click();
check("8 Select all = what the filter shows", await page.locator("[data-sel-line]").innerText(), "3 selected");
await page.locator(".lib-search input").fill("look 5");
check("8 a search that hides two of them: still selected, and said", [await page.locator("[data-sel-line]").innerText(), await shown()], ["3 selected · 2 hidden", "5"]);
await pick(JOR);
check("8 … another person hides the three, said too", [await page.locator("[data-sel-line]").innerText(), await shown()], ["3 selected · 3 hidden", ""]);
await pick(DAN);
{
  const b = await page.locator(`.lib-tile[data-id="${uid(5)}"]`).boundingBox();
  const t = await treeRow(`character:${E}/raw`).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 12 });
  await page.mouse.move(t.x + t.width / 2 + 1, t.y + t.height / 2);
  await page.mouse.up();
  await wait(500);
}
check("8 the drag carries the whole selection, as with a search", calls, ["link 3 Elena"]);

// an upload while filters are on
await open(`who=${DAN}&q=look`);
await page.locator('input[type="file"]').first().setInputFiles({ name: "new.png", mimeType: "image/png", buffer: Buffer.from(svg(9)) });
await wait(900);
check("9 an upload clears the search and the person: the new picture is on screen", [await shown(), await closed(), search()], ["1 2 3 4 5 6 7 8 9", ALL, ""]);

// All outfits: its own model chips, the same dropdown
await open("folder=all-outfits");
check("10 All outfits", [await closed(), await shown()], [ALL, "1 2"]);
await page.mouse.move((await boxOf(1)).x, (await boxOf(1)).y);
await wait(200);
await page.mouse.click((await boxOf(1)).x, (await boxOf(1)).y);
await wait(200);
const selected = () => page.locator('.lib-tile[data-id][aria-pressed="true"]').count();
const before = await selected();
await pick(DAN);
check("10 Daniel's; the tabs' counts follow; the picture it hides leaves the selection", [await shown(), await page.locator("[data-outfit-tab]").allInnerTexts(), [before, await selected()]], ["2", ["Clean1", "Raw1", "Done0"].map((s) => s.replace(/(\d)/, "\n$1")), [1, 0]]);
await shot("all-outfits-dark-1456");
await page.locator(`.libp-aochips [data-outfit-filter="${E}"]`).click();
await page.locator('[data-outfit-tab="done"]').click();
check("10 nothing there", await none.innerText(), "Nothing matches\nClear filters");
await none.locator("button").click();
check("10 Clear filters takes the model chips off too", [await shown(), await closed(), await page.locator('[data-outfit-filter=""]').getAttribute("aria-pressed")], ["6", ALL, "true"]);

// the header's row on one line, the set bar there or not
for (const w of [1280, 1366, 1456]) {
  await page.setViewportSize({ width: w, height: 900 });
  for (const [what, q] of [["Pictures", ""], ["a raw folder", `folder=${encodeURIComponent(`character:${A}/raw`)}&`]] as const) {
    await open(`${q}who=${DAN}`);
    for (const sel of [false, true]) {
      if (sel) {
        const b = await page.locator(".lib-tile[data-id]").first().boundingBox();
        await page.mouse.move(b.x + 17, b.y + 17);
        await wait(200);
        await page.mouse.click(b.x + 17, b.y + 17);
        await wait(200);
      }
      const r = await page.evaluate(() => {
        const h = document.querySelector(".libp-heads .tr-h1") as HTMLElement;
        const kids = [...h.children].map((c) => c.getBoundingClientRect()).filter((k) => k.height > 0 && k.width > 0);
        return { lines: new Set(kids.map((k) => Math.round((k.top + k.bottom) / 8))).size, over: h.scrollWidth > h.clientWidth + 1 || kids.some((k) => k.right > innerWidth + 1), crumb: ([...h.querySelectorAll(".libp-crumb .h, .libp-crumb .p")] as HTMLElement[]).every((c) => {
            const t = document.createRange();
            t.selectNodeContents(c);
            return t.getBoundingClientRect().width <= c.getBoundingClientRect().width + 0.02;
          }), free: Math.round((h.querySelector(".sp") as HTMLElement).getBoundingClientRect().width) };
      });
      console.log(`     ${what} at ${w}${sel ? ", selecting" : ""}: ${r.free}px free`);
      check(`11 ${what} at ${w}${sel ? ", selecting" : ""}: one line, nothing cut, the crumb whole`, [r.lines, r.over, r.crumb], [1, false, true]);
      if (w !== 1366) await shot(`row-${w}-${what.replace(/ /g, "-")}${sel ? "-selecting" : ""}`);
    }
  }
}
await page.setViewportSize({ width: 1456, height: 1000 });
await open(`who=${DAN}`, "light");
await btn.click();
await wait(300);
await shot("menu-light-1456");

// the phone: beside the search, the same list
const ph = await pageAt(390, 844, true);
await open("", "dark", ph);
const phBox = (sel: string) => ph.locator(sel).evaluate((e: HTMLElement) => [Math.round(e.getBoundingClientRect().height), e.getBoundingClientRect().right <= innerWidth]);
check("13 the phone: as tall as the search, on screen", [await phBox('[data-control="added-by"]'), await phBox(".lib-searchrow .lib-search")], [[44, true], [44, true]]);
await ph.locator('[data-control="added-by"]').click();
await ph.waitForTimeout(300);
check("13 the same list, on screen, its rows a finger high", [await ph.locator(".tr-menu [data-row] .l").allInnerTexts(), await phBox(`.tr-menu [data-row="${DAN}"]`)], [["Everyone", "Adam", "Daniel", "Joris"], [44, true]]);
await shot("phone-menu-dark", ph);
await row(DAN, ph).click();
check("13 … and it filters", [await shown(ph), await closed(ph), search(ph), await ph.locator(".tr-menu").count()], ["2 5 8", ["Daniel", true], `who=${DAN}`, 0]);
await shot("phone-dark", ph);
await open(`folder=${encodeURIComponent(`character:${A}/raw`)}&who=${DAN}`, "light", ph);
check("13 her Raw, filtered: the count is there", await ph.locator(".libp-psubl .c").allInnerTexts(), ["1 picture"]);
await shot("phone-folder-light", ph);
await open(`folder=all-outfits&who=${DAN}`, "dark", ph);
check("13 All outfits: at the end of the tabs' line, on screen", await phBox('[data-control="added-by"]'), [34, true]);
await shot("phone-all-outfits-dark", ph);
check("no error in the page", errors, []);
await browser.close();
console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
