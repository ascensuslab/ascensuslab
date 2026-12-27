// PZ3 (2026-12-22, Bartolic: "the image needs move not zoom inside the image", "zoom should work on videos and when we have
// compare on it should zoom only one") — the Lightbox's zoom in a real browser: the app's own Lightbox and Compare bundled
// by esbuild (scripts/saved-lightbox-walk.mts' way), on test pictures and clips made here; every request is answered here.
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/lightbox-zoom-walk.mts [a folder for the screenshots]

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, type Plugin } from "esbuild";
import ffmpeg from "ffmpeg-static";

const at = process.env.PLAYWRIGHT_CORE;
if (!at) {
  console.log("skipped: set PLAYWRIGHT_CORE to an installed playwright-core");
  process.exit(0);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- not a package of the repo: no types here
const { chromium } = createRequire(import.meta.url)(resolve(at)) as any;
const SHOTS = process.argv[2] ?? null;
const STORE = "https://storage.ascensuslab.com";

// ── the files: a 4:5 picture and a 9:16 one, a 9:16 clip and a 4:5 one (webm: the test browser has no H.264) ──
const dir = mkdtempSync(join(tmpdir(), "lb-zoom-"));
const make = (name: string, src: string, ...args: string[]) => {
  execFileSync(ffmpeg as unknown as string, ["-v", "error", "-y", "-f", "lavfi", "-i", src, ...args, join(dir, name)]);
  return readFileSync(join(dir, name));
};
const FILES: Record<string, [string, Buffer]> = {
  p45: ["image/jpeg", make("p45.jpg", "testsrc2=size=1080x1350", "-frames:v", "1")],
  p916: ["image/jpeg", make("p916.jpg", "testsrc=size=720x1280", "-frames:v", "1")],
  v916: ["video/webm", make("v916.webm", "testsrc2=size=360x640:rate=24:duration=3", "-c:v", "libvpx", "-b:v", "1M")],
  v45: ["video/webm", make("v45.webm", "testsrc=size=480x600:rate=24:duration=3", "-c:v", "libvpx", "-b:v", "1M")],
};
rmSync(dir, { recursive: true, force: true });

// ── the page: ?case=<its items> ──
const NAV = `
export const usePathname = () => "/x"; export const useSearchParams = () => new URLSearchParams();
const R = { push() {}, replace() {}, prefetch() {}, back() {}, refresh() {} }; export const useRouter = () => R;
export const useParams = () => ({}); export const redirect = () => {}; export const notFound = () => {};
`;
const ENTRY = `
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css"; import "@/components/lightbox/lightbox.css";
import Lightbox from "@/components/lightbox/Lightbox";
import CompareLightbox from "@/components/lightbox/CompareLightbox";
const S = "${STORE}/t/";
// every item says 9:16, as a feed does that has no size for its files
const it = (key, file, more = {}) => ({ key, url: S + file, video: file[0] === "v", ar: 9 / 16, ratio: "9:16", id: key, name: "Test", seconds: file[0] === "v" ? 3 : 0, sources: [], info: [], file: { type: "JPG" }, poster: file[0] === "v" ? S + "p916" : undefined, ...more });
const from = (file) => ({ sources: [{ label: "Clip", meta: "", thumb: S + "p916", video: file[0] === "v", url: S + file, original: true }], pair: true });
const CASES = {
  one: [it("a", "p45"), it("b", "p45")],
  video: [it("v", "v916")],
  pair: [it("o", "p45", from("p916"))],
  vpair: [it("w", "v916", from("v45"))],
  grid: [it("g1", "p45", { ar: 0.8 }), it("g2", "p916"), it("g3", "v916"), it("g4", "p45", { ar: 0.8 })],
};
const c = new URLSearchParams(location.search).get("case");
function App() {
  const [open, setOpen] = useState(CASES[c][0].key);
  window.closed = open === null;
  return c === "grid" ? <CompareLightbox items={CASES.grid} onClose={() => (window.closed = true)} /> : <Lightbox items={CASES[c]} openKey={open} onOpen={setOpen} />;
}
createRoot(document.getElementById("root")).render(<App />);
`;
const stubs: Plugin = {
  name: "stubs",
  setup(b) {
    b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "nav", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: NAV, loader: "js", resolveDir: process.cwd() }));
    b.onResolve({ filter: /^(https?:|data:|\/)/ }, (a) => (a.kind === "url-token" ? { external: true } : undefined));
  },
};
const env = { NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "https://lab.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test", NEXT_PUBLIC_STORAGE_URL: STORE };
const out = await build({
  stdin: { contents: ENTRY, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, write: false, outdir: join(tmpdir(), "lightbox-zoom-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) =>
  `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/a.css"><style>html,body{height:100%;margin:0;background:linear-gradient(120deg,#c9a,#9bc 50%,#ac9)}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const u = new URL(route.request().url());
  const head = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (u.pathname === "/x") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "light") });
  const f = u.origin === STORE ? FILES[u.pathname.split("/").pop() ?? ""] : undefined;
  if (f) return route.fulfill({ contentType: f[0], headers: head, body: f[1] });
  return route.fulfill({ status: 404, contentType: "application/json", headers: head, body: "{}" });
}

// ── the walk ──
let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown = true) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
};
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
const errors: string[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Page = any;
type Box = { x: number; y: number; w: number; h: number };
const pageAt = async (name: string, theme = "light"): Promise<Page> => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route("**/*", answer);
  const p = await ctx.newPage();
  await p.addInitScript("window.__name = (f) => f");
  p.on("pageerror", (e: Error) => errors.push(e.message));
  p.on("console", (m: { type: () => string; text: () => string }) => {
    if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text());
  });
  await p.goto(`https://lab.test/x?case=${name}&theme=${theme}`);
  await p.waitForSelector(".lb-zoom");
  await p.waitForTimeout(700);
  return p;
};
const shot = async (p: Page, n: string) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });
/** an element on the screen, its transform in */
const rect = (p: Page, sel: string, n = 0): Promise<Box> => p.locator(sel).nth(n).evaluate((e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const pic = (p: Page, n = 0) => rect(p, ".lb-zoom-in", n);
const near = (a: number, b: number, by = 1.5) => Math.abs(a - b) <= by;
const same = (a: Box, b: Box) => near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);
/** drawn and at rest (the test browser draws in software: a frame can take a while) */
const still = async (p: Page) => {
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await p.waitForFunction(() => !document.querySelector(".lb-zoom[data-moving]"));
};
/** the pinch as Chrome sends it: ctrl + wheel, deltaY = −100 × ln(scale) */
const pinch = async (p: Page, x: number, y: number, by: number) => {
  await p.mouse.move(x, y);
  await p.keyboard.down("Control");
  for (let i = 0; i < 10; i++) await p.mouse.wheel(0, (-100 * Math.log(by)) / 10);
  await p.keyboard.up("Control");
  await still(p);
};
const dragBy = async (p: Page, x: number, y: number, dx: number, dy: number) => {
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await p.mouse.move(x + dx, y + dy, { steps: 4 });
  await p.mouse.up();
  await still(p);
};
/** is the zoomed layer what a pointer meets there (so: drawn there, not cut off, not under something)? */
const hit = (p: Page, x: number, y: number, n = 0) => p.evaluate(([X, Y, N]: number[]) => document.elementsFromPoint(X, Y)[0]?.closest(".lb-zoom") === document.querySelectorAll(".lb-zoom")[N], [x, y, n]);
const isClosed = (p: Page) => p.evaluate("window.closed === true");

const picture = async (theme: string) => {
  const p = await pageAt("one", theme);
  const t = `picture ${theme}`;
  const f = await rect(p, ".lb-media");
  check(`${t}: the frame has the file's own shape (4:5), no black bars`, near(f.w / f.h, 0.8, 0.01));
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
  // round a spot off the middle
  const sx = f.x + f.w * 0.3, sy = f.y + f.h * 0.25;
  await pinch(p, sx, sy, 2);
  const z = await pic(p);
  check(`${t}: a pinch of 2 makes it twice as big (the fingers' own scale)`, near(z.w / f.w, 2, 0.03));
  check(`${t}: the spot under the pointer stays under it`, near((sx - z.x) / z.w, 0.3, 0.005) && near((sy - z.y) / z.h, 0.25, 0.005));
  check(`${t}: it is drawn outside its frame, over the stage`, [await hit(p, f.x + f.w + 60, cy), await hit(p, f.x - 60, cy)], [true, true]);
  const stage = await rect(p, ".lb-mid"), strip = await rect(p, ".lb-bottom");
  check(`${t}: not over the top bar or the strip`, [await hit(p, cx, stage.y - 10), await hit(p, cx, strip.y + 10)], [false, false]);
  await shot(p, `1-picture-zoomed-${theme}`);
  await dragBy(p, cx, cy, 230, 90);
  const d = await pic(p);
  check(`${t}: a drag moves the whole picture by as much`, near(d.x - z.x, 230) && near(d.y - z.y, 90));
  check(`${t}: the click that ends the drag closes nothing`, await isClosed(p), false);
  await shot(p, `2-picture-moved-${theme}`);
  await p.mouse.move(cx, cy);
  await p.evaluate(() => {
    const el = document.querySelector(".lb-zoom")!;
    const e = new WheelEvent("wheel", { deltaX: 40, deltaY: 30, bubbles: true, cancelable: true, clientX: 500, clientY: 400 });
    Object.defineProperty(e, "wheelDeltaY", { value: -90 });
    el.dispatchEvent(e);
  });
  await still(p);
  const s = await pic(p);
  check(`${t}: two fingers move it`, near(d.x - s.x, 40) && near(d.y - s.y, 30));
  await dragBy(p, cx, cy, -3000, 0);
  const far = await pic(p);
  check(`${t}: thrown to a side it stays in reach`, far.x + far.w > stage.x + 100 && far.x < stage.x + stage.w - 100);
  await p.mouse.dblclick(Math.max(stage.x + 60, far.x + 60), cy);
  await still(p);
  check(`${t}: a double click brings it home`, [same(await pic(p), f), await p.locator(".lb-zoom[data-zoom]").count()], [true, 0]);
  // beside the picture
  await pinch(p, f.x - 120, cy, 1.6);
  check(`${t}: a pinch beside the picture zooms it too`, near((await pic(p)).w / f.w, 1.6, 0.03));
  await pinch(p, cx, cy, 0.3);
  check(`${t}: pinched back out it is home`, same(await pic(p), f));
  // a mouse wheel
  await p.mouse.move(cx, cy);
  await p.evaluate(([x, y]: number[]) => {
    const e = new WheelEvent("wheel", { deltaY: -4, bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(e, "wheelDeltaY", { value: 120 });
    document.querySelector(".lb-zoom")!.dispatchEvent(e);
  }, [cx, cy]);
  await still(p);
  check(`${t}: one slow notch of a mouse wheel is 1.1×`, near((await pic(p)).w / f.w, 1.105, 0.01));
  // the next item opens whole, in its own shape, from its first frame
  await p.evaluate(() => {
    const seen: number[] = ((window as unknown as { seen: number[] }).seen = []);
    const look = () => { const r = document.querySelector(".lb-media")?.getBoundingClientRect(); if (r) seen.push(+(r.width / r.height).toFixed(2)); if (seen.length < 60) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  await p.keyboard.press("ArrowRight");
  await p.waitForTimeout(500);
  check(`${t}: a step opens the next one whole, its frame right at once`, [await p.locator(".lb-zoom[data-zoom]").count(), [...new Set(await p.evaluate("window.seen"))]], [0, [0.8]]);
  await p.context().close();
};

const video = async () => {
  const p = await pageAt("video");
  const f = await rect(p, ".lb-media"), bar = await rect(p, ".lb-ctl .bar");
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
  await pinch(p, cx, cy, 2);
  check("video: zooms as a picture does, over the stage", [near((await pic(p)).w / f.w, 2, 0.03), await hit(p, f.x - 40, cy)], [true, true]);
  check("video: its controls stay in place, over it", [same(await rect(p, ".lb-ctl .bar"), bar), await hit(p, cx, bar.y)], [true, false]);
  await shot(p, "3-video-zoomed");
  const z = await pic(p);
  const paused = () => p.locator("video").evaluate((v: HTMLVideoElement) => v.paused);
  const was = await paused();
  await dragBy(p, cx, cy, -150, 60);
  const d = await pic(p);
  check("video: a drag moves it and does not play or pause it", [near(d.x - z.x, -150) && near(d.y - z.y, 60), await paused()], [true, was]);
  await p.mouse.click(cx, cy);
  await p.waitForTimeout(200);
  check("video: a click still plays / pauses it", await paused(), !was);
  await p.context().close();
};

const pair = async (name: "pair" | "vpair") => {
  const p = await pageAt(name);
  await p.waitForSelector(".lb-two");
  const l = await rect(p, ".lb-one", 0), r = await rect(p, ".lb-one", 1);
  check(`${name}: each at its file's own shape`, [l, r].map((b) => +(b.w / b.h).toFixed(1)), name === "pair" ? [0.6, 0.8] : [0.8, 0.6]);
  await pinch(p, l.x + l.w / 2, l.y + l.h / 2, 2.2);
  // ZL1: the same scale, the same spot, both sides
  const at = async () => {
    const [a, b] = [await pic(p, 0), await pic(p, 1)];
    return { s: [a.w / l.w, b.w / r.w], x: [(a.x - l.x) / l.w, (b.x - r.x) / r.w], y: [(a.y - l.y) / l.h, (b.y - r.y) / r.h] };
  };
  const alike = (z: Awaited<ReturnType<typeof at>>) => [z.s, z.x, z.y].every(([a, b]) => near(a, b, 0.01));
  const one = await at();
  check(`${name}: a pinch on one side zooms both the same`, [near(one.s[0], 2.2, 0.03), alike(one)], [true, true]);
  check(`${name}: each takes its half of the stage and never covers the other`, [await hit(p, l.x - 40, l.y + l.h / 2, 0), await hit(p, r.x + 10, r.y + r.h / 2, 1)], [true, true]);
  await shot(p, `4-${name}-zoomed`);
  await pinch(p, r.x + r.w * 0.3, r.y + r.h * 0.3, 1.4);
  const two = await at();
  check(`${name}: a pinch on the other side carries on from there, both again`, [near(two.s[1], 2.2 * 1.4, 0.06), alike(two)], [true, true]);
  await dragBy(p, r.x + r.w / 2, r.y + r.h / 2, -60, 50);
  const moved = await at();
  check(`${name}: a drag on one moves both`, [near((moved.x[1] - two.x[1]) * r.w, -60), near((moved.y[1] - two.y[1]) * r.h, 50), alike(moved)], [true, true, true]);
  await dragBy(p, l.x + l.w / 2, l.y + l.h / 2, -3000, 0);
  const thrown = await at();
  check(`${name}: thrown to a side, both stay in sight`, [alike(thrown), thrown.x.every((x, i) => x + thrown.s[i] > 0.3)], [true, true]);
  await p.mouse.dblclick(l.x + 20, l.y + l.h / 2);
  await still(p);
  check(`${name}: a double click on one brings both home`, [same(await pic(p, 0), l), same(await pic(p, 1), r)], [true, true]);
  await pinch(p, l.x + l.w / 2, l.y + l.h / 2, 2.2);
  await shot(p, `5-${name}-zoomed-again`);
  await p.locator("[data-swap]").click();
  await p.waitForTimeout(200);
  const l2 = await rect(p, ".lb-one", 0);
  check(`${name}: sides swapped, each keeps to its new half`, [l2.x > r.x - r.w / 2, await hit(p, l2.x + l2.w + 30, l2.y + l2.h / 2, 0)], [true, true]);
  await p.context().close();
};

const grid = async () => {
  const p = await pageAt("grid");
  const tiles: Box[] = await Promise.all([0, 1, 2, 3].map((i) => rect(p, ".lbc-media", i)));
  const mid = (b: Box) => [b.x + b.w / 2, b.y + b.h / 2] as const;
  await pinch(p, ...mid(tiles[1]), 1.8);
  const zoomed = () => Promise.all([0, 1, 2, 3].map(async (i) => +((await pic(p, i)).w / tiles[i].w).toFixed(1)));
  check("grid: only the tile under the pointer zooms", await zoomed(), [1, 1.8, 1, 1]);
  check("grid: over its neighbour", await hit(p, tiles[1].x - 20, mid(tiles[1])[1], 1));
  await shot(p, "6-compare-grid");
  await dragBy(p, ...mid(tiles[1]), 0, 80);
  check("grid: a drag does not open the tile", await p.locator("[data-compare-grid]").count(), 1);
  await pinch(p, tiles[3].x + tiles[3].w - 20, mid(tiles[3])[1], 1.5);
  await still(p);
  check("grid: another one zoomed sends the first home", await zoomed(), [1, 1, 1, 1.5]);
  await p.context().close();
};

// a real trackpad pinch, made by the browser itself: the picture grows as much as the fingers spread. Its events carry a
// mouse notch's wheelDeltaY (±120), which PZ2 took for a mouse and zoomed four times too slowly
const trackpad = async () => {
  const p = await pageAt("one");
  const f = await rect(p, ".lb-media");
  await p.evaluate(() => {
    const seen = ((window as unknown as { seen: number[][] }).seen = []) as number[][];
    window.addEventListener("wheel", (e) => seen.push([e.deltaY, Math.abs((e as WheelEvent & { wheelDeltaY: number }).wheelDeltaY)]), true);
  });
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Input.synthesizePinchGesture", { x: Math.round(f.x + f.w / 2), y: Math.round(f.y + f.h / 2), scaleFactor: 2, relativeSpeed: 800, gestureSourceType: "mouse" });
  await still(p);
  const seen: number[][] = (await p.evaluate("window.seen")).filter((e: number[]) => e[0] !== 0);
  const fingers = Math.exp(-seen.reduce((n, e) => n + e[0], 0) / 100);
  check("trackpad: the browser's own pinch says ±120 like a mouse", [...new Set(seen.map((e) => e[1]))], [120]);
  check(`trackpad: it zooms as much as the fingers spread (${fingers.toFixed(2)}×)`, [near((await pic(p)).w / f.w, fingers, 0.02), fingers > 1.3], [true, true]);
  await p.context().close();
};

await Promise.all([picture("light").then(() => trackpad()), video().then(() => pair("vpair"))]);
await Promise.all([picture("dark"), pair("pair").then(() => grid())]);
check("no error in the page", errors, []);
await browser.close();
console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
