// LD1 (2026-12-17, Adam: "from saved folder, when we click on a content we should have the informations that shows
// automatically … and also choose to open in studio"; "we should have open in studio in first imo instead of download")
// — the Lightbox opened from Saved, in a real browser on fake data: scripts/saved-cards-walk.mts' way (the app's own
// SavedPage bundled by esbuild; every request answered here, anything else refused — no database, no network).
// Elena / Generations holds two Studio tries (each opens in the Studio) and one uploaded picture (none). Every open shows
// Details, even after a Hide or an i on an earlier open; a Hide lasts while the Lightbox stays open; Open in Studio is
// the panel's first action and its black one, Download original outlined under it; an upload keeps Download black.
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/saved-lightbox-walk.mts [a folder for the screenshots]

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
const dan = { id: "${"00000000-0000-4000-8000-000000007001"}", name: "Daniel" }, adam = { id: "${"00000000-0000-4000-8000-000000007002"}", name: "Adam" };
const team = { mode: true, role: "owner", account: dan, actor: dan, people: [dan, adam], workspaces: { personal: dan, teams: [], current: dan.id } };
createRoot(document.getElementById("root")).render(<TeamProvider team={team}><ViewToolsProvider><SavedPage /><ViewToolsLayer /></ViewToolsProvider><ToastHost /></TeamProvider>);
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
  bundle: true, write: false, outdir: join(tmpdir(), "saved-lightbox-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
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
const OUTS = [1, 2, 3];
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
const refs = (n: number) => [{ folder_id: GENS, folder: pathOf(GENS), saved_at: at0(n), character_id: null, note: null, saved_by: ADAM }];
const rowOf = (n: number) =>
  n === UPLOAD
    ? { id: uid(n), provider_job_id: null, status: "completed", prompt: "", mode: "edit", model: "upload", params: { upload: { name: "mine.png", bytes: 1000 } }, image_urls: [`https://lab.test/o/${n}.png`], error: null, created_at: at0(n), completed_at: at0(n), character_id: null, started_by: ADAM }
    // a Studio try: its note "Studio · <model>" and its workflow run → Open in Studio (/studio?open=<run>)
    : { id: uid(n), provider_job_id: null, status: "completed", prompt: "p", mode: null, model: "seedream", params: { note: "Studio · Seedream 5.0 Edit", workflow: { runId: runOf(n), stepId: "main", key: "main" } }, image_urls: [`https://lab.test/o/${n}.png`], error: null, created_at: at0(n), completed_at: at0(n), character_id: E, started_by: ADAM };
const listOf = (folder: string | null, offset: number, limit: number) => {
  const os = folder === ELENA ? [] : OUTS;
  return {
    folder: folder ? { id: folder, path: pathOf(folder) } : null, recursive: false, entry_total: 0, output_total: os.length, offset, limit, has_more: false, people: { [DAN]: "Daniel", [ADAM]: "Adam" },
    entries: [],
    outputs: os.slice(offset, offset + limit).map((n) => ({ row: rowOf(n), saves: refs(n), saved_at: at0(n) })),
  };
};
const png = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="hsl(${(n * 47 + 180) % 360} 45% 50%)"/><text x="45" y="90" font-size="34" text-anchor="middle" fill="#fff">o${n}</text></svg>`;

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
  if (u.pathname === "/saved") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  if (u.pathname === "/rest/v1/generations") return json((u.searchParams.get("id")?.match(/[0-9a-f-]{36}/g) ?? []).map((id) => ({ id, character_id: E, cids: null, rc: null })));
  if (u.pathname === "/rest/v1/characters") return json([{ id: E, name: "Elena" }]);
  if (u.pathname === "/rest/v1/saved_items") return json([]);
  if (u.pathname === "/api/characters") return json({ characters: [{ id: E, name: "Elena", agency_names: ["Elena"] }] });
  if (u.pathname === "/api/saved/folders") return json(u.searchParams.get("only") === "holding" ? { holding: {} } : tree());
  if (u.pathname === "/api/saved/items" && req.method() === "GET") return json(listOf(u.searchParams.get("folder"), Number(u.searchParams.get("offset") ?? 0), Number(u.searchParams.get("limit") ?? 60)));
  // nothing is written by this walk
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
  await p.waitForSelector(".fd-tile");
  await p.waitForTimeout(900);
};
const shot = async (p: Page, n: string) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });
const tile = (p: Page, n: number) => p.locator(".fd-tile", { has: p.locator(`img[src*="/o/${n}."]`) }).first();
const lbOpen = (p: Page) => p.locator("[data-lightbox]").count();
const panel = (p: Page) => p.locator(".lb-panel").count();
// the panel's actions top to bottom: the buttons and links after the note, each as "<words> [<class>]"
const actions = (p: Page) =>
  p.locator(".lb-panel").evaluate((a: Element) =>
    [...a.querySelectorAll(":scope > button, :scope > a, :scope > div:not(.hd) > button")].map((e) => `${(e.textContent ?? "").replace(/\s+/g, " ").trim().replace(/ ?(PNG|MP4).*$/, "")} [${e.getAttribute("class")}]`),
  );
const openTile = async (p: Page, n: number) => {
  await tile(p, n).click();
  await p.waitForSelector("[data-lightbox]");
  await p.waitForTimeout(500);
};
const close = async (p: Page) => {
  await p.keyboard.press("Escape");
  await p.waitForTimeout(400);
};

for (const theme of ["dark", "light"]) {
  const page = await pageAt(1440, 1000);
  await open(page, theme);
  // 1 · a Studio try opens with Details, Open in Studio first and black, Download original outlined under it
  await openTile(page, 1);
  check(`1 ${theme}: the first open shows Details`, [await lbOpen(page), await panel(page)], [1, 1]);
  const a1: string[] = await actions(page);
  check(`1 ${theme}: Open in Studio is the first action, black; Download original next, outlined`, a1.slice(0, 2), ["Open in Studio [dl mk-man main]", "Download original [dl ol]"]);
  check(`1 ${theme}: Open in Studio goes to the try in the Studio`, await page.locator(".lb-panel [data-open-studio]").getAttribute("href"), `/studio?open=${runOf(1)}`);
  check(`1 ${theme}: one black action in the panel`, a1.filter((x) => / \[dl( mk-man main)?\]$/.test(x)).length, 1);
  await shot(page, `1-studio-try-${theme}-1440`);
  // 2 · Hide: gone while the Lightbox stays open (a step keeps it hidden) …
  await page.locator(".lb-panel .hide").click();
  await page.waitForTimeout(300);
  check(`2 ${theme}: Hide closes Details`, await panel(page), 0);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
  check(`2 ${theme}: a step keeps it closed while the Lightbox is open`, await panel(page), 0);
  // … and back on the next open
  await close(page);
  check(`2 ${theme}: Esc closes the Lightbox`, await lbOpen(page), 0);
  await openTile(page, 2);
  check(`2 ${theme}: the next open shows Details again`, await panel(page), 1);
  // 3 · i closes it; the next open shows it again
  await page.keyboard.press("i");
  await page.waitForTimeout(300);
  check(`3 ${theme}: i closes Details`, await panel(page), 0);
  await close(page);
  await openTile(page, 1);
  check(`3 ${theme}: the next open shows Details again`, await panel(page), 1);
  await close(page);
  // 4 · an upload (no Studio to open): Download original stays the black first action, no Open in Studio
  await openTile(page, UPLOAD);
  const a4: string[] = await actions(page);
  check(`4 ${theme}: an upload — Download original black and first, no Open in Studio`, [a4[0], await page.locator(".lb-panel [data-open-studio]").count()], ["Download original [dl]", 0]);
  await shot(page, `4-upload-${theme}-1440`);
  await close(page);
  await page.context().close();
}

// 5 · the phone: the details sheet (behind its button, as before) has Open in Studio first and black too
{
  const ph = await pageAt(390, 844, true);
  await open(ph);
  await tile(ph, 1).click();
  await ph.waitForSelector("[data-lightbox]");
  await ph.waitForTimeout(500);
  await ph.locator(`.plb-44[aria-label="Details"]`).click();
  await ph.waitForSelector(".plb-sheet");
  await ph.waitForTimeout(300);
  const sheet: string[] = await ph.locator(".plb-sheet").evaluate((s: Element) =>
    [...s.querySelectorAll(":scope > button, :scope > a")].map((e) => `${(e.textContent ?? "").replace(/\s+/g, " ").trim()} [${e.getAttribute("class")}]`),
  );
  check("5 the phone sheet: Open in Studio first and black, Download original outlined under it", sheet.slice(0, 2), ["Open in Studio [dl mk-man]", "Download original [dl ol]"]);
  check("5 the phone sheet: inside the screen", await ph.locator(".plb-sheet").evaluate((s: Element) => { const r = s.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5; }), true);
  await shot(ph, "5-phone-sheet-dark");
}

check("no error in the page", errors, []);
await browser.close();
console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
