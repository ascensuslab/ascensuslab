// CP1 (2026-12-14) — Candid photos' rows in a real browser, on fake data: the real References + CandidPhotos bundled by
// esbuild, every request answered here (anything else refused — no server, no database, no network), coloured pictures.
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/candid-rows-walk.mts [a folder for the screenshots]

import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, type Plugin } from "esbuild";
import { BRAND } from "@/lib/brand";

const at = process.env.PLAYWRIGHT_CORE;
if (!at) {
  console.log("skipped: set PLAYWRIGHT_CORE to an installed playwright-core");
  process.exit(0);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- not a package of the repo: no types here
const { chromium } = createRequire(import.meta.url)(resolve(at)) as any;
const SHOTS = process.argv[2] ?? null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// ── the page: ?r=<w>x<h>,… the photos · up=<w>x<h>,… the ones going up · phone=1 · ct=off (not connected) | none (no way to open it) ──
const ENTRY = `
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css"; import "@/components/characters/characters.css";
import References from "@/components/characters/References";
import CandidPhotos from "@/components/characters/CandidPhotos";
import { CANDID_ROLE, emptyAssets } from "@/lib/characters";
const q = new URL(location.href).searchParams, phone = q.get("phone") === "1", none = new Set(), noop = () => {};
const sizes = (k) => (q.get(k) ?? "").split(",").filter(Boolean).map((x) => x.split("x").map(Number));
const did = (window.__did = []);
const c = { id: "c1", user_id: "u", name: "Ember", gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null, avatar_url: null,
  agency_names: [], created_at: "", updated_at: "", assets: emptyAssets(), default_outfit: null };
const photos = sizes("r").map(([width, height], i) => ({ id: "p" + i, character_id: "c1", role: CANDID_ROLE, url: "${BRAND.storageUrl}/o/" + i + "-" + width + "x" + height + ".jpg",
  name: i + ".jpg", width, height, is_default: false, sort: i, created_at: "2026-12-14T00:00:00Z", for_use: "any", label: null }));
const up = sizes("up").map(([w, h], i) => ({ uid: i, slot: null, candid: true, preview: "https://lab.test/o/" + (70 + i) + "-" + w + "x" + h + ".jpg", name: "up.jpg", pct: 40 }));
const list = <CandidPhotos c={c} photos={photos} pending={up} working={none} phone={phone} ctOn={q.get("ct") !== "off"} generations={{ picks: [], hasMore: false, loadingMore: false, loadMore: noop }}
  onAddFiles={(fs) => did.push("files:" + fs.map((f) => f.name).join(","))} onAddFrom={noop} onPickCt={q.get("ct") === "none" ? undefined : () => did.push("ct")} onRemove={noop} />;
createRoot(document.getElementById("root")).render(<div className="ch-scroll ch-one" data-flush="1">
  <References c={c} names={{}} uses={[]} pending={[]} working={none} phone={phone} view="candids" candids={{ count: photos.length, onFiles: noop, view: list }}
    onAddFiles={noop} onAddExtras={noop} onMoveToExtras={noop} onPutInSlot={noop} onSetUse={noop} onSetLabel={noop} onRemove={noop} />
</div>);
`;
const NAV = `const r = { push() {}, replace() {}, prefetch() {}, back() {}, refresh() {} }; const q = new URLSearchParams();
export const usePathname = () => "/characters/c1"; export const useSearchParams = () => q; export const useRouter = () => r; export const useParams = () => ({});
export const redirect = () => {}; export const notFound = () => {};`;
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
  bundle: true, write: false, outdir: join(tmpdir(), "candid-rows-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = `<!doctype html><html class="dark" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>@layer base{button{background:none}}</style><link rel="stylesheet" href="/a.css"></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const u = new URL(route.request().url());
  const pic = u.pathname.match(/\/o\/(\d+)-(\d+)x(\d+)\.jpg$/);
  if (pic) {
    const [n, w, h] = pic.slice(1).map(Number);
    // the frame touches the picture's four edges: a crop would show
    const body = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect x="12" y="12" width="${w - 24}" height="${h - 24}" fill="hsl(${(n * 47) % 360} 40% 48%)" stroke="#fff" stroke-width="24"/><text x="${w / 2}" y="${h / 2 + 90}" font-size="260" text-anchor="middle" fill="#fff">${n + 1}</text></svg>`;
    return route.fulfill({ contentType: "image/svg+xml", body });
  }
  if (u.host !== "lab.test") return route.abort();
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (u.pathname === "/") return route.fulfill({ contentType: "text/html", body: HTML });
  return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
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
const PHONE = 390;
const pageAt = async (width: number, q: string) => {
  const phone = width <= 700;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 1000 }, deviceScaleFactor: 2, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.route("**/*", answer);
  const p = await ctx.newPage();
  p.on("pageerror", (e: Error) => errors.push(e.message));
  await p.goto(`https://lab.test/?${q}${phone ? "&phone=1" : ""}`);
  await p.waitForSelector(".ch-cands");
  await p.waitForTimeout(400);
  return p;
};
type Tile = { x: number; r: number; y: number; w: number; h: number; want: number; photo: boolean; sharp: boolean };
/** the list's inner edges and its rows, as drawn */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rowsOf = async (p: any) => {
  const got = (await p.locator(".ch-cands").evaluate((el: HTMLElement) => {
    const b = el.getBoundingClientRect(), s = getComputedStyle(el);
    const tiles = [...el.querySelectorAll<HTMLElement>(".ch-cand, .ch-cadd")].map((t) => {
      const q = t.getBoundingClientRect(), photo = t.classList.contains("ch-cand");
      const crisp = t.querySelector<HTMLImageElement>("img[data-crisp]");
      const file = Number(crisp?.currentSrc.match(/-(\d+)x\d+\.jpg$/)?.[1] ?? 0), given = Number(crisp?.currentSrc.match(/width=(\d+)/)?.[1] ?? 0);
      return { x: q.left, r: q.right, y: q.top, w: q.width, h: q.height, photo, want: photo ? Number(t.style.getPropertyValue("--r") || 0.75) : 0.75, sharp: !crisp || given >= Math.min(file, Math.floor(q.width * devicePixelRatio)) };
    });
    return { left: b.left + parseFloat(s.paddingLeft), right: b.right - parseFloat(s.paddingRight), bottom: b.bottom, tiles };
  })) as { left: number; right: number; bottom: number; tiles: Tile[] };
  const rows: Tile[][] = [];
  for (const t of got.tiles) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - t.y) < 1) row.push(t);
    else rows.push([t]);
  }
  return { ...got, rows };
};
type Got = Awaited<ReturnType<typeof rowsOf>>;
const full = (g: Got) => g.rows.slice(0, -1);
const edgeToEdge = (g: Got) => full(g).every((row) => Math.abs(row[0].x - g.left) <= 1 && Math.abs(row.at(-1)!.r - g.right) <= 1);
const oneHeight = (g: Got) => g.rows.every((row) => row.every((t) => Math.abs(t.h - row[0].h) <= 1));
const shapes = (g: Got) => g.tiles.every((t) => Math.abs(t.w / t.h / t.want - 1) <= 0.01);
const gaps = (g: Got, gap: number) => g.rows.every((row, i) => row.every((t, k) => !k || Math.abs(t.x - row[k - 1].r - gap) <= 0.1) && (!i || Math.abs(row[0].y - g.rows[i - 1][0].y - g.rows[i - 1][0].h - gap) <= 1));
const heights = (g: Got) => g.rows.map((row) => Math.round(row[0].h));
/** every row but the last edge to edge; one height a row; shapes kept; the gaps; nothing under the last row; sharp */
const sound = (g: Got, gap: number) => [edgeToEdge(g), oneHeight(g), shapes(g), gaps(g, gap), Math.abs(g.bottom - g.rows.at(-1)![0].y - g.rows.at(-1)![0].h) <= 1, g.tiles.every((t) => t.sharp)];
const SOUND = [true, true, true, true, true, true];

const P = "1200x1600", S = "1080x1920", Q = "1080x1350", L = "1920x1080", K = "1500x1500", W = "1600x1200", T = "1000x1500";
const MIXED = [P, S, P, Q, L, P, K, S, T, P, W, P, Q, S, P, P, L, T, S, K, P, Q, P, W, S].join(",");
for (const w of [1100, 1280, 1512, 1900, PHONE]) {
  const p = await pageAt(w, `r=${MIXED}`), g = await rowsOf(p), hs = heights(g), base = w === PHONE ? 115 : 210;
  const mean = full(g).reduce((n, r) => n + r[0].h, 0) / full(g).length;
  console.log(`     ${w}: rows ${hs.join(" · ")} (full rows' mean ${Math.round(mean)})`);
  check(`1 ${w}, 25 mixed photos: full rows edge to edge, one height a row, shapes kept, the gaps, no strip under, sharp at 2×`, sound(g, w === PHONE ? 6 : 8), SOUND);
  check(`1 ${w}: the last row keeps the base height, no row far above it`, [hs.at(-1), full(g).every((r) => r[0].h <= base * (w === PHONE ? 1.6 : 1.35))], [base, true]);
  if (SHOTS && (w === 1512 || w === PHONE)) await p.screenshot({ path: join(SHOTS, `candid-${w}.png`), fullPage: true });
  await p.context().close();
}
// every width, a step at a time: the dashed tile in the last photos' row, or alone on its own
for (const [name, r] of [["25 mixed", MIXED], ["9 portraits", Array(9).fill(P).join(",")], ["12 tall", Array(12).fill(S).join(",")]] as const) {
  const p = await pageAt(800, `r=${r}`);
  const bad: string[] = [];
  const seen = new Set<string>();
  let top = 0;
  for (let w = 800; w <= 2000; w += 12) {
    await p.setViewportSize({ width: w, height: 1000 });
    const g = await rowsOf(p);
    if (!edgeToEdge(g) || !oneHeight(g) || !shapes(g) || !gaps(g, 8)) bad.push(`${w}`);
    if (w >= 1100) top = Math.max(top, ...full(g).map((x) => x[0].h));
    const last = g.rows.at(-1)!;
    seen.add(last.every((t) => !t.photo) ? "alone" : "together");
  }
  console.log(`     1100–2000, ${name}: tallest row ${Math.round(top)}; the dashed tile: ${[...seen].sort().join(", ")}`);
  check(`2 800–2000 every 12 px, ${name}: every row sound`, bad, []);
  await p.context().close();
}
// few photos: one row, not stretched, the dashed tile after them
for (const [n, r] of [[0, ""], [1, P], [2, `${P},${L}`], [3, `${S},${K},${P}`]] as const) {
  const p = await pageAt(1280, `r=${r}`), g = await rowsOf(p);
  check(`3 1280, ${n} photo${n === 1 ? "" : "s"}: one row at the base height, the one dashed tile after`, [heights(g), g.rows[0].map((t) => t.photo), sound(g, 8)], [[210], [...Array(n).fill(true), false], SOUND]);
  await p.context().close();
}
// a panorama: whole, never wider than the list; the row before it never past twice the base height
for (const w of [1100, PHONE]) {
  const p = await pageAt(w, `r=${[P, "9000x1500", S, P, L, P].join(",")}`), g = await rowsOf(p);
  const pano = g.tiles[1];
  check(`4 ${w}, a 6:1 panorama: whole at its shape, as wide as the list; one height a row; no row past the tallest allowed`, [shapes(g), oneHeight(g), Math.abs(pano.w - (g.right - g.left)) <= 1, g.rows.every((x) => x[0].h <= (w === PHONE ? 310 : 480) + 1)], [true, true, true, true]);
  await p.context().close();
}
// on the phone, a landscape after one portrait shares its row (the portrait is never blown up alone)
for (const w of [360, 375, 384, PHONE, 393, 402, 412, 430]) {
  const p = await pageAt(w, `r=${[P, L, K, L, S, L, P, P, L].join(",")}`), g = await rowsOf(p);
  check(`5 ${w}, portraits and landscapes: sound, no portrait or square alone on a full row`, [sound(g, 6), full(g).some((x) => x.length === 1 && x[0].want <= 1)], [SOUND, false]);
  await p.context().close();
}
// going up: 3:4, then the preview's own shape
{
  const p = await pageAt(1280, `r=${P}&up=${L},1x1`), g = await rowsOf(p);
  const ws = g.tiles.slice(0, 3).map((t) => Math.round((t.w / t.h) * 100) / 100);
  check("6 a photo going up takes its preview's shape; none to read: 3:4", [ws, heights(g)], [[0.75, 1.78, 0.75], [210]]);
  await p.context().close();
}
// the menu at both edges, the lightbox; then the dashed tile's words on the phone
{
  const p = await pageAt(1280, `r=${MIXED}`), g = await rowsOf(p);
  for (const [name, i] of [["first", 0], ["last", g.rows[0].length - 1]] as const) {
    const tile = p.locator(`[data-candid="p${i}"]`);
    await tile.hover();
    await tile.locator(".opt").click();
    await p.waitForTimeout(250);
    const m = await p.locator("[data-candid-menu]").evaluate((e: HTMLElement) => [e.getBoundingClientRect().left, e.getBoundingClientRect().right]);
    const t = g.tiles[i];
    check(`7 the ${name} tile of a row: its menu inside the list, on the tile's edge`, [m[0] >= g.left - 1 && m[1] <= g.right + 1, Math.abs(m[0] - t.x) <= 1 || Math.abs(m[1] - t.r) <= 1], [true, true]);
    if (SHOTS && name === "last") await p.screenshot({ path: join(SHOTS, "candid-1280-menu.png") });
    await p.keyboard.press("Escape");
  }
  await p.locator('[data-candid="p2"] .hit').click();
  await p.waitForTimeout(300);
  check("7 a click opens the lightbox", await p.locator('[role="dialog"]').count(), 1);
  await p.context().close();
}
{
  const p = await pageAt(PHONE, `r=${P}`);
  check("8 the phone: the dashed tile's words fit", await p.locator(".ch-cadd").evaluateAll((bs: HTMLElement[]) => bs.map((b) => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight)), [true]);
  if (SHOTS) await p.screenshot({ path: join(SHOTS, "candid-390-one.png") });
  await p.context().close();
}
// CP2: Add photos asks where they come from
const ASK = ["Upload from this device", "From her generations", "From Content Tracker"];
for (const w of [1280, PHONE]) {
  for (const [name, r] of [["no photo", ""], ["one photo", P], ["25 mixed", MIXED]] as const) {
    const p = await pageAt(w, `r=${r}`), add = p.locator('[data-add="candid"]'), menu = p.locator('[role="menu"]');
    const press = () => (w === PHONE ? add.tap() : add.click());
    const state = () => add.evaluate((b: HTMLElement) => [b.getAttribute("aria-haspopup"), b.getAttribute("aria-expanded"), document.activeElement === b]);
    const focused = () => p.evaluate(() => document.activeElement?.textContent);
    const did = () => p.evaluate(() => (window as unknown as { __did: string[] }).__did);
    const shot = async (what: string) => SHOTS && name !== "one photo" && (await p.screenshot({ path: join(SHOTS, `add-${w}-${name === "no photo" ? "empty-" : ""}${what}.png`) }));
    await add.scrollIntoViewIfNeeded();
    await shot("closed");
    const before = await rowsOf(p);
    check(`9 ${w}, ${name}: one dashed tile, its menu closed`, [await p.locator(".ch-cadd").count(), await add.textContent(), await menu.count(), (await state()).slice(0, 2)], [1, "Add photos", 0, ["menu", "false"]]);
    await press();
    await p.waitForTimeout(200);
    await shot("open");
    const box = await menu.evaluate((e: HTMLElement) => {
      const b = e.getBoundingClientRect();
      // every row can be pressed: nothing over it, nothing cut
      const rows = [...e.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((x) => (({ left, top, width, height }) => x.contains(document.elementFromPoint(left + width / 2, top + height / 2)))(x.getBoundingClientRect()));
      return { inside: b.left >= 8 && b.top >= 8 && b.right <= innerWidth - 8 && b.bottom <= innerHeight - 8, rows, cut: [...e.querySelectorAll<HTMLElement>(".n")].some((n) => n.scrollWidth > n.clientWidth) };
    });
    check(`9 ${w}, ${name}: open, its three choices, whole inside the window, the first one focused, the rows unmoved`, [await menu.locator('[role="menuitem"]').allTextContents(), box, (await state())[1], await focused(), JSON.stringify((await rowsOf(p)).tiles) === JSON.stringify(before.tiles)], [ASK, { inside: true, rows: [true, true, true], cut: false }, "true", ASK[0], true]);
    await p.keyboard.press("ArrowDown");
    const second = await focused();
    await p.keyboard.press("End");
    const end = await focused();
    await p.keyboard.press("Escape");
    check(`9 ${w}, ${name}: the arrows and End move, Esc closes and gives the focus back`, [second, end, await menu.count(), await state()], [ASK[1], ASK[2], 0, ["menu", "false", true]]);
    await press();
    // the empty foot of the page (on a photo, the press would open it)
    const foot = p.viewportSize()!.height - 10;
    await (w === PHONE ? p.touchscreen.tap(w / 2, foot) : p.mouse.click(w / 2, foot));
    await p.waitForTimeout(100);
    const outside = [await menu.count(), (await state())[2]];
    await press();
    await press();
    check(`9 ${w}, ${name}: a press outside closes it (the focus back), a second press on the tile too`, [...outside, await menu.count()], [0, true, 0]);
    // the choices
    await press();
    const [chooser] = await Promise.all([p.waitForEvent("filechooser", { timeout: 3000 }), menu.locator('[role="menuitem"]').nth(0).click()]);
    await chooser.setFiles([1, 2].map((i) => ({ name: `${i}.png`, mimeType: "image/png", buffer: Buffer.from("x") })));
    check(`9 ${w}, ${name}: Upload from this device opens the file picker, several at once`, [chooser.isMultiple(), await did(), await menu.count()], [true, ["files:1.png,2.png"], 0]);
    await press();
    await menu.locator('[role="menuitem"]').nth(2).click();
    check(`9 ${w}, ${name}: From Content Tracker opens it`, [await did(), await menu.count()], [["files:1.png,2.png", "ct"], 0]);
    await add.focus();
    await p.keyboard.press("Enter");
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    check(`9 ${w}, ${name}: From her generations, by the keyboard alone, opens her pictures`, [await p.locator("[data-candid-picker]").count(), await menu.count(), (await did()).length], [1, 0, 2]);
    await p.context().close();
  }
}
for (const ct of ["off", "none"]) {
  const p = await pageAt(1280, `r=${P}&ct=${ct}`);
  await p.locator('[data-add="candid"]').click();
  check(`9 the Content Tracker ${ct === "off" ? "not connected" : "not offered"}: two choices`, await p.locator('[role="menuitem"]').allTextContents(), ASK.slice(0, 2));
  await p.context().close();
}
check("no error in the page", errors, []);
await browser.close();
console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
