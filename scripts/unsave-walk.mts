// UN1 (2026-12-17) — the one-click Unsave, in a real browser: the app's own FeedGrid (+ useSavedMarks, the Saved tree),
// the Studio's TileMarks in its tile, a Trending tile (TrendingReels), the Lightbox's Save to… row and the right-click
// menu, bundled by esbuild and driven by Playwright. Every request is answered here from fake data in memory
// (https://lab.test the app and its database, https://store.test our storage) — anything else is refused: no database,
// no storage, no network. Nothing is generated, nothing is spent.
//   Playwright is not one of the repo's packages: give it one that is installed, with its Chromium —
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/unsave-walk.mts [a folder for the screenshots]

import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, type Plugin } from "esbuild";
import sharp from "sharp";

const at = process.env.PLAYWRIGHT_CORE;
if (!at) {
  console.log("skipped: set PLAYWRIGHT_CORE to an installed playwright-core");
  process.exit(0);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- not a package of the repo: no types here
const { chromium } = createRequire(import.meta.url)(resolve(at)) as any;
const SHOTS = process.argv[2] ?? null;

const S = "https://store.test";
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const G1 = uid(7001), G2 = uid(7002), G3 = uid(7003);
const F_ARIA = uid(9001), F_PICKS = uid(9002);
const PIC = (g: string) => `${S}/generations/acc1/gen-${g}-0.png`;

const NAV = `
const go = (u) => { window.__went.push(u); };
export const usePathname = () => location.pathname;
export const useSearchParams = () => new URLSearchParams(location.search);
export const useRouter = () => ROUTER; const ROUTER = { push: go, replace: go, prefetch() {}, back() {}, refresh() {} };
export const useParams = () => ({}); export const redirect = go; export const notFound = () => {};
`;
const LINK = `import { createElement } from "react"; export default function Link({ href, prefetch, ...p }) { return createElement("a", { href, ...p }); }`;
const ENTRY = `
import { useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css"; import "@/components/contentMenu/contentMenu.css";
import "@/components/lightbox/lightbox.css"; import "@/components/feed/feed.css"; import "@/components/trending/trending.css";
import "@/components/saved/saved.css"; import "@/components/studio/play/play.css";
import FeedGrid from "@/components/feed/FeedGrid";
import TrendingReels from "@/components/trending/TrendingReels";
import { reelRowsOf, tileOf } from "@/components/trending/trendingModel";
import { TileMarks } from "@/components/studio/play/session/TileMarks";
import Lightbox from "@/components/lightbox/Lightbox";
import ContentMenu from "@/components/contentMenu/ContentMenu";
import { ToastHost } from "@/components/ui/feedback";
import { useSavedMarks, savedInOf } from "@/components/feed/useSavedMarks";
import { useSavedTree } from "@/components/saved/useSaved";
import { unsaveNow } from "@/components/saved/unsave";
window.__went = []; window.__opened = []; window.__studioUnsave = 0; window.__studioClick = 0; window.__trOpen = 0;
const job = (g) => ({ id: g, dbId: g, kind: "image", status: "done", params: {}, characterId: null });
const fitem = (g, n) => ({ key: g + "#1", job: job(g), k: 0, url: "${S}/generations/acc1/gen-" + g + "-0.png", video: false, still: null, ar: 9 / 16, ratio: "9:16", status: "done", seconds: 0, run: null, n, id: "r/" + n, names: [], at: Date.now(), name: "Seedream 5.5", workflowRef: null, raw: null });
const ITEMS = [fitem("${G1}", 1), fitem("${G2}", 2)];
const LB = ITEMS.map((it) => ({ key: it.key, url: it.url, video: false, id: it.id, name: "Seedream 5.5", ar: 9 / 16, ratio: "9:16", seconds: 0, sources: [], info: [], file: { type: "PNG" }, generated: true }));
function Feed() {
  const rows = useMemo(() => ITEMS.map((it) => it.job.dbId), []);
  const { marks } = useSavedMarks(rows);
  const tree = useSavedTree({ fresh: true });
  const savedIn = useMemo(() => savedInOf(marks, tree.folders), [marks, tree.folders]);
  const [open, setOpen] = useState(null);
  const onUnsave = useCallback((key) => void unsaveNow({ outputs: [key.split("#")[0]] }), []);
  const onQuick = useCallback(() => {}, []);
  return (
    <section className="wk-sec" data-sec="feed">
      <h3>All generations</h3>
      <div className="wk-feed"><FeedGrid sections={[{ key: "s", title: "", facts: "", items: ITEMS }]} shape="rows" size={2} phone={false} onOpen={setOpen} savedIn={savedIn} onQuickSave={onQuick} onUnsave={onUnsave} /></div>
      <Lightbox items={LB} openKey={open} onOpen={setOpen} variant="feed" characterHint={null} saved={{ target: "output" }} />
    </section>
  );
}
function Studio() {
  return (
    <section className="wk-sec st-play" data-sec="studio">
      <h3>Studio session</h3>
      <div className="bp-strip wk-strip">
        <button type="button" className="bp-try done" data-studio-tile onClick={() => window.__studioClick++}>
          <img src={"${S}/generations/acc1/gen-${G3}-0.png"} alt="" />
          <TileMarks k="t1" maker="daniel" picked={null} saved={["Aria / Generations"]} onUnsave={() => window.__studioUnsave++} />
        </button>
      </div>
    </section>
  );
}
const TR_ITEM = { id: "p1", type: "reel", network: "instagram", country: "FR", status: "todo", author_handle: "@anna", original_url: "", caption: null, tags: [], model: null, models: [], models_done: [], added_by: { id: "", name: "—" }, created_at: "2026-12-10T10:00:00.000Z", updated_at: "2026-12-10T10:00:00.000Z", saved: 2,
  media: [{ kind: "image", url: "${S}/trends/p1.jpg", poster_url: "${S}/trends/p1.jpg", width: 0, height: 0, duration_seconds: null, bytes: null, content_type: "image/jpeg" }] };
function Trend() {
  const [unsaved, setUnsaved] = useState(false);
  const items = useMemo(() => [{ ...TR_ITEM, saved: unsaved ? 0 : 2 }], [unsaved]);
  const rows = useMemo(() => reelRowsOf(items, [], [], []).map((r) => { const t = tileOf(r, null, []); return { id: r.item.id, t, media: r.item.media[0] }; }), [items]);
  const onUnsave = useCallback((id) => { window.__trUnsave = id; setUnsaved(true); }, []);
  const onOpen = useCallback(() => window.__trOpen++, []);
  return (
    <section className="wk-sec tr-root" data-sec="trending">
      <h3>Trending</h3>
      <div className="wk-tr"><TrendingReels rows={rows} cols={4} shape="rows" phone={false} openKey={null} onOpen={onOpen} onUnsave={onUnsave} mix={{ now: Date.now() }} /></div>
    </section>
  );
}
createRoot(document.getElementById("root")).render(<div className="st-app"><main className="wk"><Feed /><Studio /><Trend /></main><ContentMenu /><ToastHost /></div>);
`;
const PAGE_CSS = `
html,body,#root{min-height:100%;margin:0}
.wk{padding:16px 20px;display:flex;flex-direction:column;gap:18px}
.wk h3{margin:0 0 8px;font:600 14px/1.2 system-ui;color:var(--t1,#ddd)}
.wk-feed{width:420px}
.wk-strip{display:flex;gap:8px}
.wk-strip .bp-try{position:relative;width:110px;height:196px;padding:0;border:0;overflow:hidden;background:#333}
.wk-strip .bp-try img{width:100%;height:100%;object-fit:cover;display:block}
.wk-tr{width:600px}
`;
const stubs: Plugin = {
  name: "stubs",
  setup(b) {
    b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "nav", namespace: "stub" }));
    b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: a.path === "link" ? LINK : NAV, loader: "js", resolveDir: process.cwd() }));
    b.onResolve({ filter: /^(https?:|data:|\/)/ }, (a) => (a.kind === "url-token" ? { external: true } : undefined));
  },
};
const env = { NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "https://lab.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test", NEXT_PUBLIC_STORAGE_URL: S };
const out = await build({
  stdin: { contents: ENTRY, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, write: false, outdir: join(tmpdir(), "unsave-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.filter((f) => f.path.endsWith(".css")).map((f) => f.text).join("\n");
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="/a.css"><style>${PAGE_CSS}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake database ──
type Save = { id: string; folder_id: string; generation_id: string | null; item_id: string | null; media_index: number | null };
let saves: Save[] = [];
const trash = new Map<string, Save[]>();
const reset = () => {
  saves = [
    { id: "s1", folder_id: F_ARIA, generation_id: G1, item_id: null, media_index: null },
    { id: "s2", folder_id: F_PICKS, generation_id: G1, item_id: null, media_index: null },
    { id: "s3", folder_id: F_ARIA, generation_id: null, item_id: "p1", media_index: null },
  ];
  trash.clear();
};
const deletes: unknown[] = [];
const unknown: string[] = [];
const restores: string[][] = [];
const folder = (id: string, name: string, n: number) => ({ id, parent_id: null, name, sort: n, character_id: null, path: name, level: 1, own: 1, total: 1, outputs: 1, children: [] });
const pic = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="320"><rect width="180" height="320" fill="hsl(${(n * 47) % 360} 55% 55%)"/></svg>`;
const pngs = new Map<number, Buffer>();
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 97;
/** a PostgREST filter value: eq.X / in.(a,b) */
const pg = (v: string | null): string[] | null => (v === null ? null : v.startsWith("eq.") ? [v.slice(3)] : v.startsWith("in.(") ? v.slice(4, -1).split(",").map((x) => x.replace(/^"|"$/g, "")) : null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(b) });
  if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors, body: "" });
  if (u.host === "store.test") {
    const n = hash(u.pathname.replace(/^\/cdn-cgi\/image\/[^/]+/, ""));
    if (!pngs.has(n)) pngs.set(n, await sharp(Buffer.from(pic(n))).png().toBuffer());
    return route.fulfill({ contentType: "image/png", headers: cors, body: pngs.get(n) });
  }
  if (u.host !== "lab.test") return route.abort();
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (u.pathname === "/page") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  if (u.pathname === "/rest/v1/saved_items") {
    const g = pg(u.searchParams.get("generation_id"));
    const i = pg(u.searchParams.get("item_id"));
    return json(saves.filter((s) => (g ? !!s.generation_id && g.includes(s.generation_id) : true) && (i ? !!s.item_id && i.includes(s.item_id) : true)));
  }
  if (u.pathname === "/rest/v1/generations") {
    const ov = decodeURIComponent(u.searchParams.get("image_urls") ?? "");
    return json([G1, G2, G3].filter((g) => ov.includes(PIC(g))).map((g) => ({ id: g, image_urls: [PIC(g)] })));
  }
  if (u.pathname === "/rest/v1/characters") return json([]);
  if (u.pathname === "/rest/v1/character_assets") return json([]);
  if (u.pathname === "/api/saved/folders") return json({ folders: [folder(F_ARIA, "Aria", 0), folder(F_PICKS, "Picks", 1)], reels: 1, outputs: 1, folder_count: 2, trash: { count: 0, ready: true } });
  if (u.pathname === "/api/saved/items" && req.method() === "DELETE") {
    const b = req.postDataJSON() as { folder_id: string | null; ids?: string[]; generation_ids?: string[] };
    deletes.push(b);
    const posts = new Set((b.ids ?? []).map((x) => x.split("#")[0]));
    const gone = saves.filter((s) => (s.generation_id && (b.generation_ids ?? []).includes(s.generation_id)) || (s.item_id && posts.has(s.item_id)));
    saves = saves.filter((s) => !gone.includes(s));
    const tid = `t${trash.size + 1}`;
    if (gone.length) trash.set(tid, gone);
    await new Promise((r) => setTimeout(r, 200));
    return json({ removed: gone.length, ...(gone.length ? { trash: [tid] } : {}) });
  }
  if (u.pathname === "/api/trash/restore" && req.method() === "POST") {
    const ids = (req.postDataJSON() as { ids: string[] }).ids;
    restores.push(ids);
    for (const id of ids) saves.push(...(trash.get(id) ?? []));
    return json({ restored: ids.length, skipped: 0 });
  }
  if (u.pathname === "/api/media/ids") return json({ ids: {} });
  if (u.pathname === "/api/characters") return json({ characters: [] });
  if (u.pathname === "/api/run-tray") return json({ runs: [] });
  unknown.push(`${req.method()} ${u.pathname}`);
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
const browser = await chromium.launch({ headless: true });
const errors: string[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function newPage(width: number, height: number, theme: string): Promise<any> {
  reset();
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.route("**/*", answer);
  const p = await ctx.newPage();
  await p.addInitScript("window.__name = (f) => f");
  p.on("pageerror", (e: Error) => errors.push(e.message));
  p.on("console", (m: { type: () => string; text: () => string }) => m.type() === "error" && errors.push(m.text()));
  await p.goto(`https://lab.test/page?theme=${theme}`);
  await p.waitForSelector(".fd-tile");
  return p;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const opacity = (p: any, sel: string) => p.$eval(sel, (el: Element) => Number(getComputedStyle(el).opacity));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rightOf = (p: any, sel: string) => p.$eval(sel, (el: Element) => getComputedStyle(el).right);

for (const theme of ["light", "dark"]) {
  const p = await newPage(1440, 900, theme);
  const T1 = `.fd-tile[data-key="${G1}#1"]`, T2 = `.fd-tile[data-key="${G2}#1"]`;
  await p.waitForSelector(`${T1} .fd-svd`);
  check(`[${theme}] A1 the saved tile wears its tag (two folders: +1), the other none`, [await p.$eval(`${T1} .fd-svd`, (el: Element) => el.textContent), !!(await p.$(`${T2} .fd-svd`))], ["Aria· +1", false]);
  check(`[${theme}] A2 at rest the Unsave square is hidden, the tag in the corner`, [await opacity(p, `${T1} .fd-unsave`), await rightOf(p, `${T1} .fd-svd`)], [0, "7px"]);
  await p.hover(T1);
  await p.waitForTimeout(200);
  check(`[${theme}] A3 on hover: the Unsave square shows, the tag steps left beside it`, [await opacity(p, `${T1} .fd-unsave`), await rightOf(p, `${T1} .fd-svd`)], [1, "31px"]);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/unsave-feed-hover-${theme}.png`, clip: { x: 0, y: 0, width: 520, height: 440 } });
  await p.hover(T2);
  await p.waitForTimeout(200);
  check(`[${theme}] A4 an unsaved tile: the quick Save on hover, no Unsave`, [await opacity(p, `${T2} .fd-qsave`), !!(await p.$(`${T2} .fd-unsave`))], [1, false]);
  await p.hover(T1);
  await p.waitForTimeout(150);
  await p.click(`${T1} .fd-unsave`);
  await p.waitForTimeout(80);
  check(`[${theme}] A5 one click: the tag goes at once (before the answer), the Lightbox stays shut`, [!!(await p.$(`${T1} .fd-svd`)), !!(await p.$("[data-lightbox]"))], [false, false]);
  await p.waitForSelector("text=Unsaved");
  check(`[${theme}] A6 the write: every folder (folder_id null), this row; the toast "Unsaved" with Undo`, [deletes[deletes.length - 1], !!(await p.$("text=Undo"))], [{ folder_id: null, generation_ids: [G1] }, true]);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/unsave-feed-toast-${theme}.png` });
  await p.waitForTimeout(400);
  check(`[${theme}] A7 the re-read keeps it unsaved`, !!(await p.$(`${T1} .fd-svd`)), false);
  await p.click("text=Undo");
  await p.waitForSelector(`${T1} .fd-svd`);
  check(`[${theme}] A8 Undo: the pointers come back from Trash, the tag again (no reload)`, [restores[restores.length - 1], await p.$eval(`${T1} .fd-svd`, (el: Element) => el.textContent)], [["t1"], "Aria· +1"]);

  // B the Studio's session tile
  await p.hover("[data-studio-tile]");
  await p.waitForTimeout(200);
  check(`[${theme}] B1 Studio tile on hover: the Unsave square shows, the tag steps left`, [await opacity(p, "[data-studio-tile] .st-unsave"), await rightOf(p, "[data-studio-tile] .st-svd")], [1, "28px"]);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/unsave-studio-hover-${theme}.png`, clip: { x: 0, y: 440, width: 400, height: 260 } });
  await p.click("[data-studio-tile] .st-unsave");
  check(`[${theme}] B2 its press unsaves, never the tile's own click`, await p.evaluate(() => [(window as unknown as { __studioUnsave: number }).__studioUnsave, (window as unknown as { __studioClick: number }).__studioClick]), [1, 0]);

  // C a Trending tile
  const TR = `.tr-tile[data-id="p1"]`;
  await p.waitForSelector(`${TR} .tr-bm`);
  await p.hover(TR);
  await p.waitForTimeout(200);
  check(`[${theme}] C1 a saved Trending tile on hover: the Unsave square over its bookmark`, await opacity(p, `${TR} .tr-unsave`), 1);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/unsave-trending-hover-${theme}.png`, clip: { x: 0, y: 640, width: 640, height: 260 } });
  await p.click(`${TR} .tr-unsave`);
  await p.waitForTimeout(100);
  check(`[${theme}] C2 its press unsaves (the page drops the bookmark), never opens`, [await p.evaluate(() => (window as unknown as { __trUnsave: string }).__trUnsave), await p.evaluate(() => (window as unknown as { __trOpen: number }).__trOpen), !!(await p.$(`${TR} .tr-bm`)), !!(await p.$(`${TR} .tr-unsave`))], ["p1", 0, false, false]);

  // D the Lightbox: Save to… and Unsave beside it once it is saved
  await p.click(`${T1} .fd-media`);
  await p.waitForSelector("[data-save-to]");
  await p.waitForSelector("[data-lightbox] .svd-unsave");
  check(`[${theme}] D1 the Lightbox on a saved output: Save to… and Unsave`, [!!(await p.$("[data-save-to]")), await p.$eval("[data-lightbox] .svd-unsave", (el: Element) => el.textContent)], [true, "Unsave"]);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/unsave-lightbox-${theme}.png` });
  const before = deletes.length;
  await p.click("[data-lightbox] .svd-unsave");
  await p.waitForTimeout(400);
  check(`[${theme}] D2 its press: every folder, this row; the button goes`, [deletes.length - before, deletes[deletes.length - 1], !!(await p.$("[data-lightbox] .svd-unsave"))], [1, { folder_id: null, generation_ids: [G1] }, false]);
  await p.keyboard.press("ArrowRight");
  await p.waitForTimeout(400);
  check(`[${theme}] D3 the next output (not saved): Save to… alone`, [!!(await p.$("[data-save-to]")), !!(await p.$("[data-lightbox] .svd-unsave"))], [true, false]);
  await p.keyboard.press("Escape");
  await p.waitForTimeout(200);

  // E the right-click menu
  reset();
  await p.click(`${T1} .fd-media`, { button: "right" });
  await p.waitForSelector('[data-cm="unsave"]');
  check(`[${theme}] E1 a right-click on a saved output: Unsave right after Save to…`, await p.$$eval(".cm-menu [data-cm]", (els: Element[]) => els.map((e) => e.getAttribute("data-cm")).filter((k) => k === "save" || k === "unsave")), ["save", "unsave"]);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/unsave-menu-${theme}.png` });
  const b2 = deletes.length;
  await p.click('[data-cm="unsave"]');
  await p.waitForTimeout(400);
  check(`[${theme}] E2 its press: every folder, this row`, [deletes.length - b2, deletes[deletes.length - 1]], [1, { folder_id: null, generation_ids: [G1] }]);
  await p.click(`${T2} .fd-media`, { button: "right" });
  await p.waitForSelector('[data-cm="save"]');
  await p.waitForTimeout(400);
  check(`[${theme}] E3 a right-click on an unsaved output: Save to…, no Unsave`, !!(await p.$('[data-cm="unsave"]')), false);
  await p.keyboard.press("Escape");
  await p.context().close();
}
// the phone width: no hover squares (the Lightbox's Unsave)
{
  const p = await newPage(390, 844, "light");
  await p.waitForSelector(`.fd-tile[data-key="${G1}#1"] .fd-svd`);
  check("[390] F1 the page draws at the phone's width (the tiles, the saved tag)", !!(await p.$(`.fd-tile[data-key="${G1}#1"] .fd-svd`)), true);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/unsave-390.png` });
  await p.context().close();
}
console.log("asked of the fake app and not answered:", [...new Set(unknown)].join(", ") || "none");
check("no page errors, no console errors", errors, []);
await browser.close();
console.log(`unsave walk: ${pass}/${pass + fail}${fail ? " — FAILED" : " OK"}`);
process.exit(fail ? 1 : 0);
