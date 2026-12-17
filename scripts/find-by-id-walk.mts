// FI1 (2026-12-17, Bartolic: "when I copy the ID of an image and try to search for it, it doesn't find it … I should be
// able to see how it was generated, or open it in Studio") — Search › Pictures and videos and the Lightbox it opens, in a
// real browser: the app's own Palette + MediaOpener bundled by esbuild (scripts/saved-lightbox-walk.mts' way). The rows
// are REAL ones read once from production (read-only SQL, below) into a JSON file; /api/search and /api/media/open are
// answered by the app's own findMediaById + mediaRow over them; nothing else reaches a database or the network (the
// pictures are served from files fetched beside the JSON). Never writes.
//   the data:  a generations row with 6 files (a GPT Image try with N = 6) + its run, a step's own file (a depth video) +
//              its run, her name, a Trending carousel — `{ generations, workflow_runs, workflow_steps, characters,
//              trending_items }` as to_jsonb rows; `files/<k>.bin` = the k-th URL of urls.txt (one per line)
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/find-by-id-walk.mts <data folder> [screens folder]

import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, type Plugin } from "esbuild";
import { readMediaRef } from "../src/lib/findById";
import { findMediaById } from "../src/lib/findByIdServer";
import { mediaRow } from "../src/lib/search/server";
import { GROUP_LABEL } from "../src/lib/search/model";

const at = process.env.PLAYWRIGHT_CORE;
const DATA = process.argv[2];
if (!at || !DATA) {
  console.log("skipped: set PLAYWRIGHT_CORE and pass the data folder");
  process.exit(0);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- not a package of the repo: no types here
const { chromium } = createRequire(import.meta.url)(resolve(at)) as any;
const SHOTS = process.argv[3] ?? null;

type Row = Record<string, unknown>;
const data = JSON.parse(readFileSync(join(DATA, "data.json"), "utf8")) as Record<string, Row[]>;
const urls = readFileSync(join(DATA, "urls.txt"), "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
const GEN = data.generations[0];
const ACCOUNT = String(GEN.user_id);
const STEP = data.workflow_steps[0];
const POST = data.trending_items[0];
const genRun = data.workflow_runs.find((r) => r.id === (GEN.params as { workflow: { runId: string } }).workflow.runId)!;
const stepRun = data.workflow_runs.find((r) => r.id === STEP.run_id)!;

// ── a read-only stand-in for the service-role client: select · eq · limit, the "a:b->>c" aliases ──
const valueAt = (r: Row, expr: string): unknown => {
  const [col, ...path] = expr.split(/->>?/);
  let v: unknown = r[col.trim()];
  for (const p of path) v = v && typeof v === "object" ? (v as Row)[p.trim()] : undefined;
  return v ?? null;
};
const admin = {
  from(t: string) {
    const rows = data[t] ?? [];
    const preds: ((r: Row) => boolean)[] = [];
    let cols = "*";
    let lim = Infinity;
    const q = {
      select(c: string) {
        cols = c;
        return q;
      },
      eq(c: string, v: unknown) {
        preds.push((r) => String(valueAt(r, c)) === String(v));
        return q;
      },
      limit(n: number) {
        lim = n;
        return q;
      },
      then(ok: (v: { data: Row[]; error: null }) => unknown) {
        const list = rows.filter((r) => preds.every((p) => p(r))).slice(0, lim);
        const shaped = list.map((r) =>
          cols === "*"
            ? r
            : Object.fromEntries(
                cols.split(",").map((part) => {
                  const m = /^\s*([A-Za-z_]+):(.+)$/.exec(part);
                  return m ? [m[1], valueAt(r, m[2])] : [part.trim(), valueAt(r, part.trim())];
                }),
              ),
        );
        return Promise.resolve({ data: shaped, error: null }).then(ok);
      },
    };
    return q;
  },
};
const hitFor = async (id: string) => {
  const ref = readMediaRef(id);
  return ref ? findMediaById(admin as never, ACCOUNT, ref) : null;
};

// ── the page ──
const NAV = `
export const usePathname = () => location.pathname;
export const useSearchParams = () => new URLSearchParams(location.search);
const ROUTER = { push: (u) => { window.__pushed = u; }, replace() {}, prefetch() {}, back() {}, refresh() {} };
export const useRouter = () => ROUTER; export const useParams = () => ({}); export const redirect = () => {}; export const notFound = () => {};
`;
const ENTRY = `
import { createRoot } from "react-dom/client";
import { useState } from "react";
import "@/app/rs.css"; import "@/app/stone.css"; import "@/app/hairline.css"; import "@/components/search/search.css";
import Palette from "@/components/shell/Palette";
import PhoneSearch from "@/components/shell/PhoneSearch";
import MediaOpener from "@/components/mediaOpen/MediaOpener";
import { ToastHost } from "@/components/ui/feedback";
import { TeamProvider } from "@/lib/useTeam";
const me = { id: "${ACCOUNT}", name: "Daniel" };
const team = { mode: false, role: "owner", account: me, actor: me, people: [me], workspaces: { personal: me, teams: [], current: me.id } };
function App() {
  const [open, setOpen] = useState(false);
  window.__search = () => setOpen(true);
  const Surface = innerWidth < 600 ? PhoneSearch : Palette;
  return <><button id="search" onClick={() => setOpen(true)}>Search</button>{open && <Surface onClose={() => setOpen(false)} />}<MediaOpener /><ToastHost /></>;
}
createRoot(document.getElementById("root")).render(<TeamProvider team={team}><App /></TeamProvider>);
`;
const stubs: Plugin = {
  name: "stubs",
  setup(b) {
    b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "nav", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: NAV, loader: "js", resolveDir: process.cwd() }));
    b.onResolve({ filter: /^(https?:|data:|\/)/ }, (a) => (a.kind === "url-token" ? { external: true } : undefined));
  },
};
const env = { NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "https://lab.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test", NEXT_PUBLIC_STORAGE_URL: "https://storage.ascensuslab.com" };
const out = await build({
  stdin: { contents: ENTRY, resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, write: false, outdir: join(tmpdir(), "find-by-id-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/a.css"><style>html,body,#root{height:100%;margin:0}#root{background:var(--bg)}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// a file asked in any variant (the original, a cdn-cgi resize) → the copy fetched beside the data
const fileFor = (u: URL): Buffer | null => {
  const path = u.pathname.replace(/^\/cdn-cgi\/image\/[^/]+/, "");
  const k = urls.findIndex((x) => new URL(x).pathname === path);
  const f = k >= 0 ? join(DATA, "files", `${k + 1}.bin`) : "";
  return f && existsSync(f) ? readFileSync(f) : null;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(b) });
  if (req.method() === "OPTIONS") return json({});
  if (u.host !== "lab.test") {
    const f = req.method() === "GET" ? fileFor(u) : null;
    return f ? route.fulfill({ contentType: "image/jpeg", body: f }) : route.abort();
  }
  if (req.method() !== "GET") return json({}, 404); // nothing is written by this walk
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (u.pathname === "/page") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  if (u.pathname === "/api/search") {
    const q = u.searchParams.get("q") ?? "";
    const hit = q.length >= 2 ? await hitFor(q) : null;
    return json({ q, groups: hit ? [{ key: "media", label: GROUP_LABEL.media, rows: [mediaRow(hit)], more: false }] : [] });
  }
  if (u.pathname === "/api/media/open") {
    const hit = await hitFor(u.searchParams.get("id") ?? "");
    return hit ? json({ hit }) : json({ error: "Nothing in this account has that id." }, 404);
  }
  // the Feed's runs store (useFeedRuns): the run rows by id
  if (u.pathname === "/rest/v1/workflow_runs") {
    const ids: string[] = u.searchParams.get("id")?.match(/[0-9a-f-]{36}/g) ?? [];
    return json(data.workflow_runs.filter((r) => ids.includes(String(r.id))).map((r) => ({ ...r, name: (r.definition as Row | null)?.name ?? null, place: null, photo: null, reel: null, kept: null, parent: null })));
  }
  if (u.pathname.startsWith("/rest/v1/")) return json([]);
  if (u.pathname.startsWith("/api/")) return json({});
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
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Page = any;
const pageAt = async (width: number, height: number, theme: string, phone = false): Promise<Page> => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 2 : 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.route("**/*", answer);
  const p = await ctx.newPage();
  await p.addInitScript("window.__name = (f) => f");
  p.on("pageerror", (e: Error) => errors.push(e.message));
  p.on("console", (m: { type: () => string; text: () => string }) => {
    if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(m.text());
  });
  await p.goto(`https://lab.test/page?theme=${theme}`);
  await p.waitForSelector("#search");
  return p;
};
const shot = async (p: Page, n: string) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });
const search = async (p: Page, q: string) => {
  await p.evaluate(() => (window as unknown as { __search: () => void }).__search());
  const box = p.locator("input:visible").first();
  await box.waitFor();
  await box.fill(q);
  await p.waitForTimeout(700);
};
const lbUrl = (p: Page) => p.locator("[data-lightbox] .lb-stage img, [data-lightbox] .lb-stage video").first().evaluate((e: HTMLImageElement | HTMLVideoElement) => e.currentSrc || e.getAttribute("src"));
const panelText = (p: Page) => p.locator(".lb-panel").innerText();
const href = (p: Page, sel: string) => p.locator(sel).first().getAttribute("href");

const genId = String(GEN.id);
const files = GEN.image_urls as string[];
const key = (u: string) => new URL(u).pathname.split("/").pop();
for (const theme of ["dark", "light"]) {
  const page = await pageAt(1440, 1000, theme);
  // 1 · the id Copy ID gives for the 3rd picture of a 6-picture try
  await search(page, `${genId}#3`);
  const groups = await page.locator(".pal-res .grp, [data-group]").count().catch(() => 0);
  const rowText: string = await page.locator("[data-kind=media]").first().innerText();
  check(`1 ${theme}: Search finds it — one Pictures and videos row`, [await page.locator("[data-kind=media]").count(), rowText.includes(`${genId}#3`), (await page.content()).includes(GROUP_LABEL.media)], [1, true, true]);
  check(`1 ${theme}: the row says what it is (picture · the try's model · her name)`, rowText.includes(`Picture · ${(genRun.definition as Row).name} · ${data.characters[0].name}`), true);
  check(`1 ${theme}: the row leads with that picture`, key(String(await page.locator("[data-kind=media] img").first().getAttribute("src"))), key(files[2]));
  await shot(page, `1-search-${theme}-1440`);
  void groups;
  // 2 · Enter: the Lightbox over the page, on that picture, with Details
  await page.keyboard.press("Enter");
  await page.waitForSelector("[data-lightbox]");
  await page.waitForTimeout(1200);
  check(`2 ${theme}: Enter opens the Lightbox where you are (the palette closes, no page change)`, [await page.locator("[data-lightbox]").count(), await page.evaluate(() => (window as unknown as { __pushed?: string }).__pushed ?? null)], [1, null]);
  check(`2 ${theme}: on the picture the id names`, key(String(await lbUrl(page))), key(files[2]));
  const t2: string = await panelText(page);
  check(`2 ${theme}: Details: the model, its settings, the Made from`, [t2.includes("Model"), /GPT Image 2\.6 Sunburst Edit/.test(t2), t2.includes("Made from") || t2.includes("MADE FROM")], [true, true, true]);
  check(`2 ${theme}: Open in Studio is there`, await page.locator(".lb-panel [data-open-studio]").count(), 1);
  console.log(`     Open in Studio → ${await href(page, ".lb-panel [data-open-studio]")}`);
  check(`2 ${theme}: Open workflow = its run step by step`, await page.locator(".lb-panel a.row", { hasText: "Open workflow" }).getAttribute("href"), `/history/${genRun.id}`);
  check(`2 ${theme}: the top bar / Copy id = the id searched`, (await page.locator("[data-lightbox]").getAttribute("aria-label")) ?? "", `${genId}#3`);
  await shot(page, `2-lightbox-${theme}-1440`);
  // 3 · every picture of the try walks; Esc closes and leaves the page
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(500);
  check(`3 ${theme}: → the 4th picture (its id #4)`, [key(String(await lbUrl(page))), await page.locator("[data-lightbox]").getAttribute("aria-label")], [key(files[3]), `${genId}#4`]);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  check(`3 ${theme}: Esc closes it`, await page.locator("[data-lightbox]").count(), 0);
  // 4 · a step's own file (a depth video): Made from = what it was sent, Open workflow = its run
  await search(page, String(STEP.id));
  check(`4 ${theme}: a step's id is found`, (await page.locator("[data-kind=media]").first().innerText()).includes(`Step · ${STEP.key}`), true);
  await page.keyboard.press("Enter");
  await page.waitForSelector("[data-lightbox]");
  await page.waitForTimeout(800);
  const t4: string = await panelText(page);
  check(`4 ${theme}: a video, its step, Made from its clip, Open workflow → its run`, [await page.locator("[data-lightbox] video").count() > 0, t4.includes(String(STEP.key)), /made from/i.test(t4), await page.locator(".lb-panel a.row", { hasText: "Open workflow" }).getAttribute("href")], [true, true, true, `/history/${stepRun.id}`]);
  await shot(page, `4-step-${theme}-1440`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  // 5 · a Trending picture's id
  await search(page, `${POST.id}#2`);
  await page.keyboard.press("Enter");
  await page.waitForSelector("[data-lightbox]");
  await page.waitForTimeout(800);
  check(`5 ${theme}: a Trending picture opens (our copy), Open original`, [key(String(await lbUrl(page))), await page.locator(".lb-panel a.row", { hasText: "Open original" }).getAttribute("href")], ["1.jpg", POST.original_url]);
  await shot(page, `5-trending-${theme}-1440`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  // 6 · an id nobody has: nothing, said plainly
  await search(page, "0aa00000-0000-4000-8000-0000000000cc#2");
  await page.waitForTimeout(400);
  check(`6 ${theme}: an id nobody has → no row, "Nothing matches"`, [await page.locator("[data-kind=media]").count(), /Nothing matches/.test(await page.locator("body").innerText())], [0, true]);
  await page.close();
}
// 7 · the phone: the same row opens the phone Lightbox
{
  const page = await pageAt(390, 844, "dark", true);
  await search(page, `${genId}#2`);
  await page.locator("[data-kind=media]").first().click();
  await page.waitForTimeout(1500);
  check("7 390: the row opens the Lightbox on the phone", await page.locator("[data-lightbox], .plb-root, [data-phone-lightbox]").count() > 0, true);
  await shot(page, "7-phone-390");
}
check("no console errors", errors, []);
await browser.close();
console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
