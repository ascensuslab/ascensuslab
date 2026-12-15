// CH4 (2026-12-14, walk 7 plan 4 — b-results/characters-list-plan.md, the audit's GO): the Characters list's two first
// reads, the cards' numbers and the list, start together — on arrival (useCharacterStats' `early` form, `?all=1`), and
// on a document load of /characters with the document (lib/early/charactersEarly.ts CHARACTERS_LIST_EARLY_BOOT). Both
// routes send Server-Timing (measure only).
// Pins: (1) the boot runs only on /characters (the path exact): the numbers' GET then the list's, no-store,
// same-origin, each in its slot with its start time, each only without its taken mark; a failure → null, never a
// rejection or a throw; (2) its URLs = the page's (the hook's STATS_ALL_PATH; the list's CHARACTERS_READ_PATH); (3) the
// take: once, the mark first, the keys cleared, 10 s, the shape; (4) the hook by behaviour: the document's clean answer
// → no numbers GET at all; a bad / old / missing one → ONE `?all=1` GET, started before the list is in; a list it
// covers is not read again, one it does not cover is read by id as before; the plain form (no `early`) as before;
// (5) dropCharacterEarly drops the numbers too; (6) the routes: the body byte for byte NextResponse.json's, the
// Server-Timing parts, a refusal / a failure as before, 4 counts at a time; (7) the wiring.
//                                                                  npm run characters-list:golden   (exit 0 = N/N OK)
import "./fixtures/css-stub.mts";
import * as nodeModule from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";

type Resolved = { url: string } & Record<string, unknown>;
type ResolveHook = (specifier: string, context: unknown, next: (specifier: string, context: unknown) => Resolved) => Resolved;
const registerHooks = (nodeModule as unknown as { registerHooks?: (hooks: { resolve: ResolveHook }) => void }).registerHooks;
if (!registerHooks) throw new Error("characters-list golden: node:module registerHooks is missing — run it on Node ≥ 22.15");
const FAKES: Record<string, string> = { "/src/lib/supabase/server.ts": new URL("./fixtures/characters-list/supabase-server.ts", import.meta.url).href };
registerHooks({
  resolve(specifier, context, next) {
    const r = next(specifier, context);
    const fake = Object.entries(FAKES).find(([live]) => r.url.endsWith(live));
    return fake ? { ...r, url: fake[1] } : r;
  },
});

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const g = globalThis as Record<string, unknown>;
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const CE = await import("@/lib/early/charactersEarly");
const E = await import("@/lib/early/characterEarly");
const SK = CE.STATS_EARLY_KEYS;
const CK = CE.CHARACTERS_EARLY_KEYS;
const ACC = "a0000000-0000-4000-8000-000000000001";
const A = "c0000000-0000-4000-8000-00000000000a";
const B = "c0000000-0000-4000-8000-00000000000b";
const R = "c0000000-0000-4000-8000-00000000000f"; // retired
const C = "c0000000-0000-4000-8000-00000000000c"; // not in the ?all=1 answer
const STATS_OK = { ids: [A, B, R], stats: { [A]: { videos: 3, last: "2026-12-14T10:00:00Z" }, [B]: { videos: null, last: null }, [R]: { videos: 7, last: null } } };
const LIST_OK = { characters: [{ id: A, name: "Aria" }, { id: B, name: "Elena" }] };

// ── (1) + (2) the boot script, run as the browser would (a fake window / location / fetch), strict as a module ──
async function boot(path: string, answer: "ok" | "401" | "offline" | "badjson" | "nofetch" = "ok", win: Record<string, unknown> = {}) {
  const calls: unknown[][] = [];
  const ctx: Record<string, unknown> = {
    window: win,
    location: { pathname: path, search: "" },
    fetch:
      answer === "nofetch"
        ? undefined
        : (...a: unknown[]) => {
            calls.push(a);
            if (answer === "offline") return Promise.reject(new TypeError("Failed to fetch"));
            const isStats = String(a[0]).startsWith("/api/characters/stats");
            return Promise.resolve({
              ok: answer === "ok" || answer === "badjson",
              json: () => (answer === "badjson" ? Promise.reject(new SyntaxError("bad")) : Promise.resolve(isStats ? STATS_OK : LIST_OK)),
            });
          },
  };
  let threw = false;
  try {
    vm.runInNewContext(`"use strict";${CE.CHARACTERS_LIST_EARLY_BOOT}`, ctx);
  } catch {
    threw = true;
  }
  const settle = async (p: unknown) => {
    if (!p) return { has: false, value: "none", rejected: false };
    let value: unknown = "none";
    let rejected = false;
    await (p as Promise<unknown>).then((v) => (value = v), () => (rejected = true));
    return { has: true, value, rejected };
  };
  return { threw, calls, stats: await settle(win[SK.answer]), list: await settle(win[CK.answer]), at: win[SK.at], listAt: win[CK.at] };
}
{
  const r = await boot("/characters");
  check("(1) boot on /characters: TWO GETs — the numbers (?all=1), then the list", r.calls.map((c) => c[0]), ["/api/characters/stats?all=1", "/api/characters"]);
  check("(1) boot: no-store, same-origin (both)", r.calls.map((c) => c[1]), [{ cache: "no-store", credentials: "same-origin" }, { cache: "no-store", credentials: "same-origin" }]);
  check("(1) boot: the numbers in their own slot with a start time; the list in charactersEarly's slot", [r.stats.value, typeof r.at === "number" && Math.abs((r.at as number) - Date.now()) < 5000, r.list.value, typeof r.listAt === "number", r.threw], [STATS_OK, true, LIST_OK, true, false]);
  check("(2) the URLs are the page's: STATS_ALL_PATH (the hook's own ?all=1 read) and CHARACTERS_READ_PATH (readCharacterList's)", [CE.STATS_ALL_PATH, CE.CHARACTERS_READ_PATH, CE.CHARACTERS_LIST_PATH], ["/api/characters/stats?all=1", "/api/characters", "/characters"]);
  const NO = ["/characters/", `/characters/${A}`, "/characters/new", "/Characters", "/x/characters", "/characterss", "/history", "/trending", "/saved", "/", "/studio", "/characters\n"];
  const quiet: number[] = [];
  for (const p of NO) {
    const o = await boot(p);
    quiet.push(o.calls.length + (o.stats.has ? 1 : 0) + (o.list.has ? 1 : 0) + (o.threw ? 1 : 0));
  }
  check("(1) boot: every other path reads nothing (an extra segment, a trailing slash, a character's page, other pages)", quiet, NO.map(() => 0));
  for (const a of ["401", "offline", "badjson"] as const) {
    const o = await boot("/characters", a);
    check(`(1) boot: ${a} → null (both), never a rejection or a throw`, [o.stats.value, o.list.value, o.stats.rejected, o.list.rejected, o.threw], [null, null, false, false, false]);
  }
  const n = await boot("/characters", "nofetch");
  check("(1) boot: no fetch → nothing, no throw", [n.stats.has, n.list.has, n.threw], [false, false, false]);
  const lateS = await boot("/characters", "ok", { [SK.taken]: true });
  check("(1) boot: after the numbers' take (its mark) → only the list, no start time written", [lateS.calls.map((c) => c[0]), lateS.stats.has, lateS.at], [["/api/characters"], false, undefined]);
  const lateL = await boot("/characters", "ok", { [CK.taken]: true });
  check("(1) boot: after the list's take (its mark) → only the numbers", [lateL.calls.map((c) => c[0]), lateL.list.has], [["/api/characters/stats?all=1"], false]);
  const both = await boot("/characters", "ok", { [SK.taken]: true, [CK.taken]: true });
  check("(1) boot: both marks → nothing", both.calls.length, 0);
  check("(1) boot: no `this`, strict module code", [/\bthis\b/.test(CE.CHARACTERS_LIST_EARLY_BOOT), CE.CHARACTERS_LIST_EARLY_BOOT.includes(CE.CHARACTERS_EARLY_START), CE.CHARACTERS_LIST_EARLY_BOOT.includes(CE.STATS_EARLY_START)], [false, true, true]);
}

// ── (3) the take ──
{
  const p = Promise.resolve(STATS_OK);
  const h: Record<string, unknown> = { [SK.answer]: p, [SK.at]: 1000 };
  const got = CE.takeStatsEarly(h, 1500);
  check("(3) take: the promise, the mark set, both keys cleared", [got === p, h[SK.taken], h[SK.answer], h[SK.at]], [true, true, undefined, undefined]);
  check("(3) take: ONCE (a second take → null)", CE.takeStatsEarly(h, 1600), null);
  const empty: Record<string, unknown> = {};
  check("(3) take: nothing there → null, the mark set anyway (a boot after it starts nothing)", [CE.takeStatsEarly(empty, 1), empty[SK.taken]], [null, true]);
  const ages = [10_000, 10_001, -1].map((d) => CE.takeStatsEarly({ [SK.answer]: Promise.resolve(1), [SK.at]: 5_000 }, 5_000 + d) !== null);
  check("(3) take: under 10 s only (10 000 ms yes, 10 001 no, a start in the future no)", [CE.STATS_EARLY_MAX_MS, ...ages], [10_000, true, false, false]);
  check("(3) take: not a promise / no start time → null; no window → null", [CE.takeStatsEarly({ [SK.answer]: STATS_OK, [SK.at]: 1 }, 2), CE.takeStatsEarly({ [SK.answer]: p }, 2), CE.takeStatsEarly(undefined)], [null, null, null]);
  const shapes: unknown[] = [STATS_OK, { ids: [], stats: {} }, null, [], "x", { ids: [A] }, { stats: {} }, { ids: "a", stats: {} }, { ids: [1], stats: {} }, { ids: [A], stats: [] }, { ids: [A], stats: null }];
  check("(3) isStatsAllAnswer: { ids: string[], stats: {} } only", shapes.map((v) => CE.isStatsAllAnswer(v)), [true, true, false, false, false, false, false, false, false, false, false]);
}

// ── (5) the drop ──
{
  const d: Record<string, unknown> = { [SK.answer]: Promise.resolve(STATS_OK), [SK.at]: 1000, [CK.answer]: Promise.resolve(LIST_OK), [CK.at]: 1000 };
  E.dropCharacterEarly(d);
  check("(5) dropCharacterEarly (a character write, sign-out): the numbers' slot cleared and its mark set too; a take after it → null", [d[SK.answer], d[SK.at], d[SK.taken], d[CK.answer], d[CK.taken], CE.takeStatsEarly(d, 1500)], [undefined, undefined, true, undefined, true, null]);
}

// ── (4) the hook by behaviour ──
g.IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const doc = { nodeType: 9, activeElement: null, body: null, visibilityState: "visible", addEventListener: noop, removeEventListener: noop };
g.window ??= globalThis;
g.document ??= doc;
g.HTMLIFrameElement ??= class {};
g.addEventListener ??= noop;
g.removeEventListener ??= noop;
const container = () => ({ nodeType: 1, tagName: "DIV", nodeName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: doc, addEventListener: noop, removeEventListener: noop });
const { act, createElement: h, StrictMode } = await import("react");
const { createRoot } = await import("react-dom/client");
const { useCharacterStats } = await import("@/components/characters/useCharacterData");
const tick = (ms = 5) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const settle = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
const asked: string[] = [];
let statsAll: unknown = STATS_OK;
g.fetch = async (u: unknown) => {
  const url = String(u);
  asked.push(url);
  if (url === "/api/characters/stats?all=1") return new Response(JSON.stringify(statsAll), { status: 200 });
  if (url.startsWith("/api/characters/stats?ids=")) {
    const ids = url.split("ids=")[1].split(",");
    return new Response(JSON.stringify({ stats: Object.fromEntries(ids.map((id) => [id, { videos: 1, last: null }])) }), { status: 200 });
  }
  return new Response("{}", { status: 404 });
};
async function render(o: { early: boolean; ids0: string[]; ids1: string[]; slot?: Record<string, unknown>; strict?: boolean }) {
  for (const k of [SK.answer, SK.at, SK.taken]) delete g[k];
  if (o.slot) Object.assign(g, o.slot);
  asked.length = 0;
  let ids = o.ids0;
  const seen: Record<string, unknown>[] = [];
  function Probe() {
    const s = useCharacterStats(ids, o.early ? { early: true } : {});
    seen.push(s);
    return null;
  }
  const root = createRoot(container() as unknown as Element);
  const draw = () => act(async () => root.render(o.strict ? h(StrictMode, null, h(Probe)) : h(Probe)));
  await draw();
  await settle();
  const beforeList = [...asked];
  ids = o.ids1;
  await draw();
  await settle();
  await act(async () => root.unmount());
  return { beforeList, asked: [...asked], last: seen[seen.length - 1] };
}
const COUNTED = { [A]: { videos: 3, last: "2026-12-14T10:00:00Z" }, [R]: { videos: 7, last: null } };
{
  // h1: the document's clean answer → no numbers GET at all
  for (const strict of [false, true]) {
    const r = await render({ early: true, ids0: [], ids1: [A, B], slot: { [SK.answer]: Promise.resolve(STATS_OK), [SK.at]: Date.now() }, strict });
    check(`(4) h1${strict ? " (StrictMode)" : ""}: the document's answer → no numbers GET; the counts from it (a failed count left out)`, [r.asked, r.last], [[], COUNTED]);
  }
  // h2: the document's read failed (null) → ONE ?all=1 GET; the list it covers is not read again
  const r2 = await render({ early: true, ids0: [], ids1: [A, B], slot: { [SK.answer]: Promise.resolve(null), [SK.at]: Date.now() } });
  check("(4) h2: a failed document read → the hook's own ?all=1 GET (once); the list it covers → no read by id", [r2.asked, r2.last], [["/api/characters/stats?all=1"], COUNTED]);
  // h3: no slot (a click from another page) → the ?all=1 GET on arrival, BEFORE the list is in
  for (const strict of [false, true]) {
    const r3 = await render({ early: true, ids0: [], ids1: [A, B], strict });
    check(`(4) h3${strict ? " (StrictMode)" : ""}: no document read → ?all=1 asked on arrival, before the list (once), no read by id after it`, [r3.beforeList, r3.asked, r3.last], [["/api/characters/stats?all=1"], ["/api/characters/stats?all=1"], COUNTED]);
  }
  // h4: a list the answer does not cover (a character made since) → read by id, as before
  const r4 = await render({ early: true, ids0: [], ids1: [A, C] });
  check("(4) h4: a list ?all=1 does not cover → its ids read as before (one GET by id)", [r4.asked, r4.last], [["/api/characters/stats?all=1", `/api/characters/stats?ids=${A},${C}`], { [A]: { videos: 1, last: null }, [C]: { videos: 1, last: null } }]);
  // h5: an old document read (over 10 s) → dropped, the hook's own GET
  const r5 = await render({ early: true, ids0: [], ids1: [A, B], slot: { [SK.answer]: Promise.resolve(STATS_OK), [SK.at]: Date.now() - 10_500 } });
  check("(4) h5: a document read older than 10 s → not used; the hook's own ?all=1 GET", r5.asked, ["/api/characters/stats?all=1"]);
  // h6: a bad shape → the hook's own GET
  const r6 = await render({ early: true, ids0: [], ids1: [A, B], slot: { [SK.answer]: Promise.resolve({ stats: {} }), [SK.at]: Date.now() } });
  check("(4) h6: a document answer of the wrong shape → the hook's own ?all=1 GET", r6.asked, ["/api/characters/stats?all=1"]);
  // h7: the plain form (no `early`) as before: no ?all=1, no take, the list's ids by id once known
  const slot = { [SK.answer]: Promise.resolve(STATS_OK), [SK.at]: Date.now() };
  const r7 = await render({ early: false, ids0: [], ids1: [A, B], slot });
  check("(4) h7: without `early` as before — nothing before the list, then one read by id; the document's slot not taken", [r7.beforeList, r7.asked, g[SK.taken] ?? false, g[SK.answer] === slot[SK.answer]], [[], [`/api/characters/stats?ids=${A},${B}`], false, true]);
  statsAll = STATS_OK;
}

// ── (6) the routes by behaviour (a fake database; the session through apiRoute's seam) ──
type Row = Record<string, unknown>;
type Log = { table: string; ops: [string, unknown[]][] };
function fakeDb(tables: Record<string, Row[]>, o: { hold?: (l: Log) => boolean; failTable?: string } = {}) {
  const log: Log[] = [];
  const held: (() => void)[] = [];
  const answerOf = (l: Log, single: boolean) => {
    if (o.failTable === l.table) return { data: null, error: { message: `${l.table} read failed` }, count: null };
    let rows = [...(tables[l.table] ?? [])];
    let count: number | null = null;
    for (const [op, a] of l.ops) {
      if (op === "eq") rows = rows.filter((r) => !(String(a[0]) in r) || r[String(a[0])] === a[1]);
      if (op === "or" && String(a[0]).startsWith("character_id.eq.")) {
        const id = String(a[0]).slice("character_id.eq.".length).split(",")[0];
        rows = rows.filter((r) => r.character_id === id);
      }
      if (op === "select" && (a[1] as { count?: string } | undefined)?.count === "exact") count = -1;
    }
    if (count === -1) count = rows.length;
    for (const [op, a] of l.ops) {
      if (op === "range") rows = rows.slice(Number(a[0]), Number(a[1]) + 1);
      if (op === "limit") rows = rows.slice(0, Number(a[0]));
    }
    return { data: single ? (rows[0] ?? null) : rows, error: null, count };
  };
  const builder = (l: Log): unknown =>
    new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === "then") {
            return (res: (v: unknown) => void, rej: (e: unknown) => void) => {
              const go = () => Promise.resolve(answerOf(l, false)).then(res, rej);
              if (o.hold?.(l)) held.push(go);
              else go();
            };
          }
          if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(answerOf(l, true));
          return (...a: unknown[]) => {
            l.ops.push([String(prop), a]);
            return builder(l);
          };
        },
      },
    );
  const db = {
    from(table: string) {
      const l: Log = { table, ops: [] };
      log.push(l);
      return builder(l);
    },
  };
  return { db, log, held };
}
const AR = await import("@/lib/apiRoute");
const { NextResponse, NextRequest } = await import("next/server");
const CR = await import("@/app/api/characters/route");
const SR = await import("@/app/api/characters/stats/route");
const LR = await import("@/lib/characterRowsServer");
const CS = await import("@/lib/charactersServer");
const TABLES = (): Record<string, Row[]> => ({
  profiles: [{ id: ACC, is_active: true, username: "walk", account_id: ACC }],
  account_file_owners: [{ account_id: ACC, owner_id: ACC }],
  characters: [
    { id: A, user_id: ACC, name: "Aria", gender: "woman", settings: {}, created_at: "2026-12-02", default_outfit_id: null },
    { id: R, user_id: ACC, name: "Old Aria", gender: "woman", settings: { retired: true }, created_at: "2026-12-01", default_outfit_id: null },
    { id: B, user_id: ACC, name: "Elena", gender: "woman", settings: {}, created_at: "2026-11-30", default_outfit_id: null },
  ],
  character_assets: [{ id: "as1", user_id: ACC, character_id: A, role: "face", url: "https://storage.ascensuslab.com/x.png", sort: 0, created_at: "2026-12-02" }],
  generations: [
    ...Array.from({ length: 3 }, (_, i) => ({ id: `g${i}`, user_id: ACC, character_id: A, created_at: `2026-12-1${i}` })),
    { id: "g9", user_id: ACC, character_id: B, created_at: "2026-12-05" },
  ],
});
const session = (db: unknown, signedIn = true) => AR.setSessionDeps({ claims: async () => (signedIn ? { sub: ACC, email: "walk@example.test" } : null), admin: () => db as never });
const partsOf = (res: Response) => (res.headers.get("server-timing") ?? "").split(", ").filter(Boolean).map((p) => p.split(";")[0]);
const durOf = (res: Response, k: string) => Number((res.headers.get("server-timing") ?? "").match(new RegExp(`${k};dur=([\\d.]+)`))?.[1]);
const sameAsJson = async (res: Response) => {
  const body = await res.text();
  const today = NextResponse.json(JSON.parse(body));
  return { body, same: body === (await today.text()) && res.headers.get("content-type") === today.headers.get("content-type") };
};
{
  const x = fakeDb(TABLES());
  g.__chListDb = x.db;
  session(x.db);
  const res = await CR.GET();
  const { body, same } = await sameAsJson(res);
  check("(6) GET /api/characters: 200, the body byte for byte NextResponse.json's (content-type too); the retired one left out", [res.status, same, JSON.parse(body).characters.map((c: { id: string }) => c.id)], [200, true, [A, B]]);
  check("(6) GET /api/characters: Server-Timing auth, rows, assets, outfits, list, json, bytes (bytes = the body's size)", [partsOf(res), durOf(res, "bytes") === Buffer.byteLength(body), CS.CHARACTERS_TIMING_PARTS], [["auth", "rows", "assets", "outfits", "list", "json", "bytes"], true, ["auth", "rows", "assets", "outfits", "list", "json", "bytes"]]);
  session(x.db, false);
  const r401 = await CR.GET();
  check("(6) GET /api/characters with no session: 401 as before, no Server-Timing", [r401.status, r401.headers.get("server-timing")], [401, null]);
  const xf = fakeDb(TABLES(), { failTable: "characters" });
  g.__chListDb = xf.db;
  session(xf.db);
  const ce = console.error;
  console.error = () => {};
  const r500 = await CR.GET();
  console.error = ce;
  check("(6) GET /api/characters: a failed characters read → 500 with its error, as before", [r500.status, typeof (await r500.json()).error], [500, "string"]);
}
{
  const x = fakeDb(TABLES());
  g.__chListDb = x.db;
  session(x.db);
  const ask = (q: string) => SR.GET(new NextRequest(`https://www.ascensuslab.com/api/characters/stats?${q}`));
  const all = await ask("all=1");
  const a = await sameAsJson(all);
  const ab = JSON.parse(a.body);
  check("(6) stats ?all=1: 200, byte for byte NextResponse.json's; every character of the account (the retired one too), its counts", [all.status, a.same, ab.ids, ab.stats[A].videos, ab.stats[B].videos, ab.stats[R].videos], [200, true, [A, R, B], 3, 1, 0]);
  check("(6) stats ?all=1: Server-Timing auth, ids, counts, slowest, json, bytes; the slowest one count ≤ all the counts", [partsOf(all), durOf(all, "slowest") <= durOf(all, "counts"), durOf(all, "bytes") === Buffer.byteLength(a.body), LR.STATS_TIMING_PARTS], [["auth", "ids", "counts", "slowest", "json", "bytes"], true, true, ["auth", "ids", "counts", "slowest", "json", "bytes"]]);
  const byIds = await ask(`ids=${A},${B}`);
  const b = await sameAsJson(byIds);
  check("(6) stats ?ids: as before (only `stats`), byte for byte; Server-Timing without ids", [byIds.status, b.same, Object.keys(JSON.parse(b.body)), partsOf(byIds)], [200, true, ["stats"], ["auth", "counts", "slowest", "json", "bytes"]]);
  const none = await ask("ids=");
  check("(6) stats with no id: { stats: {} }, no count read; Server-Timing auth, json, bytes", [await none.clone().text(), partsOf(none)], ['{"stats":{}}', ["auth", "json", "bytes"]]);
  session(x.db, false);
  const r401 = await ask("all=1");
  check("(6) stats with no session: 401 as before, no Server-Timing", [r401.status, r401.headers.get("server-timing")], [401, null]);
  // the lanes: 4 counts at a time, as before
  const y = fakeDb(TABLES(), { hold: (l) => l.table === "generations" });
  const six = [A, B, R, C, "c0000000-0000-4000-8000-000000000001", "c0000000-0000-4000-8000-000000000002"];
  const p = LR.readCharacterStats(y.db as never, ACC, six, {});
  await wait(5);
  const first = y.log.filter((l) => l.table === "generations").length;
  y.held.splice(0, 1)[0]();
  await wait(5);
  const second = y.log.filter((l) => l.table === "generations").length;
  while (y.held.length) y.held.splice(0, 1)[0]();
  await wait(5);
  while (y.held.length) y.held.splice(0, 1)[0]();
  const got = await p;
  check("(6) the counts: STATS_LANES (4) at a time — 4 start, the 5th once one ends; every id counted", [LR.STATS_LANES, first, second, Object.keys(got).length], [4, 4, 5, 6]);
  const t: Record<string, number> = {};
  await LR.readCharacterStats(fakeDb(TABLES()).db as never, ACC, [A], t);
  check("(6) readCharacterStats keeps counts + slowest in the timings given (and none without)", [Object.keys(t).sort(), Object.keys(await LR.readCharacterStats(fakeDb(TABLES()).db as never, ACC, [A])).length], [["counts", "slowest"], 1]);
  AR.setSessionDeps(null);
}

// ── (7) the wiring ──
{
  const page = src("src/components/characters/Characters.tsx");
  check("(7) the Characters list asks the numbers on arrival: useCharacterStats(ids, { early: true })", [/const stats = useCharacterStats\(ids, \{ early: true \}\);/.test(page), (page.match(/useCharacterStats\(/g) ?? []).length], [true, 1]);
  const hook = src("src/components/characters/useCharacterData.ts");
  check("(7) the hook's ?all=1 read takes the document's first, then its own GET of the same URL", [
    /const pre = takeStatsEarly\(\);/.test(hook),
    /pre \? pre\.then\(\(got\) => \(isStatsAllAnswer\(got\) \? \(got as StatsAnswer\) : getJson<StatsAnswer>\(STATS_ALL_PATH\)\)\) : getJson<StatsAnswer>\(STATS_ALL_PATH\)/.test(hook),
    (hook.match(/takeStatsEarly\(/g) ?? []).length,
  ], [true, true, 1]);
  const l = src("src/app/layout.tsx");
  const modAt = l.indexOf('<script type="module" async dangerouslySetInnerHTML={{ __html: CHARACTERS_LIST_EARLY_BOOT }} />');
  const plainAt = l.search(/<script dangerouslySetInnerHTML=/);
  check("(7) the layout runs the boot as an async module, once, in the body ahead of every plain inline script", [modAt > l.indexOf("<body"), plainAt > modAt, (l.match(/__html: CHARACTERS_LIST_EARLY_BOOT/g) ?? []).length], [true, true, 1]);
  const ce = src("src/lib/early/charactersEarly.ts");
  check("(7) charactersEarly.ts imports nothing (the root layout imports it)", /^import /m.test(ce), false);
  const cr = src("src/app/api/characters/route.ts");
  check("(7) GET /api/characters: the session timed, the list read with the timings, one answer with Server-Timing", [
    /const \{ user, refusal \} = await timedPart\(t, "auth", \(\) => requireActiveUser\(\)\);/.test(cr),
    /const characters = await timedPart\(t, "list", \(\) => listCharactersForUser\(createAdminClient\(\), user\.id, t\)\);/.test(cr),
    /"Server-Timing": timingOf\(CHARACTERS_TIMING_PARTS, t\)/.test(cr),
  ], [true, true, true]);
}

console.log(`characters-list golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
