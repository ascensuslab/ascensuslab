// SD2 (2026-12-14) — the Library's drag onto a folder, the real gesture in a real browser: the app's own /library page bundled
// by esbuild and driven by Playwright's mouse (a native drag and drop). No server: every request is answered here from fake
// data in memory (https://lab.test), anything else is refused — no database, no storage, no network.
//   Playwright is not one of the repo's packages: give it one that is installed, with its Chromium —
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/library-drag-walk.mts [a folder for the screenshots]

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
import Library from "@/app/(app)/library/page";
import { ToastHost } from "@/components/ui/feedback";
createRoot(document.getElementById("root")).render(<><Library /><ToastHost /></>);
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
  bundle: true, write: false, outdir: join(tmpdir(), "library-drag-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><link rel="stylesheet" href="/a.css"><style>html,body,#root{height:100%;margin:0}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data: the links as the routes keep them (the Trash's rows, the compare-and-set of an Undo) ──
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const A = uid(8001), E = uid(8002);
const CHARS = [{ id: A, name: "Anna" }, { id: E, name: "Elena" }];
type Link = { item: string; c: string; path: string; by: string };
let links: Link[] = [];
let trash: { id: string; rows: Link[] }[] = [];
let nItems = 0;
let unsorted = new Set<string>();
let calls: string[] = [];
let failOn: string | null = null;
let trashSeq = 7000;
const SORT = { why: "x", person_visible: true, clothes_shown: true, at: "2026-12-01T00:00:00Z", model: "m" };
const linksOf = (id: string) => {
  const l = links.filter((x) => x.item === id);
  return { id, characters: l.map((x) => x.c), paths: Object.fromEntries(l.map((x) => [x.c, x.path])) };
};
const itemOf = (n: number) => ({
  user_id: "u", kind: "outfit", folder: "outfits", url: `https://lab.test/o/${n}.png`, name: `look ${n}.png`, width: 90, height: 160, sort: n,
  created_at: "2026-12-14T10:00:00Z", tags: [], labels: unsorted.has(uid(n)) ? {} : { sort: SORT }, ...linksOf(uid(n)),
});
const png = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="hsl(${(n * 47) % 360} 55% 55%)"/><text x="45" y="90" font-size="34" text-anchor="middle" fill="#fff">${n}</text></svg>`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
  if (u.host !== "lab.test") return route.abort();
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  const pic = decodeURIComponent(u.pathname + u.search).match(/\/o\/(\d+)\.png/);
  if (pic) return route.fulfill({ contentType: "image/svg+xml", body: png(Number(pic[1])) });
  if (u.pathname === "/library") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  if (u.pathname === "/api/characters") return json({ characters: CHARS.map((c) => ({ ...c, assets: [], created_at: "2026-12-01T00:00:00Z" })) });
  if (u.pathname === "/api/wardrobe" && req.method() === "GET")
    return json({ items: Array.from({ length: nItems }, (_, i) => itemOf(i + 1)), folders: [{ path: `character:${E}/clean/gym`, made_by: "user", created_at: "2026-12-01T00:00:00Z" }] });
  if (req.method() !== "POST") return json({}, 404);
  const b = req.postDataJSON();
  const step = u.pathname === "/api/wardrobe/links" ? (b.on ? "link" : "unlink") : u.pathname === "/api/trash/restore" ? "restore" : u.pathname === "/api/wardrobe/assign/undo" ? "revert" : null;
  if (!step) return json({}, 404);
  const who = CHARS.find((c) => c.id === b.character_id)?.name;
  calls.push(step === "link" ? `link ${b.item_ids.length} ${who} ${b.path}` : step === "unlink" ? `unlink ${b.item_ids.length} ${who}` : step);
  if (failOn === step) {
    failOn = null;
    return json({ error: "The database did not answer." }, 500);
  }
  if (step === "link") {
    for (const id of b.item_ids as string[]) {
      links = links.filter((l) => !(l.item === id && l.c === b.character_id));
      links.push({ item: id, c: b.character_id, path: b.path, by: "me" });
    }
    return json({ items: (b.item_ids as string[]).map(linksOf) });
  }
  if (step === "unlink") {
    const rows = links.filter((l) => l.c === b.character_id && b.item_ids.includes(l.item));
    links = links.filter((l) => !rows.includes(l));
    const id = uid(++trashSeq);
    if (rows.length) trash.push({ id, rows });
    return json({ items: (b.item_ids as string[]).map(linksOf), ...(rows.length ? { trash: [id] } : {}) });
  }
  if (step === "restore") {
    const back = trash.filter((t) => b.ids.includes(t.id)).flatMap((t) => t.rows);
    trash = trash.filter((t) => !b.ids.includes(t.id));
    links.push(...back);
    return json({ restored: back.length, skipped: 0, left: 0, missing: [], kinds: ["library_links"] });
  }
  let reverted = 0;
  for (const c of b.changes as { id: string; character: string; from: string | null; to: string }[]) {
    const l = links.find((x) => x.item === c.id && x.c === c.character && x.path === c.to);
    if (!l) continue;
    reverted++;
    if (c.from === null) links = links.filter((x) => x !== l);
    else l.path = c.from;
  }
  return json({ reverted, skipped: b.changes.length - reverted, items: [...new Set((b.changes as { id: string }[]).map((c) => c.id))].map(linksOf) });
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
// the drag's picture is drawn by the OS, and what the page allows is the browser's to keep: both noted here
await page.addInitScript(() => {
  const w = window as unknown as { ghost?: unknown; fx?: string[] };
  const set = DataTransfer.prototype.setDragImage;
  DataTransfer.prototype.setDragImage = function (el, x, y) {
    w.ghost = { cards: el.querySelectorAll("img").length, badge: (el.textContent ?? "").trim() };
    set.call(this, el, x, y);
  };
  addEventListener("dragstart", (e) => (w.fx = [e.dataTransfer!.effectAllowed]));
  addEventListener("dragover", (e) => e.defaultPrevented && w.fx && (w.fx[1] = e.dataTransfer!.dropEffect));
});
const noted = (k: "ghost" | "fx") => page.evaluate((key: string) => (window as unknown as Record<string, unknown>)[key] ?? null, k);
const errors: string[] = [];
page.on("pageerror", (e: Error) => errors.push(e.message));
const wait = (ms: number) => page.waitForTimeout(ms);
/** `n` pictures, each with the links given; the view opened */
const open = async (folder: string | null, n: number, at: (i: number) => [c: string, path: string][], theme = "dark") => {
  nItems = n;
  links = Array.from({ length: n }, (_, i) => at(i + 1).map(([c, path]): Link => ({ item: uid(i + 1), c, path, by: "daniel" }))).flat();
  trash = [];
  unsorted = new Set();
  calls = [];
  await page.goto(`https://lab.test/library?${folder ? `folder=${encodeURIComponent(folder)}&` : ""}theme=${theme}`);
  await page.waitForSelector(".lib-tile[data-id]");
  await page.waitForSelector(`[data-folder="character:${E}/clean"]`);
  await wait(250);
};
const tile = (n: number) => page.locator(`.lib-tile[data-id="${uid(n)}"]`);
const row = (c: string, path = "") => page.locator(`.lib-frow[data-folder="character:${c}${path && `/${path}`}"]`);
type P = { x: number; y: number };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mid = async (l: any): Promise<P> => {
  const b = await l.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const boxOf = async (l: any): Promise<P> => {
  const b = await l.boundingBox();
  return { x: b.x + 17, y: b.y + 17 };
};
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
const drop = async (from: P, to: P, hold = 0) => {
  await press(from, hold);
  await dragTo(to);
  await page.mouse.up();
};
const picked = () => page.locator(".lib-tile.on").count();
const detail = () => page.locator(".lib-tile.cur").count();
const toastText = async () => {
  await wait(400);
  return page.evaluate(() => [...document.querySelectorAll(".rs-toast")].map((t) => (t as HTMLElement).innerText.replace(/[\s×]+/g, " ").trim()).at(-1) ?? null);
};
const undo = () => page.locator(".rs-toast .x", { hasText: "Undo" }).last().click({ timeout: 3000 });
const shot = async (n: string) => SHOTS && page.screenshot({ path: join(SHOTS, `${n}.png`) });
const pick = async (...ns: number[]) => {
  for (const [i, n] of ns.entries()) {
    const p = i ? await mid(tile(n)) : await boxOf(tile(n));
    await page.mouse.move(p.x, p.y);
    if (!i) await wait(200);
    await page.mouse.click(p.x, p.y);
  }
  await wait(50);
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** where the pictures are: "Anna clean" → how many */
const where = () => {
  const m: Record<string, number> = {};
  for (const l of links) {
    const k = `${CHARS.find((c) => c.id === l.c)!.name} ${l.path}`;
    m[k] = (m[k] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(m).sort());
};
const ledger = () => JSON.stringify([...links].sort((a, b) => `${a.item}${a.c}`.localeCompare(`${b.item}${b.c}`)));

// 1 — Adam's case: a selection out of Anna's Clean, pressed on and dragged at once onto Elena's Clean
await open(`character:${A}/clean`, 12, () => [[A, "clean"]]);
let before = ledger();
await pick(...range(12));
check("1 twelve picked", await picked(), 12);
await press(await mid(tile(4)));
await dragTo(await mid(row(E, "clean")));
await wait(80);
check("1 over Elena's Clean: the row lit, nothing unpicked, a move for the cursor, a stack with twelve", [await row(E, "clean").evaluate((e: Element) => e.classList.contains("over")), await picked(), await noted("fx"), await noted("ghost")], [true, 12, ["move", "move"], { cards: 3, badge: "12" }]);
await shot("1-over-dark");
await page.mouse.up();
check("1 dropped: linked first, then unlinked; all in Elena's Clean, Select mode left, no detail open", [await toastText(), calls, where(), await picked(), await detail()], ["12 pictures moved to Elena · Clean Undo", ["link 12 Elena clean", "unlink 12 Anna"], { "Elena clean": 12 }, 0, 0]);
check("1 they left the open folder", await page.locator(".lib-tile[data-id]").count(), 0);
await shot("1-moved-dark");
await undo();
check("1 Undo: every link as it was (folder and who put it there), the Trash empty", [await toastText(), ledger() === before, trash.length, await page.locator(".lib-tile[data-id]").count()], ["Moved back to Anna", true, 0, 12]);

// 2 — some are in Elena already: elsewhere (moved, and back to their former folder) or there (not written again)
await open(`character:${A}/clean`, 4, (i) => [[A, i === 4 ? "clean/beach" : "clean"], ...(i === 1 ? [[E, "raw"] as [string, string]] : i === 2 ? [[E, "clean/gym"] as [string, string]] : [])]);
before = ledger();
await pick(...range(4));
await drop(await mid(tile(2)), await mid(row(E, "clean/gym")), 700);
check("2 held first, onto Elena's own folder", [await toastText(), calls, where()], ["4 pictures moved to Elena · Clean · gym Undo", ["link 3 Elena clean/gym", "unlink 4 Anna"], { "Elena clean/gym": 4 }]);
await undo();
check("2 Undo: the one in Elena's Raw is there again, the one in gym stays, Anna's folders as they were", [await toastText(), ledger().replaceAll('"me"', '"daniel"') === before], ["Moved back to Anna", true]);

// 3 — inside Anna; the folder already open; Pictures adds
await open(`character:${A}/clean`, 4, () => [[A, "clean"]]);
await pick(1, 2);
await drop(await mid(tile(1)), await mid(row(A, "clean")));
check("3 onto the open folder: a plain message, nothing sent, the selection kept", [await toastText(), calls, await picked()], ["Already in Anna · Clean", [], 2]);
await drop(await mid(tile(1)), await mid(row(A, "raw")));
check("3 onto another folder of hers: the link moves", [await toastText(), calls, where()], ["2 pictures moved to Anna · Raw Undo", ["link 2 Anna raw"], { "Anna clean": 2, "Anna raw": 2 }]);
await undo();
check("3 Undo", [await toastText(), where()], ["Moved back to Anna", { "Anna clean": 4 }]);
await open(null, 4, () => [[A, "clean"]]);
await pick(1, 2, 3);
await drop(await mid(tile(2)), await mid(row(E)));
check("3 out of Pictures: added, nothing removed, a copy for the cursor", [await toastText(), calls, where(), await noted("fx"), await picked()], ["3 pictures added to Elena · Clean", ["link 3 Elena clean"], { "Anna clean": 4, "Elena clean": 3 }, ["copy", "copy"], 0]);

// 4 — paints, holds and clicks as before
await open(`character:${A}/clean`, 12, () => [[A, "clean"]]);
await drop(await mid(tile(1)), await mid(tile(4)));
await wait(60);
check("4 an unselected one pressed and moved at once paints", [await picked(), calls], [4, []]);
await drop(await boxOf(tile(1)), await mid(tile(2)));
await wait(60);
check("4 a selected one's checkbox pressed and moved paints (unselects)", await picked(), 2);
await drop(await boxOf(tile(3)), await mid(tile(4)), 700);
await wait(60);
check("4 the checkbox held first still paints; the last one out leaves the mode", await picked(), 0);
await pick(1, 2);
await press(await mid(tile(2)), 700);
check("4 held still: nothing yet", await picked(), 2);
await page.mouse.up();
await wait(60);
check("4 its release toggles it as a click", await picked(), 1);
await drop(await mid(tile(6)), await mid(row(E, "clean")), 600);
check("4 an unselected one held first goes alone; the picked one stays picked", [await toastText(), calls, await picked()], ["Moved to Elena · Clean Undo", ["link 1 Elena clean", "unlink 1 Anna"], 1]);
calls = [];
await drop(await mid(tile(1)), { x: 900, y: 900 });
await wait(80);
check("4 let go on nothing: the selection as it was, nothing sent, no detail", [await picked(), calls, await detail()], [1, [], 0]);
await page.keyboard.press("Escape");
const c = await mid(tile(3));
await page.mouse.click(c.x, c.y);
await wait(80);
check("4 a click still opens the detail", await detail(), 1);

// 5 — the writes that fail
await open(`character:${A}/clean`, 3, () => [[A, "clean"]]);
await pick(1, 2, 3);
failOn = "link";
await drop(await mid(tile(1)), await mid(row(E, "clean")));
check("5 the link refused: nothing leaves Anna, the selection kept", [await toastText(), calls, where(), await picked()], ["The character folder could not be changed The database did not answer.", ["link 3 Elena clean"], { "Anna clean": 3 }, 3]);
failOn = "unlink";
await drop(await mid(tile(1)), await mid(row(E, "clean")));
check("5 the unlink refused: in both, said so, no Undo, the selection kept", [await toastText(), where(), await picked()], ["3 pictures are in both Anna and Elena They could not be taken out of Anna: The database did not answer.", { "Anna clean": 3, "Elena clean": 3 }, 3]);
calls = [];
await drop(await mid(tile(1)), await mid(row(E, "clean")));
check("5 dropped again: only the unlink is sent", [await toastText(), calls, where(), await picked()], ["3 pictures moved to Elena · Clean Undo", ["unlink 3 Anna"], { "Elena clean": 3 }, 0]);
await undo();
check("5 its Undo leaves Elena's links, which were there before that drop", [await toastText(), where()], ["Moved back to Anna", { "Anna clean": 3, "Elena clean": 3 }]);

// 6 — a raw never sorted, dropped in her Raw: the sort may file it later, so no Undo
await open(`character:${A}/raw`, 2, () => [[A, "raw"]]);
unsorted = new Set([uid(2)]);
await page.reload();
await page.waitForSelector(".lib-tile[data-id]");
await wait(250);
await drop(await mid(tile(1)), await mid(row(E, "raw")), 600);
check("6 a sorted raw: Undo", await toastText(), "Moved to Elena · Raw Undo");
await page.keyboard.press("Escape");
await drop(await mid(tile(2)), await mid(row(E, "raw")), 600);
check("6 an unsorted one: moved, no Undo", await toastText(), "Moved to Elena · Raw");

// 7 — the light theme, the phone
await open(`character:${A}/clean`, 9, () => [[A, "clean"]], "light");
await pick(1, 2, 3, 4);
await press(await mid(tile(2)));
await dragTo(await mid(row(E, "clean")));
await wait(80);
await shot("7-over-light");
await page.mouse.up();
await page.setViewportSize({ width: 390, height: 800 });
await page.goto(`https://lab.test/library?folder=${encodeURIComponent(`character:${A}/clean`)}`);
await wait(900);
await shot("7-phone");
check("7 the phone: no tile drags", [(await page.locator(".lib-tile[data-id]").count()) > 0, await page.locator('[draggable="true"]').count()], [true, 0]);
check("no page error", errors, []);
await browser.close();
console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
