// FL2 (2026-12-14) — the Library page's Filters button in a real browser, on fake data: scripts/saved-filters-walk.mts' way (the
// app's own /library page bundled by esbuild; every request answered here, anything else refused — no database, no network),
// as a team account.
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
const PEOPLE = [{ id: ADAM, name: "Adam" }, { id: DAN, name: "Daniel" }, { id: JOR, name: "Joris" }];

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
const seed = solo ? soloSeed(people[0].id, "Adam") : { ...soloSeed(people[0].id, "Adam"), mode: true, people };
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
let many = false;
let calls: string[] = [];
const CHARS = () => [{ id: A, name: "Anna" }, { id: E, name: "Elena" }, ...(many ? ["Amandine", "Harley", "Isa", "Jade", "Julia", "Katzu", "Lena", "Lola", "Maya", "Mia", "Sofia", "Valentine"].map((name, i) => ({ id: uid(8100 + i), name })) : [])];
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
const pop = page.locator(".flt-pop");
const btn = page.locator('[data-control="filters"]');
const sections = (root = ".flt-pop", p = page) => p.locator(`${root} [data-filter]`).evaluateAll((e: HTMLElement[]) => e.map((x) => x.dataset.filter));
const key = (group: string, k: string) => page.locator(`.flt-pop [data-filter="${group}"] [data-key="${k}"]`);
const count = () => page.locator('[data-control="filters"] .n').allTextContents();
const head = () => page.locator(".libp-h2 .c").first().innerText();
const search = (p = page) => decodeURIComponent(new URL(p.url()).search).replace(/[?&]?(theme=\w+|solo=1)/g, "").replace(/^[?&]/, "");
const treeRow = (path: string) => page.locator(`.lib-frow[data-folder="${path}"]`);
const treeCounts = () => page.locator(".lib-tree .lib-frow").allInnerTexts();
const none = page.locator("[data-filters-none]");
const shot = async (n: string, p = page) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });

await open();
const tree = await treeCounts();
check("0 no filter: everything, no number on the button", [await shown(), await count()], ["1 2 3 4 5 6 7 8", []]);
await btn.click();
await wait(250);
check("1 Pictures: the three sections", await sections(), ["Added by", "Model", "Added"]);
check("1 the models with their photos, the no-folder row last", await page.locator('.flt-pop [data-filter="Model"] .row').evaluateAll((r: HTMLElement[]) => r.map((x) => [x.innerText.trim(), !!x.querySelector("img")])), [["Anna", true], ["Elena", true], ["In no model’s folder", false]]);
await key("Added by", DAN).click();
check("2 added by Daniel; the heading's count, the number, the URL", [await shown(), await head(), await count(), search()], ["2 5 8", "3 pictures", ["1"], `who=${DAN}`]);
await key("Added by", "unknown").click();
check("2 … or Unknown: nobody recorded, and a person no longer in the team", await shown(), "2 4 5 6 8");
await key("Model", A).click();
check("3 AND in Anna's folders, at any path", [await shown(), await count()], ["2 8", ["2"]]);
await key("Model", "none").click();
check("3 … or in no model's folder", [await shown(), search()], ["2 4 5 8", `who=${DAN},unknown&model=${A},none`]);
await key("Added", "7d").click();
check("4 AND the last 7 days", [await shown(), await count(), await head()], ["2 5", ["3"], "2 pictures"]);
check("4 the tree's counts have not moved", await treeCounts(), tree);
await shot("popover-dark-1456");
await page.locator('.lib-chip[data-kind="background"]').click();
check("5 the kind chip combines too", [await shown(), search()], ["5", `kind=background&who=${DAN},unknown&model=${A},none&when=7d`]);
await page.locator(".lib-search input").fill("look 2");
check("5 … and the search: nothing matches, not « nothing here yet »", [await shown(), await none.innerText(), await page.locator(".lib-empty").count()], ["", "Nothing matches\nClear filters", 0]);
await shot("nothing-dark");
await none.locator("button").click();
check("5 Clear filters: everything back", [await shown(), search(), await count()], ["1 2 3 4 5 6 7 8", "", []]);

// the folders: who and when follow, the models don't
await open(`who=${DAN}&model=${A}&when=30d`);
check("6 a link opens filtered", [await shown(), await count()], ["2 8", ["3"]]);
await treeRow(`character:${E}`).click();
check("6 in Elena's folder: the person and the date stay, the model is gone from the count and the URL", [await shown(), await count(), search()], ["2", ["2"], `folder=character:${E}&who=${DAN}&when=30d`]);
await btn.click();
await wait(200);
check("6 no Model section there", await sections(), ["Added by", "Added"]);
await page.keyboard.press("Escape");
await wait(150);
check("6 Esc closes the popover, the button has the keyboard", [await pop.count(), await page.evaluate(() => (document.activeElement as HTMLElement)?.dataset.control ?? null), await count()], [0, "filters", ["2"]]);
await treeRow("").or(page.locator(".lib-tree .lib-frow").last()).last().click();
check("6 back to Pictures: still those two, no model back by itself", [await shown(), await count(), search()], ["2 5 8", ["2"], `who=${DAN}&when=30d`]);
await page.goBack();
check("6 the browser's Back: Elena's folder, the same filters", [await shown(), await count()], ["2", ["2"]]);
await open(`folder=${encodeURIComponent(`character:${A}`)}&model=${E}&when=soon&who=${uid(1234)}`);
check("7 a link with a model in a folder, a date and a person nobody knows: nothing filters, nothing is counted", [await shown(), await count()], ["1 2", []]);
await open(`who=${DAN}&solo=1`);
await btn.click();
await wait(200);
check("7 alone: no Added by section, a link's person does nothing", [await sections(), await count(), await shown()], [["Model", "Added"], [], "1 2 3 4 5 6 7 8"]);
await page.keyboard.press("Escape");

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
await btn.click();
await key("Added", "today").click();
await page.keyboard.press("Escape");
await wait(200);
check("8 a filter that hides two of them: still selected, and said (the search's rule); Esc took the popover only", [await page.locator("[data-sel-line]").innerText(), await shown()], ["3 selected · 2 hidden", "5"]);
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
await open(`who=${DAN}&model=${A}&when=30d&q=look`);
await page.locator('input[type="file"]').first().setInputFiles({ name: "new.png", mimeType: "image/png", buffer: Buffer.from(svg(9)) });
await wait(900);
check("9 an upload clears the search and the filters: the new picture is on screen", [await shown(), await count(), search()], ["1 2 3 4 5 6 7 8 9", [], ""]);

// All outfits: its own models, the button's two others
await open(`folder=all-outfits&model=${E}`);
const aoFolder = search();
check("10 All outfits opens (a link's model does nothing there)", [aoFolder.startsWith("folder="), await count(), await shown()], [true, [], "1 2"]);
await btn.click();
await wait(200);
check("10 no second model filter", await sections(), ["Added by", "Added"]);
await key("Added by", DAN).click();
check("10 Daniel's; the tabs' counts follow", [await shown(), await page.locator("[data-outfit-tab]").allInnerTexts(), await head()], ["2", ["Clean1", "Raw1", "Done0"].map((s) => s.replace(/(\d)/, "\n$1")), "1 picture"]);
await shot("all-outfits-dark-1456");
await page.keyboard.press("Escape");
await page.locator(`.libp-aochips [data-outfit-filter="${E}"]`).click();
await page.locator('[data-outfit-tab="done"]').click();
check("10 nothing there", await none.innerText(), "Nothing matches\nClear filters");
await none.locator("button").click();
check("10 Clear filters takes the model chips off too", [await shown(), await count(), await page.locator('[data-outfit-filter=""]').getAttribute("aria-pressed")], ["6", [], "true"]);

// the header's row on one line, the set bar there or not
many = true;
for (const w of [1280, 1366, 1456]) {
  await page.setViewportSize({ width: w, height: 900 });
  for (const [what, q] of [["Pictures", ""], ["a raw folder", `folder=${encodeURIComponent(`character:${A}/raw`)}&`]] as const) {
    await open(`${q}who=${DAN},${JOR}&when=30d`);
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
await page.setViewportSize({ width: 1280, height: 900 });
await open(`who=${DAN}&model=${E}`);
await btn.click();
await wait(300);
check("12 past 8 models: Search models, the ticked one first", [await page.locator(".flt-pop [data-model-search]").count(), await page.locator('.flt-pop [data-filter="Model"] .row .nm').first().innerText()], [1, "Elena"]);
await shot("popover-many-models-dark-1280");
await page.locator(".flt-pop [data-model-search]").fill("val");
check("12 … it narrows the rows, the no-folder one stays", await page.locator('.flt-pop [data-filter="Model"] .row .nm').allInnerTexts(), ["Valentine", "In no model’s folder"]);
await page.keyboard.press("Escape");
await wait(150);
check("12 Esc clears the field first", [await pop.count(), await page.locator(".flt-pop [data-model-search]").inputValue()], [1, ""]);
many = false;
await page.setViewportSize({ width: 1456, height: 1000 });
await open(`who=${DAN}&model=${A},none&when=30d`, "light");
await btn.click();
await wait(300);
await shot("popover-light-1456");

// the phone: beside the search, the same sections in a sheet
const ph = await pageAt(390, 844, true);
await open(`who=${DAN}`, "dark", ph);
await shot("phone-dark", ph);
await ph.locator('[data-control="filters"]').click();
await ph.waitForTimeout(400);
check("13 the phone's sheet holds the same sections", await sections(".flt.ph", ph), ["Added by", "Model", "Added"]);
await ph.locator(`.flt.ph [data-filter="Model"] [data-key="${A}"]`).click();
await ph.waitForTimeout(200);
await shot("phone-sheet-dark", ph);
check("13 … and they filter", [await shown(ph), search(ph)], ["2 8", `who=${DAN}&model=${A}`]);
await ph.locator(".flt.ph [data-filters-clear]").click();
await ph.locator(".hl-sheet .done").click();
check("13 Clear all, Done", [await shown(ph), search(ph), await ph.locator(".hl-sheet").count()], ["1 2 3 4 5 6 7 8", "", 0]);
await open(`folder=${encodeURIComponent(`character:${A}/raw`)}&who=${DAN}`, "light", ph);
check("13 her Raw, filtered: the count is there", await ph.locator(".libp-psubl .c").allInnerTexts(), ["1 picture"]);
await shot("phone-folder-light", ph);
await open("folder=all-outfits", "dark", ph);
await shot("phone-all-outfits-dark", ph);
check("no error in the page", errors, []);
await browser.close();
console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
