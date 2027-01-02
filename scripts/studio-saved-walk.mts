// SL2 (2026-12-16) — the Studio's Saved is the Saved page itself, in a real browser on fake data (saved-cards-walk's way:
// the app's own SavedSource + SavedView + the bar's BarProvider bundled by esbuild; every request answered here,
// anything else refused — no database, no network). A Studio-shaped page: the bar on the left (a fake place that takes
// everything), the source pane on the right. Checked: it opens on the kept folder, its cards (by name — SL7: no Generations folder),
// the folder pane sticky beside the grid while the pane scrolls, Kind narrowing, the query kept and never in the URL,
// paging by the pane's scroll (no runaway), a picture and a reel dragged into the bar, Select mode's "Put N in the bar",
// the lightbox's "Put in the bar", the phone's + — light, dark, 390, no error.
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/studio-saved-walk.mts [a folder for the screenshots]

import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, type Plugin } from "esbuild";
import { buildTree } from "../src/lib/saved/model";

const at = process.env.PLAYWRIGHT_CORE;
if (!at) {
  console.log("skipped: set PLAYWRIGHT_CORE to an installed playwright-core");
  process.exit(0);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- not a package of the repo: no types here
const { chromium } = createRequire(import.meta.url)(resolve(at)) as any;
const SHOTS = process.argv[2] ?? null;

// ── the page ──
const NAV = `
import { useMemo, useSyncExternalStore } from "react";
const subs = new Set();
for (const k of ["pushState", "replaceState"]) { const f = history[k].bind(history); history[k] = (...a) => { f(...a); subs.forEach((s) => s()); }; }
const useUrl = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => location.href);
export const usePathname = () => (useUrl(), location.pathname);
export const useSearchParams = () => { const u = useUrl(); return useMemo(() => new URL(u).searchParams, [u]); };
const go = (u) => history.pushState(null, "", u);
export const useRouter = () => ROUTER; const ROUTER = { push: go, replace: (u) => history.replaceState(null, "", u), prefetch() {}, back() {}, refresh() {} };
export const useParams = () => ({}); export const redirect = go; export const notFound = () => {};
`;
const ENTRY = `
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css";
import "@/components/trending/trending.css"; import "@/components/library/library.css"; import "@/components/studio/play/source/source.css";
import SavedSource from "@/components/studio/play/source/saved/SavedSource";
import { BarProvider, useBar, useBarPlace } from "@/components/studio/play/source/useBar";
import { ToastHost } from "@/components/ui/feedback";
import { ViewToolsLayer, ViewToolsProvider } from "@/components/shell/ViewTools";
import { useIsPhone } from "@/lib/useIsPhone";
window.__put = []; window.__kept = [];
const start = JSON.parse(new URLSearchParams(location.search).get("start") || "null") || { svq: "", folder: "" };
const keep = { start, set: (p) => window.__kept.push(p.svq) };
const her = { id: "${"00000000-0000-4000-8000-000000008001"}", name: "Elena" };
function Bar() {
  const { barProps } = useBar();
  const [got, setGot] = useState(0);
  useBarPlace({ id: "pics", order: 0, many: true, accepts: () => ({ ok: true, as: "as-is" }), put: (pic) => { window.__put.push(pic.url); setGot((n) => n + 1); } });
  return <div className="fake-bar" data-bar {...barProps}><b>The bar</b><span data-got>{got} in</span></div>;
}
function App() {
  const phone = useIsPhone();
  return (
    <BarProvider phone={phone}>
      <div className="fake-studio"><Bar /><section className="src-pane"><div className="src-feed"><SavedSource keep={keep} character={her} /></div></section></div>
    </BarProvider>
  );
}
createRoot(document.getElementById("root")).render(<><ViewToolsProvider><App /><ViewToolsLayer /></ViewToolsProvider><ToastHost /></>);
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
  bundle: true, write: false, outdir: join(tmpdir(), "studio-saved-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
// the Studio's shape: the bar left, the source pane right (on the phone the pane on top, at most 70 % of the screen)
const SHAPE = `html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column;background:var(--bg)}
.fake-studio{flex:1;min-height:0;display:flex}.fake-bar{flex:none;width:600px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:var(--m-mute);box-shadow:inset -1px 0 0 var(--m-edge)}
@media (max-width:700px){.fake-studio{flex-direction:column}.fake-bar{width:auto;flex:1;min-height:160px;box-shadow:inset 0 1px 0 var(--m-edge)}}`;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/a.css"><style>${SHAPE}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data: Elena › Outdoor lifestyle (4 picture outputs, 2 video outputs) · Biker girl (5 reels) · Gym (150 reels —
//    the paging), and 2 reels saved in Elena herself ──
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ELENA = uid(9001), BIKER = uid(9002), OUT = uid(9003), GYM = uid(9004);
const E = uid(8001);
const FOLDERS = [
  { id: ELENA, name: "Elena", parent: null as string | null, character_id: E as string | null },
  { id: BIKER, name: "Biker girl", parent: ELENA as string | null, character_id: null },
  { id: OUT, name: "Outdoor lifestyle", parent: ELENA as string | null, character_id: null },
  { id: GYM, name: "Gym", parent: ELENA as string | null, character_id: null },
];
type Save = { folder: string; kind: "item" | "gen"; n: number; video?: boolean };
const SAVES: Save[] = [
  ...[1, 2, 3, 4, 5].map((n): Save => ({ folder: BIKER, kind: "item", n })),
  ...[1, 2, 3, 4].map((n): Save => ({ folder: OUT, kind: "gen", n })),
  ...[5, 6].map((n): Save => ({ folder: OUT, kind: "gen", n, video: true })),
  ...Array.from({ length: 150 }, (_, i): Save => ({ folder: GYM, kind: "item", n: 100 + i })),
  ...[9, 10].map((n): Save => ({ folder: ELENA, kind: "item", n })),
];
const pathOf = (id: string): string => {
  const f = FOLDERS.find((x) => x.id === id)!;
  return f.parent ? `${pathOf(f.parent)} / ${f.name}` : f.name;
};
const under = (id: string): string[] => [id, ...FOLDERS.filter((f) => f.parent === id).flatMap((f) => under(f.id))];
const tree = () => {
  const rows = FOLDERS.map((f) => ({ id: f.id, parent_id: f.parent, name: f.name, sort: 0, created_at: "", character_id: f.character_id }));
  const targets = SAVES.map((s) => (s.kind === "item" ? { folder_id: s.folder, item_id: `-100:${s.n}` } : { folder_id: s.folder, generation_id: uid(s.n) }));
  return { folders: buildTree(rows, targets), reels: SAVES.filter((s) => s.kind === "item").length, outputs: SAVES.filter((s) => s.kind === "gen").length, folder_count: FOLDERS.length, trash: { count: 0, ready: true } };
};
const at0 = (n: number) => new Date(Date.UTC(2026, 11, 15, 12, 0) - n * 60_000).toISOString();
const refs = (s: Save) => [{ folder_id: s.folder, folder: pathOf(s.folder), saved_at: at0(s.n), character_id: null, note: null, saved_by: null }];
const asked: string[] = [];
const clips: string[] = [];
const listOf = (folder: string | null, recursive: boolean, offset: number, limit: number) => {
  const inside = folder ? (recursive ? under(folder) : [folder]) : null;
  const mine = SAVES.filter((s) => !inside || inside.includes(s.folder)).sort((a, b) => a.n - b.n);
  const es = mine.filter((s) => s.kind === "item"), os = mine.filter((s) => s.kind === "gen");
  return {
    folder: folder ? { id: folder, path: pathOf(folder) } : null, recursive, entry_total: es.length, output_total: os.length, offset, limit, has_more: Math.max(es.length, os.length) > offset + limit, people: {},
    entries: es.slice(offset, offset + limit).map((s) => ({
      item: { id: `-100:${s.n}`, type: "reel", network: "instagram", country: "US", status: "todo", author_handle: "@a", original_url: "https://lab.test/x", caption: null, tags: [], model: null, models: [], models_done: [], added_by: { id: "x", name: "x" }, created_at: at0(s.n), updated_at: at0(s.n), media: [{ kind: "video", url: `https://lab.test/m/${s.n}.mp4`, poster_url: `https://lab.test/m/${s.n}.png`, width: 720, height: 1280, duration_seconds: 5 }], source: "telegram" },
      slide: null, saves: refs(s), saved_at: at0(s.n),
    })),
    outputs: os.slice(offset, offset + limit).map((s) => ({
      row: { id: uid(s.n), provider_job_id: null, status: "completed", prompt: "p", mode: null, model: s.video ? "seedance-2" : "seedream", params: s.video ? { kind: "video" } : {}, image_urls: [`https://lab.test/o/${s.n}.${s.video ? "mp4" : "png"}`], error: null, created_at: at0(s.n), completed_at: at0(s.n), character_id: E, started_by: null },
      saves: refs(s), saved_at: at0(s.n),
    })),
  };
};
const png = (n: number, o: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="hsl(${(n * 47 + (o ? 180 : 0)) % 360} 45% 50%)"/><text x="45" y="90" font-size="34" text-anchor="middle" fill="#fff">${o ? "o" : ""}${n}</text></svg>`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(b) });
  if (u.host !== "lab.test" || /\.mp4$/.test(u.pathname)) return route.abort();
  if (req.method() === "OPTIONS") return json({});
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (/^\/[mo]\//.test(u.pathname)) return route.fulfill({ contentType: "image/svg+xml", body: png(parseInt(u.pathname.slice(3), 10), u.pathname[1] === "o") });
  if (u.pathname === "/studio") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  asked.push(`${req.method()} ${u.pathname}${u.pathname === "/api/saved/items" ? `?${u.searchParams}` : ""}`);
  if (u.pathname === "/rest/v1/generations") return json((u.searchParams.get("id")?.match(/[0-9a-f-]{36}/g) ?? []).map((id) => ({ id, character_id: E, cids: null, rc: null })));
  if (u.pathname === "/rest/v1/characters") return json([{ id: E, name: "Elena" }]);
  // SL5: where an output is saved (the saved tag's popup reads every pointer to it) — output 1 is in Gym too
  if (u.pathname === "/rest/v1/saved_items") {
    const gen = /^eq\.(.+)$/.exec(u.searchParams.get("generation_id") ?? "")?.[1];
    const rows = SAVES.filter((x) => x.kind === "gen" && uid(x.n) === gen).map((x) => ({ folder_id: x.folder, saved_by: null, created_at: "2026-12-15T12:00:00.000Z" }));
    if (gen === uid(1)) rows.push({ folder_id: GYM, saved_by: null, created_at: "2026-12-14T12:00:00.000Z" });
    return json(rows);
  }
  if (u.pathname === "/api/characters") return json({ characters: [{ id: E, name: "Elena", agency_names: ["Elena"] }] });
  if (u.pathname === "/api/saved/folders") return json(u.searchParams.get("only") === "holding" ? { holding: {} } : tree());
  if (u.pathname === "/api/studio/clip" && req.method() === "POST") {
    const id = String(req.postDataJSON()?.reel_id ?? "");
    clips.push(id);
    return json({ url: `https://lab.test/c/${encodeURIComponent(id)}.mp4`, seconds: 5, poster: null });
  }
  if (u.pathname === "/api/saved/items" && req.method() === "GET") return json(listOf(u.searchParams.get("folder"), u.searchParams.get("recursive") === "1", Number(u.searchParams.get("offset") ?? 0), Number(u.searchParams.get("limit") ?? 60)));
  // nothing here writes: any other call is refused (and counted)
  return json({}, 404);
}

// ── the walk ──
let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
const errors: string[] = [];
const pageAt = async (width: number, height: number, phone = false) => {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
  await ctx.route("**/*", answer);
  const p = await ctx.newPage();
  p.on("pageerror", (e: Error) => errors.push(e.message));
  p.on("console", (m: { type: () => string; text: () => string }) => {
    if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text());
  });
  return p;
};
const page = await pageAt(1440, 1000);
const wait = (ms: number, p = page) => p.waitForTimeout(ms);
const open = async (start: { svq: string; folder: string } | null, theme = "dark", p = page) => {
  asked.length = 0;
  clips.length = 0;
  await p.goto(`https://lab.test/studio?theme=${theme}${start ? `&start=${encodeURIComponent(JSON.stringify(start))}` : ""}`);
  await p.waitForSelector(".sts .fd-tile, .sts .tr-tile, .sts [data-saved-folders]");
  await wait(900, p);
};
const shot = async (n: string, p = page) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });
const cards = (p = page) => p.locator(".sts [data-saved-folders] .svd-card .n").allTextContents();
const puts = (p = page): Promise<string[]> => p.evaluate(() => (window as unknown as { __put: string[] }).__put.slice());
const kept = (p = page): Promise<string[]> => p.evaluate(() => (window as unknown as { __kept: string[] }).__kept.slice());
const lastKept = async (p = page) => new URLSearchParams((await kept(p)).at(-1) ?? "");
const items = () => asked.filter((a) => a.startsWith("GET /api/saved/items"));
const offsets = () => items().filter((a) => !/limit=4\b/.test(a)).map((a) => Number(/offset=(\d+)/.exec(a)?.[1] ?? 0));
const writes = () => asked.filter((a) => !a.startsWith("GET "));
const dragTo = async (sel: string, p = page) => {
  const b = await p.locator(sel).first().boundingBox();
  const bar = await p.locator("[data-bar]").boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height * 0.6);
  await p.mouse.down();
  await p.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2, { steps: 14 });
  await p.mouse.up();
  await wait(700, p);
};

// 1 · a view kept on Elena's folder (before SL2: the folder alone) opens on her folder — the page's cards
await open({ svq: "", folder: ELENA });
check("1 it opens on the kept folder: the Saved page's cards, by name (SL7: no folder leads)", await cards(), ["Biker girl", "Gym", "Outdoor lifestyle"]);
check("1 the page's own parts are there: the folder pane, the title row, Kind · From, the sort", [
  await page.locator(".sts .svd-tree").count(), await page.locator(".sts .tr-heads").count(), await page.locator('.sts .tr-h2 [data-seg="Kind"]').count(), await page.locator('.sts .tr-h2 [data-seg="From"]').count(),
], [1, 1, 1, 1]);
check("1 the Studio's URL is never the page's (no ?folder=…)", new URL(page.url()).searchParams.get("folder"), null);
{
  const pane = await page.locator(".src-pane").boundingBox();
  const tree0 = await page.locator(".sts .svd-tree").boundingBox();
  const heads = await page.locator(".sts .tr-heads").boundingBox();
  check("1 the cards: two to a row in the pane", await page.locator(".sts .svd-card").evaluateAll((cs: Element[]) => new Set(cs.map((c) => Math.round(c.getBoundingClientRect().top))).size), 2);
check("1 the folder pane sits in the source pane, under the title rows, as tall as the rest of it", [
    Math.round(tree0.x - pane.x), Math.round(tree0.y - (heads.y + heads.height)), Math.abs(tree0.y + tree0.height - (pane.y + pane.height)) <= 1,
  ], [0, 0, true]);
}
await shot("6-studio-saved-elena-dark-1440");

// 1b · All saved, then Elena picked in the folder pane: her branch opens there too, by name
await open(null);
check("1b no kept view: All saved (the top folders in the pane, no folder open), nothing kept yet", [await page.locator(".sts .svd-tree .svd-frow .n").allTextContents(), await page.locator(".sts .svd-frow.on").count(), await kept()], [["Elena"], 0, []]);
await page.locator('.sts .svd-tree [data-folder="' + ELENA + '"] .svd-pick').click();
await wait(800);
check("1b Elena picked in the pane: her subfolders open under her, by name; the cards the same", [
  await page.locator(".sts .svd-tree .svd-frow .n").allTextContents(), await cards(), (await lastKept()).get("folder"),
], [["Elena", "Biker girl", "Gym", "Outdoor lifestyle"], ["Biker girl", "Gym", "Outdoor lifestyle"], ELENA]);

// 2 · a card opens its folder inside the Studio; the query is kept (the Studio's view), not put in the URL
await page.locator(".sts [data-saved-folders] .svd-card", { hasText: "Outdoor lifestyle" }).click();
await wait(800);
check("2 the Outdoor lifestyle card opens it here: its six outputs, no cards; kept as the Studio's Saved query", [
  await page.locator(".sts .fd-tile").count(), await page.locator(".sts [data-saved-folders]").count(), (await lastKept()).get("folder"), new URL(page.url()).searchParams.get("folder"),
], [6, 0, OUT, null]);
// 2b · SL5: the saved tag says it is saved (one person: "Saved"), never where; pressed, it shows every folder it is in,
// and a folder there opens here, in the Studio
check("2b the outputs' saved tags say Saved, no folder names", [...new Set(await page.locator(".sts .fd-tile .fd-svd .nm").allTextContents())], ["Saved"]);
await page.locator(".sts .fd-tile .fd-svd").first().click();
await page.waitForSelector(".svd-where [data-saved-where]");
await wait(300);
check("2b pressed: Saved in Elena / Outdoor lifestyle and Elena / Gym", await page.locator(".svd-where [data-saved-where] .p").allTextContents(), ["Elena / Outdoor lifestyle", "Elena / Gym"]);
await page.locator(`.svd-where [data-saved-where="${GYM}"]`).click();
await wait(800);
check("2b Gym picked there: it opens in the Studio (kept as the Studio's query, not in the URL)", [await page.locator(".svd-where").count(), (await lastKept()).get("folder"), new URL(page.url()).searchParams.get("folder")], [0, GYM, null]);
await open(null);
await page.locator('.sts .svd-tree [data-folder="' + ELENA + '"] .svd-pick').click();
await wait(600);
await page.locator(".sts [data-saved-folders] .svd-card", { hasText: "Outdoor lifestyle" }).click();
await wait(800);

// 3 · a picture output dragged into the bar lands at once; a reel is brought over (the Studio's clip) and lands
await dragTo(".sts .fd-tile:not(:has(video)) .sts-drag > *, .sts .fd-tile .sts-drag > *");
check("3 an output dragged into the bar lands there (its own file)", (await puts()).map((u) => u.replace("https://lab.test", "")), ["/o/1.png"]);
// SL4 (the owner 12-16: "when we drag and drop it automatically turn on the selection mode"): a drag into the bar is
// only that — no paint, Select mode stays off (the Studio's Trending: ST1)
const selMode = (p = page) => p.locator('.sts [data-select="on"]').count();
check("3 SL4 the drag left Select mode off (nothing picked)", [await selMode(), await page.locator(".sts .fd-tile.on, .sts .tr-tile.on").count()], [0, 0]);
await open({ svq: `folder=${BIKER}`, folder: "" });
// (a reel's wrapper holds its whole tile — the tile is its media's button)
await dragTo(".sts .sts-drag:has(> .tr-tile)");
check("3 a reel dragged into the bar: brought over once, then lands", [clips, (await puts()).length], [["-100:1"], 1]);
check("3 SL4 … and Select mode stays off", [await selMode(), await page.locator(".sts .tr-tile.on").count()], [0, 0]);
// SL4: across several tiles too (a paint would pick each one it crosses)
{
  const a = await page.locator(".sts .tr-tile").nth(0).boundingBox();
  const c = await page.locator(".sts .tr-tile").nth(3).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height * 0.6, { steps: 14 });
  await page.mouse.up();
  await wait(600);
}
check("3 SL4 a press dragged across four reels and let go off the bar: nothing picked, nothing put", [await selMode(), await page.locator(".sts .tr-tile.on").count(), (await puts()).length], [0, 0, 1]);
check("3 the kept query opens on its folder (Biker girl: its five reels)", await page.locator(".sts .tr-tile").count(), 5);

// 4 · Kind narrows inside the open folder, as on the page — and is kept
await open({ svq: "", folder: ELENA });
await page.locator('.sts .tr-h2 [data-seg="Kind"] [data-key="video"]').click();
await wait(1500);
check("4 Videos inside Elena: no cards, the reels and her two video outputs; kept with kind=video", [
  await page.locator(".sts [data-saved-folders]").count(), await page.locator(".sts .fd-tile").count(), (await lastKept()).get("kind"), (await lastKept()).get("folder"),
], [0, 2, "video", ELENA]);

// 5 · Gym (150 reels): 60 first, the next 60 only when the pane is scrolled down (the pane is the scroller — no runaway);
//     the folder pane stays put while the pane scrolls
await open({ svq: `folder=${GYM}`, folder: "" });
await wait(1500);
check("5 one page first (60), nothing more while nobody scrolls", [offsets(), await page.locator(".sts .tr-tile").count()], [[0], 60]);
const tTop = (await page.locator(".sts .svd-tree").boundingBox()).y;
await page.locator(".src-pane").evaluate((el: Element) => el.scrollTo({ top: el.scrollHeight }));
await wait(1500);
check("5 scrolled to the end: the next page (60 → 120), the folder pane where it was", [offsets(), await page.locator(".sts .tr-tile").count(), Math.round((await page.locator(".sts .svd-tree").boundingBox()).y - tTop)], [[0, 60], 120, 0]);
check("5 the title rows stay at the pane's top", Math.round((await page.locator(".sts .tr-heads").boundingBox()).y - (await page.locator(".src-pane").boundingBox()).y), 0);

// 5b · RV1: Recently saved, in the Studio too — one list with what is in her subfolders, kept as the Studio's query; the
// button fits the pane
await open({ svq: "", folder: ELENA });
await page.locator('.sts [data-control="recent"]').click();
await wait(900);
check("5b Recently saved: the days, no cards, every subfolder's in it; kept as the Studio's Saved query, never its URL", [
  (await page.locator(".sts [data-saved-day]").count()) > 0, await page.locator(".sts [data-saved-folders]").count(), (await lastKept()).get("sort"), new URL(page.url()).searchParams.get("sort"),
], [true, 0, "recent", null]);
check("5b the button is inside the pane", await page.evaluate(() => { const b = document.querySelector('.sts [data-control="recent"]')!.getBoundingClientRect(); const p = document.querySelector(".src-pane")!.getBoundingClientRect(); return b.left >= p.left && b.right <= p.right; }), true);
await shot("7-studio-saved-recent-dark-1440");

// 6 · Select mode: Put N in the bar (in the grid's order); the lightbox's Put in the bar
await open({ svq: `folder=${BIKER}`, folder: "" });
for (const i of [0, 2]) {
  const b = await page.locator(".sts .tr-tile").nth(i).boundingBox();
  await page.mouse.move(b.x + 17, b.y + 17);
  await wait(200);
  await page.mouse.click(b.x + 17, b.y + 17);
  await wait(200);
}
// in Select mode a drag still paints (ST1's rule)
{
  const a = await page.locator(".sts .tr-tile").nth(3).boundingBox();
  const c = await page.locator(".sts .tr-tile").nth(4).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height * 0.6, { steps: 10 });
  await page.mouse.up();
  await wait(400);
}
check("6 SL4 in Select mode a drag paints (picks 4 and 5), never lifts into the bar", [await page.locator(".sts .tr-tile.on").count(), (await puts()).length], [4, 0]);
for (const i of [3, 4]) {
  const b = await page.locator(".sts .tr-tile").nth(i).boundingBox();
  await page.mouse.click(b.x + 17, b.y + 17);
  await wait(200);
}
check("6 two picked: Put 2 in the bar; no Open in the Studio (you are in it)", [(await page.locator(".sts [data-put-all]").innerText()).trim(), await page.locator(".sts [data-do-studio]:visible").count()], ["Put 2 in the bar", 0]);
await shot("6-studio-saved-select-dark-1440");
await page.locator(".sts [data-put-all]").click();
await wait(1200);
check("6 Put 2 in the bar: both brought over and in the bar, in the grid's order", [clips, (await puts()).length], [["-100:1", "-100:3"], 2]);
await page.keyboard.press("Escape");
await wait(300);
await open({ svq: `folder=${OUT}`, folder: "" });
await page.locator(".sts .fd-tile").nth(1).click();
await wait(700);
const lbPut = page.locator(".sts-lbput, .lb-btn.sts-lbput");
check("6 the lightbox has Put in the bar; Do in the Studio is not shown", [await lbPut.count(), await page.locator("[data-do-manually]:visible").count()], [1, 0]);
await lbPut.first().click();
await wait(500);
check("6 the lightbox's Put in the bar: the output on show lands", (await puts()).map((u) => u.replace("https://lab.test", "")), ["/o/2.png"]);
await page.keyboard.press("Escape");

// 7 · light, the phone (+ on each tile), and nothing written
await open({ svq: "", folder: ELENA }, "light");
check("7 light: the same cards", await cards(), ["Biker girl", "Gym", "Outdoor lifestyle"]);
await shot("6-studio-saved-elena-light-1440");
const ph = await pageAt(390, 844, true);
await open({ svq: "", folder: ELENA }, "dark", ph);
check("7 the phone: the same cards, inside the screen", [await cards(ph), await ph.locator(".sts [data-saved-folders] .svd-card").evaluateAll((cs: Element[]) => cs.every((c) => { const r = c.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5; }))], [["Biker girl", "Gym", "Outdoor lifestyle"], true]);
check("7 the phone: the folder menu row is as wide as the pane", await ph.evaluate(() => { const r = document.querySelector(".sts .tr-sub")!.getBoundingClientRect(); const p = document.querySelector(".src-pane")!.getBoundingClientRect(); return Math.round(r.width - p.width); }), 0);
await shot("6-studio-saved-elena-phone-dark", ph);
await open({ svq: `folder=${OUT}`, folder: "" }, "dark", ph);
check("7 the phone: + on every output (no drag there)", [await ph.locator(".sts .fd-tile .sts-use").count(), await ph.locator(".sts .fd-tile").count()], [6, 6]);
await ph.locator(".sts .fd-tile .sts-use").first().click();
await wait(500);
check("7 the phone's + puts it in the bar", (await puts(ph)).length, 1);
check("nothing written (only reads, and the Studio's clip)", writes().filter((w) => w !== "POST /api/studio/clip"), []);
check("no error in the page", errors, []);

await browser.close();
console.log(`\n${pass}/${pass + fail} ${fail ? "FAILED" : "OK"}`);
process.exit(fail ? 1 : 0);
