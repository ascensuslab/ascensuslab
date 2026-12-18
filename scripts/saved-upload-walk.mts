// SU1 (2026-12-17) — files from the computer into Saved, in a real browser: the app's own SavedPage and running-jobs tray
// bundled by esbuild and driven by Playwright. A drag of files from Finder is dispatched as the browser sends it (DragEvents
// carrying a DataTransfer of real File objects: types ["Files"]); the file chooser through its input. No server: every
// request is answered here from fake data in memory (https://lab.test) — the presign, the PUTs, POST /api/saved/uploads —
// anything else is refused: no database, no storage, no network.
//   Playwright is not one of the repo's packages: give it one that is installed, with its Chromium —
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/saved-upload-walk.mts [a folder for the screenshots]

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

// ── the page: Saved, the tray, the toasts ──
const NAV = `
import { useMemo, useSyncExternalStore } from "react";
const subs = new Set();
for (const k of ["pushState", "replaceState"]) { const f = history[k].bind(history); history[k] = (...a) => { f(...a); subs.forEach((s) => s()); }; }
const useUrl = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => location.href);
export const usePathname = () => (useUrl(), location.pathname);
export const useSearchParams = () => { const u = useUrl(); return useMemo(() => new URL(u).searchParams, [u]); };
const go = (u) => history.pushState(null, "", u);
export const useRouter = () => ROUTER; const ROUTER = { push: go, replace: go, prefetch() {}, back() {}, refresh() {} };
export const useParams = () => ({}); export const redirect = go; export const notFound = () => {};
`;
const LINK = `import { createElement } from "react"; export default function Link({ href, prefetch, ...p }) { return createElement("a", { href, ...p }); }`;
const ENTRY = `
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css"; import "@/components/runTray/runTray.css";
import SavedPage from "@/components/saved/SavedPage";
import RunTray from "@/components/runTray/RunTray";
import { ToastHost } from "@/components/ui/feedback";
createRoot(document.getElementById("root")).render(<div className="st-app"><SavedPage /><RunTray /><ToastHost /></div>);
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
const env = { NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "https://lab.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test" };
const out = await build({
  stdin: { contents: ENTRY, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, write: false, outdir: join(tmpdir(), "saved-upload-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="/a.css"><style>html,body,#root{height:100%;margin:0}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data ──
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ARIA = uid(9001), IDEAS = uid(9002), BEACH = uid(9003);
const FOLDERS = [
  { id: ARIA, name: "Aria", parent: null as string | null, character_id: null as string | null },
  { id: IDEAS, name: "Ideas", parent: null as string | null, character_id: null as string | null },
  { id: BEACH, name: "Beach", parent: IDEAS as string | null, character_id: null as string | null },
];
const pathOf = (id: string): string => {
  const f = FOLDERS.find((x) => x.id === id)!;
  return f.parent ? `${pathOf(f.parent)} / ${f.name}` : f.name;
};
type Row = { id: string; folder: string; url: string; kind: "image" | "video"; name: string; width: number | null; height: number | null };
const rows: Row[] = [];
let presigns = 0;
let puts = 0;
let posts: { folder_id: string; files: { url: string; kind: string; name: string; width: number | null; height: number | null; bytes: number | null }[] }[] = [];
let seq = 0;
const tree = () => {
  const node = (f: (typeof FOLDERS)[number], level: number): Record<string, unknown> => {
    const children = FOLDERS.filter((x) => x.parent === f.id).map((x) => node(x, level + 1));
    const own = rows.filter((r) => r.folder === f.id).length;
    const sum = children.reduce((n, c) => n + (c.total as number), 0);
    return { id: f.id, parent_id: f.parent, name: f.name, sort: 0, character_id: f.character_id, path: pathOf(f.id), level, count: own, total: own + sum, outputs: own + sum, children };
  };
  return { folders: FOLDERS.filter((f) => !f.parent).map((f) => node(f, 1)), reels: 0, outputs: rows.length, folder_count: FOLDERS.length, trash: { count: 0, ready: true } };
};
const listOf = (folder: string | null) => {
  const mine = rows.filter((r) => !folder || r.folder === folder);
  const outputs = mine.map((r) => ({
    row: { id: r.id, provider_job_id: null, status: "completed", prompt: r.name, mode: "edit", model: "upload", endpoint: "edit", params: { edit: { kind: r.kind, name: r.name }, upload: { name: r.name }, ...(r.width ? { width: r.width, height: r.height } : {}) }, image_urls: [r.url], error: null, created_at: "2026-12-17T03:00:00Z", completed_at: "2026-12-17T03:00:00Z", character_id: null },
    saves: [{ folder_id: r.folder, folder: pathOf(r.folder), saved_at: "2026-12-17T03:00:00Z", character_id: null, note: null, saved_by: null }],
    saved_at: "2026-12-17T03:00:00Z",
  }));
  return { folder: folder ? { id: folder, path: pathOf(folder) } : null, recursive: false, entries: [], outputs, entry_total: 0, output_total: outputs.length, offset: 0, limit: 1000, has_more: false, people: {} };
};
const pic = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="hsl(${(n * 47) % 360} 55% 55%)"/><text x="45" y="90" font-size="30" text-anchor="middle" fill="#fff">${n}</text></svg>`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(b) });
  if (u.host !== "lab.test") return route.abort();
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (u.pathname === "/saved") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  if (/^\/o\//.test(u.pathname)) return route.fulfill({ contentType: "image/svg+xml", body: pic(parseInt(u.pathname.slice(3), 10) || 0) });
  if (/\.mp4|\.webm/.test(u.pathname)) return route.abort();
  if (u.pathname.startsWith("/put/")) {
    puts++;
    await new Promise((r) => setTimeout(r, 250));
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, body: "" });
  }
  if (u.pathname === "/api/run-tray") return json({ runs: [] });
  if (u.pathname === "/rest/v1/generations" || u.pathname === "/rest/v1/characters") return json([]);
  if (u.pathname === "/api/saved/folders") return json(u.searchParams.get("only") === "holding" ? { holding: {} } : tree());
  if (u.pathname === "/api/saved/items" && req.method() === "GET") return json(listOf(u.searchParams.get("folder")));
  if (u.pathname === "/api/upload/presign") {
    const b = req.postDataJSON();
    if (b.posterFor) return json({ uploadUrl: "https://lab.test/put/poster", publicUrl: "https://lab.test/o/poster.jpg" });
    presigns++;
    const n = ++seq;
    const ext = b.type === "video/mp4" ? "mp4" : "png";
    return json({ uploadUrl: `https://lab.test/put/${n}`, publicUrl: ext === "mp4" ? `https://lab.test/v/${n}.mp4` : `https://lab.test/o/${n}.png` });
  }
  if (u.pathname === "/api/saved/uploads") {
    const b = req.postDataJSON();
    posts.push(b);
    const ids = b.files.map(() => uid(1000 + rows.length + Math.floor(Math.random() * 1e6)));
    b.files.forEach((f: Row & { bytes: number }, i: number) => rows.push({ id: ids[i], folder: b.folder_id, url: f.url, kind: f.kind, name: f.name, width: f.width, height: f.height }));
    return json({ folder: { id: b.folder_id, path: pathOf(b.folder_id) }, saved: ids.length, already: 0, missing: [], rows: ids });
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
const browser = await chromium.launch({ headless: true });
const errors: string[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function newPage(width: number, height: number): Promise<any> {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.route("**/*", answer);
  const page = await ctx.newPage();
  // tsx keeps the names of the functions written inside page.evaluate (esbuild's __name): the page gets the helper
  await page.addInitScript("window.__name = (f) => f");
  page.on("pageerror", (e: Error) => errors.push(e.message));
  page.on("console", (m: { type: () => string; text: () => string }) => m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text()) && errors.push(m.text()));
  return page;
}
let page = await newPage(1440, 900);
const wait = (ms: number) => page.waitForTimeout(ms);
const shot = async (n: string) => SHOTS && page.screenshot({ path: join(SHOTS, `${n}.png`) });
const open = async (folder: string | null, theme = "dark") => {
  await page.goto(`https://lab.test/saved?${folder ? `folder=${folder}&` : ""}theme=${theme}`);
  await page.waitForSelector(".svd-tree");
  await wait(300);
};
/** files in the page (real PNGs drawn on a canvas; videos and others as bytes) — kept on window.__files */
const makeFiles = (list: { name: string; type: string; px?: [number, number]; bytes?: number }[]) =>
  page.evaluate(async (l: { name: string; type: string; px?: [number, number]; bytes?: number }[]) => {
    const out: File[] = [];
    for (const f of l) {
      if (f.px) {
        const c = document.createElement("canvas");
        c.width = f.px[0];
        c.height = f.px[1];
        c.getContext("2d")!.fillRect(0, 0, 4, 4);
        const b = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), "image/png"));
        out.push(new File([b], f.name, { type: f.type }));
      } else out.push(new File([new Uint8Array(f.bytes ?? 2048)], f.name, { type: f.type }));
    }
    (window as unknown as { __files: File[] }).__files = out;
  }, list);
/** a drag of window.__files from the computer: enter, over, (drop) at the element under `sel` — what Chrome sends */
const fileDrag = (sel: string, step: "over" | "drop" | "leave") =>
  page.evaluate(
    ({ sel, step }: { sel: string; step: string }) => {
      const el = document.querySelector(sel)!;
      const dt = new DataTransfer();
      for (const f of (window as unknown as { __files: File[] }).__files) dt.items.add(f);
      const fire = (t: string, on: Element) => on.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true, composed: true }));
      if (step === "leave") return void fire("dragleave", el);
      fire("dragenter", el);
      fire("dragover", el);
      if (step === "drop") fire("drop", el);
    },
    { sel, step },
  );
const chip = () => page.evaluate(() => (document.querySelector(".svd-drop .chip b") as HTMLElement | null)?.innerText ?? null);
const ringOn = () => page.evaluate(() => !!document.querySelector(".svd-drop.on"));
const trayRows = () => page.evaluate(() => [...document.querySelectorAll(".rt-up")].map((r) => [(r.querySelector(".rt-t") as HTMLElement).innerText, (r.querySelector(".rt-lt") as HTMLElement).innerText, (r.querySelector(".rt-fail") as HTMLElement | null)?.innerText ?? null]));
const tiles = () => page.evaluate(() => document.querySelectorAll(".svd-outs .fd-tile").length);
const settle = async () => {
  for (let i = 0; i < 40; i++) {
    const r = await trayRows();
    if (r.length && !/^Uploading/.test(r[0][1])) break;
    await wait(150);
  }
  await wait(500);
};

// 1 — into the open folder: the ring, the chip, the drop; three files at once
await open(ARIA);
await makeFiles([{ name: "IMG_1.png", type: "image/png", px: [1080, 1920] }, { name: "IMG_2.png", type: "image/png", px: [720, 1280] }, { name: "reel.mp4", type: "video/mp4", bytes: 50_000 }]);
await fileDrag(".svd-scroll", "over");
await wait(150);
check("1 dragging files: the grid ringed, the chip names the open folder", [await ringOn(), await chip()], [true, "Drop to upload to Aria"]);
await shot("1-drag-dark");
await fileDrag(".svd-scroll", "drop");
await wait(120);
check("1 dropped: the look ends, the tray has the row at once", [await chip(), (await trayRows())[0]?.[0]], [null, "Aria · 3 files"]);
await shot("1-uploading-dark");
await settle();
check("1 three presigns, three PUTs, the files filed in Aria", [presigns, puts >= 3, posts.flatMap((p) => p.files.map((f) => `${p.folder_id === ARIA ? "Aria" : p.folder_id} ${f.kind} ${f.name}`)).sort()], [3, true, ["Aria image IMG_1.png", "Aria image IMG_2.png", "Aria video reel.mp4"]]);
{
  const f1 = posts.flatMap((p) => p.files).find((f) => f.name === "IMG_1.png");
  check("1 a picture goes with its pixels and bytes", f1 ? [f1.width, f1.height, (f1.bytes ?? 0) > 0] : null, [1080, 1920, true]);
}
check("1 the requests: fewer than one a file or one a file, never more", posts.length <= 3, true);
check("1 the tray says it is done", (await trayRows())[0], ["Aria · 3 files", "Uploaded · 3 files · 0.1 MB", null]);
check("1 the three tiles in the folder", await tiles(), 3);
await shot("1-done-dark");

// 2 — over a folder card: the card is lit, the chip names it, no ring; dropped → into it
await open(IDEAS);
posts = [];
await makeFiles([{ name: "beach.png", type: "image/png", px: [800, 800] }]);
await fileDrag(`[data-folder-card="${BEACH}"]`, "over");
await wait(150);
check("2 over the Beach card: lit, the chip names it, the grid not ringed", [await page.locator(`[data-folder-card="${BEACH}"]`).evaluate((e: Element) => e.classList.contains("over")), await chip(), await ringOn()], [true, "Drop to upload to Ideas / Beach", false]);
await shot("2-card-dark");
await fileDrag(`[data-folder-card="${BEACH}"]`, "drop");
await settle();
check("2 filed in Beach, not in Ideas", posts.map((p) => p.folder_id), [BEACH]);

// 3 — over a pane folder: lit, named, dropped into it
posts = [];
await makeFiles([{ name: "aria.png", type: "image/png", px: [500, 900] }]);
await fileDrag(`.svd-frow[data-folder="${ARIA}"]`, "over");
await wait(150);
check("3 over Aria in the pane: lit and named", [await page.locator(`.svd-frow[data-folder="${ARIA}"]`).evaluate((e: Element) => e.classList.contains("over")), await chip()], [true, "Drop to upload to Aria"]);
await fileDrag(`.svd-frow[data-folder="${ARIA}"]`, "drop");
await settle();
check("3 filed in Aria", posts.map((p) => p.folder_id), [ARIA]);

// 4 — what Saved does not take is named on the row; the rest goes
posts = [];
await open(ARIA);
await makeFiles([{ name: "ok.png", type: "image/png", px: [400, 400] }, { name: "clip.mov", type: "video/quicktime" }, { name: "photo.heic", type: "image/heic" }]);
await fileDrag(".svd-scroll", "drop");
await settle();
check("4 the taken one filed, the others named on the row", [posts.flatMap((p) => p.files.map((f) => f.name)), (await trayRows())[0]], [["ok.png"], ["Aria · 1 file", "Uploaded · 1 file · 0 MB", "Not uploaded: clip.mov, photo.heic"]]);
// nothing taken at all: a toast, no row
const before = (await trayRows()).length;
await makeFiles([{ name: "doc.pdf", type: "application/pdf" }]);
await fileDrag(".svd-scroll", "drop");
await wait(400);
check("4 nothing taken: no new row, a toast says why", [(await trayRows()).length === before, await page.evaluate(() => [...document.querySelectorAll(".rs-toast")].map((t) => (t as HTMLElement).innerText).join(" ").includes("Not uploaded"))], [true, true]);

// 5 — no folder open (All saved): the picker asks where
posts = [];
await open(null);
await makeFiles([{ name: "a.png", type: "image/png", px: [300, 300] }, { name: "b.png", type: "image/png", px: [300, 300] }]);
await fileDrag(".svd-scroll", "over");
await wait(150);
check("5 All saved: the chip says it will ask", await chip(), "Drop to upload — then pick the folder");
await fileDrag(".svd-scroll", "drop");
await page.waitForSelector('[data-save-picker="upload"]');
check("5 the picker: Upload to…, 2 files", await page.evaluate(() => [(document.querySelector('[data-save-picker="upload"] .hd .t') as HTMLElement).innerText, (document.querySelector('[data-save-picker="upload"] .hd .n') as HTMLElement).innerText, (document.querySelector("[data-picker-go]") as HTMLElement).innerText]), ["Upload to…", "2 files", "Upload here"]);
await shot("5-picker-dark");
await page.locator(`[data-save-picker="upload"] [data-folder-row="${IDEAS}"] .pk`).click();
await page.locator("[data-picker-go]").click();
await settle();
check("5 filed where picked", [[...new Set(posts.map((p) => p.folder_id))], posts.reduce((n, p) => n + p.files.length, 0)], [[IDEAS], 2]);

// 6 — the Upload button: the chooser, several files
posts = [];
await open(ARIA, "light");
check("6 the button in the title row", await page.locator(".tr-h1 [data-saved-upload]").innerText(), "Upload");
await page.locator("[data-saved-upload-input]").setInputFiles([
  { name: "c1.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") },
  { name: "c2.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex") },
]);
await settle();
check("6 chosen files filed in the open folder", posts.flatMap((p) => p.files.map((f) => [p.folder_id, f.name])), [[ARIA, "c1.png"], [ARIA, "c2.png"]]);
await shot("6-done-light");
await makeFiles([{ name: "x.png", type: "image/png", px: [300, 300] }]);
await fileDrag(".svd-scroll", "over");
await wait(150);
await shot("6-drag-light");
await fileDrag(".svd-scroll", "leave");
await page.evaluate(() => window.dispatchEvent(new DragEvent("dragend", { bubbles: true })));
await wait(100);

// 7 — the page's own drag (a tile onto a folder) is no upload: no ring, no chip
await page.evaluate(() => {
  const dt = new DataTransfer();
  dt.setData("application/x-rs-saved", "{}");
  document.querySelector(".svd-scroll")!.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
});
await wait(100);
check("7 a tile's drag shows no upload look", [await chip(), await ringOn()], [null, false]);

// 8 — the phone: the Upload icon in the folder row
page = await newPage(390, 844);
await page.goto(`https://lab.test/saved?folder=${ARIA}&theme=dark`);
await page.waitForSelector(".svd-psub");
await page.waitForTimeout(300);
check("8 phone: the Upload icon button, 44 px", await page.locator(".svd-psub [data-saved-upload]").evaluate((e: HTMLElement) => [e.getAttribute("aria-label"), Math.round(e.getBoundingClientRect().width)]), ["Upload", 44]);
if (SHOTS) await page.screenshot({ path: join(SHOTS, "8-phone-dark.png") });

check("no page errors", errors, []);
await browser.close();
console.log(`\nsaved-upload walk: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
