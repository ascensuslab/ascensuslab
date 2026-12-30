// SN1 (2026-12-30) — the note and the outfit on Saved content, in a real browser on fake data (scripts/saved-lightbox-walk.mts'
// way: the app's own SavedPage bundled by esbuild; every request answered here, anything else refused — no database, no
// network). A reel saved with a note shows its first words on its tile and the whole of it at the top of its details; Edit
// changes the words and the outfit; one without a note offers Add a note; Escape in the outfit list goes one step back.
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/saved-note-walk.mts [a folder for the screenshots]

import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, type Plugin } from "esbuild";
import { buildTree } from "../src/lib/saved/model";
import { addToNote } from "../src/lib/saved/note";

const at = process.env.PLAYWRIGHT_CORE;
if (!at) {
  console.log("skipped: set PLAYWRIGHT_CORE to an installed playwright-core");
  process.exit(0);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- not a package of the repo: no types here
const { chromium } = createRequire(import.meta.url)(resolve(at)) as any;
const SHOTS = process.argv[2] ?? null;
/** one part alone, so the three can run at the same time: PART=dark · light · phone (none = all) */
const PART = process.env.PART ?? "";
const THEMES = ["dark", "light"].filter((t) => !PART || t === PART);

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
import { PhoneActionBar, ToolsTrending } from "@/components/trending/TrendingSelect";
import { SWAP_DO } from "@/lib/characterSwap/video";
import ContentMenu from "@/components/contentMenu/ContentMenu";
import { ToastHost } from "@/components/ui/feedback";
import { ViewToolsLayer, ViewToolsProvider } from "@/components/shell/ViewTools";
import { TeamProvider } from "@/lib/useTeam";
const dan = { id: "${"00000000-0000-4000-8000-000000007001"}", name: "Daniel" }, adam = { id: "${"00000000-0000-4000-8000-000000007002"}", name: "Adam" };
const team = { mode: true, role: "owner", account: dan, actor: dan, people: [dan, adam], workspaces: { personal: dan, teams: [], current: dan.id } };
// /bar: Trending's Select bar alone, as the phone draws it
const no = () => {};
const bar = <div className="tr-root" data-select="on"><PhoneActionBar tools={<ToolsTrending phone n={3} ids="a" onSave={no} onNote={no} onDownload={no} busy={false} compare={{ n: 3, onClick: no }} />} canDo onDo={no} doLabel={SWAP_DO.label} doTip={SWAP_DO.tip} /></div>;
createRoot(document.getElementById("root")).render(location.pathname === "/bar" ? bar : <TeamProvider team={team}><ViewToolsProvider><SavedPage /><ContentMenu /><ViewToolsLayer /></ViewToolsProvider><ToastHost /></TeamProvider>);
`;
const stubs: Plugin = {
  name: "stubs",
  setup(b) {
    b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "nav", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: NAV, loader: "js", resolveDir: process.cwd() }));
    b.onResolve({ filter: /^(https?:|data:|\/)/ }, (a) => (a.kind === "url-token" ? { external: true } : undefined));
  },
};
const env = { NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "https://lab.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test", CLOUDFLARE_R2_PUBLIC_URL: "https://lab.test/r2" };
const out = await build({
  stdin: { contents: ENTRY, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, write: false, outdir: join(tmpdir(), "saved-note-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/a.css"><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column;background:var(--bg)}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data: Elena › Generations — outputs 1 and 2 Studio tries (Seedream 5.0 Edit), 3 an upload ──
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ELENA = uid(9001), GENS = uid(9003);
const E = uid(8001);
const DAN = uid(7001), ADAM = uid(7002);
const FOLDERS = [
  { id: ELENA, name: "Elena", parent: null as string | null, character_id: E as string | null },
  { id: GENS, name: "Generations", parent: ELENA as string | null, character_id: null },
];
const OUTS: number[] = [];
const SAVE = (n: number) => uid(5000 + n);
const OUTFIT = (n: number) => `https://lab.test/r2/uploads/u/library/o${n}.png`;
const NOTES: Record<number, string | null> = { 1: `Same walk, but by a pool at sunset. Keep the hair down and look at the camera twice.\nOutfit: ${OUTFIT(1)}`, 2: null };
const wrote: unknown[] = [];
const UPLOAD = 3;
const runOf = (n: number) => uid(6000 + n);
const pathOf = (id: string): string => {
  const f = FOLDERS.find((x) => x.id === id)!;
  return f.parent ? `${pathOf(f.parent)} / ${f.name}` : f.name;
};
const tree = () => {
  const rows = FOLDERS.map((f) => ({ id: f.id, parent_id: f.parent, name: f.name, sort: 0, created_at: "", character_id: f.character_id }));
  const targets = OUTS.map((n) => ({ folder_id: GENS, generation_id: uid(n) }));
  return { folders: buildTree(rows, targets, undefined, { imported: new Set([uid(UPLOAD)]), original: new Set() }), reels: 0, outputs: OUTS.length, imported: 1, folder_count: FOLDERS.length, trash: { count: 0, ready: true } };
};
const at0 = (n: number) => new Date(Date.UTC(2026, 11, 17, 12, 0) - n * 60_000).toISOString();
const refs = (n: number) => [{ id: SAVE(n), folder_id: GENS, folder: pathOf(GENS), saved_at: at0(n), character_id: null, note: NOTES[n] ?? null, saved_by: ADAM }];
const rowOf = (n: number) =>
  n === UPLOAD
    ? { id: uid(n), provider_job_id: null, status: "completed", prompt: "", mode: "edit", model: "upload", params: { upload: { name: "mine.png", bytes: 1000 } }, image_urls: [`https://lab.test/o/${n}.png`], error: null, created_at: at0(n), completed_at: at0(n), character_id: null, started_by: ADAM }
    // a Studio try: its note "Studio · <model>" and its workflow run → Open in Studio (/studio?open=<run>)
    : { id: uid(n), provider_job_id: null, status: "completed", prompt: "p", mode: null, model: "seedream", params: { note: "Studio · Seedream 5.0 Edit", workflow: { runId: runOf(n), stepId: "main", key: "main" } }, image_urls: [`https://lab.test/o/${n}.png`], error: null, created_at: at0(n), completed_at: at0(n), character_id: E, started_by: ADAM };
const listOf = (folder: string | null, offset: number, limit: number) => {
  const os = folder === ELENA ? [] : OUTS;
  return {
    folder: folder ? { id: folder, path: pathOf(folder) } : null, recursive: false, entry_total: 2, output_total: os.length, offset, limit, has_more: false, people: { [DAN]: "Daniel", [ADAM]: "Adam" },
    entries: [1, 2].map((n) => ({
      slide: null,
      saved_at: at0(n),
      saves: [{ id: SAVE(n), folder_id: GENS, folder: pathOf(GENS), saved_at: at0(n), character_id: null, note: NOTES[n], saved_by: ADAM }],
      item: { id: `-100:${n}`, type: "reel", network: "instagram", country: "US", status: "todo", author_handle: "@a", original_url: "https://lab.test/x", caption: null, tags: [], model: null, models: [], models_done: [], added_by: { id: "x", name: "x" }, created_at: at0(n), updated_at: at0(n), media: [{ kind: "video", url: `https://lab.test/m/${n}.mp4`, poster_url: `https://lab.test/o/${n}.png`, width: 720, height: 1280, duration_seconds: 5 }], source: "telegram" },
    })),
    outputs: os.slice(offset, offset + limit).map((n) => ({ row: rowOf(n), saves: refs(n), saved_at: at0(n) })),
  };
};
const png = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="hsl(${(n * 47 + 180) % 360} 45% 50%)"/><text x="45" y="90" font-size="34" text-anchor="middle" fill="#fff">o${n}</text></svg>`;

const unknown = new Set<string>();
const LIB = { items: [1, 2, 3, 4, 5, 6].map((n) => ({ id: uid(4000 + n), kind: "outfit", url: OUTFIT(n), name: `Outfit ${n}`, description: null, tags: [], characters: [E], paths: { [E]: "clean" }, folder: "", sort: n, created_at: at0(n) })), folders: [] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(b) });
  if (u.host !== "lab.test" || /\.mp4$/.test(u.pathname)) return route.abort();
  if (req.method() === "OPTIONS") return json({});
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (/^\/o\//.test(u.pathname)) return route.fulfill({ contentType: "image/svg+xml", body: png(parseInt(u.pathname.slice(3), 10)) });
  if (u.pathname === "/saved" || u.pathname === "/bar") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  if (u.pathname === "/rest/v1/generations") return json((u.searchParams.get("id")?.match(/[0-9a-f-]{36}/g) ?? []).map((id) => ({ id, character_id: E, cids: null, rc: null })));
  if (u.pathname === "/rest/v1/characters") return json([{ id: E, name: "Elena" }]);
  if (u.pathname === "/rest/v1/saved_items") return json([]);
  if (u.pathname === "/api/characters") return json({ characters: [{ id: E, name: "Elena", agency_names: ["Elena"] }] });
  if (u.pathname === "/api/saved/folders") return json(u.searchParams.get("only") === "holding" ? { holding: {} } : tree());
  if (u.pathname === "/api/saved/items" && req.method() === "GET") return json(listOf(u.searchParams.get("folder"), Number(u.searchParams.get("offset") ?? 0), Number(u.searchParams.get("limit") ?? 60)));
  if (u.pathname === "/api/saved/note" && req.method() === "PATCH") {
    const b = req.postDataJSON();
    wrote.push(b);
    const nOf = (id: string) => Number(id.slice(-4)) - 5000;
    if (b.ids) {
      for (const id of b.ids) NOTES[nOf(id)] = addToNote(NOTES[nOf(id)] ?? null, b.note);
      return json({ added: b.ids.length, full: 0 });
    }
    NOTES[nOf(b.id)] = b.note;
    return json(b);
  }
  if (/^\/r2\//.test(u.pathname)) return route.fulfill({ contentType: "image/svg+xml", body: png(parseInt(/o(\d+)\.png/.exec(u.pathname)?.[1] ?? "0", 10)) });
  if (/^\/api\/(wardrobe|library)/.test(u.pathname)) return json(LIB);
  if (/^\/(api|rest)\//.test(u.pathname)) unknown.add(`${req.method()} ${u.pathname}`);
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
  p.setDefaultTimeout(12_000);
  await p.addInitScript("window.__name = (f) => f");
  p.on("pageerror", (e: Error) => errors.push(e.message));
  p.on("console", (m: { type: () => string; text: () => string }) => {
    if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text());
  });
  return p;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Page = any;
const open = async (p: Page, theme = "dark") => {
  await p.goto(`https://lab.test/saved?folder=${GENS}&theme=${theme}`);
  await p.waitForSelector("[data-tile-note]");
  await p.waitForTimeout(900);
};
const shot = async (p: Page, n: string) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });
const tile = (p: Page, n: number) => p.locator(".tr-tile", { has: p.locator(`img[src*="/o/${n}."]`) }).first();
const has = (p: Page, sel: string) => p.locator(sel).count();
const FIRST = NOTES[1];

for (const theme of THEMES) {
  NOTES[1] = FIRST;
  NOTES[2] = null;
  wrote.length = 0;
  const page = await pageAt(1440, 900);
  await open(page, theme);
  check(`1 ${theme}: one tile carries a note, its words whole on hover`, [await has(page, "[data-tile-note]"), /pool at sunset.*twice/.test((await page.locator("[data-tile-note]").getAttribute("title")) ?? "")], [1, true]);
  await shot(page, `1-tiles-${theme}`);
  await tile(page, 1).click();
  await page.waitForSelector("[data-saved-note]");
  await page.waitForTimeout(500);
  check(`2 ${theme}: the details show the words and the outfit`, [/at the camera twice\./.test(await page.locator("[data-saved-note]").innerText()), await page.locator("[data-note-open-outfit]").getAttribute("href")], [true, OUTFIT(1)]);
  await shot(page, `2-details-${theme}`);
  await page.locator("[data-note-edit]").click();
  await page.keyboard.type(" No text.");
  await shot(page, `3-edit-${theme}`);
  await page.locator("[data-note-outfit]").click();
  await page.waitForSelector("[data-outfit]");
  await page.waitForTimeout(400);
  await shot(page, `4-outfits-${theme}`);
  await page.keyboard.press("Escape");
  check(`3 ${theme}: Escape in the outfits goes back to the note, the details stay`, [await has(page, "[data-outfit-pane]"), await has(page, "[data-note-editor]"), await has(page, "[data-lightbox]")], [0, 1, 1]);
  await page.locator("[data-note-outfit]").click();
  await page.locator("[data-outfit]").nth(2).click();
  await page.locator("[data-note-save]").click();
  await page.waitForTimeout(500);
  check(`4 ${theme}: Save writes the words and the new outfit`, wrote, [{ id: SAVE(1), note: `Same walk, but by a pool at sunset. Keep the hair down and look at the camera twice. No text.\nOutfit: ${OUTFIT(3)}` }]);
  check(`4 ${theme}: shown at once`, [/No text\./.test(await page.locator("[data-saved-note]").innerText()), await page.locator("[data-note-open-outfit]").getAttribute("href")], [true, OUTFIT(3)]);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
  check(`5 ${theme}: the next one has none: Add a note`, [await has(page, "[data-saved-note]"), await has(page, "[data-note-add]")], [0, 1]);
  await page.locator("[data-note-add]").click();
  await page.keyboard.press("Escape");
  check(`5 ${theme}: Escape closes the editor only`, [await has(page, "[data-note-editor]"), await has(page, "[data-lightbox]")], [0, 1]);
  await page.locator(".lb-panel [data-save-to], .lb-panel button:has-text('Save to')").first().click();
  await page.waitForSelector("[data-note-field]");
  await page.waitForTimeout(400);
  await shot(page, `5-save-to-${theme}`);
  await page.locator("[data-note-attach]").click();
  await page.keyboard.press("Escape");
  check(`6 ${theme}: Save to…: Escape in the outfits goes back to the folders`, [await has(page, "[data-outfit-pane]"), await has(page, '[data-save-picker="save"]'), await has(page, "[data-lightbox]")], [0, 1, 1]);
  await page.context().close();
}

// the right-click and Select mode (a generated picture, 4, beside the two reels)
for (const theme of THEMES) {
  NOTES[1] = FIRST;
  NOTES[2] = null;
  NOTES[4] = null;
  OUTS.splice(0, 9, 4);
  wrote.length = 0;
  const page = await pageAt(1440, 900);
  await open(page, theme);
  const out = page.locator(".fd-tile").first();
  const rowText = async () => (await page.locator('.ctx-menu [data-cm="note"]').innerText()).trim();
  await tile(page, 1).click({ button: "right" });
  await page.waitForSelector(".ctx-menu");
  check(`9 ${theme}: right-click on one that has a note: Edit`, await rowText(), "Edit the note or the outfit");
  await page.keyboard.press("Escape");
  await tile(page, 2).click({ button: "right" });
  await page.waitForSelector('.ctx-menu [data-cm="note"]');
  check(`9 ${theme}: on one that has none: Add`, await rowText(), "Add a note or an outfit");
  await shot(page, `11-menu-${theme}`);
  await page.locator('.ctx-menu [data-cm="note"]').click();
  await page.waitForSelector("[data-note-editor]");
  await page.keyboard.type("In the kitchen, morning light");
  await page.waitForTimeout(300);
  await shot(page, `12-menu-editor-${theme}`);
  await page.locator("[data-note-save]").click();
  await page.waitForTimeout(600);
  check(`9 ${theme}: written to its save, its tile shows it, nothing opened`, [wrote, await has(page, "[data-tile-note]"), await has(page, "[data-lightbox]"), await has(page, "[data-note-editor]")], [[{ id: SAVE(2), note: "In the kitchen, morning light" }], 2, 0, 0]);
  await out.click({ button: "right" });
  await page.waitForSelector('.ctx-menu [data-cm="note"]');
  check(`9 ${theme}: a generated picture too`, await rowText(), "Add a note or an outfit");
  await page.keyboard.press("Escape");

  wrote.length = 0;
  for (const t of [tile(page, 1), tile(page, 2), out]) {
    await t.hover();
    await t.locator("[data-pickbox], .tr-chk").first().click();
  }
  await page.waitForSelector("[data-set-note]");
  await page.waitForTimeout(300);
  check(`10 ${theme}: Select mode: Note & outfit, in words`, (await page.locator("[data-set-note]").innerText()).trim(), "Note & outfit");
  await shot(page, `13-select-${theme}`);
  await tile(page, 2).click({ button: "right" });
  await page.waitForSelector('.ctx-menu [data-cm="note"]');
  check(`10 ${theme}: its right-click is about the selection`, await rowText(), "Add a note or an outfit to 3 selected");
  await page.keyboard.press("Escape");
  if (!(await has(page, "[data-set-note]"))) check(`10 ${theme}: Escape in the menu leaves the selection`, 0, 1);
  await page.locator("[data-set-note]").click();
  await page.waitForSelector("[data-note-editor]");
  check(`10 ${theme}: an empty note for several cannot be saved`, await page.locator("[data-note-save]").getAttribute("aria-disabled"), "true");
  await page.keyboard.type("No text on it");
  await page.waitForTimeout(300);
  await shot(page, `14-select-editor-${theme}`);
  await page.locator("[data-note-save]").click();
  await page.waitForTimeout(700);
  check(`10 ${theme}: added to the three, all three show one`, [wrote, await has(page, "[data-tile-note]"), NOTES[2]], [[{ ids: [SAVE(1), SAVE(2), SAVE(4)], note: "No text on it" }], 3, "In the kitchen, morning light\nNo text on it"]);
  await shot(page, `15-select-after-${theme}`);
  await page.keyboard.press("Escape");
  await page.locator("[data-select-done]").click().catch(() => {});
  await out.click();
  await page.waitForSelector("[data-saved-note]");
  await page.waitForTimeout(400);
  check(`11 ${theme}: a generated picture's details show its note`, /No text on it/.test(await page.locator("[data-saved-note]").innerText()), true);
  await shot(page, `16-output-details-${theme}`);
  await page.context().close();
}
OUTS.length = 0;

if (!PART || PART === "phone") {
  NOTES[1] = FIRST;
  NOTES[2] = null;
  wrote.length = 0;
  const ph = await pageAt(390, 844, true);
  await open(ph);
  await shot(ph, "6-phone-tiles");
  await tile(ph, 1).click();
  await ph.waitForSelector("[data-lightbox]");
  await ph.waitForTimeout(500);
  await ph.locator('.plb-44[aria-label="Details"]').click();
  await ph.waitForSelector(".plb-sheet [data-saved-note]");
  await ph.waitForTimeout(400);
  await shot(ph, "7-phone-details");
  await ph.locator("[data-note-edit]").click();
  await ph.waitForSelector("[data-note-editor]");
  await ph.waitForTimeout(500);
  await shot(ph, "8-phone-edit");
  await ph.locator("[data-note-outfit]").click();
  await ph.waitForSelector("[data-outfit]");
  await ph.waitForTimeout(500);
  await shot(ph, "9-phone-outfits");
  check("7 phone: nothing wider than the screen", await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await ph.locator(".svd-nsheet .hl-sheet .done").click();
  check("7 phone: Back returns to the note, nothing written", [await has(ph, "[data-outfit-pane]"), await has(ph, "[data-note-editor]"), wrote.length], [0, 1, 0]);
  await ph.locator("[data-note-outfit]").click();
  await ph.locator("[data-outfit]").nth(1).click();
  await ph.locator("[data-note-save]").click();
  await ph.waitForTimeout(500);
  check("7 phone: Save writes the outfit, the details stay open", [wrote.length, await ph.locator("[data-note-open-outfit]").getAttribute("href"), await has(ph, ".plb-sheet")], [1, OUTFIT(2), 1]);
  await ph.locator(".plb-sheet button:has-text('Save to')").first().click();
  await ph.waitForSelector("[data-note-field]");
  await ph.waitForTimeout(500);
  await shot(ph, "10-phone-save-to");
  check("8 phone: Save to…: Save's word is not the button's own colour", await ph.locator("[data-picker-go]").evaluate((b: Element) => getComputedStyle(b).color !== getComputedStyle(b).backgroundColor), true);
  await ph.context().close();

  // a hold selects; the bar's Note
  NOTES[1] = FIRST;
  NOTES[2] = null;
  wrote.length = 0;
  const p2 = await pageAt(390, 844, true);
  await open(p2);
  const b = await tile(p2, 2).boundingBox();
  const cdp = await p2.context().newCDPSession(p2);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
  await p2.waitForTimeout(650);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await p2.waitForSelector("[data-sel-bar] [data-set-note]");
  await p2.waitForTimeout(400);
  await shot(p2, "17-phone-select");
  check("12 phone: the bar fits the screen", await p2.evaluate(() => [...document.querySelectorAll("[data-sel-bar] button")].every((x) => x.getBoundingClientRect().left >= 0 && x.getBoundingClientRect().right <= innerWidth)), true);
  await p2.locator("[data-set-note]").click();
  await p2.waitForSelector("[data-note-editor]");
  await p2.waitForTimeout(500);
  await shot(p2, "18-phone-select-editor");
  await p2.locator("[data-note-field] textarea").fill("On the beach");
  await p2.locator("[data-note-save]").click();
  await p2.waitForTimeout(500);
  check("12 phone: written to the one held", wrote, [{ id: SAVE(2), note: "On the beach" }]);
  await p2.context().close();

  // Trending's bar on the phone is as it was: no room for one more, the main button whole
  const p3 = await pageAt(390, 740, true);
  await p3.goto("https://lab.test/bar?theme=dark");
  await p3.waitForSelector("[data-sel-bar] [data-set-save]");
  await p3.waitForTimeout(300);
  await shot(p3, "19-phone-trending-bar");
  const cut = await p3.locator("[data-do-studio] .t").evaluate((t: Element) => { const a = t.getBoundingClientRect(), b = t.parentElement!.getBoundingClientRect(); return a.left < b.left || a.right > b.right; });
  check("13 phone: Trending's bar: no Note button, the main button not cut", [await has(p3, "[data-set-note]"), await has(p3, "[data-sel-bar] button"), cut], [0, 5, false]);
  await p3.context().close();
}
check("no error in the console", errors, []);
if (unknown.size) console.log("not answered:", [...unknown].join(", "));
await browser.close();
console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
