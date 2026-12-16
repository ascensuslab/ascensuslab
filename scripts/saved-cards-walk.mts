// SL1 (2026-12-16) — Saved's folders open like Finder, in a real browser on fake data: scripts/saved-drag-walk.mts' way
// (the app's own SavedPage bundled by esbuild; every request answered here, anything else refused — no database, no
// network). Elena's folder holds three subfolders (her Generations among them) and two reels of its own: the cards come
// first, then "In Elena itself"; a card opens its folder; Kind / From / a search look through everything inside, one
// flat grid, each tile tagged with its folder; a tile dragged onto a card moves there.
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/saved-cards-walk.mts [a folder for the screenshots]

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
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css";
import SavedPage from "@/components/saved/SavedPage";
import { ToastHost } from "@/components/ui/feedback";
import { ViewToolsLayer, ViewToolsProvider } from "@/components/shell/ViewTools";
createRoot(document.getElementById("root")).render(<><ViewToolsProvider><SavedPage /><ViewToolsLayer /></ViewToolsProvider><ToastHost /></>);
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
  bundle: true, write: false, outdir: join(tmpdir(), "saved-cards-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/a.css"><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column;background:var(--bg)}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data: Elena › Biker girl (5 reels) · Generations (4 picture outputs, 2 video outputs) · Gym (3 reels),
//    and 2 reels saved in Elena herself; Valentine › Generations (1 output) ──
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ELENA = uid(9001), BIKER = uid(9002), GENS = uid(9003), GYM = uid(9004), VAL = uid(9005), VGENS = uid(9006);
const E = uid(8001), V = uid(8002);
const FOLDERS = [
  { id: ELENA, name: "Elena", parent: null as string | null, character_id: E as string | null },
  { id: BIKER, name: "Biker girl", parent: ELENA as string | null, character_id: null },
  { id: GENS, name: "Generations", parent: ELENA as string | null, character_id: null },
  { id: GYM, name: "Gym", parent: ELENA as string | null, character_id: null },
  { id: VAL, name: "Valentine", parent: null as string | null, character_id: V as string | null },
  { id: VGENS, name: "Generations", parent: VAL as string | null, character_id: null },
];
type Save = { folder: string; kind: "item" | "gen"; n: number; video?: boolean };
const START: Save[] = [
  ...[1, 2, 3, 4, 5].map((n): Save => ({ folder: BIKER, kind: "item", n })),
  ...[1, 2, 3, 4].map((n): Save => ({ folder: GENS, kind: "gen", n })),
  ...[5, 6].map((n): Save => ({ folder: GENS, kind: "gen", n, video: true })),
  ...[6, 7, 8].map((n): Save => ({ folder: GYM, kind: "item", n })),
  ...[9, 10].map((n): Save => ({ folder: ELENA, kind: "item", n })),
  { folder: VGENS, kind: "gen", n: 7 },
];
let saves: Save[] = [];
let calls: { method: string; body: Record<string, unknown> }[] = [];
const pathOf = (id: string): string => {
  const f = FOLDERS.find((x) => x.id === id)!;
  return f.parent ? `${pathOf(f.parent)} / ${f.name}` : f.name;
};
const under = (id: string): string[] => [id, ...FOLDERS.filter((f) => f.parent === id).flatMap((f) => under(f.id))];
const tree = () => {
  const node = (f: (typeof FOLDERS)[number], level: number): Record<string, unknown> => {
    const children = FOLDERS.filter((x) => x.parent === f.id).map((x) => node(x, level + 1));
    const own = saves.filter((s) => s.folder === f.id);
    const sum = (k: string) => children.reduce((n, c) => n + (c[k] as number), 0);
    return { id: f.id, parent_id: f.parent, name: f.name, sort: 0, character_id: f.character_id, path: pathOf(f.id), level, count: own.length, total: own.length + sum("total"), outputs: own.filter((s) => s.kind === "gen").length + sum("outputs"), children };
  };
  return { folders: FOLDERS.filter((f) => !f.parent).map((f) => node(f, 1)), reels: saves.filter((s) => s.kind === "item").length, outputs: saves.filter((s) => s.kind === "gen").length, folder_count: FOLDERS.length, trash: { count: 0, ready: true } };
};
const at0 = (n: number) => new Date(Date.UTC(2026, 11, 15, 12, 0) - n * 60_000).toISOString();
const refs = (s: Save) => [{ folder_id: s.folder, folder: pathOf(s.folder), saved_at: at0(s.n), character_id: null, note: null, saved_by: null }];
const asked: string[] = [];
const listOf = (folder: string | null, recursive: boolean, offset: number, limit: number) => {
  const inside = folder ? (recursive ? under(folder) : [folder]) : null;
  const mine = saves.filter((s) => !inside || inside.includes(s.folder)).sort((a, b) => a.n - b.n);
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
  if (u.pathname === "/saved") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  asked.push(`${req.method()} ${u.pathname}${u.pathname === "/api/saved/items" ? `?${u.searchParams}` : ""}`);
  if (u.pathname === "/rest/v1/generations") return json((u.searchParams.get("id")?.match(/[0-9a-f-]{36}/g) ?? []).map((id) => ({ id, character_id: E, cids: null, rc: null })));
  if (u.pathname === "/rest/v1/characters") return json([{ id: E, name: "Elena" }, { id: V, name: "Valentine" }]);
  if (u.pathname === "/api/characters") return json({ characters: [{ id: E, name: "Elena", agency_names: ["Elena"] }, { id: V, name: "Valentine", agency_names: ["Valentine"] }] });
  if (u.pathname === "/api/saved/folders") return json(u.searchParams.get("only") === "holding" ? { holding: {} } : tree());
  if (u.pathname !== "/api/saved/items") return json({}, 404);
  if (req.method() === "GET") return json(listOf(u.searchParams.get("folder"), u.searchParams.get("recursive") === "1", Number(u.searchParams.get("offset") ?? 0), Number(u.searchParams.get("limit") ?? 60)));
  const b = req.postDataJSON();
  calls.push({ method: req.method(), body: b });
  if (req.method() === "PATCH") {
    let moved = 0;
    for (const id of [...(b.ids ?? []), ...(b.generation_ids ?? [])] as string[]) {
      const s = saves.find((x) => x.folder === b.from && (x.kind === "item" ? `-100:${x.n}` : uid(x.n)) === id);
      if (s) {
        s.folder = b.to;
        moved++;
      }
    }
    return json({ moved, already: 0, folder: { id: b.to, path: pathOf(b.to) } });
  }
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
const open = async (q: string, theme = "dark", p = page) => {
  saves = START.map((s) => ({ ...s }));
  calls = [];
  asked.length = 0;
  await p.goto(`https://lab.test/saved?${q}${q ? "&" : ""}theme=${theme}`);
  await p.waitForSelector(".fd-tile, .tr-tile, [data-saved-folders], [data-filters-none]");
  await wait(900, p);
};
const shot = async (n: string, p = page) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });
const cards = (p = page) => p.locator("[data-saved-folders] .svd-card .n").allTextContents();
const words = (p = page) => p.locator("[data-saved-folders] .svd-card .k").allTextContents();
const nums = async (sel: string, dir: string, p = page) =>
  ((await p.locator(sel).evaluateAll((ts: Element[]) => ts.map((t) => t.outerHTML.replace(/%2F/gi, "/")))) as string[]).map((t) => Number(new RegExp(`/${dir}/(\\d+)\\.`).exec(t)?.[1] ?? 0)).sort((x, y) => x - y).join(" ");
const shown = async (p = page) => [await nums(".tr-tile", "m", p), await nums(".fd-tile", "o", p)];
const tags = (p = page) => p.locator(".tr-tile .tr-sv, .fd-tile .fd-saved, .fd-tile .tr-sv").allTextContents();
const folderQ = () => new URL(page.url()).searchParams.get("folder");

// 1 · Elena opens on her folders, then what is saved in her folder itself
await open(`folder=${ELENA}`);
check("1 the cards: her three subfolders, in the tree's order", await cards(), ["Biker girl", "Generations", "Gym"]);
check("1 each card says what is inside it (From's words)", await words(), ["5 from Trending", "6 outputs", "3 from Trending"]);
check("1 her Generations card says the Studio's saves land there", await page.locator('[data-saved-folders] .svd-card .lands').allTextContents(), ["Studio saves land here"]);
check("1 each card: four pictures (Gym: three and an empty place)", await page.locator("[data-saved-folders] .svd-card").evaluateAll((cs: Element[]) => cs.map((c) => c.querySelectorAll("img").length)), [4, 4, 3]);
check("1 then 'In Elena itself': only her own two reels", [await page.locator(".svd-hereh .t").allTextContents(), await shown()], [["In Elena itself"], ["9 10", ""]]);
check("1 the list read her folder only (no subfolders); each card read its own four", asked.filter((a) => a.startsWith("GET /api/saved/items")).map((a) => /recursive=1/.test(a) ? "sub" : "own").sort(), ["own", "sub", "sub", "sub"]);
await shot("1-elena-dark-1440");

// 2 · a card opens its folder; a folder without subfolders has no cards
await page.locator("[data-saved-folders] .svd-card", { hasText: "Generations" }).click();
await wait(700);
check("2 the Generations card opens Elena / Generations: its six outputs, no cards", [folderQ(), await shown(), await page.locator("[data-saved-folders]").count()], [GENS, ["", "1 2 3 4 5 6"], 0]);

// 3 · Kind looks through everything inside the open folder, one flat grid, each tile tagged with its folder
await open(`folder=${ELENA}`);
await page.locator('.tr-h2 [data-seg="Kind"] [data-key="video"]').click();
await wait(1500);
// (the outputs sit under the reels, out of sight: their pictures load later — counted by tile here, by number below)
check("3 Videos inside Elena: every reel of her subfolders + her two video outputs; no cards", [(await shown())[0], await page.locator(".fd-tile").count(), await page.locator("[data-saved-folders]").count()], ["1 2 3 4 5 6 7 8 9 10", 2, 0]);
check("3 the line says where it looks", (await page.locator("[data-saved-inside]").innerText()).replace(/\s+/g, " ").trim(), "Everything inside Elena and its folders that matches. Each tile says which folder it is in. Clear filters");
const t3: string[] = await tags();
check("3 a tile in a subfolder names it; one saved in Elena herself has no tag", [t3.filter((t: string) => /Biker girl/.test(t)).length, t3.filter((t: string) => /Gym/.test(t)).length, t3.filter((t: string) => /Generations/.test(t)).length], [5, 3, 2]);
await shot("3-elena-videos-dark-1440");
await page.locator('.tr-h2 [data-seg="From"] [data-key="ours"]').click();
await wait(500);
check("3 … and from Our generations: the two video outputs only", await shown(), ["", "5 6"]);
await page.locator("[data-saved-inside] button").click();
await wait(700);
check("3 Clear: the cards are back, Kind and From off", [await cards(), new URL(page.url()).searchParams.get("kind"), new URL(page.url()).searchParams.get("from")], [["Biker girl", "Generations", "Gym"], null, null]);

// 4 · a search looks inside too
await page.locator('.tr-h2 input[type="search"], .tr-h2 .tr-search input').first().fill("@a");
await wait(900);
check("4 a search inside Elena: every reel inside her (all match), no cards", [(await shown())[0], await page.locator("[data-saved-folders]").count()], ["1 2 3 4 5 6 7 8 9 10", 0]);

// 5 · a reel dragged onto a card moves there
await open(`folder=${ELENA}`);
{
  const tile = page.locator(".tr-tile").first();
  const b = await tile.boundingBox();
  const card = await page.locator("[data-saved-folders] .svd-card", { hasText: "Gym" }).boundingBox();
  await page.mouse.move(b.x + 17, b.y + 17);
  await wait(200);
  await page.mouse.click(b.x + 17, b.y + 17); // picked (its box)
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2, { steps: 12 });
  await page.mouse.move(card.x + card.width / 2 + 1, card.y + card.height / 2);
  await page.mouse.up();
  await wait(600);
  const guard = page.getByRole("button", { name: /^(Move|Save)\b/ });
  if (!calls.length && (await guard.count())) await guard.last().click();
  await wait(500);
}
check("5 dragged onto the Gym card: one reel moved from Elena to Gym", calls.map((c) => [c.method, c.body.from === ELENA, c.body.to === GYM, (c.body.ids as string[] | undefined)?.length ?? 0]), [["PATCH", true, true, 1]]);

// 6 · All saved and a folder without subfolders: no cards
await open("");
check("6 All saved: no cards (the pane holds the top folders)", await page.locator("[data-saved-folders]").count(), 0);
await open(`folder=${GYM}`);
check("6 Gym: no subfolder, no cards, its three reels", [await page.locator("[data-saved-folders]").count(), await shown()], [0, ["6 7 8", ""]]);

// 7 · light, and the phone
await open(`folder=${ELENA}`, "light");
check("7 light: the same cards", await cards(), ["Biker girl", "Generations", "Gym"]);
await shot("7-elena-light-1440");
const ph = await pageAt(390, 844, true);
await open(`folder=${ELENA}`, "dark", ph);
check("7 the phone: the same cards, each inside the screen", [await cards(ph), await ph.locator("[data-saved-folders] .svd-card").evaluateAll((cs: Element[]) => cs.every((c) => { const r = c.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5; }))], [["Biker girl", "Generations", "Gym"], true]);
await shot("7-elena-phone-dark", ph);

check("no error in the page", errors, []);
await browser.close();
console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
