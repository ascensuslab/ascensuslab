// CX1 (2026-12-17) — the right-click menu on content, in a real browser: the app's own ContentMenu, Lightbox, ClipPaste and
// the Studio bar's BarProvider bundled by esbuild and driven by Playwright. The pages are small stand-ins (a grid of tiles
// with the real Lightbox, as every page has one; a tile with no Lightbox; things that are not content); every request is
// answered here from fake data in memory (https://lab.test the app, https://store.test our storage) — anything else is
// refused: no database, no storage, no network. Nothing is generated.
//   Playwright is not one of the repo's packages: give it one that is installed, with its Chromium —
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/content-menu-walk.mts [a folder for the screenshots]

import { readFileSync } from "node:fs";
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
const ARIA = uid(8001), ELENA = uid(8002);
const G1 = uid(7001), G2 = uid(7002), G3 = uid(7003);
const PIC1 = `${S}/generations/acc1/gen-${G1}-0.png`;
const PIC2 = `${S}/generations/acc1/gen-${G2}-0.png`;
const REEL = `${S}/generations/acc1/reel-${G3}.mp4`;
const LONE = `${S}/uploads/acc1/lone.png`;

// ── the pages ──
const NAV = `
import { useMemo, useSyncExternalStore } from "react";
const subs = new Set();
for (const k of ["pushState", "replaceState"]) { const f = history[k].bind(history); history[k] = (...a) => { f(...a); subs.forEach((s) => s()); }; }
const useUrl = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => location.href);
export const usePathname = () => (useUrl(), location.pathname);
export const useSearchParams = () => { const u = useUrl(); return useMemo(() => new URL(u).searchParams, [u]); };
const go = (u) => { window.__went.push(u); };
export const useRouter = () => ROUTER; const ROUTER = { push: go, replace: go, prefetch() {}, back() {}, refresh() {} };
export const useParams = () => ({}); export const redirect = go; export const notFound = () => {};
`;
const LINK = `import { createElement } from "react"; export default function Link({ href, prefetch, ...p }) { return createElement("a", { href, ...p }); }`;
const ENTRY = `
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css"; import "@/components/contentMenu/contentMenu.css";
import "@/components/lightbox/lightbox.css"; import "@/components/videoEditor/retouch.css";
import Lightbox from "@/components/lightbox/Lightbox";
import ContentMenu from "@/components/contentMenu/ContentMenu";
import ClipPaste from "@/components/contentMenu/ClipPaste";
import { BarProvider, useBar, useBarPlace } from "@/components/studio/play/source/useBar";
import { ToastHost } from "@/components/ui/feedback";
import { thumbUrl } from "@/lib/thumb";
window.__went = []; window.__put = []; window.__lone = 0;
const base = { ar: 9 / 16, ratio: "9:16", seconds: 0, sources: [], info: [{ label: "Model", value: "Seedream 5.5" }] };
const FEED = [
  { ...base, key: "${G1}#1", url: "${PIC1}", video: false, id: "a1", name: "Seedream 5.5", file: { type: "PNG" }, generated: true, link: { href: "/runs/r1" }, studio: { href: "/studio/image?row=${G1}", hint: "" } },
  { ...base, key: "${G2}#1", url: "${PIC2}", video: false, id: "a2", name: "Seedream 5.5", file: { type: "PNG" }, generated: true },
  { ...base, key: "${G3}#1", url: "${REEL}", video: true, seconds: 5, id: "a3", name: "Wan 3.0", file: { type: "MP4" }, generated: true },
];
const TREND = [0, 1, 2].map((n) => ({ ...base, key: "p1#" + (n + 1), url: "${S}/trends/profiles/ig_anna/posts/p1_" + n + ".jpg", video: false, id: "p1", dbId: "p1#" + (n + 1), name: "@anna", sub: "On Trending", file: { type: "JPG" }, post: { id: "p1", index: n, of: 3 }, link: { href: "https://instagram.test/p/p1", external: true } }));
const trendBar = (it) => ({ from: "trending", t: { id: it.post.id, slide: it.post.index, kind: "image", handle: "anna", poster: null, seconds: null, slides: it.post.of } });
function Tile({ it, onOpen, on }) {
  return (
    <button type="button" className={"wk-tile" + (on ? " on" : "")} data-tile={it.key} onClick={onOpen}>
      {it.video ? <video src={it.url.replace(/\\.mp4$/, "_p.mp4")} poster={it.url + ".poster.jpg"} muted playsInline /> : <img src={thumbUrl(it.url, 400)} alt="" />}
    </button>
  );
}
function Grid({ title, items, variant, hint, content, select }) {
  const [open, setOpen] = useState(null);
  const [sel, setSel] = useState(null);
  const pick = (k) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const c = content && { ...content, picked: () => (sel ? items.filter((it) => sel.includes(it.key)).map((it) => ({ bar: content.barOf(it), still: it.url, label: it.name })) : null) };
  return (
    <section className="wk-sec" data-sec={variant}>
      <h3>{title} {select ? <button type="button" data-select onClick={() => setSel((s) => (s ? null : []))}>{sel ? "Done" : "Select"}</button> : null}</h3>
      <div className="wk-grid">{items.map((it) => <Tile key={it.key} it={it} on={sel?.includes(it.key)} onOpen={() => (sel ? pick(it.key) : setOpen(it.key))} />)}</div>
      <Lightbox items={items} openKey={open} onOpen={setOpen} variant={variant} characterHint={hint} content={c || undefined} />
    </section>
  );
}
function Pages() {
  return (
    <main className="wk">
      <Grid title="All generations" items={FEED} variant="feed" hint={null} />
      <Grid title="Trending" items={TREND} variant="trending" hint={null} content={{ barOf: trendBar }} select />
      <section className="wk-sec">
        <h3>Not content</h3>
        <div className="wk-grid">
          <button type="button" className="wk-tile" data-lone onClick={() => window.__lone++}><img src={thumbUrl("${LONE}", 400)} alt="" /></button>
          <div className="wk-tile" data-foreign><img src="https://other.test/x.png" alt="" /></div>
          <div className="wk-tile" data-own-menu onContextMenu={(e) => e.preventDefault()}><img src={thumbUrl("${PIC2}", 400)} alt="" /></div>
          <p className="wk-words" data-words>Some words about her, not a picture.</p>
          <div className="wk-av" data-avatar><img src={thumbUrl("${PIC1}", 64)} alt="" /></div>
          <input data-field defaultValue="a field" />
        </div>
      </section>
    </main>
  );
}
function Bar() {
  const { barProps } = useBar();
  const [got, setGot] = useState(0);
  useBarPlace({ id: "pics", order: 0, many: true, accepts: () => ({ ok: true, as: "as-is" }), put: (pic) => { window.__put.push(pic.url); setGot((n) => n + 1); } });
  return <div className="wk-bar" data-bar {...barProps}><b>The bar</b><span data-got>{got} in</span></div>;
}
function Studio() {
  return (
    <BarProvider phone={window.innerWidth < 700}>
      <header className="wk-head"><b>Studio</b><span className="bp-next"><ClipPaste /></span></header>
      <Bar />
      <main className="wk"><Grid title="Your tries" items={FEED} variant="feed" hint={null} /></main>
    </BarProvider>
  );
}
const studio = location.pathname.startsWith("/studio");
createRoot(document.getElementById("root")).render(<div className="st-app">{studio ? <Studio /> : <Pages />}<ContentMenu /><ToastHost /></div>);
`;
const PAGE_CSS = `
html,body,#root{min-height:100%;margin:0}
.wk{padding:16px 20px;display:flex;flex-direction:column;gap:18px}
.wk h3{margin:0 0 8px;font:600 14px/1.2 system-ui;color:var(--t1,#ddd);display:flex;gap:10px;align-items:center}
.wk-grid{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-start}
.wk-tile{width:120px;height:213px;padding:0;border:0;border-radius:10px;overflow:hidden;background:#333;cursor:pointer;display:block}
.wk-tile.on{outline:3px solid #4a8}
.wk-tile img,.wk-tile video{width:100%;height:100%;object-fit:cover;display:block}
.wk-words{width:160px;font:14px system-ui;color:var(--t1,#ddd)}
.wk-av img{width:32px;height:32px;border-radius:50%}
.wk-head{display:flex;justify-content:space-between;align-items:center;padding:10px 20px;font:600 15px system-ui;color:var(--t1,#ddd)}
.wk-head .bp-next{display:flex;gap:8px}
.wk-bar{margin:0 20px;padding:14px;border:1px dashed #888;border-radius:12px;color:var(--t1,#ddd);font:13px system-ui;display:flex;gap:12px}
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
  bundle: true, write: false, outdir: join(tmpdir(), "content-menu-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.filter((f) => f.path.endsWith(".css")).map((f) => f.text).join("\n");
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="/a.css"><style>${PAGE_CSS}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data ──
const EDITOR = readFileSync("public/vendor/photo-editor.js", "utf8");
const pic = (n: number, w = 90, h = 160) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="hsl(${(n * 47) % 360} 55% 55%)"/><text x="${w / 2}" y="${h / 2 + 10}" font-size="${Math.round(w / 3)}" text-anchor="middle" fill="#fff">${n}</text></svg>`;
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 97;
const assets: { characterId: string; role: string; copyFrom: string }[] = [];
const savedAsked: string[][] = [];
const copies: number[][] = [];
const asked: string[] = [];
const pngs = new Map<number, Buffer>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const cors = { "access-control-allow-origin": "*" };
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(b) });
  if (u.host === "store.test" || u.host === "other.test") {
    if (/\.(mp4|webm)$/.test(u.pathname)) return route.fulfill({ status: 404, headers: cors, body: "" });
    // a real PNG (the Lightbox's editor decodes the file itself), one per picture
    const n = hash(u.pathname.replace(/^\/cdn-cgi\/image\/[^/]+/, ""));
    if (!pngs.has(n)) pngs.set(n, await sharp(Buffer.from(pic(n, 360, 640))).png().toBuffer());
    return route.fulfill({ contentType: "image/png", headers: cors, body: pngs.get(n) });
  }
  if (u.host !== "lab.test") return route.abort();
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (u.pathname === "/page" || u.pathname === "/studio") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  if (u.pathname === "/vendor/photo-editor.js") return route.fulfill({ contentType: "text/javascript", body: EDITOR });
  asked.push(`${req.method()} ${u.pathname}`);
  if (u.pathname === "/api/characters") return json({ characters: [{ id: ARIA, name: "Aria", agency_names: ["Aria"] }, { id: ELENA, name: "Elena", agency_names: ["Elena"] }] });
  if (u.pathname === "/api/media/ids") {
    const urls: string[] = req.postDataJSON()?.urls ?? [];
    return json({ ids: Object.fromEntries(urls.map((x) => [x, x === PIC1 ? `${G1}` : x === REEL ? `${G3}` : `f-${hash(x)}`])) });
  }
  if (u.pathname === "/rest/v1/characters") return json([{ id: ARIA, name: "Aria", avatar_url: `${S}/characters/acc1/${ARIA}/face.png`, retired: null }, { id: ELENA, name: "Elena", avatar_url: null, retired: null }]);
  if (u.pathname === "/rest/v1/generations") {
    const q = decodeURIComponent(u.search);
    return json(q.includes(PIC1) ? [{ image_urls: [PIC1], character_id: ARIA, cids: null, rc: null }] : []);
  }
  if (u.pathname === "/rest/v1/character_assets") return json([]);
  if (u.pathname === "/api/characters/assets" && req.method() === "POST") {
    assets.push(req.postDataJSON());
    await new Promise((r) => setTimeout(r, 150));
    return json({ ok: true });
  }
  if (u.pathname === "/api/saved/outputs" && req.method() === "POST") {
    const urls: string[] = req.postDataJSON()?.urls ?? [];
    savedAsked.push(urls);
    return json({ rows: urls.filter((x) => x.includes("/generations/")).map(() => G1), missing: [], home: null });
  }
  if (u.pathname === "/api/saved/folders") return json(u.searchParams.get("only") === "holding" ? { holding: {} } : { folders: [{ id: uid(9001), parent_id: null, name: "Aria", sort: 0, character_id: ARIA, path: "Aria", level: 1, count: 3, total: 3, outputs: 0, children: [] }], reels: 3, outputs: 0, folder_count: 1, trash: { count: 0, ready: true } });
  if (u.pathname === "/api/trending/copy" && req.method() === "POST") {
    const b = req.postDataJSON();
    copies.push(b.media);
    return json({ files: [{ url: `${S}/uploads/acc1/trending/p1-${b.media[0]}.jpg` }] });
  }
  if (u.pathname === "/api/run-tray") return json({ runs: [] });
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
let ctx: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function newPage(width: number, height: number): Promise<any> {
  if (!ctx) {
    ctx = await browser.newContext({ viewport: { width, height }, permissions: ["clipboard-read", "clipboard-write"] });
    await ctx.route("**/*", answer);
  }
  const p = await ctx.newPage();
  await p.setViewportSize({ width, height });
  // tsx keeps the names of the functions written inside page.evaluate (esbuild's __name): the page gets the helper
  await p.addInitScript("window.__name = (f) => f");
  p.on("pageerror", (e: Error) => errors.push(e.message));
  p.on("console", (m: { type: () => string; text: () => string }) => m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text()) && errors.push(m.text()));
  return p;
}
let page = await newPage(1440, 900);
const wait = (ms: number) => page.waitForTimeout(ms);
const shot = async (n: string) => SHOTS && page.screenshot({ path: join(SHOTS, `${n}.png`) });
const go = async (path: string, theme = "dark") => {
  await page.goto(`https://lab.test${path}?theme=${theme}`);
  await page.waitForSelector(".wk-tile img");
  await wait(400);
};
/** a right-click at the middle of `sel` (as a mouse does: down, up, contextmenu); `shift` held */
const rightClick = async (sel: string, shift = false) => {
  const box = await page.locator(sel).first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  if (shift) await page.keyboard.down("Shift");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
  if (shift) await page.keyboard.up("Shift");
  await wait(350);
};
type Menu = { head: string | null; kind: string | null; rows: string[]; words: string[] } | null;
const menu = (): Promise<Menu> =>
  page.evaluate(() => {
    const m = document.querySelector(".cm-menu");
    if (!m) return null;
    return {
      head: (m.querySelector(".ctx-head .n") as HTMLElement | null)?.innerText ?? null,
      kind: (m.querySelector(".ctx-head .ctx-st") as HTMLElement | null)?.innerText ?? null,
      rows: [...m.querySelectorAll("[data-cm]")].map((r) => (r as HTMLElement).dataset.cm),
      words: [...m.querySelectorAll("[data-cm] .n")].map((r) => (r as HTMLElement).innerText),
    };
  });
const row = async (k: string) => {
  await page.locator(`.cm-menu [data-cm="${k}"]`).first().click();
  await wait(350);
};
const closeMenu = async () => {
  await page.keyboard.press("Escape");
  await wait(200);
};
const toasts = (): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll(".rs-toast")].map((t) => (t as HTMLElement).innerText.replace(/\s+/g, " ").trim()));
const clip = () => page.evaluate(() => JSON.parse(localStorage.getItem("ascensus:clip:v1") ?? "null"));
/** the last right-click's fate: did the page (or the menu) keep the browser's menu from showing */
const watchMenuEvent = () => page.evaluate(() => {
  const w = window as unknown as { __kept: boolean | null };
  w.__kept = null;
  document.addEventListener("contextmenu", (e) => setTimeout(() => (w.__kept = e.defaultPrevented)), { capture: true, once: true });
});
const kept = () => page.evaluate(() => (window as unknown as { __kept: boolean | null }).__kept);

// 1 — a picture in All generations: the menu, her candid photos (the row that made it: Aria)
await go("/page");
await rightClick(`[data-sec="feed"] [data-tile="${G1}#1"]`);
await wait(300);
check("1 our picture: the rows", (await menu())?.rows, ["open", "edit", "copy", "save", "candid", "candid-pick", "download", "copy-id", "copy-link", "new-tab", "run", "studio"]);
check("1 the header names it, and her row names Aria", [(await menu())?.head, (await menu())?.kind, (await menu())?.words.find((w) => /candid/.test(w))], ["Seedream 5.5", "Picture", "Add to Aria’s candid photos"]);
await shot("1-menu-dark-1440");
await row("candid");
await wait(300);
check("1 Add to Aria's candid photos: a copy asked for, by its file", assets, [{ characterId: ARIA, role: "candid", copyFrom: PIC1 }]);
check("1 the toast says so", (await toasts()).some((t) => t.includes("Added to Aria’s candid photos")), true);
// another character's, from the section
await rightClick(`[data-sec="feed"] [data-tile="${G1}#1"]`);
await wait(300);
await row("candid-pick");
check("1 the section lists the others (Elena)", await page.evaluate(() => [...document.querySelectorAll(".cm-menu [data-cm-her]")].map((b) => (b as HTMLElement).innerText.trim())), ["Elena"]);
await shot("1-candid-pick-dark-1440");
await page.locator(`.cm-menu [data-cm-her="${ELENA}"]`).click();
await wait(400);
check("1 Elena's candid photos asked for", assets.map((a) => a.characterId), [ARIA, ELENA]);

// 2 — Copy: the clip holds it; a second Copy replaces it; Copy ID; Copy link
await rightClick(`[data-sec="feed"] [data-tile="${G1}#1"]`);
await row("copy");
check("2 Copy: the clip holds the picture, as the bar takes it", (await clip())?.items.map((i: { bar: { from: string; pic: { url: string; kind: string; from: string } } }) => [i.bar.from, i.bar.pic.url, i.bar.pic.kind, i.bar.pic.from]), [["pic", PIC1, "image", "Copied"]]);
check("2 the toast: Copied 1 picture · Open the Studio", (await toasts()).some((t) => t.includes("Copied 1 picture") && t.includes("Open the Studio")), true);
await shot("2-copied-dark-1440");
await rightClick(`[data-sec="feed"] [data-tile="${G3}#1"]`);
check("2 our video (its preview and still on the tile): the Lightbox's item, a video", [(await menu())?.head, (await menu())?.kind, (await menu())?.rows], ["Wan 3.0", "Video", ["open", "edit", "copy", "save", "download", "copy-id", "copy-link", "new-tab"]]);
await row("copy");
check("2 a second Copy replaces the clip", (await clip())?.items.map((i: { bar: { pic: { url: string; kind: string } } }) => [i.bar.pic.url, i.bar.pic.kind]), [[REEL, "video"]]);
await rightClick(`[data-sec="feed"] [data-tile="${G1}#1"]`);
await row("copy-id");
await wait(300);
check("2 Copy ID: the row's id on the clipboard", await page.evaluate(() => navigator.clipboard.readText()), G1);
await rightClick(`[data-sec="feed"] [data-tile="${G1}#1"]`);
await row("copy-link");
check("2 Copy link: the original's address (no resize prefix)", await page.evaluate(() => navigator.clipboard.readText()), PIC1);
await rightClick(`[data-sec="feed"] [data-tile="${G1}#1"]`);
await row("run");
check("2 Open its run goes to the run", await page.evaluate(() => (window as unknown as { __went: string[] }).__went.at(-1)), "/runs/r1");

// 3 — Save to…: the folder picker for our generation
await rightClick(`[data-sec="feed"] [data-tile="${G2}#1"]`);
await row("save");
await wait(400);
check("3 Save to… asks Saved for its row, then the picker opens", [savedAsked, await page.locator(".svd-pop").count()], [[[PIC2]], 1]);
await shot("3-save-picker-dark-1440");
await page.keyboard.press("Escape");
await wait(300);

// 4 — Edit: the Lightbox opens on it, in its editor; on the open stage, no Open
await page.evaluate(() => document.querySelector(".svd-pop") && (document.body.click(), 0));
await page.goto("https://lab.test/page?theme=dark");
await page.waitForSelector(".wk-tile img");
await wait(300);
await rightClick(`[data-sec="feed"] [data-tile="${G2}#1"]`);
await row("edit");
await wait(800);
check("4 Edit: the Lightbox open, its editor on", [await page.locator("[data-lightbox]").count() > 0, await page.locator("[data-rt-cancel]").count() > 0], [true, true]);
await shot("4-edit-dark-1440");
await page.locator("[data-rt-cancel]").first().click();
await wait(300);
const stage = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll("[data-lightbox] img")].map((i) => i.getBoundingClientRect()).filter((r) => r.width > 200);
  const r = imgs.sort((a, b) => b.width * b.height - a.width * a.height)[0];
  return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
});
if (stage) {
  await page.mouse.click(stage.x, stage.y, { button: "right" });
  await wait(350);
}
check("4 on the open Lightbox's stage: no Open, Edit stays", (await menu())?.rows.slice(0, 3), ["edit", "copy", "save"]);
await shot("4-stage-menu-dark-1440");
await closeMenu();
await page.keyboard.press("Escape");
await wait(300);

// 5 — Trending: a slide of a post — Save (the post's picker, this slide), no Edit / candid, the original post
await page.goto("https://lab.test/page?theme=dark");
await page.waitForSelector(".wk-tile img");
await wait(300);
await rightClick(`[data-sec="trending"] [data-tile="p1#2"]`);
check("5 a Trending slide: the rows", (await menu())?.rows, ["open", "copy", "save", "download", "copy-id", "copy-link", "new-tab", "post"]);
await row("copy");
check("5 Copy keeps the post's slide (brought over at the paste, never the agency file)", (await clip())?.items.map((i: { bar: { from: string; t: { id: string; slide: number; slides: number } } }) => [i.bar.from, i.bar.t.id, i.bar.t.slide, i.bar.t.slides]), [["trending", "p1", 1, 3]]);
await rightClick(`[data-sec="trending"] [data-tile="p1#2"]`);
await row("save");
await wait(400);
check("5 Save to… on a slide: the picker, without asking Saved for a row", [await page.locator(".svd-pop").count(), savedAsked.length], [1, 1]);
await page.keyboard.press("Escape");
await wait(300);

// 6 — Select mode: Copy N selected
await page.goto("https://lab.test/page?theme=dark");
await page.waitForSelector(".wk-tile img");
await wait(300);
await page.locator(`[data-sec="trending"] [data-select]`).click();
await page.locator(`[data-sec="trending"] [data-tile="p1#1"]`).click();
await page.locator(`[data-sec="trending"] [data-tile="p1#3"]`).click();
await rightClick(`[data-sec="trending"] [data-tile="p1#3"]`);
check("6 Select mode: Copy 2 selected first, no Open", [(await menu())?.rows.slice(0, 2), (await menu())?.words[0]], [["copy-picked", "copy"], "Copy 2 selected"]);
await shot("6-select-dark-1440");
await row("copy-picked");
check("6 the clip holds both, in the grid's order", (await clip())?.items.map((i: { bar: { t: { slide: number } } }) => i.bar.t.slide), [0, 2]);
check("6 the toast: Copied 2 pictures", (await toasts()).some((t) => t.includes("Copied 2 pictures")), true);

// 7 — what is not content keeps the browser's menu
await page.goto("https://lab.test/page?theme=dark");
await page.waitForSelector(".wk-tile img");
await wait(300);
for (const [name, sel, shift, want] of [
  ["a picture of another site", "[data-foreign]", false, false],
  ["words", "[data-words]", false, false],
  ["a 32 px avatar", "[data-avatar]", false, false],
  ["a field", "[data-field]", false, false],
  ["Shift + right-click on our picture", `[data-sec="feed"] [data-tile="${G1}#1"]`, true, false],
  ["a tile with its own right-click", "[data-own-menu]", false, true],
] as const) {
  await watchMenuEvent();
  await rightClick(sel, shift);
  check(`7 ${name}: no menu of ours${want ? " (the page's own kept it)" : ", the browser's stays"}`, [await menu(), await kept()], [null, want]);
}
// a touch hold is the page's
await page.evaluate((sel: string) => {
  const el = document.querySelector(sel)!;
  const r = el.getBoundingClientRect();
  const at = { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true };
  el.dispatchEvent(new PointerEvent("pointerdown", { ...at, pointerType: "touch" }));
  el.dispatchEvent(new MouseEvent("contextmenu", at));
}, `[data-sec="feed"] [data-tile="${G1}#1"]`);
await wait(300);
check("7 a touch hold: no menu", await menu(), null);
await page.mouse.move(5, 5);
await page.mouse.down();
await page.mouse.up();
// a tile with no Lightbox: the file alone; Open is the tile's own click
await rightClick("[data-lone]");
check("7 our file with no Lightbox: the rows", (await menu())?.rows, ["open", "edit", "copy", "save", "candid-pick", "download", "copy-id", "copy-link", "new-tab"]);
await row("open");
check("7 its Open is the tile's own click", await page.evaluate(() => (window as unknown as { __lone: number }).__lone), 1);

// 8 — light, and the phone's width (a mouse on a narrow window: the menu stays on screen)
await page.goto("https://lab.test/page?theme=light");
await page.waitForSelector(".wk-tile img");
await wait(300);
await rightClick(`[data-sec="feed"] [data-tile="${G1}#1"]`);
check("8 light: the menu", (await menu())?.rows.length, 12);
await shot("8-menu-light-1440");
await closeMenu();
await page.close();
page = await newPage(390, 844);
await go("/page");
await rightClick(`[data-sec="feed"] [data-tile="${G2}#1"]`);
const fits = await page.evaluate(() => {
  const r = document.querySelector(".cm-menu")!.getBoundingClientRect();
  return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
});
check("8 390 wide: the menu opens and stays inside the screen", [!!(await menu()), fits], [true, true]);
await shot("8-menu-dark-390");
await closeMenu();
await page.close();

// 9 — the Studio: the clip (Select's 2 slides) pasted with ⌘V; Put in the bar; Paste; ×
page = await newPage(1440, 900);
await page.goto("https://lab.test/page?theme=dark");
await page.waitForSelector(".wk-tile img");
await wait(300);
await page.locator(`[data-sec="trending"] [data-select]`).click();
await page.locator(`[data-sec="trending"] [data-tile="p1#1"]`).click();
await page.locator(`[data-sec="trending"] [data-tile="p1#2"]`).click();
await rightClick(`[data-sec="trending"] [data-tile="p1#2"]`);
await row("copy-picked");
await go("/studio");
check("9 the Studio's title row: Paste 2 pictures", await page.evaluate(() => (document.querySelector("[data-clip-paste]") as HTMLElement | null)?.innerText.replace(/\s+/g, " ").trim() ?? null), "Paste 2 pictures");
await shot("9-studio-clip-dark-1440");
await page.mouse.click(700, 600);
await page.keyboard.press("Control+V");
await wait(900);
check("9 ⌘V: both brought over (the post's slides 0 and 1) and in the bar, in order", [copies, await page.evaluate(() => (window as unknown as { __put: string[] }).__put)], [[[0], [1]], [`${S}/uploads/acc1/trending/p1-0.jpg`, `${S}/uploads/acc1/trending/p1-1.jpg`]]);
await page.locator("input, textarea").count();
await rightClick(`[data-tile="${G1}#1"]`);
check("9 in the Studio: Put in the bar first among the copy rows", (await menu())?.rows.slice(2, 4), ["put", "copy"]);
await shot("9-studio-menu-dark-1440");
await row("put");
await wait(400);
check("9 Put in the bar lands it", (await page.evaluate(() => (window as unknown as { __put: string[] }).__put)).at(-1), PIC1);
await rightClick(`[data-tile="${G2}#1"]`);
await row("copy");
check("9 a Copy in the Studio: its toast says ⌘V, no link out", (await toasts()).some((t) => t.includes("Press ⌘V") && !t.includes("Open the Studio")), true);
await page.locator("[data-clip-paste]").click();
await wait(400);
check("9 Paste lands the clip", (await page.evaluate(() => (window as unknown as { __put: string[] }).__put)).at(-1), PIC2);
await page.locator("[data-clip-clear]").click();
await wait(200);
check("9 × clears the clip: the button goes", [await page.locator("[data-clip-paste]").count(), await clip()], [0, null]);
await page.goto("https://lab.test/studio?theme=light");
await page.waitForSelector(".wk-tile img");
await rightClick(`[data-tile="${G1}#1"]`);
await row("copy");
await shot("9-studio-clip-light-1440");
await page.close();

const missing = asked.filter((a) => !/^(GET|POST) \/(api\/(media\/ids|characters|characters\/assets|saved\/outputs|saved\/folders|trending\/copy|run-tray)|rest\/v1\/(characters|generations|character_assets))$/.test(a));
check("no request the fake does not know", [...new Set(missing)], []);
check("0 console errors", errors, []);
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
