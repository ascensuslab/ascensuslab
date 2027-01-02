// SL1 (2026-12-16) — Saved's folders open like Finder, in a real browser on fake data: scripts/saved-drag-walk.mts' way
// (the app's own SavedPage bundled by esbuild; every request answered here, anything else refused — no database, no
// network). Elena's folder holds two content folders (Biker girl, Gym) and, loose in her own folder, four generations and
// two reels (SL7 2026-12-21: no Generations folder): the cards come first, then "In Elena itself" — Generated on top,
// Originals under it; a card opens its folder; Kind / From (All · Generated · Originals) / a search look through
// everything inside, one flat grid, each tile tagged with its folder; a tile dragged onto a card moves there.
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/saved-cards-walk.mts [a folder for the screenshots]

import { readFileSync } from "node:fs";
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
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css";
import SavedPage from "@/components/saved/SavedPage";
import { ToastHost } from "@/components/ui/feedback";
import { ViewToolsLayer, ViewToolsProvider } from "@/components/shell/ViewTools";
import { TeamProvider } from "@/lib/useTeam";
import ContentMenu from "@/components/contentMenu/ContentMenu";
// SL5: ?team=1 = a team account (Daniel the owner, Adam) — the tags say who; else one person (the tags say "Saved")
const dan = { id: "${"00000000-0000-4000-8000-000000007001"}", name: "Daniel" }, adam = { id: "${"00000000-0000-4000-8000-000000007002"}", name: "Adam" };
const team = new URLSearchParams(location.search).get("team") === "1"
  ? { mode: true, role: "owner", account: dan, actor: dan, people: [dan, adam], workspaces: { personal: dan, teams: [], current: dan.id } }
  : { mode: false, role: "owner", account: dan, actor: dan, people: [dan], workspaces: { personal: dan, teams: [], current: dan.id } };
createRoot(document.getElementById("root")).render(<TeamProvider team={team}><ViewToolsProvider><SavedPage /><ViewToolsLayer /></ViewToolsProvider><ContentMenu /><ToastHost /></TeamProvider>);
`;
const stubs: Plugin = {
  name: "stubs",
  setup(b) {
    b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "nav", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: NAV, loader: "js", resolveDir: process.cwd() }));
    b.onResolve({ filter: /^(https?:|data:|\/)/ }, (a) => (a.kind === "url-token" ? { external: true } : undefined));
  },
};
// (UA1: an uploaded file lives on our own storage, as in the app — the right-click menu's Save / Count rows ask for it)
const env = { NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "https://lab.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test", NEXT_PUBLIC_STORAGE_URL: "https://storage.ascensuslab.com" };
const out = await build({
  stdin: { contents: ENTRY, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, write: false, outdir: join(tmpdir(), "saved-cards-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/a.css"><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column;background:var(--bg)}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data: Elena › Biker girl (5 reels, 2 generations made from them, 1 uploaded picture) · Gym (3 reels), and
//    loose in Elena herself: 2 reels, 2 picture generations, 2 video generations; Valentine: 1 generation, loose ──
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ELENA = uid(9001), BIKER = uid(9002), GYM = uid(9004), VAL = uid(9005);
const E = uid(8001), V = uid(8002);
const DAN = uid(7001), ADAM = uid(7002);
const FOLDERS = [
  { id: ELENA, name: "Elena", parent: null as string | null, character_id: E as string | null },
  { id: BIKER, name: "Biker girl", parent: ELENA as string | null, character_id: null },
  { id: GYM, name: "Gym", parent: ELENA as string | null, character_id: null },
  { id: VAL, name: "Valentine", parent: null as string | null, character_id: V as string | null },
];
type Save = { folder: string; kind: "item" | "gen"; n: number; video?: boolean; upload?: boolean; as?: "generated" | "original"; /** RV1: when it was saved (absent = at0) */ at?: string };
const START: Save[] = [
  ...[1, 2, 3, 4, 5].map((n): Save => ({ folder: BIKER, kind: "item", n })),
  // generations: 1–2 filed in Biker girl (made from its reels), 3–6 loose in Elena's own folder (SL7)
  ...[1, 2].map((n): Save => ({ folder: BIKER, kind: "gen", n })),
  ...[3, 4].map((n): Save => ({ folder: ELENA, kind: "gen", n })),
  ...[5, 6].map((n): Save => ({ folder: ELENA, kind: "gen", n, video: true })),
  ...[6, 7, 8].map((n): Save => ({ folder: GYM, kind: "item", n })),
  ...[9, 10].map((n): Save => ({ folder: ELENA, kind: "item", n })),
  { folder: VAL, kind: "gen", n: 7 },
  // SL6: a picture uploaded into Biker girl (an original, not Generated)
  { folder: BIKER, kind: "gen", n: 11, upload: true },
];
let saves: Save[] = [];
let calls: { method: string; body: Record<string, unknown> }[] = [];
const pathOf = (id: string): string => {
  const f = FOLDERS.find((x) => x.id === id)!;
  return f.parent ? `${pathOf(f.parent)} / ${f.name}` : f.name;
};
const under = (id: string): string[] => [id, ...FOLDERS.filter((f) => f.parent === id).flatMap((f) => under(f.id))];
// the tree as the server draws it (the app's own buildTree — subfolders by sort, then name)
const tree = () => {
  const rows = FOLDERS.map((f) => ({ id: f.id, parent_id: f.parent, name: f.name, sort: 0, created_at: "", character_id: f.character_id }));
  const targets = saves.map((s) => (s.kind === "item" ? { folder_id: s.folder, item_id: `-100:${s.n}` } : { folder_id: s.folder, generation_id: uid(s.n) }));
  // UA1: the uploads still Imported, and those counted as Originals (one counted as Generated is a generation)
  const ups = { imported: new Set(saves.filter((s) => s.upload && !s.as).map((s) => uid(s.n))), original: new Set(saves.filter((s) => s.upload && s.as === "original").map((s) => uid(s.n))) };
  return { folders: buildTree(rows, targets, undefined, ups), reels: saves.filter((s) => s.kind === "item").length, outputs: saves.filter((s) => s.kind === "gen").length, imported: ups.imported.size, up_originals: ups.original.size, folder_count: FOLDERS.length, trash: { count: 0, ready: true } };
};
const at0 = (n: number) => new Date(Date.UTC(2026, 11, 15, 12, 0) - n * 60_000).toISOString();
/** an output's file: ours on lab.test; an uploaded one on our own storage (uploads/<account>/…, as the app stores it) */
const fileOf = (s: Save) => (s.upload ? `https://storage.ascensuslab.com/uploads/u/o/${s.n}.png` : `https://lab.test/o/${s.n}.${s.video ? "mp4" : "png"}`);
// SL5: Adam saved Gym's reels, Daniel the rest; Adam made outputs 1–4, Daniel 5–6; output 1 is in Valentine's folder too
const saverOf = (s: Save) => (s.folder === GYM ? ADAM : DAN);
const savedAt = (s: Save) => s.at ?? at0(s.n);
const refs = (s: Save) => [{ folder_id: s.folder, folder: pathOf(s.folder), saved_at: savedAt(s), character_id: null, note: null, saved_by: saverOf(s) }];
const asked: string[] = [];
const listOf = (folder: string | null, recursive: boolean, offset: number, limit: number) => {
  const inside = folder ? (recursive ? under(folder) : [folder]) : null;
  const mine = saves.filter((s) => !inside || inside.includes(s.folder)).sort((a, b) => Date.parse(savedAt(b)) - Date.parse(savedAt(a)) || a.n - b.n);
  const es = mine.filter((s) => s.kind === "item"), os = mine.filter((s) => s.kind === "gen");
  return {
    folder: folder ? { id: folder, path: pathOf(folder) } : null, recursive, entry_total: es.length, output_total: os.length, offset, limit, has_more: Math.max(es.length, os.length) > offset + limit, people: { [DAN]: "Daniel", [ADAM]: "Adam" },
    entries: es.slice(offset, offset + limit).map((s) => ({
      item: { id: `-100:${s.n}`, type: "reel", network: "instagram", country: "US", status: "todo", author_handle: "@a", original_url: "https://lab.test/x", caption: null, tags: [], model: null, models: [], models_done: [], added_by: { id: "x", name: "x" }, created_at: at0(s.n), updated_at: at0(s.n), media: [{ kind: "video", url: `https://lab.test/m/${s.n}.mp4`, poster_url: `https://lab.test/m/${s.n}.png`, width: 720, height: 1280, duration_seconds: 5 }], source: "telegram" },
      slide: null, saves: refs(s), saved_at: savedAt(s),
    })),
    outputs: os.slice(offset, offset + limit).map((s) => ({
      row: s.upload
        ? { id: uid(s.n), provider_job_id: null, status: "completed", prompt: "", mode: "edit", model: "upload", params: { upload: { name: "mine.png", bytes: 1000 }, ...(s.as ? { saved_as: s.as } : {}) }, image_urls: [fileOf(s)], error: null, created_at: at0(s.n), completed_at: at0(s.n), character_id: null, started_by: DAN }
        : { id: uid(s.n), provider_job_id: null, status: "completed", prompt: "p", mode: null, model: s.video ? "seedance-2" : "seedream", params: s.video ? { kind: "video" } : {}, image_urls: [`https://lab.test/o/${s.n}.${s.video ? "mp4" : "png"}`], error: null, created_at: at0(s.n), completed_at: at0(s.n), character_id: E, started_by: s.n <= 4 ? ADAM : DAN },
      saves: refs(s), saved_at: savedAt(s),
    })),
  };
};
const png = (n: number, o: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="hsl(${(n * 47 + (o ? 180 : 0)) % 360} 45% 50%)"/><text x="45" y="90" font-size="34" text-anchor="middle" fill="#fff">${o ? "o" : ""}${n}</text></svg>`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(b) });
  // (a video is not served — WALK_CLIP=<a small webm> serves that one for every .mp4, for the screenshots)
  if (u.host === "lab.test" && /\.mp4$/.test(u.pathname) && process.env.WALK_CLIP) return route.fulfill({ contentType: "video/webm", body: readFileSync(process.env.WALK_CLIP) });
  // UA1: our own storage — the uploaded file (any preview size of it)
  if (u.host === "storage.ascensuslab.com") {
    const m = /\/o\/(\d+)\./.exec(u.pathname);
    return m ? route.fulfill({ contentType: "image/svg+xml", body: png(Number(m[1]), true) }) : route.abort();
  }
  if (u.host !== "lab.test" || /\.mp4$/.test(u.pathname)) return route.abort();
  if (req.method() === "OPTIONS") return json({});
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (/^\/[mo]\//.test(u.pathname)) return route.fulfill({ contentType: "image/svg+xml", body: png(parseInt(u.pathname.slice(3), 10), u.pathname[1] === "o") });
  if (u.pathname === "/saved") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  asked.push(`${req.method()} ${u.pathname}${u.pathname === "/api/saved/items" || u.pathname === "/rest/v1/saved_items" ? `?${u.searchParams}` : ""}`);
  if (u.pathname === "/rest/v1/generations") {
    // CX1/UN1: the menu's row of a file (image_urls overlap); UA1: an upload's category (select … saved_as)
    const files = u.searchParams.get("image_urls");
    if (files) return json(saves.filter((x) => x.kind === "gen" && files.includes(fileOf(x))).map((x) => ({ id: uid(x.n), image_urls: [fileOf(x)] })));
    if (/saved_as/.test(u.searchParams.get("select") ?? "")) {
      const id = /^eq\.(.+)$/.exec(u.searchParams.get("id") ?? "")?.[1];
      const x = saves.find((y) => y.kind === "gen" && uid(y.n) === id);
      const row = x ? { model: x.upload ? "upload" : "seedream", mode: x.upload ? "edit" : null, saved_as: x.as ?? null } : null;
      return /vnd\.pgrst\.object/.test(req.headers()["accept"] ?? "") ? (row ? json(row) : json({}, 406)) : json(row ? [row] : []);
    }
    return json((u.searchParams.get("id")?.match(/[0-9a-f-]{36}/g) ?? []).map((id) => ({ id, character_id: E, cids: null, rc: null })));
  }
  if (u.pathname === "/rest/v1/characters") return json([{ id: E, name: "Elena" }, { id: V, name: "Valentine" }]);
  // SL5: where an item is saved (readWhere) — every pointer to it, whatever the view; output 1 also in Valentine's folder
  if (u.pathname === "/rest/v1/saved_items") {
    const gen = /^eq\.(.+)$/.exec(u.searchParams.get("generation_id") ?? "")?.[1];
    const item = /^eq\.(.+)$/.exec(u.searchParams.get("item_id") ?? "")?.[1];
    const mine = saves.filter((x) => (gen ? x.kind === "gen" && uid(x.n) === gen : x.kind === "item" && `-100:${x.n}` === item));
    const rows = mine.map((x) => ({ folder_id: x.folder, saved_by: saverOf(x), created_at: at0(x.n), ...(item ? { media_index: -1 } : {}) }));
    if (gen === uid(1)) rows.push({ folder_id: VAL, saved_by: ADAM, created_at: at0(30) });
    return json(rows);
  }
  if (u.pathname === "/api/characters") return json({ characters: [{ id: E, name: "Elena", agency_names: ["Elena"] }, { id: V, name: "Valentine", agency_names: ["Valentine"] }] });
  if (u.pathname === "/api/saved/folders") return json(u.searchParams.get("only") === "holding" ? { holding: {} } : tree());
  // UA1: count uploads as Generated / Original / back to Imported
  if (u.pathname === "/api/saved/uploads" && req.method() === "PATCH") {
    const b = req.postDataJSON();
    calls.push({ method: "PATCH uploads", body: b });
    let changed = 0;
    for (const x of saves) {
      if (!x.upload || !(b.ids as string[]).includes(uid(x.n))) continue;
      const now = x.as ?? "imported";
      if (now === b.as) continue;
      if (b.as === "imported") delete x.as;
      else x.as = b.as;
      changed++;
    }
    return json({ changed, same: 0, missing: 0 });
  }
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
  // (tsx keeps the names of the functions an evaluate defines: __name must be there)
  await p.addInitScript("window.__name = (f) => f");
  p.on("pageerror", (e: Error) => errors.push(e.message));
  p.on("console", (m: { type: () => string; text: () => string }) => {
    if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text());
  });
  return p;
};
const page = await pageAt(1440, 1000);
const wait = (ms: number, p = page) => p.waitForTimeout(ms);
const open = async (q: string, theme = "dark", p = page, team = p === page, from = START) => {
  saves = from.map((s) => ({ ...s }));
  calls = [];
  asked.length = 0;
  await p.goto(`https://lab.test/saved?${q}${q ? "&" : ""}theme=${theme}${team ? "&team=1" : ""}`);
  await p.waitForSelector(".fd-tile, .tr-tile, [data-saved-folders], [data-filters-none]");
  await wait(900, p);
};
const shot = async (n: string, p = page) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });
const cards = (p = page) => p.locator("[data-saved-folders] .svd-card .n").allTextContents();
const words = (p = page) => p.locator("[data-saved-folders] .svd-card .k").allTextContents();
const nums = async (sel: string, dir: string, p = page) =>
  ((await p.locator(sel).evaluateAll((ts: Element[]) => ts.map((t) => t.outerHTML.replace(/%2F/gi, "/")))) as string[]).map((t) => Number(new RegExp(`/${dir}/(\\d+)\\.`).exec(t)?.[1] ?? 0)).sort((x, y) => x - y).join(" ");
const shown = async (p = page) => [await nums(".tr-tile", "m", p), await nums(".fd-tile", "o", p)];
const tags = (p = page) => p.locator(".tr-tile .tr-sv, .fd-tile .fd-svd").allTextContents();
const folderQ = () => new URL(page.url()).searchParams.get("folder");
const heads = async (p = page) => (await p.locator("[data-shelf] .t, .svd-copyh .t").allTextContents()).map((t: string) => t.trim());
const headN = async (shelf: string, p = page) => (await p.locator(`[data-shelf="${shelf}"] .f`).first().innerText()).trim();

// 1 · Elena opens on her folders, then what is saved in her folder itself
await open(`folder=${ELENA}`);
check("1 the cards: her two content folders — no Generations folder (SL7)", await cards(), ["Biker girl", "Gym"]);
// SL7 REPIN: generated, then originals (Biker girl: two generations; five reels + one uploaded picture). UA1 REPIN: the
// uploaded picture is Imported, between them
check("1 each card says what is inside it (From's words)", await words(), ["2 generated · 1 imported · 5 originals", "3 originals"]);
check("1 no card carries a tag any more (SL6's 'Save falls back here' is gone)", await page.locator("[data-saved-folders] .svd-card .lands").count(), 0);
check("1 each card: four pictures (Gym: three and an empty place)", await page.locator("[data-saved-folders] .svd-card").evaluateAll((cs: Element[]) => cs.map((c) => c.querySelectorAll("img").length)), [4, 3]);
check("1 then 'In Elena itself': her own two reels and the four generations saved loose in her folder", [await page.locator(".svd-hereh .t").allTextContents(), await shown()], [["In Elena itself"], ["9 10", "3 4 5 6"]]);
check("1 …Generated on top, Originals under it", [await heads(), await headN("generated"), await headN("copy")], [["Generated", "Originals"], "· 4", "· 2"]);
check("1 the list read her folder only (no subfolders); each card read its own four", asked.filter((a) => a.startsWith("GET /api/saved/items")).map((a) => /recursive=1/.test(a) ? "sub" : "own").sort(), ["own", "sub", "sub"]);
await shot("1-elena-dark-1440");

// 2 · a card opens its folder; a folder without subfolders has no cards
await page.locator("[data-saved-folders] .svd-card", { hasText: "Biker girl" }).click();
await wait(700);
check("2 the Biker girl card opens Elena / Biker girl: its five reels, its two generations and the upload, no cards", [folderQ(), await shown(), await page.locator("[data-saved-folders]").count()], [BIKER, ["1 2 3 4 5", "1 2 11"], 0]);

// 3 · Kind looks through everything inside the open folder, one flat grid, each tile tagged with its folder
await open(`folder=${ELENA}`);
await page.locator('.tr-h2 [data-seg="Kind"] [data-key="video"]').click();
await wait(1500);
// (the outputs sit under the reels, out of sight: their pictures load later — counted by tile here, by number below)
check("3 Videos inside Elena: every reel of her subfolders + her two video outputs; no cards", [(await shown())[0], await page.locator(".fd-tile").count(), await page.locator("[data-saved-folders]").count()], ["1 2 3 4 5 6 7 8 9 10", 2, 0]);
check("3 the line says where it looks", (await page.locator("[data-saved-inside]").innerText()).replace(/\s+/g, " ").trim(), "Everything inside Elena and its folders that matches. A tile's Saved tag shows where it is. Clear filters");
const t3: string[] = await tags();
// SL5: the tag says WHO saved it (and the day), never where — Adam saved Gym's three, Daniel the rest
check("3 every tile's tag says who saved it, no folder names (SL5)", [t3.length, t3.filter((t: string) => /^Daniel/.test(t)).length, t3.filter((t: string) => /^Adam/.test(t)).length, t3.filter((t: string) => /Biker|Gym|Generations|Elena/.test(t)).length], [12, 9, 3, 0]);
await shot("3-elena-videos-dark-1440");
await page.locator('.tr-h2 [data-seg="From"] [data-key="ours"]').click();
await wait(500);
check("3 … and from Generated: the two video outputs only", await shown(), ["", "5 6"]);
await page.locator("[data-saved-inside] button").click();
await wait(700);
check("3 Clear: the cards are back, Kind and From off", [await cards(), new URL(page.url()).searchParams.get("kind"), new URL(page.url()).searchParams.get("from")], [["Biker girl", "Gym"], null, null]);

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
check("7 light: the same cards", await cards(), ["Biker girl", "Gym"]);
await shot("7-elena-light-1440");
const ph = await pageAt(390, 844, true);
await open(`folder=${ELENA}`, "dark", ph);
check("7 the phone: the same cards, each inside the screen", [await cards(ph), await ph.locator("[data-saved-folders] .svd-card").evaluateAll((cs: Element[]) => cs.every((c) => { const r = c.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5; }))], [["Biker girl", "Gym"], true]);
await shot("7-elena-phone-dark", ph);

// 8 · SL5: who made it, who saved it; the saved tag opens where it is saved
await open(`folder=${ELENA}`);
const outTag = (n: number) => page.locator(".fd-tile", { has: page.locator(`img[src*="/o/${n}."], video[src*="/o/${n}."], video[poster*="/o/${n}."]`) }).first();
check("8 each output loose in Elena: who saved it top right (Daniel), who made it bottom left (Adam made 3–4, Daniel 5–6)", [await page.locator(".fd-tile .fd-svd .nm").allTextContents(), (await page.locator(".fd-tile .fd-by .nm").allTextContents()).sort()], [["Daniel", "Daniel", "Daniel", "Daniel"], ["Adam", "Adam", "Daniel", "Daniel"]]);
check("8 the saved tag says when, and its tip says a click shows where", [await page.locator(".fd-tile .fd-svd .dt").first().innerText(), await page.locator(".fd-tile .fd-svd").first().getAttribute("title")], ["· 15 Dec", "Saved by Daniel · 15 Dec\nClick to see where it is saved"]);
await shot("8-outputs-who-dark-1440");
await open(`folder=${BIKER}`);
await outTag(1).locator(".fd-svd").click();
await page.waitForSelector(".svd-where [data-saved-where]");
await wait(400);
const where1 = async () => page.locator(".svd-where [data-saved-where]").evaluateAll((rs: Element[]) => rs.map((r) => [r.getAttribute("data-saved-where"), r.querySelector(".p")?.textContent, r.querySelector(".w")?.textContent]));
check("8 output 1's tag opens where it is saved: Elena's Biker girl (Daniel) and Valentine's own folder (Adam), read for every folder", [await page.locator(".svd-where [data-saved-where-head]").innerText(), await where1()], ["Saved in", [[BIKER, "Elena / Biker girl", "Daniel · 15 Dec"], [VAL, "Valentine", "Adam · 15 Dec"]]]);
check("8 the read asked saved_items by the generation", asked.filter((a) => a.includes("/rest/v1/saved_items")).map((a) => a.includes(`generation_id=eq.${uid(1)}`)), [true]);
check("8 the click did not open the Lightbox or pick the tile", [await page.locator(".lb, [data-lightbox]").count(), await page.locator(".fd-tile.on, .fd-tile[aria-pressed=true]").count()], [0, 0]);
await shot("8-where-dark-1440");
await page.locator(`.svd-where [data-saved-where="${VAL}"]`).click();
await wait(800);
check("8 a row opens that folder; the popup closes", [folderQ(), await page.locator(".svd-where").count()], [VAL, 0]);
await open(`folder=${BIKER}`);
await page.locator(".tr-tile .tr-sv").first().click();
await page.waitForSelector(".svd-where [data-saved-where]");
await wait(300);
check("8 a reel's tag (inside its tile button: a span role=button) opens where it is saved", [await page.locator(".tr-tile .tr-sv[role=button]").count(), await page.locator("button button").count(), (await where1()).map((r: (string | null | undefined)[]) => r[1])], [5, 0, ["Elena / Biker girl"]]);
await page.keyboard.press("Escape");
await wait(300);
check("8 Escape closes it", await page.locator(".svd-where").count(), 0);
await open(`folder=${ELENA}`, "light", page, false);
// SL6 REPIN: one person — the foot tag says Generated (with its spark), no name
check("8 one person (no team): the saved tag says Saved, the foot tag Generated", [[...new Set(await page.locator(".fd-tile .fd-svd .nm").allTextContents())], [...new Set(await page.locator(".fd-tile .fd-by .nm").allTextContents())], await page.locator(".fd-tile .fd-by [data-mark=made]").count()], [["Saved"], ["Generated"], 4]);
await shot("8-outputs-solo-light-1440");
await open(`folder=${ELENA}`, "dark", ph, true);
check("8 the phone: who saved (top right) and who made it (bottom left) on each output", [(await ph.locator(".fd-tile .fd-svd .nm").allTextContents()).length, (await ph.locator(".fd-tile .fd-by .nm").allTextContents()).length], [4, 4]);
await open(`folder=${BIKER}`, "dark", ph, true);
await ph.locator(".fd-tile .fd-svd").first().tap();
await ph.waitForSelector(".svd-where [data-saved-where]");
await wait(400, ph);
check("8 the phone: a tap on it shows where (inside the screen), no Lightbox", [await ph.locator(".svd-where [data-saved-where] .p").allTextContents(), await ph.locator(".svd-where").evaluate((m: Element) => { const r = m.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5; }), await ph.locator(".lb, [data-lightbox]").count()], [["Elena / Biker girl", "Valentine"], true, 0]);
await shot("8-where-phone-dark", ph);

// 9 · SL6/SL7: two shelves — Generated on top, Originals (uploads, then Trending) under; the marks; All generations
await open(`folder=${ELENA}`);
check("9 Elena itself: Generated · 4 loose in her folder, every foot tag with its spark, Originals under", [await heads(), await headN("generated"), await page.locator("[data-shelf=generated] .fd-by [data-mark=made]").count(), await page.locator(".svd-copyh").count()], [["Generated", "Originals"], "· 4", 4, 1]);
await shot("9-elena-shelves-dark-1440");
await open(`folder=${BIKER}`);
// UA1 REPIN: the uploaded picture has its own shelf, Imported, between Generated and the Originals (the five reels)
check("9 Biker girl: Generated · 2 on top; Imported · 1 = the uploaded picture; Originals · 5 = the reels", [await heads(), await headN("generated"), await headN("imported"), await headN("copy"), await page.locator("[data-saved-uploads] .fd-tile").count(), await shown()], [["Generated", "Imported", "Originals"], "· 2", "· 1", "· 5", 1, ["1 2 3 4 5", "1 2 11"]]);
check("9 the upload's foot tag: who uploaded it, with the arrow; its tip says uploaded", [await page.locator("[data-saved-uploads] .fd-by .nm").allTextContents(), await page.locator("[data-saved-uploads] .fd-by [data-mark=upload]").count(), await page.locator("[data-saved-uploads] .fd-by").getAttribute("title")], [["Daniel"], 1, "Uploaded by Daniel · 15 Dec"]);
check("9 UA1 REPIN: the order on screen: Generated, the Imported uploads, the Originals heading, then the reels", await page.evaluate(() => { const y = (q: string) => document.querySelector(q)!.getBoundingClientRect().top; return y('[data-shelf="generated"]') < y("[data-saved-uploads]") && y("[data-saved-uploads]") < y(".svd-copyh") && y(".svd-copyh") < y(".tr-tile"); }), true);
await shot("9-biker-shelves-dark-1440");
// a folder with originals only (Gym), then a generation saved into it (the next read): it sits ON TOP
await open(`folder=${GYM}`);
check("9 Gym: no Generated shelf; Originals · 3", [await heads(), await headN("copy")], [["Originals"], "· 3"]);
saves.push({ folder: GYM, kind: "gen", n: 3 });
await page.reload();
await page.waitForSelector(".fd-tile");
await wait(900);
check("9 a generation saved in Gym sits ON TOP (Generated · 1), the originals under", [await heads(), await headN("generated"), await page.evaluate(() => document.querySelector('[data-shelf="generated"]')!.getBoundingClientRect().top < document.querySelector(".tr-tile")!.getBoundingClientRect().top)], [["Generated", "Originals"], "· 1", true]);
await shot("9-gym-both-dark-1440");
await open(`folder=${ELENA}`);
await page.locator('.tr-h2 [data-seg="From"] [data-key="ours"]').click();
await wait(1500);
check("9 From Generated inside Elena: every generation of hers wherever it is filed (2 in Biker girl, 4 loose), not the upload; From's words (UA1: + Imported)", [await shown(), await page.locator('.tr-h2 [data-seg="From"] button').allTextContents()], [["", "1 2 3 4 5 6"], ["All", "Generated", "Originals", "Imported"]]);
await shot("9-elena-generated-dark-1440");
await page.locator('.tr-h2 [data-seg="From"] [data-key="trending"]').click();
await wait(1500);
check("9 UA1 REPIN: From Originals inside Elena: every reel, not the uploaded picture (Imported)", await shown(), ["1 2 3 4 5 6 7 8 9 10", ""]);
await page.locator('.tr-h2 [data-seg="From"] [data-key="uploads"]').click();
await wait(1500);
check("9 UA1: From Imported inside Elena: the uploaded picture alone", await shown(), ["", "11"]);
await open("");
const allGen = page.locator("[data-all-generated]");
check("9 the pane: All generations under All saved, counting every generation (uploads left out)", [(await allGen.locator(".n").innerText()).trim(), (await allGen.locator(".k").innerText()).trim()], ["All generations", "7"]);
await allGen.click();
await wait(1500);
const sp = () => new URL(page.url()).searchParams;
check("9 All generations: every folder's generations in one grid (Valentine's too), no upload, no reel; the title says so; its row lit", [
  await shown(), sp().get("folder"), (await page.locator(".svd-crumb").innerText()).replace(/\s+/g, " ").trim(), await allGen.getAttribute("aria-current"), await page.locator('.svd-tree [data-folder=""]').getAttribute("aria-current"),
], [["", "1 2 3 4 5 6 7"], null, "Saved / All generations", "true", null]);
await shot("9-all-generations-dark-1440");
await page.locator(`.svd-tree [data-folder="${GYM}"], .svd-tree .svd-frow:has-text("Elena")`).first().click();
await wait(900);
check("9 a folder opened from there: From back to All", [sp().get("from"), !!sp().get("folder")], [null, true]);
await open(`folder=${BIKER}`, "light");
await shot("9-biker-shelves-light-1440");
await open("", "dark", ph, true);
await ph.locator("[data-folder-button]").click();
await wait(500);
check("9 the phone: the folder sheet has All generations too", await ph.locator(".svd-psheet [data-all-generated]").count(), 1);
await ph.locator(".svd-psheet [data-all-generated]").click();
await wait(1500);
check("9 the phone: All generations opens (the seven generations)", await shown(ph), ["", "1 2 3 4 5 6 7"]);
await shot("9-all-generations-phone-dark", ph);

// 10 · UA1 (12-21): count an upload as Generated / Original — the Lightbox and the right-click menu
await open(`folder=${BIKER}`);
await page.locator("[data-saved-uploads] .fd-tile").first().click();
await wait(900);
check("10 the upload's Lightbox: Counts as Imported, and the two others it can be counted as", [await page.locator("[data-saved-counts-as]").getAttribute("data-saved-counts-as"), await page.locator("[data-saved-counts-as] .v").innerText(), await page.locator("[data-saved-count-as]").evaluateAll((bs: Element[]) => bs.map((b) => b.getAttribute("data-saved-count-as") + "=" + (b.textContent ?? "").trim()))], ["imported", "Imported", ["generated=Count as Generated", "original=Count as Original"]]);
await shot("10-upload-lightbox-counts-as-dark-1440");
await page.locator('[data-saved-count-as="generated"]').click();
await wait(1500);
check("10 Count as Generated: one PATCH for its row", calls.filter((c) => c.method === "PATCH uploads").map((c) => [c.body.ids, c.body.as]), [[[uid(11)], "generated"]]);
check("10 …the Lightbox says Generated now", await page.locator("[data-saved-counts-as]").getAttribute("data-saved-counts-as"), "generated");
await page.keyboard.press("Escape");
await wait(600);
check("10 …and it sits in Generated (Generated · 3), no Imported shelf; Originals · 5", [await heads(), await headN("generated"), await headN("copy"), await page.locator("[data-saved-uploads]").count()], [["Generated", "Originals"], "· 3", "· 5", 0]);
await shot("10-upload-counted-generated-dark-1440");
// the right-click menu on the upload (team mode on: the Count rows under Save to…)
await open(`folder=${BIKER}`);
const upTile = page.locator("[data-saved-uploads] .fd-tile img").first();
await upTile.click({ button: "right" });
await wait(1200);
const cm = async () => page.locator('.ctx-menu [data-cm^="count-"]').evaluateAll((rs: Element[]) => rs.map((r) => r.getAttribute("data-cm") + "=" + (r.textContent ?? "").trim()));
check("10 right-click on an Imported upload: Count as Generated · Count as Original", await cm(), ["count-generated=Count as Generated", "count-original=Count as Original"]);
await shot("10-upload-right-click-dark-1440");
calls = [];
await page.locator('.ctx-menu [data-cm="count-original"]').click();
await wait(1500);
check("10 Count as Original from the menu: one PATCH; the upload now under the Originals heading, above the reels", [calls.filter((c) => c.method === "PATCH uploads").map((c) => [c.body.ids, c.body.as]), await heads(), await headN("copy"), await page.locator("[data-saved-up-originals] .fd-tile").count(), await page.evaluate(() => document.querySelector(".svd-copyh")!.getBoundingClientRect().top < document.querySelector("[data-saved-up-originals]")!.getBoundingClientRect().top && document.querySelector("[data-saved-up-originals]")!.getBoundingClientRect().top < document.querySelector(".tr-tile")!.getBoundingClientRect().top)], [[[[uid(11)], "original"]], ["Generated", "Originals"], "· 6", 1, true]);
await shot("10-upload-counted-original-dark-1440");
await page.locator("[data-saved-up-originals] .fd-tile img").first().click({ button: "right" });
await wait(1200);
check("10 counted as an Original: the menu offers Generated and Back to Imported", await cm(), ["count-generated=Count as Generated", "count-imported=Back to Imported"]);
await page.keyboard.press("Escape");
await wait(300);
// a selection: Select all in Biker girl, right-click the upload → Count N selected as …
await open(`folder=${BIKER}`);
for (let i = 0; i < 3; i++) {
  const b = (await page.locator(".fd-tile").nth(i).boundingBox())!;
  await page.mouse.move(b.x + 17, b.y + 17);
  await wait(200);
  await page.mouse.click(b.x + 17, b.y + 17);
}
await wait(200);
check("10 Select mode: the two generations and the upload picked", await page.evaluate(() => document.querySelectorAll(".fd-tile.on").length), 3);
calls = [];
await page.locator("[data-saved-uploads] .fd-tile img").first().click({ button: "right" });
await wait(1200);
check("10 right-click inside a selection: the Count rows name the selection", await cm(), ["count-generated=Count 3 selected as Generated", "count-original=Count 3 selected as Original"]);
await shot("10-selection-right-click-dark-1440");
await page.locator('.ctx-menu [data-cm="count-generated"]').click();
await wait(1500);
check("10 …one PATCH with the three rows (the route changes the upload alone); the toast says one", [calls.filter((c) => c.method === "PATCH uploads").map((c) => [(c.body.ids as string[]).length, c.body.as]), (await page.locator(".rs-toast").allTextContents()).join(" ").includes("1 file counts as Generated now"), saves.filter((x) => x.upload).map((x) => x.as)], [[[3, "generated"]], true, ["generated"]]);

// 11 · RV1 (2027-01-02 — the owner: "filter by recent action or like recently saved in saved"): Recently saved = one list,
// newest first, day by day, in a folder with everything inside it; no cards, no shelves
/** `m` minutes before noon, `d` days ago (the browser's calendar = this process's) */
const noon = (d: number, m: number) => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate() - d, 12, -m).toISOString(); };
const DAYS: Save[] = [
  { folder: GYM, kind: "item", n: 1, at: noon(0, 0) },
  { folder: ELENA, kind: "gen", n: 3, at: noon(0, 5) },
  { folder: BIKER, kind: "item", n: 2, at: noon(0, 10) },
  { folder: BIKER, kind: "gen", n: 4, at: noon(0, 15) },
  { folder: BIKER, kind: "gen", n: 11, upload: true, at: noon(0, 20) },
  { folder: VAL, kind: "gen", n: 7, at: noon(0, 25) },
  { folder: BIKER, kind: "gen", n: 5, video: true, at: noon(1, 0) },
  { folder: BIKER, kind: "item", n: 6, at: noon(1, 5) },
  { folder: GYM, kind: "item", n: 8, at: noon(20, 0) },
];
/** each day on screen: its name, then its blocks as "kind: the numbers in order" */
const days = (p = page): Promise<[string, string[]][]> =>
  p.locator("[data-saved-day]").evaluateAll((ds: Element[]) =>
    ds.map((d) => [
      d.querySelector(".fd-head .t")!.textContent!,
      [...d.querySelectorAll("[data-day-shelf]")].map((b) => `${b.getAttribute("data-day-shelf")}: ${[...b.querySelectorAll(".fd-tile, .tr-tile")].map((t) => Number(/(\d+)$/.exec((t.getAttribute("data-key") ?? t.getAttribute("data-id")!).split("#")[0])![1])).join(" ")}`),
    ]),
  );
const facts = (p = page): Promise<string[]> => p.locator("[data-saved-day] .fd-head").evaluateAll((hs: Element[]) => hs.map((h) => (h.querySelector(".f")?.textContent ?? "").split(" · ").slice(/\d/.test(h.querySelector(".t")!.textContent!) ? 0 : 1).join(" · ")));
const long = (d: number) => { const t = new Date(noon(d, 0)); return `${t.toLocaleDateString("en-US", { weekday: "long" })} ${t.getDate()} ${t.toLocaleDateString("en-US", { month: "long" })}${t.getFullYear() === new Date().getFullYear() ? "" : ` ${t.getFullYear()}`}`; };
await open(`folder=${ELENA}`, "dark", page, true, DAYS);
check("11 Elena opens on her folders as before; Recently saved is off", [await cards(), await page.locator('[data-control="recent"]').getAttribute("aria-pressed")], [["Biker girl", "Gym"], "false"]);
asked.length = 0;
await page.locator('[data-control="recent"]').click();
await wait(1200);
check("11 one click: everything inside her, day by day, newest first; the kind saved last leads each day", await days(), [["Today", ["original: 1 2", "generated: 3 4", "imported: 11"]], ["Yesterday", ["generated: 5", "original: 6"]], [long(20), ["original: 8"]]]);
check("11 each day says what it holds (From's words)", await facts(), ["2 generated · 1 imported · 2 originals", "1 generated · 1 original", "1 original"]);
check("11 no cards, no shelves; the address keeps it; the list was read with the subfolders", [await page.locator("[data-saved-folders]").count(), await page.locator("[data-shelf]").count(), new URL(page.url()).searchParams.get("sort"), asked.filter((a) => a.startsWith("GET /api/saved/items")).every((a) => /recursive=1/.test(a))], [0, 0, "recent", true]);
await shot("11-elena-recent-dark-1440");
await page.locator('.tr-h2 [data-seg="From"] [data-key="ours"]').click();
await wait(700);
check("11 From works on top of it: Generated only, still by day", await days(), [["Today", ["generated: 3 4"]], ["Yesterday", ["generated: 5"]]]);
await page.locator('.tr-h2 [data-seg="From"] [data-key="all"]').click();
await wait(700);
// the lightbox walks the grid's order
await page.locator("[data-saved-day] .tr-tile").first().click();
await wait(700);
const lbIds: (string | undefined)[] = [];
for (let i = 0; i < 4; i++) {
  lbIds.push(/m(?:%2F|\/)(\d+)\./i.exec(await page.locator(".lb-root, [data-lightbox]").first().evaluate((e: Element) => e.querySelector("video, .lb-stage img, img")?.outerHTML ?? ""))?.[1]);
  await page.keyboard.press("ArrowRight");
  await wait(250);
}
check("11 the lightbox walks the reels newest first", lbIds, ["1", "2", "6", "8"]);
await page.keyboard.press("Escape");
await wait(300);
await page.locator('[data-control="sort"]').click();
await wait(200);
await page.locator('[role="menuitemcheckbox"][data-row="saved"]').click();
await wait(900);
check("11 a sort picked in the menu leaves it: her folders are back", [await cards(), new URL(page.url()).searchParams.get("sort")], [["Biker girl", "Gym"], null]);
await open("sort=recent", "light", page, true, DAYS);
check("11 All saved by its address: every folder's, Valentine's too", await days(), [["Today", ["original: 1 2", "generated: 3 4 7", "imported: 11"]], ["Yesterday", ["generated: 5", "original: 6"]], [long(20), ["original: 8"]]]);
await shot("11-all-recent-light-1440");
// pages: 130 reels saved today, a generation today and one 20 days ago — the old one waits until every newer reel is in
await open("sort=recent", "dark", page, true, [{ folder: ELENA, kind: "gen", n: 3, at: noon(0, 0) }, ...Array.from({ length: 130 }, (_, i): Save => ({ folder: GYM, kind: "item", n: 100 + i, at: noon(0, 5 + i) })), { folder: ELENA, kind: "gen", n: 4, at: noon(20, 0) }]);
check("11 pages: the first 60 reels; the day still coming has no count; the older day waits", [(await days()).map(([t]) => t), await page.locator(".tr-tile").count() < 130, (await facts())[0]], [["Today"], true, ""]);
for (let i = 0; i < 8; i++) {
  await page.locator(".svd-scroll").evaluate((e: Element) => e.scrollTo(0, e.scrollHeight));
  await wait(350);
}
check("11 …scrolled to the end: all 130 in order, then the older day, every count said", [(await days()).map(([t, b]) => [t, b.map((x) => x.split(" ").length - 1)]), await facts(), await page.locator(".tr-tile").evaluateAll((ts: Element[]) => ts.map((t) => Number(/m(?:%2F|\/)(\d+)\./i.exec(t.outerHTML)?.[1])).every((n, i, a) => !i || n > a[i - 1]))], [[["Today", [1, 130]], [long(20), [1]]], ["1 generated · 130 originals", "1 generated"], true]);
// the phone: a chip in the filter sheet
const ph11 = await pageAt(390, 844, true);
await open(`folder=${ELENA}`, "dark", ph11, false, DAYS);
await ph11.locator('[data-tool="filter"]').first().click();
await wait(500, ph11);
await ph11.locator('[data-chips="sort"] button', { hasText: "Recently saved" }).click();
await wait(700, ph11);
await shot("11-phone-sheet-dark-390", ph11);
check("11 the phone: its chip in the filter sheet does the same", (await days(ph11)).map(([t]) => t), ["Today", "Yesterday", long(20)]);
await open(`folder=${ELENA}&sort=recent`, "dark", ph11, false, DAYS);
await shot("11-phone-recent-dark-390", ph11);

check("no error in the page", errors, []);
await browser.close();
console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
