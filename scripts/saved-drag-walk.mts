// SD1 (2026-12-14) — Saved's drag onto a folder, the real gesture in a real browser: the app's own SavedPage bundled by
// esbuild and driven by Playwright's mouse (a native drag and drop). No server: every request is answered here from fake
// data in memory (https://lab.test), anything else is refused — no database, no storage, no network.
//   Playwright is not one of the repo's packages: give it one that is installed, with its Chromium —
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/saved-drag-walk.mts [a folder for the screenshots]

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
export const useRouter = () => ROUTER; const ROUTER = { push: go, replace: go, prefetch() {}, back() {}, refresh() {} };
export const useParams = () => ({}); export const redirect = go; export const notFound = () => {};
`;
const ENTRY = `
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css";
import SavedPage from "@/components/saved/SavedPage";
import { ToastHost } from "@/components/ui/feedback";
createRoot(document.getElementById("root")).render(<><SavedPage /><ToastHost /></>);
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
  bundle: true, write: false, outdir: join(tmpdir(), "saved-drag-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="/a.css"><style>html,body,#root{height:100%;margin:0}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data ──
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const VAL = uid(9001), ELENA = uid(9002), SUB = uid(9003), FREE = uid(9004);
const V = uid(8001), E = uid(8002);
const gen = (n: number) => uid(n);
const reel = (n: number) => `-100:${n}`;
type Save = { folder: string; kind: "item" | "gen"; id: string };
let saves: Save[] = [];
let calls: { method: string; body: Record<string, unknown> }[] = [];
let failNext = 0;
let videosAsked = 0;
const FOLDERS = [
  { id: VAL, name: "Valentine", parent: null as string | null, character_id: V },
  { id: ELENA, name: "Elena", parent: null as string | null, character_id: E },
  { id: FREE, name: "Ideas", parent: null as string | null, character_id: null },
  { id: SUB, name: "Beach", parent: FREE as string | null, character_id: null },
];
const origin = (id: string) => (Number(id.slice(-4)) <= 12 ? null : V);
const pathOf = (id: string): string => {
  const f = FOLDERS.find((x) => x.id === id)!;
  return f.parent ? `${pathOf(f.parent)} / ${f.name}` : f.name;
};
const tree = () => {
  const node = (f: (typeof FOLDERS)[number], level: number): Record<string, unknown> => {
    const children = FOLDERS.filter((x) => x.parent === f.id).map((x) => node(x, level + 1));
    const own = saves.filter((s) => s.folder === f.id);
    const sum = (k: string) => children.reduce((n, c) => n + (c[k] as number), 0);
    return { id: f.id, parent_id: f.parent, name: f.name, sort: 0, character_id: f.character_id, path: pathOf(f.id), level, count: own.length, total: own.length + sum("total"), outputs: own.filter((s) => s.kind === "gen").length + sum("outputs"), children };
  };
  return { folders: FOLDERS.filter((f) => !f.parent).map((f) => node(f, 1)), reels: saves.filter((s) => s.kind === "item").length, outputs: saves.filter((s) => s.kind === "gen").length, folder_count: FOLDERS.length, trash: { count: 0, ready: true } };
};
const refs = (list: Save[]) => list.map((s) => ({ folder_id: s.folder, folder: pathOf(s.folder), saved_at: "2026-12-14T10:00:00Z", character_id: null, note: null, saved_by: null }));
const listOf = (folder: string | null) => {
  const mine = saves.filter((s) => !folder || s.folder === folder);
  const ids = (k: Save["kind"]) => [...new Set(mine.filter((s) => s.kind === k).map((s) => s.id))];
  const entries = ids("item").map((id) => ({
    item: { id, type: "reel", network: "instagram", country: "US", status: "todo", author_handle: "@a", original_url: "https://lab.test/x", caption: null, tags: [], model: null, models: [], models_done: [], added_by: { id: "x", name: "x" }, created_at: "2026-12-14T10:00:00Z", updated_at: "2026-12-14T10:00:00Z", media: [{ kind: "video", url: `https://lab.test/m/${id.slice(5)}.mp4`, poster_url: `https://lab.test/m/${id.slice(5)}.png`, width: 720, height: 1280, duration_seconds: 5 }], source: "telegram" },
    slide: null, saves: refs(mine.filter((s) => s.id === id)), saved_at: "2026-12-14T10:00:00Z",
  }));
  const outputs = ids("gen").map((id) => ({
    row: { id, provider_job_id: null, status: "completed", prompt: "p", mode: null, model: "seedream", params: {}, image_urls: [`https://lab.test/o/${Number(id.slice(-4))}.png`], error: null, created_at: "2026-12-14T10:00:00Z", completed_at: "2026-12-14T10:00:00Z", character_id: origin(id) },
    saves: refs(mine.filter((s) => s.id === id)), saved_at: "2026-12-14T10:00:00Z",
  }));
  return { folder: folder ? { id: folder, path: pathOf(folder) } : null, recursive: false, entries, outputs, entry_total: entries.length, output_total: outputs.length, offset: 0, limit: 1000, has_more: false, people: {} };
};
const png = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="hsl(${(n * 47) % 360} 55% 55%)"/><text x="45" y="90" font-size="34" text-anchor="middle" fill="#fff">${n}</text></svg>`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(b) });
  if (u.host !== "lab.test") return route.abort();
  if (/\.mp4/.test(u.pathname)) {
    videosAsked++;
    return route.abort();
  }
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (/^\/[mo]\//.test(u.pathname)) return route.fulfill({ contentType: "image/svg+xml", body: png(parseInt(u.pathname.slice(3), 10)) });
  if (u.pathname === "/saved") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  if (u.pathname === "/rest/v1/generations") return json((u.searchParams.get("id")!.match(/[0-9a-f-]{36}/g) ?? []).map((id) => ({ id, character_id: origin(id), cids: null, rc: null })));
  if (u.pathname === "/rest/v1/characters") return json([{ id: V, name: "Valentine" }, { id: E, name: "Elena" }]);
  if (u.pathname === "/api/saved/folders") return json(u.searchParams.get("only") === "holding" ? { holding: {} } : tree());
  if (u.pathname !== "/api/saved/items") return json({}, 404);
  if (req.method() === "GET") return json(listOf(u.searchParams.get("folder")));
  const b = req.postDataJSON();
  calls.push({ method: req.method(), body: b });
  if (failNext > 0) {
    failNext--;
    return json({ error: "The database did not answer." }, 500);
  }
  const asked = [...(b.ids ?? []).map((id: string) => ({ kind: "item" as const, id })), ...(b.generation_ids ?? []).map((id: string) => ({ kind: "gen" as const, id }))];
  if (req.method() === "PATCH") {
    let moved = 0, already = 0;
    for (const a of asked) {
      const s = saves.find((x) => x.folder === b.from && x.id === a.id);
      if (!s) continue;
      if (saves.some((x) => x.folder === b.to && x.id === a.id)) {
        already++;
        saves = saves.filter((x) => x !== s);
      } else {
        moved++;
        s.folder = b.to;
      }
    }
    return json({ moved, already, folder: { id: b.to, path: pathOf(b.to) } });
  }
  let saved = 0;
  for (const a of asked) {
    if (saves.some((x) => x.folder === b.folder_id && x.id === a.id)) continue;
    saved++;
    saves.push({ folder: b.folder_id, ...a });
  }
  return json({ folder: { id: b.folder_id, path: pathOf(b.folder_id) }, saved, already: asked.length - saved, missing: [] });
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
const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
await ctx.route("**/*", answer);
const page = await ctx.newPage();
// the drag's picture is drawn by the OS, so a screenshot has no trace of it: what is handed to the browser is kept instead
await page.addInitScript(() => {
  const set = DataTransfer.prototype.setDragImage;
  DataTransfer.prototype.setDragImage = function (el, x, y) {
    (window as unknown as { ghost: unknown }).ghost = { cards: el.querySelectorAll("img").length, badge: (el.textContent ?? "").trim(), width: (el as HTMLElement).offsetWidth > 0, at: [x, y] };
    set.call(this, el, x, y);
  };
});
const ghost = () => page.evaluate(() => (window as unknown as { ghost?: unknown }).ghost ?? null);
const errors: string[] = [];
page.on("pageerror", (e: Error) => errors.push(e.message));
const wait = (ms: number) => page.waitForTimeout(ms);
const open = async (folder: string | null, reels: number, outs: number, theme = "dark") => {
  const inside = folder ?? VAL;
  saves = [...Array.from({ length: reels }, (_, i): Save => ({ folder: inside, kind: "item", id: reel(i + 1) })), ...Array.from({ length: outs }, (_, i): Save => ({ folder: inside, kind: "gen", id: gen(i + 1) }))];
  calls = [];
  await page.goto(`https://lab.test/saved?${folder ? `folder=${folder}&` : ""}theme=${theme}`);
  await page.waitForSelector(outs ? ".fd-tile" : ".tr-tile");
  await wait(250);
};
const out1 = (n: number) => page.locator(`.fd-tile[data-id], .fd-tile`).nth(n);
const reel1 = (n: number) => page.locator(".tr-tile").nth(n);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mid = async (l: any, dx = 0.5, dy = 0.6) => {
  const b = await l.boundingBox();
  return { x: b.x + b.width * dx, y: b.y + b.height * dy };
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const boxOf = async (l: any) => {
  const b = await l.boundingBox();
  return { x: b.x + 17, y: b.y + 17 };
};
const row = (id: string) => page.locator(`.svd-frow[data-folder="${id}"]`);
type P = { x: number; y: number };
/** press at `a`, wait `hold`, move to `b` in `steps` */
const press = async (a: P, hold = 0) => {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  if (hold) await wait(hold);
};
/** one more small move at the end: Chrome sends the row's dragover on the move after it was entered */
const dragTo = async (b: P, steps = 12) => {
  await page.mouse.move(b.x, b.y, { steps });
  await page.mouse.move(b.x + 1, b.y);
};
const picked = () => page.evaluate(() => document.querySelectorAll(".fd-tile.on, .tr-tile.on").length);
const toastText = async () => {
  await wait(350);
  return page.evaluate(() => [...document.querySelectorAll(".rs-toast")].map((t) => (t as HTMLElement).innerText.replace(/[\s×]+/g, " ").trim()).at(-1) ?? null);
};
const shot = async (n: string) => SHOTS && page.screenshot({ path: join(SHOTS, `${n}.png`) });
const hover = async (n: number) => {
  const p = await boxOf(out1(n));
  await page.mouse.move(p.x, p.y);
  await wait(200);
  return p;
};
/** pick outputs 0..n-1 by their boxes */
const pick = async (n: number) => {
  for (let i = 0; i < n; i++) {
    const p = await hover(i);
    await page.mouse.click(p.x, p.y);
  }
  await wait(50);
};
const sent = () => calls.map((c) => [c.method, (c.body.ids as string[] | undefined)?.length ?? 0, (c.body.generation_ids as string[] | undefined)?.length ?? 0]);
const inFolder = (f: string) => saves.filter((s) => s.folder === f).length;

// 1 — Adam's case: every output picked, pressed on one and dragged at once onto Elena
await open(VAL, 0, 12);
await pick(12);
check("1 twelve picked", await picked(), 12);
await press(await mid(out1(3)));
await dragTo(await mid(row(ELENA)));
await wait(80);
check("1 the row under the drag is lit, nothing unpicked on the way", [await row(ELENA).evaluate((e: Element) => e.classList.contains("over")), await picked()], [true, 12]);
check("1 the picture under the cursor: a stack of three, twelve on its badge", await ghost(), { cards: 3, badge: "12", width: true, at: [48, 85] });
await shot("1-over-dark");
await page.mouse.up();
check("1 dropped: one write with the twelve outputs, all in Elena, Undo offered, Select mode left", [await toastText(), sent(), inFolder(ELENA), await picked()], ["Moved to Elena Undo", [["PATCH", 0, 12]], 12, 0]);
await page.locator(".rs-toast .x", { hasText: "Undo" }).click({ timeout: 3000 });
check("1 Undo: the twelve back in Valentine", [await toastText(), inFolder(VAL), inFolder(ELENA)], ["Moved back to Valentine", 12, 0]);

// 2 — reels and outputs in one drag, from a reel, after a hold
await open(VAL, 3, 4);
await page.keyboard.press("Escape");
{
  const p = await boxOf(reel1(0));
  await page.mouse.move(p.x, p.y);
  await wait(200);
  await page.mouse.click(p.x, p.y);
  for (const i of [1, 2]) { const q = await mid(reel1(i)); await page.mouse.click(q.x, q.y); }
  for (const i of [0, 1, 2, 3]) { const q = await mid(out1(i)); await page.mouse.click(q.x, q.y); }
}
check("2 three reels and four outputs picked", await picked(), 7);
await press(await mid(reel1(1)), 700);
check("2 a hold on a selected reel changes nothing", await picked(), 7);
videosAsked = 0; // a reel under the pointer plays on hover, as everywhere: only the drag itself is counted
await dragTo(await mid(row(ELENA)));
await page.mouse.up();
check("2 the drag carried both kinds", [await toastText(), sent(), inFolder(ELENA)], ["Moved to Elena Undo", [["PATCH", 3, 4]], 7]);
check("2 its picture asked for no video file", videosAsked, 0);

// 3 — paints, holds and clicks as before
await open(VAL, 0, 12);
await press(await mid(out1(0)));
await dragTo(await mid(out1(3)), 16);
await page.mouse.up();
await wait(60);
check("3 an unselected output pressed and moved at once paints", [await picked(), calls.length], [4, 0]);
await press(await boxOf(out1(0)));
await dragTo(await mid(out1(1)), 16);
await page.mouse.up();
await wait(60);
check("3 a selected one's checkbox pressed and moved paints (unselects)", await picked(), 2);
await press(await boxOf(out1(2)), 700);
await dragTo(await mid(out1(3)), 16);
await page.mouse.up();
await wait(60);
check("3 the checkbox held first still paints; the last one out leaves the mode", await picked(), 0);
await pick(2);
await press(await mid(out1(1)), 700);
check("3 held still: nothing yet", await picked(), 2);
await page.mouse.up();
await wait(60);
check("3 its release toggles it as a click", await picked(), 1);
await press(await mid(out1(6)), 600);
await dragTo(await mid(row(ELENA)));
await page.mouse.up();
check("3 an unselected one held first is dragged alone; the picked one stays picked", [await toastText(), sent(), await picked()], ["Moved to Elena Undo", [["PATCH", 0, 1]], 1]);

// 4 — a drag let go on nothing, and the folder where everything already sits
await open(VAL, 0, 6);
await pick(3);
await press(await mid(out1(1)));
await dragTo({ x: 900, y: 900 });
await page.mouse.up();
await wait(100);
check("4 three are dragged as a stack of three", ((await ghost()) as { badge: string }).badge, "3");
check("4 let go on nothing: the selection as it was, nothing sent or opened", [await picked(), calls.length, await page.locator("[data-lightbox]").count()], [3, 0, 0]);
await press(await mid(out1(1)));
await dragTo(await mid(row(VAL)));
await page.mouse.up();
check("4 onto its own folder: a plain message, nothing sent, the selection kept", [await toastText(), calls.length, await picked()], ["Already in Valentine", 0, 3]);
failNext = 1;
await press(await mid(out1(1)));
await dragTo(await mid(row(ELENA)));
await page.mouse.up();
check("4 a refused write: the selection kept, said so", [await toastText(), await picked(), inFolder(ELENA)], ["Move to… The database did not answer. Your selection is kept.", 3, 0]);
await press(await mid(out1(1)), 0);
await page.mouse.move(60, 300, { steps: 2 });
await wait(50);
await dragTo(await mid(row(ELENA)), 2);
await page.mouse.up();
check("4 again, in two big mouse jumps: moved", [await toastText(), inFolder(ELENA), await picked()], ["Moved to Elena Undo", 3, 0]);

// 5 — a closed folder opens under a held drag, its subfolder takes the drop; some already there = no Undo
await open(VAL, 0, 5);
saves.push({ folder: SUB, kind: "gen", id: gen(1) });
await pick(5);
check("5 Ideas is closed", await row(SUB).count(), 0);
await press(await mid(out1(2)));
await dragTo(await mid(row(FREE), 0.4, 0.5));
await wait(750);
check("5 held over it: open", await row(SUB).count(), 1);
await dragTo(await mid(row(SUB)));
await page.mouse.up();
check("5 dropped on the subfolder; one was already there: said, kept once, no Undo", [await toastText(), inFolder(SUB)], ["Moved to Ideas / Beach 1 was already there — kept once.", 5]);

// 6 — All saved and Trash take nothing; from All saved a drop saves there too
await open(null, 0, 4);
await pick(4);
for (const f of ["", "trash"]) {
  await press(await mid(out1(1)));
  await dragTo(await mid(page.locator(`.svd-tree [data-folder="${f}"]`)));
  await page.mouse.up();
}
await wait(100);
check("6 All saved, Trash: not targets", [calls.length, await picked()], [0, 4]);
await press(await mid(out1(1)));
await dragTo(await mid(row(FREE)));
await page.mouse.up();
check("6 from All saved: saved there, still in Valentine", [await toastText(), sent(), inFolder(VAL), inFolder(FREE)], ["Saved to Ideas", [["POST", 0, 4]], 4, 4]);

// 7 — the save guard: outputs made for Valentine (ids past 12) dropped on Elena ask first
await open(VAL, 0, 15);
for (const i of [12, 13, 14]) { const p = i === 12 ? await hover(i) : await mid(out1(i)); await page.mouse.click(p.x, p.y); }
const dropGuarded = async () => {
  await press(await mid(out1(13)));
  await dragTo(await mid(row(ELENA)));
  await page.mouse.up();
  await page.waitForSelector("[data-save-guard]");
  return page.evaluate(() => (document.querySelector("[data-save-guard] .rs-dialog") as HTMLElement).innerText.replace(/\s+/g, " "));
};
check("7 the question", await dropGuarded(), "These 3 were made for Valentine. Move them to Elena’s folder anyway? Move to Valentine instead Move to Elena anyway Cancel");
await page.keyboard.press("Escape");
await wait(80);
check("7 Esc: nothing sent, the selection kept", [calls.length, await picked()], [0, 3]);
await dropGuarded();
await page.click('[data-guard="anyway"]');
check("7 anyway: moved", [await toastText(), inFolder(ELENA)], ["Moved to Elena Undo", 3]);

// 8 — the light theme, the phone, the Feed's own rules
await open(VAL, 2, 6, "light");
await pick(6);
await press(await mid(out1(1)));
await dragTo(await mid(row(ELENA)));
await wait(80);
await shot("8-over-light");
await page.mouse.up();
await page.setViewportSize({ width: 390, height: 800 });
await page.goto(`https://lab.test/saved?folder=${VAL}`);
await wait(900);
await shot("8-phone");
check("8 the phone: no tile drags", await page.locator('[draggable="true"]').count(), 0);
check("no page error", errors, []);
await browser.close();
console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
