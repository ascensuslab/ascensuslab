// FL1 (2026-12-14) — Saved's Filters popover in a real browser, on fake data: scripts/saved-drag-walk.mts' way (the app's
// own SavedPage bundled by esbuild; every request answered here, anything else refused — no database, no network), as a
// team account connected to the Content Tracker, whose own row is the shared login « admin ».
// SV1: then the Sort — its menu, the order against the numbers on the tiles, 2,600 reels in real pages, the phone's chips.
//   PLAYWRIGHT_CORE=<…>/node_modules/playwright-core npx tsx scripts/saved-filters-walk.mts [a folder for the screenshots]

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

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const VAL = uid(9001), ELENA = uid(9002);
const V = uid(8001), E = uid(8002);
const ADAM = uid(7001), DAN = uid(7002), JOR = uid(7003);
const ADMIN = uid(7000);
const PEOPLE = [{ id: ADMIN, name: "admin" }, { id: ADAM, name: "Adam" }, { id: DAN, name: "Daniel" }, { id: JOR, name: "Joris" }];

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
import * as writes from "@/components/saved/useSaved";
import { ViewToolsLayer, ViewToolsProvider } from "@/components/shell/ViewTools";
import { TeamProvider } from "@/lib/useTeam";
import { soloSeed } from "@/lib/team";
const people = ${JSON.stringify(PEOPLE)};
const solo = new URL(location.href).searchParams.get("solo");
const extra = Array.from({ length: Number(new URL(location.href).searchParams.get("extra") ?? 0) }, (_, i) => ({ id: "00000000-0000-4000-8000-0000000071" + String(i).padStart(2, "0"), name: "Person " + (i + 1) }));
const seed = solo ? soloSeed(people[1].id, "Adam") : { ...soloSeed(people[0].id, "admin"), actor: people[1], mode: true, people: [...people, ...extra] };
window.writes = writes;
createRoot(document.getElementById("root")).render(<TeamProvider team={seed}><ViewToolsProvider><SavedPage /><ViewToolsLayer /></ViewToolsProvider><ToastHost /></TeamProvider>);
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
  bundle: true, write: false, outdir: join(tmpdir(), "saved-filters-walk"), format: "iife", jsx: "automatic", target: "chrome120", logLevel: "error", logOverride: { "unsupported-css-nesting": "silent" },
  define: { ...Object.fromEntries(Object.entries(env).map(([k, v]) => [`process.env.${k}`, JSON.stringify(v)])), "process.env": "{}", global: "window" },
  plugins: [stubs],
});
const JS = out.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
const CSS = out.outputFiles.find((f) => f.path.endsWith(".css"))!.text;
const HTML = (theme: string) => `<!doctype html><html class="${theme}" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/a.css"><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column;background:var(--bg)}</style></head><body><div id="root"></div><script src="/a.js"></script></body></html>`;

// ── the fake data: six reels and eight outputs in Valentine (one more output in Elena), read two pages of 5 ──
const day = (n: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, d.getHours(), Math.min(d.getMinutes(), 1)).toISOString();
};
const reelId = (n: number) => `-100:${n}`;
const runId = (n: number) => uid(6000 + n);
type Row = { n: number; by: string | null; days: number; folder?: string };
/** reel 1: marked done with Elena (by hand) · 2: two outputs made with Valentine · 3: a run, no output yet · 4-6: never used */
const REELS: Row[] = [{ n: 1, by: DAN, days: 0 }, { n: 2, by: DAN, days: 3 }, { n: 3, by: JOR, days: 8 }, { n: 4, by: null, days: 8 }, { n: 5, by: ADAM, days: 40 }, { n: 6, by: JOR, days: 0 }];
/** outputs 1-3: a run of Joris · 4: a run nobody signed · 5: its own row says Adam · 6: no run, nobody · 7-8: videos of Daniel */
const OUTS: (Row & { run?: string; own?: string; video?: boolean })[] = [
  { n: 1, by: DAN, days: 0, run: runId(1) }, { n: 2, by: DAN, days: 1, run: runId(1) }, { n: 3, by: ADAM, days: 9, run: runId(1) }, { n: 4, by: ADAM, days: 0, run: runId(2) },
  { n: 5, by: JOR, days: 2, own: ADAM }, { n: 6, by: JOR, days: 0 }, { n: 7, by: DAN, days: 0, run: runId(3), video: true }, { n: 8, by: DAN, days: 35, run: runId(3), video: true }, { n: 9, by: DAN, days: 0, run: runId(1), folder: ELENA },
];
const RUN_BY: Record<string, string | null> = { [runId(1)]: JOR, [runId(2)]: null, [runId(3)]: DAN };
const CT: Record<number, string> = { 1: "done", 2: "running", 3: "failed" };
const asked: string[] = [];
let moved: Record<string, unknown>[] = [];
let runsDown = false;
const folderOf = (r: Row) => r.folder ?? VAL;
const node = (id: string, name: string, character_id: string) => {
  const mine = (rs: Row[]) => rs.filter((r) => folderOf(r) === id).length;
  return { id, parent_id: null, name, sort: 0, character_id, path: name, level: 1, count: mine(REELS) + mine(OUTS), total: mine(REELS) + mine(OUTS), outputs: mine(OUTS), children: [] };
};
const refs = (r: Row) => [{ folder_id: folderOf(r), folder: folderOf(r) === VAL ? "Valentine" : "Elena", saved_at: day(r.days), character_id: null, note: null, saved_by: r.by }];
/** SV1: what the Trending Hub measured of each reel — 4 has no multiplier, 6 nothing at all */
const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const stats = (o: Record<string, unknown>) => ({ views: null, likes: null, comments: 0, shares: 0, saves: 0, followers: null, posted_at: null, engagement_rate: null, measured_at: null, ...o });
const STATS: Record<number, unknown> = {
  1: stats({ views: 20_000, likes: 2000, viral_multiplier: 0.4, posted_at: ago(2) }), 2: stats({ views: 500_000, likes: 50_000, viral_multiplier: 76, posted_at: ago(1) }),
  3: stats({ views: 900_000, likes: 90_000, viral_multiplier: 132, posted_at: ago(300) }), 4: stats({ views: 3_000_000, likes: null, posted_at: ago(9) }), 5: stats({ views: 100_000, likes: 10_000, viral_multiplier: 3.2, posted_at: ago(6) }),
};
/** SV1: > 0 = All saved holds that many reels, read in pages of the size asked, each after `slow` ms */
let big = 0, slow = 0, failNext = false, rankDown = false;
const bigViews = (n: number) => ((n * 7919) % 100_003) * 10;
const bigList = (offset: number, limit: number) => ({
  folder: null, recursive: false, entry_total: big, output_total: 0, offset, limit, has_more: big > offset + limit, people: {}, outputs: [],
  entries: Array.from({ length: Math.max(0, Math.min(limit, big - offset)) }, (_, i) => {
    const n = offset + i + 1, e = listOf(null, 0, 5).entries[0];
    return { ...e, item: { ...e.item, id: reelId(n), stats: stats({ views: bigViews(n), likes: n, viral_multiplier: (n % 900) / 10 + 1, posted_at: ago(n % 300) }) }, saved_at: new Date(Date.now() - n * 60_000).toISOString() };
  }),
});
const listOf = (folder: string | null, offset: number, limit: number) => {
  const newest = <T extends Row>(rs: T[]) => rs.filter((r) => !folder || folderOf(r) === folder).sort((a, b) => a.days - b.days || a.n - b.n);
  const es = newest(REELS), os = newest(OUTS);
  const n = Math.min(limit, 5);
  return {
    folder: folder ? { id: folder, path: "Valentine" } : null, recursive: false, entry_total: es.length, output_total: os.length, offset, limit: n, has_more: Math.max(es.length, os.length) > offset + n, people: Object.fromEntries(PEOPLE.map((p) => [p.id, p.name])),
    entries: es.slice(offset, offset + n).map((r) => ({
      item: { id: reelId(r.n), type: "reel", network: "instagram", country: "US", status: "todo", author_handle: "@a", original_url: "https://lab.test/x", stats: STATS[r.n], caption: null, tags: [], model: null, models: [], models_done: [], added_by: { id: "x", name: "x" }, created_at: day(r.days), updated_at: day(r.days), media: [{ kind: "video", url: `https://lab.test/m/${r.n}.mp4`, poster_url: `https://lab.test/m/${r.n}.png`, width: 720, height: 1280, duration_seconds: 5 }], source: "telegram" },
      slide: null, saves: refs(r), saved_at: day(r.days),
    })),
    outputs: os.slice(offset, offset + n).map((o) => ({
      row: { id: uid(o.n), provider_job_id: null, status: "completed", prompt: "p", mode: null, model: o.video ? "seedance-2" : "seedream", params: { ...(o.video ? { kind: "video" } : {}), ...(o.run ? { workflow: { runId: o.run, stepId: "s", key: "k" } } : {}) }, image_urls: [`https://lab.test/o/${o.n}.${o.video ? "mp4" : "png"}`], error: null, created_at: day(o.days), completed_at: day(o.days), character_id: V, started_by: o.own ?? null },
      saves: refs(o), saved_at: day(o.days),
    })),
  };
};
/** SV3: the list under one of the Trending Hub's sorts, as the server answers it (the store's own order: saved-rank-golden):
 *  the whole order as ids beside its first page; Most viewed / Most liked without the multipliers */
const M = await import("@/lib/saved/model");
type ListEntry = import("@/lib/saved/model").SavedEntry;
type ListOutput = import("@/lib/saved/model").SavedOutput;
const wholeOf = (folder: string | null): { entries: ListEntry[]; outputs: ListOutput[] } => {
  const parts = big ? [bigList(0, big)] : [listOf(folder, 0, 5), listOf(folder, 5, 5)];
  return { entries: parts.flatMap((p) => p.entries) as unknown as ListEntry[], outputs: parts.flatMap((p) => p.outputs) as unknown as ListOutput[] };
};
const bareOf = (es: ListEntry[]) => es.map((e) => (e.item.stats ? { ...e, item: { ...e.item, stats: { ...e.item.stats, viral_multiplier: undefined } } } : e));
/** SV4: the next answers under a Trending sort miss the numbers of the best six reels (their libraries not read): `partial` */
let partials = 0;
const rankOf = (sp: URLSearchParams) => {
  const { folder, filters, limit } = M.readListQuery(sp);
  const all = wholeOf(folder);
  const whole = M.sortEntries(M.filterEntries(all.entries, filters), filters.sort, Date.now());
  const partial = filters.sort.startsWith("trending") && partials > 0 && !!partials--;
  const es = partial ? [...whole.slice(6), ...bareOf(whole.slice(0, 6))] : whole;
  const os = M.sortOutputs(M.filterOutputs(all.outputs, filters), filters.sort);
  const trending = filters.sort.startsWith("trending");
  return {
    folder: folder ? { id: folder, path: "Valentine" } : null, recursive: false, people: Object.fromEntries(PEOPLE.map((p) => [p.id, p.name])),
    entries: trending ? es.slice(0, limit) : bareOf(es.slice(0, limit)), outputs: os.slice(0, limit), offset: 0, limit, has_more: Math.max(es.length, os.length) > limit, entry_total: es.length, output_total: os.length, total: es.length + os.length,
    order: { entries: es.map(M.entryIdOf), outputs: os.map((o) => o.row.id), ...(trending ? { viral: es.map((e) => e.item.stats?.viral_multiplier ?? null) } : {}), ...(partial ? { partial: true } : {}) },
  };
};
const png = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="hsl(${(n * 47) % 360} 45% 50%)"/><text x="45" y="90" font-size="34" text-anchor="middle" fill="#fff">${n}</text></svg>`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function answer(route: any) {
  const req = route.request();
  const u = new URL(req.url());
  const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(b) });
  if (u.host !== "lab.test" || /\.mp4/.test(u.pathname)) return route.abort();
  if (req.method() === "OPTIONS") return json({});
  if (u.pathname === "/a.js") return route.fulfill({ contentType: "text/javascript", body: JS });
  if (u.pathname === "/a.css") return route.fulfill({ contentType: "text/css", body: CSS });
  if (/^\/[mo]\//.test(u.pathname)) return route.fulfill({ contentType: "image/svg+xml", body: png(parseInt(u.pathname.slice(3), 10)) });
  if (u.pathname === "/saved") return route.fulfill({ contentType: "text/html", body: HTML(u.searchParams.get("theme") ?? "dark") });
  asked.push(`${req.method()} ${u.pathname}`);
  if (u.pathname === "/rest/v1/generations") return json((u.searchParams.get("id")?.match(/[0-9a-f-]{36}/g) ?? []).map((id) => ({ id, character_id: V, cids: null, rc: null })));
  if (u.pathname === "/api/characters") return json({ characters: [{ id: V, name: "Valentine", agency_names: ["Valentine"] }, { id: E, name: "Elena", agency_names: ["Elena"] }] });
  if (u.pathname === "/rest/v1/source_marks") return json([{ source_key: `trending:${reelId(1)}`, character_id: E, run_id: null, marked_at: day(0), handle: null, network: null }]);
  if (u.pathname === "/rest/v1/workflow_runs") {
    // the uses (useOriginalUses) ask by `originals`; the outputs' runs by id
    if (/originals:/.test(u.searchParams.get("select") ?? "")) return json([{ id: runId(11), created_at: day(1), originals: [`${reelId(2)}#0`], character: V }, { id: runId(12), created_at: day(1), originals: [`${reelId(3)}#0`], character: V }]);
    if (runsDown) return json({ message: "down" }, 500);
    return json((u.searchParams.get("id")?.match(/[0-9a-f-]{36}/g) ?? []).filter((id) => id in RUN_BY).map((id) => ({ id, name: "Run", created_at: day(0), parent_run_id: null, started_by: RUN_BY[id], params: {} })));
  }
  if (u.pathname === "/api/originals") return json({ outputs: { [runId(11)]: 2 }, kids: {} });
  if (u.pathname === "/api/ct-export/gate") return json({ connected: !u.searchParams.has("off") && !ctOff });
  if (u.pathname === "/api/ct-export/status") return json({ items: (req.postDataJSON().items as { generation_id: string; media_index: number }[]).map((t) => ({ labId: `${t.generation_id}:${t.media_index}`, ok: true, ...(CT[Number(t.generation_id.slice(-4))] ? { state: CT[Number(t.generation_id.slice(-4))] } : {}) })) });
  if (u.pathname === "/api/saved/folders") return json(u.searchParams.get("only") === "holding" ? { holding: {} } : { folders: [node(VAL, "Valentine", V), node(ELENA, "Elena", E)], reels: REELS.length, outputs: OUTS.length, folder_count: 2, trash: { count: 0, ready: true } });
  if (u.pathname === "/api/saved/page") {
    if (slow) await new Promise((f) => setTimeout(f, slow));
    if (failNext) return json({ error: "down" }, 500);
    const { folder, ids, generation_ids } = req.postDataJSON() as { folder: string | null; ids: string[]; generation_ids: string[] };
    const all = wholeOf(folder);
    const es = new Map(all.entries.map((e) => [M.entryIdOf(e), e])), os = new Map(all.outputs.map((o) => [o.row.id, o]));
    return json({ entries: bareOf(ids.flatMap((id) => es.get(id) ?? [])), outputs: generation_ids.flatMap((id) => os.get(id) ?? []) });
  }
  if (u.pathname === "/api/saved/viral") {
    if (slow) await new Promise((f) => setTimeout(f, slow * 4));
    const ids = new Set((req.postDataJSON() as { ids: string[] }).ids);
    return json({ viral: Object.fromEntries(wholeOf(null).entries.filter((e) => ids.has(e.item.id) && e.item.stats?.viral_multiplier).map((e) => [e.item.id, e.item.stats!.viral_multiplier])) });
  }
  if (u.pathname !== "/api/saved/items") return json({}, 404);
  if (req.method() === "GET" && u.searchParams.get("order") === "1") {
    if (slow) await new Promise((f) => setTimeout(f, slow));
    return rankDown ? json({ error: "The list is down." }, 500) : json(rankOf(u.searchParams));
  }
  if (req.method() === "GET" && slow) await new Promise((f) => setTimeout(f, slow));
  if (req.method() === "GET" && failNext && Number(u.searchParams.get("offset") ?? 0) > 0) return json({ error: "down" }, 500);
  if (req.method() === "GET" && big) return json(bigList(Number(u.searchParams.get("offset") ?? 0), Number(u.searchParams.get("limit") ?? 60)));
  if (req.method() === "GET") return json(listOf(u.searchParams.get("folder"), Number(u.searchParams.get("offset") ?? 0), Number(u.searchParams.get("limit") ?? 60)));
  const b = req.postDataJSON();
  moved.push(b);
  return json({ moved: (b.ids?.length ?? 0) + (b.generation_ids?.length ?? 0), already: 0, folder: { id: b.to, path: "Elena" } });
}
let ctOff = false;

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
  p.on("pageerror", (e: Error) => errors.push(e.message));
  return p;
};
const page = await pageAt(1456, 1000);
const wait = (ms: number) => page.waitForTimeout(ms);
const open = async (q = `folder=${VAL}`, theme = "dark") => {
  asked.length = 0;
  moved = [];
  await page.goto(`https://lab.test/saved?${q}&theme=${theme}`);
  await page.waitForSelector(".fd-tile, .tr-tile, [data-filters-none]");
  await wait(700);
};
/** what is on screen: the reels' and the outputs' numbers (their pictures') */
const shown = async () => {
  await wait(350);
  const num = async (sel: string, dir: string) =>
    ((await page.locator(sel).evaluateAll((ts: Element[]) => ts.map((t) => t.outerHTML.replace(/%2F/gi, "/")))) as string[]).map((t) => Number(new RegExp(`/${dir}/(\\d+)\\.`).exec(t)?.[1] ?? 0)).sort((x, y) => x - y).join(" ");
  return [await num(".tr-tile", "m"), await num(".fd-tile", "o")];
};
const pop = page.locator(".flt-pop");
const btn = page.locator('[data-control="filters"]');
const key = (group: string, k: string) => page.locator(`.flt-pop [data-filter="${group}"] [data-key="${k}"]`);
const who = page.locator('.flt-pop [data-filter="Person"] .flt-pick .cur');
/** the Person dropdown: unfold, pick */
const person = async (k: string) => {
  await who.click();
  await key("Person", k).click();
};
const doneN = () => page.locator(".tr-tile .tr-mark.done").count();
const count = () => page.locator('[data-control="filters"] .n').allTextContents();
const search = () => new URL(page.url()).search.replace(/&?theme=\w+/, "").replace(`?folder=${VAL}`, "").replace(/^&/, "");
const shot = async (n: string, p = page) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });

await open();
check("0 no filter: the button has no number", await count(), []);
await btn.click();
await wait(250);
// SL1 REPIN (2026-12-16): the Outputs section left the popover — Kind (both kinds) and From are the row's now
check("1 the popover's sections, in order", await page.locator(".flt-pop [data-filter]").evaluateAll((e: Element[]) => e.map((x) => (x as HTMLElement).dataset.filter)), ["Person", "Content Tracker", "Remade", "Saved"]);
const names = () => page.locator('.flt-pop [data-filter="Person"] .row .nm').allTextContents();
check("1 Person: one closed dropdown, Everyone", [(await who.innerText()).trim(), await names()], ["Everyone", []]);
await who.click();
check("1 it unfolds in place: Everyone, then the people; no admin, no Unknown", [await names(), await page.locator(".tr-menu").count()], [["Everyone", "Adam", "Daniel", "Joris"], 0]);
await shot("person-open-dark");
await key("Person", DAN).click();
check("2 Saved by Daniel: reels and outputs, every page read; the URL says so; the list folded, the keyboard on the choice", [await shown(), await count(), search(), await names(), (await who.innerText()).trim().replace(/\s+/g, " "), await who.evaluate((e: HTMLElement) => e === document.activeElement)], [["1 2", "1 2 7 8"], ["1"], `who=${DAN}`, [], "D Daniel", true]);
await person(JOR);
check("2 Joris in his place: one person at a time", [await shown(), search()], [["3 6", "5 6"], `who=${JOR}`]);
await key("Person", "made").click();
check("2 Made by Joris: outputs only, by their run's person", [await shown(), await count()], [["", "1 2 3"], ["1"]]);
await person("");
check("2 Everyone: no filter left", [await count(), search()], [[], ""]);
await person(DAN);
// SL1 REPIN: Made by a person sets From = Our generations (the row says the grid holds outputs only)
check("2 … the side stays: Made by Daniel", [await shown(), search()], [["", "7 8"], `by=made&who=${DAN}&from=ours`]);
await page.locator(".flt-pop [data-filters-clear]").click();
check("3 Clear all: everything back (From too: Made by had set it), the popover still open, the URL bare", [(await shown())[0].length > 0, await count(), search(), await pop.count()], [true, [], "", 1]);
// SL1 REPIN: Kind is the row's and holds both kinds (every fake reel is a video)
const seg = (label: string, k: string) => page.locator(`.tr-h2 [data-seg="${label}"] [data-key="${k}"]`);
await page.keyboard.press("Escape");
await seg("Kind", "video").click();
check("4 Videos: the reels and the two video outputs", [await shown(), search()], [["1 2 3 4 5 6", "7 8"], "kind=video"]);
await seg("Kind", "photo").click();
check("4 Photos: no reel (all videos here), the picture outputs", await shown(), ["", "1 2 3 4 5 6"]);
await seg("From", "trending").click();
check("4 Photos from Trending: nothing", await shown(), ["", ""]);
await seg("From", "all").click();
await btn.click();
await key("Content Tracker", "sent").click();
check("4 Photos and Sent: there, or on its way; From = Our generations", [await shown(), await count(), search()], [["", "1 2"], ["1"], "kind=photo&from=ours&ct=sent"]);
await key("Content Tracker", "unsent").click();
check("4 Not sent yet: never sent, and the failed one", await shown(), ["", "3 4 5 6"]);
await page.locator(".flt-pop [data-filters-clear]").click();
check("4 Clear: From back to All, Kind kept", search(), "kind=photo");
await page.keyboard.press("Escape");
await seg("Kind", "all").click();
await btn.click();
await key("Remade", "yes").click();
check("5 Already remade, any character: the Done one and the one with two outputs; never an output", [await shown(), await doneN()], [["1 2", ""], 1]);
await page.locator('[data-filter="Remade"] .flt-pick .cur').click();
await wait(100);
await shot("remade-with-open-dark");
await page.locator(`.flt-pick [data-key="${V}"]`).click();
// SL1 REPIN: Remade sets From = Trending
check("5 … with Valentine: only hers (1 was done with Elena)", [await shown(), search()], [["2", ""], `from=trending&remade=yes&with=${V}`]);
await key("Remade", "no").click();
check("5 Not remade yet with Valentine: the rest, a run without an output included", await shown(), ["1 3 4 5 6", ""]);
check("5 no tile here wears a Done mark", await doneN(), 0);
await page.locator(".flt-pop [data-filters-clear]").click();
await key("Saved", "today").click();
check("6 Today", await shown(), ["1 6", "1 4 6 7"]);
await key("Saved", "7d").click();
check("6 Last 7 days", await shown(), ["1 2 6", "1 2 4 5 6 7"]);
await key("Saved", "30d").click();
await person(DAN);
check("6 Last 30 days and Daniel (Made by is remembered as the side)", [await count(), (await shown())[1]], [["2"], "7"]);
await shot("popover-dark-1456");
await page.keyboard.press("Escape");
await wait(200);
check("7 Esc closes it, the button has the keyboard, the filters stay", [await pop.count(), await page.evaluate(() => (document.activeElement as HTMLElement)?.dataset.control ?? null), await count()], [0, "filters", ["2"]]);
await page.keyboard.press("Enter");
await wait(200);
await page.keyboard.press("Tab");
check("7 Enter opens it, Tab goes in", [await pop.count(), await page.evaluate(() => !!document.activeElement?.closest(".flt-pop"))], [1, true]);
await page.mouse.click(1200, 900);
await wait(200);
check("7 a click outside closes it", await pop.count(), 0);

// Select all, then the drag, on what the filter shows
await open(`folder=${VAL}&who=${DAN}`);
const boxes = page.locator(".fd-tile").first();
{
  const b = await boxes.boundingBox();
  await page.mouse.move(b.x + 17, b.y + 17);
  await wait(200);
  await page.mouse.click(b.x + 17, b.y + 17);
}
await page.locator("[data-select-all]").first().click();
await wait(200);
check("8 Select all = what the filter shows", await page.evaluate(() => document.querySelectorAll(".fd-tile.on, .tr-tile.on").length), 6);
await shot("selected-filtered-dark");
{
  const b = await boxes.boundingBox();
  const t = await page.locator(`.svd-frow[data-folder="${ELENA}"]`).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 12 });
  await page.mouse.move(t.x + t.width / 2 + 1, t.y + t.height / 2);
  await page.mouse.up();
  await wait(500);
  const guard = page.getByRole("button", { name: /^(Move|Save)\b/ });
  if (!moved.length && (await guard.count())) await guard.last().click();
  await wait(400);
}
check("8 dragged onto Elena: those six and no other", moved.map((m) => [(m.ids as string[]).length, (m.generation_ids as string[]).length]), [[2, 4]]);

// nothing matches, its way out; an unread answer
await open(`folder=${VAL}&remade=yes&kind=photo&q=zzz`);
check("9 nothing matches", await page.locator("[data-filters-none]").innerText(), "Nothing matches\nClear filters");
await shot("nothing-dark");
await page.locator("[data-filters-none] button").click();
check("9 Clear filters: everything back, the folder kept", [(await shown())[0].length > 0, search()], [true, ""]);
runsDown = true;
await page.evaluate(() => sessionStorage.clear());
await open(`folder=${VAL}&by=made&who=${ADAM}`);
check("10 the runs cannot be read: nobody's yet, the line says how many", [await shown(), (await page.locator(".tr-h2").innerText()).includes("6 not checked yet")], [["", "5"], true]);
runsDown = false;

// addresses of before
for (const [what, w] of [["Unknown", "unknown"], ["admin", ADMIN], ["an id nobody has", uid(7999)]]) {
  await open(`folder=${VAL}&who=${w}`);
  check(`10 an old address, ${what}: everyone`, [await count(), (await shown())[0].length > 0], [[], true]);
}
await open(`folder=${VAL}&who=unknown,${ADMIN},${JOR},${DAN}`);
check("10 … several people: the first one in the list", [await count(), await shown()], [["1"], ["3 6", "5 6"]]);
await page.setViewportSize({ width: 1456, height: 620 });
await open(`folder=${VAL}&extra=30`);
await btn.click();
await who.click();
await wait(250);
check("10 a long list scrolls inside the popover, the popover inside the window", await page.evaluate(() => {
  const r = document.querySelector(".flt-pop .rows") as HTMLElement, p = (document.querySelector(".flt-pop") as HTMLElement).getBoundingClientRect(), b = r.getBoundingClientRect();
  return [r.children.length, r.scrollHeight > r.clientHeight, b.height <= 272, b.left >= p.left && b.right <= p.right, p.bottom <= innerHeight];
}), [34, true, true, true, true]);
await shot("person-long-dark");
await page.setViewportSize({ width: 1456, height: 1000 });

// solo, and off the Content Tracker
ctOff = true;
await open(`folder=${VAL}&solo=1&who=${DAN}&ct=sent`);
await btn.click();
await wait(200);
check("11 alone and off the Content Tracker: neither section, and a link's filters of theirs do nothing", [await page.locator(".flt-pop [data-filter]").evaluateAll((e: Element[]) => e.map((x) => (x as HTMLElement).dataset.filter)), await count()], [["Remade", "Saved"], []]);
ctOff = false;

// row 2 on one line
for (const w of [1280, 1366, 1456]) {
  await page.setViewportSize({ width: w, height: 900 });
  await open(`folder=${VAL}&who=${DAN}&when=30d`);
  const r = await page.evaluate(() => {
    const h = document.querySelector(".tr-h2") as HTMLElement;
    const kids = [...h.children].filter((c) => (c as HTMLElement).offsetHeight > 0).map((c) => c.getBoundingClientRect());
    return { lines: new Set(kids.map((k) => Math.round((k.top + k.bottom) / 8))).size, over: h.scrollWidth > h.clientWidth + 1, free: Math.round((h.querySelector(".sp") as HTMLElement).getBoundingClientRect().width) };
  });
  console.log(`     row 2 at ${w}: ${r.free}px free`);
  check(`12 row 2 at ${w}: one line, nothing cut`, [r.lines, r.over], [1, false]);
  if (w !== 1366) await shot(`row-${w}-dark`);
}
await page.setViewportSize({ width: 1456, height: 1000 });
await open(`folder=${VAL}&who=${DAN}&remade=yes&with=${V}`, "light");
await btn.click();
await wait(300);
await shot("popover-light-1456");

// the phone: the same sections in the filter sheet
const ph = await pageAt(390, 844, true);
await ph.goto(`https://lab.test/saved?folder=${VAL}&who=${DAN}&theme=dark`);
await ph.waitForSelector(".tr-tile, .fd-tile");
await ph.waitForTimeout(700);
await ph.locator('[data-tool="filter"]').click();
await ph.waitForTimeout(500);
check("13 the phone's sheet holds the same sections", await ph.locator(".flt.ph [data-filter]").evaluateAll((e: Element[]) => e.map((x) => (x as HTMLElement).dataset.filter)), ["Person", "Content Tracker", "Remade", "Saved"]);
await shot("phone-sheet-dark", ph);
await ph.locator('.flt.ph [data-filter="Person"] .flt-pick .cur').click();
await shot("phone-person-open-dark", ph);
await ph.locator(`.flt.ph [data-filter="Person"] [data-key="${JOR}"]`).click();
await ph.locator('.flt.ph [data-filter="Remade"] [data-key="yes"]').click();
await ph.locator(".flt.ph .flt-clear").scrollIntoViewIfNeeded();
await ph.waitForTimeout(300);
await shot("phone-sheet-dark-2", ph);
check("13 … and they filter", new URL(ph.url()).searchParams.get("who"), JOR);
await ph.locator(".flt.ph .flt-clear").click();
await ph.waitForTimeout(300);
check("13 Clear filters", new URL(ph.url()).search.replace("&theme=dark", "").replace("?theme=dark", ""), `?folder=${VAL}`);
// SV1: the Sort
const sortBtn = page.locator('[data-control="sort"]');
/** the reels in the grid's order (their pictures' numbers), and the ↗ each shows */
const order = async () => {
  await wait(350);
  return ((await page.locator(".tr-tile").evaluateAll((ts: Element[]) => ts.map((t) => (t as HTMLElement).dataset.id))) as string[]).map((id) => Number(id.split(":")[1]));
};
const shownMult = () => page.locator(".tr-tile").evaluateAll((ts: Element[]) => ts.map((t) => /(\d[\d.]*)x/.exec((t as HTMLElement).innerText)?.[1] ?? null));
const pickSort = async (k: string) => {
  await sortBtn.click();
  await page.locator(`.tr-menu [data-row="${k}"]`).click();
};
await open();
// REPIN (RV1): nothing picked reads "Sort" (as the other dropdowns), not "Saved newest" — "Recently saved" stands beside it
check("14 Sort: Saved newest by default", [(await sortBtn.innerText()).trim(), search(), await order()], ["Sort", "", [1, 6, 2, 3, 4, 5]]);
const outsBefore = (await page.locator(".fd-tile").evaluateAll((ts: Element[]) => ts.map((t) => (t as HTMLElement).dataset.key))) as string[];
await sortBtn.click();
await wait(200);
check("14 the menu: seven rows, a line on hover for each", await page.locator(".tr-menu [data-row]").evaluateAll((e: Element[]) => e.map((x) => [(x as HTMLElement).innerText.trim(), (x as HTMLElement).title.length > 0])), ["Saved newest", "Trending now", "Trending (all time)", "Most viewed", "Most liked", "Posted newest", "Length"].map((w) => [w, true]));
await shot("sort-menu-dark");
await page.keyboard.press("Escape");
await pickSort("trending");
check("14 Trending (all time): the ↗ on the tiles goes down; without one last", [await order(), await shownMult(), search(), (await sortBtn.innerText()).trim()], [[3, 2, 5, 1, 6, 4], ["132", "76", "3.2", "0.4", null, null], "sort=trending", "Trending (all time)"]);
check("14 the outputs: after the reels, saved newest as before", await page.locator(".fd-tile").evaluateAll((ts: Element[]) => ts.map((t) => (t as HTMLElement).dataset.key)), outsBefore);
await shot("sort-trending-dark");
await pickSort("trending_now");
check("14 Trending now: yesterday's 76x before last year's 132x", [await order(), search()], [[2, 5, 1, 3, 6, 4], "sort=trending_now"]);
await pickSort("views");
check("14 Most viewed", [await order(), search()], [[4, 3, 2, 5, 1, 6], "sort=views"]);
await pickSort("likes");
check("14 Most liked: hidden likes last", [await order(), search()], [[3, 2, 5, 1, 6, 4], "sort=likes"]);
await pickSort("posted");
check("14 SV2 Posted newest: the day each went up (6, unknown: the day it was added, today)", [await order(), search()], [[6, 2, 1, 5, 4, 3], "sort=posted"]);
await open(`folder=${VAL}&sort=views&who=${JOR}`);
check("14 from the address, with a person: both hold", [await order(), (await shown())[1]], [[3, 6], "5 6"]);
await open(`folder=${VAL}&sort=best`);
check("14 an unknown sort: Saved newest", [(await sortBtn.innerText()).trim(), await order()], ["Sort", [1, 6, 2, 3, 4, 5]]);

// SV3: 2,600 reels, every read 250 ms late (the multipliers a second): the server's order, the grid's skeleton until it is in
big = 2600;
slow = 250;
/** every first row the grid showed since `watch()` ("wait" = its skeleton, with no tile) */
const watch = () => page.evaluate(() => {
  const w = window as unknown as { seen: string[]; t?: number };
  w.seen = [];
  clearInterval(w.t);
  w.t = window.setInterval(() => {
    const tiles = [...document.querySelectorAll<HTMLElement>(".tr-tile")].slice(0, 6).map((t) => t.dataset.id!.split(":")[1]).join(" ");
    const wait = !!document.querySelector("[data-saved-wait] .rs-skel");
    const k = wait ? `wait${tiles ? ` + ${tiles}` : ""}` : tiles || "nothing";
    if (w.seen.at(-1) !== k) w.seen.push(k);
  }, 15);
});
const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen) as Promise<string[]>;
const until = (want: string) => page.waitForFunction((x: string) => (window as unknown as { seen: string[] }).seen.at(-1) === x, want, { timeout: 30_000 });
const reads = () => [asked.filter((a) => a === "GET /api/saved/items").length, asked.filter((a) => a === "POST /api/saved/page").length];
const countLine = () => page.evaluate(() => document.querySelector(".tr-count")?.textContent ?? document.body.innerText.match(/Loading…|[\d,]+ reels/)?.[0] ?? "") as Promise<string>;
const topViews = Array.from({ length: big }, (_, i) => i + 1).sort((a, b) => bigViews(b) - bigViews(a)).slice(0, 6).join(" ");
const LIKED = "2600 2599 2598 2597 2596 2595";
await open("");
await watch();
asked.length = 0;
const t0 = Date.now();
await pickSort("views");
const counted = await countLine();
await until(topViews);
console.log(`     2,600 reels ranked ${Date.now() - t0} ms after the click (pickSort's own pauses included; every read 250 ms)`);
check("15 Most viewed over 2,600 reels: the skeleton, then the whole list's order at once; one read before it", [await seen(), reads()[0], /Loading/.test(counted)], [["1 2 3 4 5 6", "wait", topViews], 1, true]);
await page.waitForFunction(() => /\d/.test(document.querySelector(".tr-tile")?.textContent ?? ""), null, { timeout: 5000 });
await wait(1400);
check("15 … its multipliers come after the tiles, which stay where they are", [asked.includes("POST /api/saved/viral"), (await shownMult())[0] !== null, await seen()], [true, true, ["1 2 3 4 5 6", "wait", topViews]]);
await watch();
await pickSort("likes");
await until(LIKED);
check("15 the next sort: the same", await seen(), [topViews, "wait", LIKED]);
await watch();
asked.length = 0;
await pickSort("views");
await until(topViews);
check("15 back to a sort read before: at once, nothing read", [await seen(), reads()[0]], [[LIKED, topViews], 0]);
await pickSort("likes");
// scroll: the next pages by their ids, under what is there
const loadedTiles = () => page.locator(".tr-tile").count();
const had = await loadedTiles();
await watch();
asked.length = 0;
await page.locator("[data-saved-more]").scrollIntoViewIfNeeded();
await page.waitForFunction((n: number) => document.querySelectorAll(".tr-tile").length > n, had, { timeout: 10_000 });
await wait(800);
const now2 = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".tr-tile")].map((t) => Number(t.dataset.id!.split(":")[1]))) as number[];
check("15 scrolling on: pages by ids, every tile in its place, none twice", [reads()[0], reads()[1] > 0, now2.every((n, i) => n === 2600 - i), await seen()], [0, true, true, [LIKED]]);
await watch();
asked.length = 0;
const before2 = now2.length;
await page.evaluate((a: [string, string]) => void (window as unknown as { writes: { saveOutputsToFolder: (f: string, rows: string[]) => unknown } }).writes.saveOutputsToFolder(a[0], [a[1]]), [VAL, uid(1)]);
await wait(1500);
check("15 a write's re-read: one read for the whole window, the order never moves", [reads()[0], (await loadedTiles()) >= before2, await seen()], [1, true, [LIKED]]);
// a direct address, then the way back to Saved newest
await open("sort=views");
check("15 from the address: ranked at once", await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".tr-tile")].slice(0, 6).map((t) => t.dataset.id!.split(":")[1]).join(" ")), topViews);
await watch();
await pickSort("saved");
await until("1 2 3 4 5 6");
check("15 … and back to Saved newest: the skeleton, then the list", await seen(), [topViews, "wait", "1 2 3 4 5 6"]);
// a page that fails leaves what is there; an order that does not come says so
failNext = true;
await open("sort=likes");
check("15 a next page that fails: the first one stays, in order", [(await loadedTiles()) >= 60, await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".tr-tile")].slice(0, 6).map((t) => t.dataset.id!.split(":")[1]).join(" "))], [true, LIKED]);
failNext = false;
rankDown = true;
await watch();
await pickSort("trending");
await page.waitForSelector(".tr-empty button", { timeout: 5000 });
check("15 an order that does not come: its words and Reload, no tile", [(await page.locator(".tr-empty").first().innerText()).replace(/\s+/g, " ").trim(), await loadedTiles()], ["The list is down. Reload", 0]);
rankDown = false;
await page.locator(".tr-empty button").first().click();
await page.waitForSelector(".tr-tile", { timeout: 5000 });
const tops = await shownMult();
check("15 … Reload: the order, its multipliers with it", [tops[0], (await seen()).filter((x) => x === "wait").length], ["91", 2]);
// SV4: an order some multipliers are missing from is asked again once, 4 s later; the grid takes the new one only untouched
const best = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".tr-tile")].slice(0, 12).map((t) => t.dataset.id!.split(":")[1])) as string[];
const [whole6, short6] = [best.slice(0, 6).join(" "), best.slice(6, 12).join(" ")];
partials = 1;
await open("sort=trending");
await watch();
asked.length = 0;
await until(whole6);
check("16 a partial order: read again once, the grid then in its final order, no skeleton in between", [await seen(), reads()[0]], [[short6, whole6], 1]);
await wait(5000);
check("16 … and not a second time", reads()[0], 1);
partials = 2;
await open("sort=trending");
asked.length = 0;
await wait(6000);
check("16 partial twice: asked once, left there", [reads()[0], partials], [1, 0]);
partials = 1;
await open("sort=trending");
await watch();
asked.length = 0;
await page.evaluate(() => void (document.querySelector(".tr-scroll")!.scrollTop = 300));
await wait(6000);
check("16 scrolled meanwhile: read, no tile moves", [reads()[0], await seen()], [1, [short6]]);
big = slow = 0;
// a Type over a ranked view the server cut: nothing left is "nothing matches", not an empty folder
await open(`folder=${VAL}&sort=views&type=carousel`);
check("15 a Type with nothing under a ranked sort: Clear, not an empty folder", [await page.locator('[data-saved-empty]').count(), await loadedTiles()], [0, 0]);

// the phone: one chip each
await ph.goto(`https://lab.test/saved?folder=${VAL}&sort=trending&theme=dark`);
await ph.waitForSelector(".tr-tile");
await ph.waitForTimeout(700);
await ph.locator('[data-tool="filter"]').click();
await ph.waitForTimeout(500);
const chips = ph.locator('[data-chips="sort"] button');
// REPIN (RV1): eight — "Recently saved" stands with them on the phone
check("16 the phone's sheet: eight chips, the chosen one lit", await chips.evaluateAll((e: Element[]) => e.map((x) => `${(x as HTMLElement).innerText.trim()}${x.classList.contains("on") ? "*" : ""}`)), ["Saved newest", "Recently saved", "Trending now", "Trending (all time)*", "Most viewed", "Most liked", "Posted newest", "Length"]);
await ph.locator('[data-chips="sort"]').scrollIntoViewIfNeeded();
await ph.waitForTimeout(300);
check("16 … none cut", await ph.evaluate(() => [...document.querySelectorAll('[data-chips="sort"] button')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1; })), true);
await shot("phone-sort-dark", ph);
await chips.nth(4).click();
await ph.waitForTimeout(300);
check("16 … and it sorts", new URL(ph.url()).searchParams.get("sort"), "views");
check("no error in the page", errors, []);
await browser.close();
console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
