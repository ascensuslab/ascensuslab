// C1 + C2 (2026-12-13): one character's page starts her Made with page and the character list with the document, and
// a press on a link to her page starts Made with (lib/early/characterEarly.ts, the shell's warmers pattern row).
// Pins: (1) the boot runs only on /characters/<uuid> (no other path, no extra segment), (2) its own slot, key and taken
// mark for Made with, its URLs = the page's builders (run against them), (3) 10 s, the shape check, taken ONCE by the
// page's first read, a failed / bad answer → the page's own read with its error as before, (4) every character write and
// a sheet-build hide / show drop both slots at their start and when they answer, sign-out too, (5) the press row: the
// same uuid test, the same trigger, never the page on screen, one read per pointerdown + click, (6) no list read at a
// press (the client cache answers), the subject-box reads untouched, and the wiring.
// Run: npm run character-early:golden
import { readFileSync } from "node:fs";
import vm from "node:vm";

let ok = 0;
let bad = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) ok++;
  else {
    bad++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

type Mod = typeof import("@/lib/early/characterEarly");
const E = (await import("@/lib/early/characterEarly").catch(() => null)) as Mod | null;
if (!E) {
  check("characterEarly.ts exists (the boot, the take, the press, the drop, the shape)", false, true);
  console.log(`character-early golden: ${ok} ok, ${bad} failing`);
  process.exit(1);
}
const C = await import("@/lib/early/charactersEarly");
const K = E.MADE_WITH_EARLY_KEYS;
const CK = C.CHARACTERS_EARLY_KEYS;
const ARIA = "1df11479-d68b-4e06-ae70-23a7cb250a59";
const MW_OK = { rows: [{ id: "g1", status: "completed", params: {}, created_at: "2026-12-13T00:00:00Z" }], runs: [], runsAsked: [], sheetHidden: [] };
const LIST_OK = { characters: [{ id: ARIA, name: "Aria" }] };

// ── (1) + (2) the boot script, run as the browser would (a fake window / location / fetch), strict as a module
async function boot(path: string, answer: "ok" | "401" | "404" | "offline" | "badjson" | "nofetch" = "ok", win: Record<string, unknown> = {}) {
  const calls: unknown[][] = [];
  const ctx: Record<string, unknown> = {
    window: win,
    location: { pathname: path, search: "" },
    URLSearchParams,
    fetch:
      answer === "nofetch"
        ? undefined
        : (...a: unknown[]) => {
            calls.push(a);
            if (answer === "offline") return Promise.reject(new TypeError("Failed to fetch"));
            const isMw = String(a[0]).startsWith(E!.MADE_WITH_PATH);
            return Promise.resolve({
              ok: answer === "ok" || answer === "badjson",
              json: () => (answer === "badjson" ? Promise.reject(new SyntaxError("bad")) : Promise.resolve(isMw ? MW_OK : LIST_OK)),
            });
          },
  };
  let threw = false;
  try {
    vm.runInNewContext(`"use strict";${E!.CHARACTER_EARLY_BOOT}`, ctx);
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
  return { threw, calls, mw: await settle(win[K.answer]), list: await settle(win[CK.answer]), key: win[K.key], at: win[K.at], listAt: win[CK.at] };
}
// the page's own URLs, from its builders: readMadeWith's first page (CharacterPage: useMadeWith(id.toLowerCase())) and
// readCharacterList's GET (fetchCharacters' read with nothing early), each asked through a stub fetch
const g = globalThis as Record<string, unknown>;
const pageUrls = async (id: string): Promise<{ mw: string; list: string }> => {
  const was = g.fetch;
  const asked: string[] = [];
  g.fetch = async (u: unknown) => {
    asked.push(String(u));
    return new Response(JSON.stringify(String(u).startsWith("/api/characters/made-with") ? MW_OK : LIST_OK), { status: 200 });
  };
  try {
    const { readMadeWith } = await import("@/components/characters/useCharacterData");
    const { readCharacterList } = await import("@/lib/characters");
    await readMadeWith(id.toLowerCase());
    await readCharacterList({});
  } finally {
    g.fetch = was;
  }
  return { mw: asked[0], list: asked[1] };
};
{
  const r = await boot(`/characters/${ARIA}`);
  const page = await pageUrls(ARIA);
  check("(2) boot: her page starts TWO reads — her Made with page, then the character list", r.calls.map((c) => c[0]), [`/api/characters/made-with?id=${ARIA}`, "/api/characters"]);
  check("(2) boot: each URL is the page's own first read (run against readMadeWith's builder and readCharacterList's GET)", [r.calls[0]?.[0] === page.mw, r.calls[1]?.[0] === page.list, page.mw === E.madeWithUrl(ARIA), page.list === C.CHARACTERS_READ_PATH], [true, true, true, true]);
  check("(2) boot: no-store, same-origin (both)", r.calls.map((c) => c[1]), [{ cache: "no-store", credentials: "same-origin" }, { cache: "no-store", credentials: "same-origin" }]);
  check("(2) boot: Made with in its own slot with its key and start time; the list in charactersEarly's slot", [
    r.mw.value, r.key, typeof r.at === "number" && Math.abs((r.at as number) - Date.now()) < 5000, r.list.value, typeof r.listAt === "number",
  ], [MW_OK, E.madeWithUrl(ARIA), true, LIST_OK, true]);
  const up = ARIA.toUpperCase();
  const u = await boot(`/characters/${up}`);
  const upPage = await pageUrls(up);
  check("(2) boot: an upper-case id is lower-cased as the page does (its key = the page's URL)", [u.calls[0]?.[0], u.key, u.calls[0]?.[0] === upPage.mw], [E.madeWithUrl(ARIA), E.madeWithUrl(ARIA), true]);
  const mixed = "1DF11479-d68b-4E06-ae70-23A7CB250A59";
  check("(2) boot: a mixed-case id too", (await boot(`/characters/${mixed}`)).key, E.madeWithUrl(ARIA));
}
// (1) only /characters/<uuid>: the same yes/no as the press row's test (one rule)
const NO_PATHS = [
  "/characters", "/characters/", `/characters/${ARIA}/`, `/characters/${ARIA}/x`, `/characters/${ARIA}x`, `/characters/x${ARIA}`,
  `/characters/${ARIA.slice(0, -1)}`, `/characters/${ARIA.replace(/-/g, "")}`, `/characters/${ARIA.replace("1df", "1dg")}`,
  `/x/characters/${ARIA}`, `/characters//${ARIA}`, `/characters/%20${ARIA}`, `/characters/${ARIA}%2F`, "/characters/new", "/characters/abc",
  `/history`, "/studio", "/saved", "/", `/characters/{${ARIA}}`, `/Characters/${ARIA}`, `/characters/${ARIA}\n`,
];
{
  for (const p of NO_PATHS) {
    const o = await boot(p);
    check(`(1) boot: ${JSON.stringify(p)} reads nothing`, [o.calls.length, o.mw.has, o.list.has, o.threw], [0, false, false, false]);
  }
  const YES = [`/characters/${ARIA}`, "/characters/00000000-0000-4000-8000-000000000001", `/characters/${ARIA.toUpperCase()}`];
  check("(1)/(5) one rule: the boot's yes/no = the press row's test (characterPageIdOf) on every path above", [...YES, ...NO_PATHS].map((p) => E.characterPageIdOf(p) !== null), [...YES.map(() => true), ...NO_PATHS.map(() => false)]);
  const yesBoot = [];
  for (const p of YES) yesBoot.push((await boot(p)).calls.length);
  check("(1) boot: each uuid path reads (2 GETs)", yesBoot, [2, 2, 2]);
  check("(1) the test is a whole-path uuid match (the path exact, the id's hex in any case)", [E.CHARACTER_PAGE_RE.source, E.CHARACTER_PAGE_RE.flags, E.CHARACTER_ID_SOURCE], ["^\\/characters\\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$", "", "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"]);
  check("(1) characterPageIdOf: lower-cased id; a non-string → null", [E.characterPageIdOf(`/characters/${ARIA.toUpperCase()}`), E.characterPageIdOf(undefined as never), E.characterPageIdOf(5 as never)], [ARIA, null, null]);
  for (const a of ["401", "404", "offline", "badjson"] as const) {
    const o = await boot(`/characters/${ARIA}`, a);
    check(`(3) boot: ${a} → null (both), never a rejection or a throw`, [o.mw.value, o.list.value, o.mw.rejected, o.list.rejected, o.threw], [null, null, false, false, false]);
  }
  const n = await boot(`/characters/${ARIA}`, "nofetch");
  check("boot: no fetch → nothing, no throw", [n.mw.has, n.list.has, n.threw], [false, false, false]);
  const lateMw = await boot(`/characters/${ARIA}`, "ok", { [K.taken]: true });
  check("(2) boot: after Made with's take (its mark) → only the list, no key written", [lateMw.calls.map((c) => c[0]), lateMw.mw.has, lateMw.key, lateMw.at], [["/api/characters"], false, undefined, undefined]);
  const lateList = await boot(`/characters/${ARIA}`, "ok", { [CK.taken]: true });
  check("(2) boot: after the list's take (its mark) → only Made with", [lateList.calls.map((c) => c[0]), lateList.list.has], [[E.madeWithUrl(ARIA)], false]);
  const both = await boot(`/characters/${ARIA}`, "ok", { [K.taken]: true, [CK.taken]: true });
  check("(2) boot: after both takes (or a drop) → nothing", [both.calls.length, both.threw], [0, false]);
  check("boot: no `this`, no sloppy-only code (strict module)", /\bthis\b/.test(E.CHARACTER_EARLY_BOOT), false);
  check("(2) own keys: none shared with the list's slot or another page's", [Object.values(K).every((k) => !Object.values(CK).includes(k as never)), new Set(Object.values(K)).size], [true, 4]);
}

// ── (3) taken once, only for its exact key, only while young
{
  const U = E.madeWithUrl(ARIA);
  const host = (at: unknown = 1000, key: unknown = U, p: unknown = Promise.resolve(MW_OK)): Record<string, unknown> => ({ [K.answer]: p, [K.at]: at, [K.key]: key });
  const h = host();
  check("(3) take: the first take of its key gets it", await E.takeMadeWithEarly(U, h, 1500), MW_OK);
  check("(3) take: the second gets nothing; the mark is set", [E.takeMadeWithEarly(U, h, 1600), h[K.taken]], [null, true]);
  check("(3) take: none there → null (the mark set)", (() => { const e: Record<string, unknown> = {}; return [E.takeMadeWithEarly(U, e, 0), e[K.taken]]; })(), [null, true]);
  const other = host(1000, E.madeWithUrl("22c3723c-0000-4000-8000-000000000000"));
  check("(3) take: another character's key → null, and dropped", [E.takeMadeWithEarly(U, other, 1500), other[K.answer], other[K.key], other[K.at]], [null, undefined, undefined, undefined]);
  check("(3) take: an older page's or the rows-by-id URL is not the first page", [E.takeMadeWithEarly(E.madeWithUrl(ARIA, { at: "2026-12-01T00:00:00Z", atId: "x" }), host(), 1500), E.takeMadeWithEarly(E.madeWithUrl(ARIA, { ids: ["a"] }), host(), 1500)], [null, null]);
  check("(3) take: a key one character off / no key / not a promise → null", [E.takeMadeWithEarly(U, host(1000, `${U}0`), 1500), E.takeMadeWithEarly(U, host(1000, null), 1500), E.takeMadeWithEarly(U, host(1000, U, MW_OK), 1500)], [null, null, null]);
  check("(3) age: at the bound it is taken", !!E.takeMadeWithEarly(U, host(1000), 1000 + E.MADE_WITH_EARLY_MAX_MS), true);
  const old = host(1000);
  check("(3) age: older → dropped and cleared", [E.takeMadeWithEarly(U, old, 1001 + E.MADE_WITH_EARLY_MAX_MS), old[K.answer], old[K.at], old[K.key]], [null, undefined, undefined, undefined]);
  check("(3) age: no start time / one in the future → dropped", [E.takeMadeWithEarly(U, host(undefined), 5), E.takeMadeWithEarly(U, host(9000), 5)], [null, null]);
  check("(3) the bound is 10 s", E.MADE_WITH_EARLY_MAX_MS, 10_000);
  check("no window (the server) → null / nothing, no throw", [E.takeMadeWithEarly(U, undefined), E.warmMadeWithEarly(`/characters/${ARIA}`, undefined), E.dropCharacterEarly(undefined)], [null, false, undefined]);
  // the shape
  check("(3) shape: a page", [E.isMadeWithAnswer(MW_OK), E.isMadeWithAnswer({ rows: [] })], [true, true]);
  for (const [label, v] of [["null", null], ["the 404 body", { error: "character not found" }], ["rows not a list", { rows: {} }], ["an array", []], ["the list's answer", LIST_OK], ["a string", "x"]] as const)
    check(`(3) shape: ${label} → no`, E.isMadeWithAnswer(v), false);
}

// ── one builder: madeWithUrl = the URLs readMadeWith built before (the route's query unchanged)
{
  const legacy = (id: string, more: { at?: string; atId?: string | null; ids?: readonly string[] } = {}) => {
    const q = new URLSearchParams({ id });
    if (more.ids) q.set("ids", more.ids.join(","));
    if (more.at) q.set("at", more.at);
    if (more.atId) q.set("atId", more.atId);
    return `/api/characters/made-with?${q}`;
  };
  const cases: [string, { at?: string; atId?: string | null; ids?: readonly string[] }][] = [[ARIA, {}], [ARIA, { ids: ["a", "b"] }], [ARIA, { at: "2026-12-01T00:00:00.123+00:00", atId: "x1" }], [ARIA, { at: "2026-12-01T00:00:00Z", atId: null }], ["x y", {}]];
  check("builder: madeWithUrl = readMadeWith's URLs before (5 cases)", cases.map((c) => E.madeWithUrl(...c)), cases.map((c) => legacy(...c)));
}

// ── (3) readMadeWith with an early read: a clean answer is used (no GET); anything else → the GET, its error as before
const D = await import("@/components/characters/useCharacterData");
{
  const was = g.fetch;
  const asked: string[] = [];
  let reply: { status: number; body: unknown } = { status: 200, body: { rows: [{ id: "net" }] } };
  g.fetch = async (u: unknown) => {
    asked.push(String(u));
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  try {
    const ids = (r: { rows: { id?: unknown }[] | null }) => (r.rows ? r.rows.map((x) => x.id) : null);
    const used = await D.readMadeWith(ARIA, {}, Promise.resolve({ ...MW_OK, sheetHidden: ["G1", 3] }));
    check("(3) readMadeWith: a clean early answer → its rows and sheet builds, no GET", [ids(used as never), used.sheetHidden, used.error, asked.length], [["g1"], ["G1"], null, 0]);
    const rest = [];
    for (const p of [Promise.resolve(null), Promise.resolve({ error: "x" }), Promise.resolve(LIST_OK), Promise.reject(new Error("x"))]) {
      const n = asked.length;
      const r = await D.readMadeWith(ARIA, {}, p);
      rest.push([ids(r as never), asked.length - n, asked[asked.length - 1]]);
    }
    check("(3) readMadeWith: null (401 / 404 / offline) / an error body / a wrong shape / a rejection → the page's own GET", rest, Array(4).fill([["net"], 1, E.madeWithUrl(ARIA)]));
    reply = { status: 404, body: { error: "character not found" } };
    const e404 = await D.readMadeWith(ARIA, {}, Promise.resolve(null));
    reply = { status: 500, body: null };
    const e500 = await D.readMadeWith(ARIA, {}, Promise.resolve(null));
    check("(3) readMadeWith: the page's own read says its error as before (the route's words, else the status)", [e404, e500], [{ rows: null, error: "character not found" }, { rows: null, error: "The rows could not be read (500)." }]);
    reply = { status: 200, body: { rows: [{ id: "net" }] } };
    const n = asked.length;
    await D.readMadeWith(ARIA);
    check("(3) readMadeWith: no early → the GET alone (as before)", [asked.length - n, asked[asked.length - 1]], [1, E.madeWithUrl(ARIA)]);
  } finally {
    g.fetch = was;
  }
}

// ── (3) useMadeWith by behaviour: the page's FIRST read takes it, once; later reads never do
g.IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const doc = { nodeType: 9, activeElement: null, body: null, visibilityState: "visible", addEventListener: noop, removeEventListener: noop };
g.window ??= globalThis;
g.document ??= doc;
g.HTMLIFrameElement ??= class {};
const focus: (() => void)[] = [];
g.addEventListener = (t: string, f: () => void) => {
  if (t === "focus") focus.push(f);
};
g.removeEventListener = (t: string, f: () => void) => {
  const i = focus.indexOf(f);
  if (t === "focus" && i >= 0) focus.splice(i, 1);
};
const container = () => ({ nodeType: 1, tagName: "DIV", nodeName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: doc, addEventListener: noop, removeEventListener: noop });
type Asked = { url: string; method: string; answer: (body: unknown, status?: number) => void };
const asked: Asked[] = [];
g.fetch = (url: unknown, init?: { method?: string }) =>
  new Promise((resolve) => {
    asked.push({ url: String(url), method: init?.method ?? "GET", answer: (body, status = 200) => resolve(new Response(JSON.stringify(body), { status })) });
  });
const W = globalThis as unknown as Record<string, unknown>;
const clearSlots = () => {
  for (const k of [...Object.values(K), ...Object.values(CK)]) delete W[k];
};
{
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  type MW = ReturnType<typeof D.useMadeWith>;
  let seen: MW | null = null;
  function Probe({ id }: { id: string }) {
    seen = D.useMadeWith(id);
    return null;
  }
  const tick = (ms = 5) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  const mount = async (id: string) => {
    const root = createRoot(container() as unknown as Element);
    await act(async () => root.render(h(Probe, { id })));
    await tick();
    return root;
  };
  const leave = (root: ReturnType<typeof createRoot>) => act(async () => root.unmount());
  const jobIds = () => (seen?.jobs ? seen.jobs.map((j) => j.dbId ?? j.id) : null);
  const row = (id: string) => ({ id, status: "completed", params: {}, image_urls: [`https://storage.ascensuslab.com/g/${id}.png`], created_at: "2026-12-13T00:00:00Z", mode: "image" });

  // a document load / a press: the slot holds her first page
  clearSlots();
  E.warmMadeWithEarly(`/characters/${ARIA}`, W, Date.now(), async () => ({ rows: [row("early1")], runs: [], runsAsked: [] }));
  let r = await mount(ARIA);
  check("(3) the page's first read takes the early page: no GET, its rows shown, the mark set", [asked.length, jobIds()?.length, W[K.taken], W[K.answer]], [0, 1, true, undefined]);
  // a second early read appears (another press of her link elsewhere) — a later read (the focus re-read) never takes it
  E.warmMadeWithEarly(`/characters/${ARIA}`, W, Date.now(), async () => ({ rows: [row("late")], runs: [], runsAsked: [] }));
  const realNow = Date.now;
  Date.now = () => realNow() + 20_000;
  try {
    await act(async () => focus.forEach((f) => f()));
  } finally {
    Date.now = realNow;
  }
  await tick();
  check("(3) a later first-page read (the window's focus) is the GET, never the early slot", [asked.length, asked[0]?.url, typeof (W[K.answer] as Promise<unknown> | undefined)?.then], [1, E.madeWithUrl(ARIA), "function"]);
  await act(async () => asked.shift()!.answer({ rows: [row("net1")] }));
  await tick();
  await leave(r);

  // another character's page: an early read of Aria's is never shown under hers
  clearSlots();
  const ISA = "074243ff-0000-4000-8000-000000000001";
  E.warmMadeWithEarly(`/characters/${ARIA}`, W, Date.now(), async () => ({ rows: [row("aria")], runs: [], runsAsked: [] }));
  r = await mount(ISA);
  check("(3) another character's page: Aria's early read not used (dropped); her own GET", [asked.length, asked[0]?.url, W[K.answer]], [1, E.madeWithUrl(ISA), undefined]);
  await act(async () => asked.shift()!.answer({ rows: [row("isa")] }));
  await tick();
  check("(3) …her rows are her GET's", jobIds(), ["isa"]);
  await leave(r);

  // a failed early read (404 / 401 / offline → null): the page's own read, its error as before
  clearSlots();
  E.warmMadeWithEarly(`/characters/${ARIA}`, W, Date.now(), async () => null);
  r = await mount(ARIA);
  check("(3) a failed early read → the page's own GET", [asked.length, asked[0]?.url], [1, E.madeWithUrl(ARIA)]);
  await act(async () => asked.shift()!.answer({ error: "character not found" }, 404));
  await tick();
  check("(3) …and its error is the route's, as before", [seen!.error, seen!.jobs], ["character not found", []]);
  await leave(r);

  // a stale early read (past 10 s) is not used
  clearSlots();
  E.warmMadeWithEarly(`/characters/${ARIA}`, W, Date.now() - E.MADE_WITH_EARLY_MAX_MS - 50, async () => ({ rows: [row("stale")], runs: [], runsAsked: [] }));
  r = await mount(ARIA);
  check("(3) a stale early read (past 10 s) → the page's own GET", [asked.length, asked[0]?.url], [1, E.madeWithUrl(ARIA)]);
  await act(async () => asked.shift()!.answer({ rows: [row("fresh")] }));
  await tick();
  check("(3) …its rows shown, never the stale ones", jobIds(), ["fresh"]);

  // (4) a sheet-build hide / show: both slots dropped at its start and when it answers
  E.warmMadeWithEarly(`/characters/${ISA}`, W, Date.now(), async () => ({ rows: [], runs: [], runsAsked: [] }));
  W[CK.answer] = Promise.resolve(LIST_OK);
  W[CK.at] = Date.now();
  let done: Promise<boolean> = Promise.resolve(false);
  await act(async () => {
    done = seen!.setSheet("g1", true);
  });
  const atStart = [W[K.answer], W[K.taken], W[CK.answer], W[CK.taken]];
  E.warmMadeWithEarly(`/characters/${ISA}`, W, Date.now(), async () => ({ rows: [], runs: [], runsAsked: [] }));
  const warmedDuring = typeof (W[K.answer] as Promise<unknown> | undefined)?.then === "function";
  const post = asked.shift()!;
  await act(async () => post.answer({ ok: true }));
  await act(async () => void (await done));
  check("(4) a sheet-build hide: both slots dropped at its start (marks left), and a press during it dropped when it answers", [post.method, post.url, atStart, warmedDuring, W[K.answer], E.takeMadeWithEarly(E.madeWithUrl(ISA), W)], ["POST", "/api/characters/sheet-builds", [undefined, true, undefined, true], true, undefined, null]);
  await leave(r);
}

// ── (5) + (6) the press: warmMadeWithEarly and the shell's pattern row
{
  const U = E.madeWithUrl(ARIA);
  const T0 = 1_800_000_000_000;
  const reader = () => {
    const urls: string[] = [];
    return { urls, read: (u: string) => (urls.push(u), Promise.resolve(MW_OK)) };
  };
  let host: Record<string, unknown> = {};
  let r = reader();
  check("(5) a press on her page starts her Made with page into the slot (the press's time and key, the mark cleared)", [E.warmMadeWithEarly(`/characters/${ARIA}`, host, T0, r.read), r.urls, host[K.at], host[K.key], host[K.taken]], [true, [U], T0, U, false]);
  check("(5) the click after the pointerdown (or a double press) within 10 s: no second read", [E.warmMadeWithEarly(`/characters/${ARIA}`, host, T0 + 100, r.read), E.warmMadeWithEarly(`/characters/${ARIA.toUpperCase()}`, host, T0 + E.MADE_WITH_EARLY_MAX_MS, r.read), r.urls.length], [false, false, 1]);
  check("(5) the page takes it as a document load's, once", [await E.takeMadeWithEarly(U, host, T0 + 450), E.takeMadeWithEarly(U, host, T0 + 460)], [MW_OK, null]);
  check("(5) a later press (the page left, her card pressed again) reads again", [E.warmMadeWithEarly(`/characters/${ARIA}`, host, T0 + 5_000, r.read), r.urls.length, host[K.taken]], [true, 2, false]);
  host = {};
  r = reader();
  for (const p of NO_PATHS) E.warmMadeWithEarly(p, host, T0, r.read);
  check("(5) a press on any other path (the list, a sub-page, a bad id…) reads nothing", [r.urls, Object.keys(host)], [[], []]);
  host = { [K.answer]: Promise.resolve({ old: 1 }), [K.at]: T0 - E.MADE_WITH_EARLY_MAX_MS - 1, [K.key]: U };
  r = reader();
  check("(5) a stale slot (past 10 s) is written fresh", [E.warmMadeWithEarly(`/characters/${ARIA}`, host, T0, r.read), host[K.at], await E.takeMadeWithEarly(U, host, T0 + 300)], [true, T0, MW_OK]);
  host = { [K.answer]: Promise.resolve({ old: 1 }), [K.at]: T0 - 50, [K.key]: E.madeWithUrl("22c3723c-0000-4000-8000-000000000000") };
  r = reader();
  check("(5) a young slot of ANOTHER character is written fresh (one slot: the last press wins)", [E.warmMadeWithEarly(`/characters/${ARIA}`, host, T0, r.read), host[K.key], await E.takeMadeWithEarly(U, host, T0 + 300)], [true, U, MW_OK]);
  host = { [K.taken]: true };
  r = reader();
  check("(5) after a take (or a drop) a press warms, its mark cleared; it ages out if the page never comes", [E.warmMadeWithEarly(`/characters/${ARIA}`, host, T0, r.read), host[K.taken], E.takeMadeWithEarly(U, host, T0 + E.MADE_WITH_EARLY_MAX_MS + 1)], [true, false, null]);
  host = {};
  const boom = (): Promise<unknown> => {
    throw new Error("sync");
  };
  check("(5) never throws, never rejects: a failing read is null", [E.warmMadeWithEarly(`/characters/${ARIA}`, host, T0, boom), await E.takeMadeWithEarly(U, host, T0 + 1)], [true, null]);
  host = {};
  check("(6) a press never reads the character list (its slot untouched)", [E.warmMadeWithEarly(`/characters/${ARIA}`, host, T0, reader().read), host[CK.answer], host[CK.at], host[CK.taken]], [true, undefined, undefined, undefined]);

  // the shell's row on a (fake) window: the same trigger as the other rows
  clearSlots();
  const got: string[] = [];
  const was = g.fetch;
  g.fetch = (u: string) => (got.push(String(u)), Promise.resolve({ ok: true, json: async () => MW_OK }));
  try {
    const { warmOf, WARMERS, WARMER_PATTERNS } = await import("@/components/shell/warmers");
    const O = "https://www.ascensuslab.com";
    const KEYS = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    const press = (href: string, pathname = "/characters", type = "pointerdown", pointerType = "mouse", keys: Partial<typeof KEYS> = {}, extra: { target?: string; download?: boolean } = {}) =>
      warmOf({ type, pointerType, ...KEYS, ...keys }, { href: new URL(href, O).href, ...extra }, { origin: O, pathname });
    const hit = press(`/characters/${ARIA}`);
    check("(5) row: a mouse press on her card from Characters is the pattern row", [!!hit, hit?.warm === WARMER_PATTERNS[0].warm, WARMER_PATTERNS.length, WARMER_PATTERNS[0].pageOf === E.characterPageIdOf], [true, true, 1, true]);
    check("(5) row: the exact table is unchanged (no character row there)", Object.keys(WARMERS), ["/studio", "/library", "/saved"]);
    check("(5) row: the page on screen never warms (also by another spelling of her id)", [press(`/characters/${ARIA}`, `/characters/${ARIA}`), press(`/characters/${ARIA}?tab=x`, `/characters/${ARIA}`), press(`/characters/${ARIA}`, `/characters/${ARIA.toUpperCase()}`)], [null, null, null]);
    check("(5) row: from her page, another character's page warms (the switcher)", !!press("/characters/074243ff-0000-4000-8000-000000000001", `/characters/${ARIA}`), true);
    check("(5) row: the same trigger as the other rows (mouse pointerdown; click for touch / pen / keyboard; no modified press, new tab, download, other origin)", [
      !!press(`/characters/${ARIA}`, "/characters", "click", undefined), press(`/characters/${ARIA}`, "/characters", "pointerdown", "touch"), press(`/characters/${ARIA}`, "/characters", "pointerdown", "pen"),
      press(`/characters/${ARIA}`, "/characters", "pointerover"), press(`/characters/${ARIA}`, "/characters", "pointerdown", "mouse", { metaKey: true }), press(`/characters/${ARIA}`, "/characters", "pointerdown", "mouse", { button: 1 }),
      press(`/characters/${ARIA}`, "/characters", "click", undefined, {}, { target: "_blank" }), press(`/characters/${ARIA}`, "/characters", "click", undefined, {}, { download: true }), press(`https://evil.example/characters/${ARIA}`),
    ], [true, null, null, null, null, null, null, null, null]);
    // (a raw newline is no case here: the URL parser drops it, so that link IS her page)
    for (const p of NO_PATHS.filter((x) => (x.startsWith("/characters") || x.startsWith("/Characters") || x.startsWith("/x/")) && !x.includes("\n"))) if (press(p, "/studio")) check(`(5) row: ${p} is no warmer`, true, false);
    hit!.warm(hit!.url, "acc~me");
    const click = warmOf({ type: "click", ...KEYS }, { href: `${O}/characters/${ARIA}` }, { origin: O, pathname: "/characters" });
    click!.warm(click!.url, "acc~me");
    check("(5)/(6) row: pointerdown + click = ONE GET, her Made with page only (no list read: its client cache answers)", [got, W[K.key], W[CK.answer]], [[U], U, undefined]);
    check("(5) row: the page takes the warm answer", await E.takeMadeWithEarly(U, W), MW_OK);

    // (6) the list: through the client cache, a press adds no list GET; a cold boot's list is read once
    const { fetchCharacters } = await import("@/lib/characters");
    clearSlots();
    got.length = 0;
    g.fetch = (u: string) => (got.push(String(u)), Promise.resolve(new Response(JSON.stringify(String(u).startsWith(E.MADE_WITH_PATH) ? MW_OK : LIST_OK), { status: 200 })));
    W[CK.taken] = true; // a document's early list already taken (the page before)
    await fetchCharacters(); // the page before read the list (Characters)
    const before = got.length;
    press(`/characters/${ARIA}`)!.warm(new URL(`${O}/characters/${ARIA}`), "acc~me");
    const list = await fetchCharacters(); // her page's read
    check("(6) the click from Characters: the list from the client cache (no second /api/characters), one Made with GET", [before, got.slice(before), list.map((c) => c.id)], [1, [U], [ARIA]]);
  } finally {
    g.fetch = was;
  }
}

// ── (4) the drops: character writes (at their start AND their answer), sign-out
{
  const d: Record<string, unknown> = { [K.answer]: Promise.resolve(MW_OK), [K.at]: 1000, [K.key]: E.madeWithUrl(ARIA), [CK.answer]: Promise.resolve(LIST_OK), [CK.at]: 1000 };
  E.dropCharacterEarly(d);
  check("(4) drop: both slots cleared, both marks set; a take after it gets nothing", [d[K.answer], d[K.at], d[K.key], d[CK.answer], d[CK.at], d[K.taken], d[CK.taken], E.takeMadeWithEarly(E.madeWithUrl(ARIA), d, 1500), C.takeCharactersEarly(d, 1500)], [undefined, undefined, undefined, undefined, undefined, true, true, null, null]);
  // every character write goes through write(): a hanging write, a press during it
  const L = await import("@/lib/characters");
  const was = g.fetch;
  let land: (v: Response) => void = () => {};
  g.fetch = (_u: string, init?: { method?: string }) => (init?.method && init.method !== "GET" ? new Promise<Response>((z) => (land = z)) : Promise.resolve(new Response(JSON.stringify(MW_OK), { status: 200 })));
  try {
    const writes: [string, () => Promise<unknown>][] = [
      ["rename / retire (PATCH /api/characters)", () => L.updateCharacter(ARIA, { name: "Aria" } as never)],
      ["a reference (POST /api/characters/assets)", () => L.addCharacterAsset({ characterId: ARIA, role: "face", url: "https://x/y.png" } as never)],
      ["a default reference (PATCH /api/characters/assets)", () => L.setDefaultAsset("a1")],
      ["a reference's use / label (PATCH /api/characters/assets)", () => L.setAssetUse("a1", { label: "x" })],
      ["a reference into a slot (POST /api/characters/assets)", () => L.addSlotAsset({ characterId: ARIA, role: "face", url: "https://x/y.png", slot: 1 } as never)],
      ["a reference's slot (PATCH /api/characters/assets)", () => L.setAssetSlot("a1", 2)],
      ["a reference's cut-out copy (PATCH /api/characters/assets)", () => L.setAssetCopy("a1", null)],
      ["a reference deleted (DELETE /api/characters/assets)", () => L.removeAsset("a1")],
      ["a character deleted (DELETE /api/characters)", () => L.deleteCharacter(ARIA)],
      ["a character made (POST /api/characters)", () => L.createCharacter({ name: "N" } as never)],
    ];
    const out = [];
    for (const [label, run] of writes) {
      clearSlots();
      E.warmMadeWithEarly(`/characters/${ARIA}`, W, Date.now(), async () => MW_OK);
      W[CK.answer] = Promise.resolve(LIST_OK);
      W[CK.at] = Date.now();
      const p = run().catch(() => null);
      const atStart = [W[K.answer], W[CK.answer], W[K.taken], W[CK.taken]];
      E.warmMadeWithEarly(`/characters/${ARIA}`, W, Date.now(), async () => MW_OK); // a press while it is in flight
      land(new Response(JSON.stringify({ character: { id: ARIA, assets: [] }, asset: { id: "a1" }, ok: true }), { status: 200 }));
      await p;
      out.push([label, atStart, W[K.answer], E.takeMadeWithEarly(E.madeWithUrl(ARIA), W)]);
    }
    check("(4) every character write drops both slots at its start, and again when it answers (a press during it read too early)", out, writes.map(([label]) => [label, [undefined, undefined, true, true], undefined, null]));
  } finally {
    g.fetch = was;
  }
  const menu = src("src/components/shell/AccountMenu.tsx");
  const so = menu.slice(menu.indexOf("async function signOut()"), menu.indexOf('router.push("/login")', menu.indexOf("async function signOut()")));
  check("(4) sign-out drops both, after the Supabase sign-out", [/await createClient\(\)\.auth\.signOut\(\);/.test(so), /\n\s*dropCharacterEarly\(\);/.test(so)], [true, true]);
  const lib = src("src/lib/characters.ts");
  check("(4) the one write path: every characters write is write(); none calls the API another way", [
    /const write = <T>\(method: ApiMethod, url: string, body: unknown\) => \{\s*dropCharacterEarly\(\);\s*return call<T>\(method, url, body\)\.finally\(\(\) => \{\s*dropCharacterEarly\(\);\s*invalidate\(CHARACTERS_KEY\);\s*\}\);\s*\};/.test(lib),
    (lib.match(/\bcall<[^>]*>\("(POST|PATCH|DELETE|PUT)"/g) ?? []).length,
  ], [true, 0]);
  const hook = src("src/components/characters/useCharacterData.ts");
  check("(4) the wardrobe's writes that drop the character list (it embeds her outfit) and a Trash restore (a character, a reference, her generations back) drop both too, at their start and their answer", [
    /if \(characters\) dropCharacterEarly\(\);[^\n]*\n\s*return call<T>\(method, url, body\)\.finally\(\(\) => \{[\s\S]*?if \(characters\) \{\s*dropCharacterEarly\(\);[^\n]*\n\s*invalidate\(CHARACTERS_KEY\);/.test(src("src/lib/wardrobe.ts")),
    /dropCharacterEarly\(\);\s*try \{\s*const r = await fetch\("\/api\/trash\/restore", [^\n]*\)\.finally\(\(\) => dropCharacterEarly\(\)\);/.test(src("src/components/trash/TrashPage.tsx")),
  ], [true, true]);
  check("(4) the sheet-build write drops at its start and its answer (finally)", /dropCharacterEarly\(\);\s*try \{\s*const res = await fetch\("\/api\/characters\/sheet-builds", \{ method: "POST"[\s\S]*?\} finally \{\s*dropCharacterEarly\(\);\s*\}/.test(hook), true);
}

// ── the wiring
{
  const hook = src("src/components/characters/useCharacterData.ts");
  check("wiring: the hook takes in its first read only (one take, behind the first-read mark); readMadeWith builds with madeWithUrl", [
    (hook.match(/takeMadeWithEarly\(/g) ?? []).length,
    /const early = firstRead\.current \? takeMadeWithEarly\(madeWithUrl\(id\)\) : null;\s*firstRead\.current = false;/.test(hook),
    /const res = await fetch\(madeWithUrl\(id, more\), \{ cache: "no-store" \}\);/.test(hook),
    hook.includes("`/api/characters/made-with?"),
  ], [1, true, true, false]);
  const page = src("src/components/characters/CharacterPage.tsx");
  check("wiring: the page asks Made with for its lower-cased id (the boot lower-cases the same way)", [/const cid = id\.toLowerCase\(\);/.test(page), /const made = useMadeWith\(cid\);/.test(page)], [true, true]);
  const l = src("src/app/layout.tsx");
  const modAt = l.indexOf('<script type="module" async dangerouslySetInnerHTML={{ __html: CHARACTER_EARLY_BOOT }} />');
  const plainAt = l.search(/<script dangerouslySetInnerHTML=/);
  check("wiring: the layout runs the boot as an async module, once, in the body ahead of every plain inline script", [modAt > l.indexOf("<body"), plainAt > modAt, (l.match(/__html: CHARACTER_EARLY_BOOT/g) ?? []).length], [true, true, 1]);
  const e = src("src/lib/early/characterEarly.ts");
  check("wiring: characterEarly.ts imports only charactersEarly.ts (which imports nothing): the root layout imports it", [(e.match(/^import /gm) ?? []).length, /^import \{ CHARACTERS_EARLY_KEYS, CHARACTERS_EARLY_START, STATS_EARLY_KEYS \} from "@\/lib\/early\/charactersEarly";$/m.test(e) /* CH4 (2026-12-14) REPIN: + the numbers' keys, dropped with the others */, /^import /m.test(src("src/lib/early/charactersEarly.ts"))], [1, true, false]);
  check("wiring: the list's GET is CHARACTERS_READ_PATH (the boot's URL)", /"GET", CHARACTERS_READ_PATH\)\)\.characters \?\? \[\];/.test(src("src/lib/characters.ts")), true);
  check("wiring: the shell's pattern row warms through warmMadeWithEarly with the link's path", /pageOf: characterPageIdOf,\s*warm: \(url\) => \{\s*warmMadeWithEarly\(url\.pathname\);\s*\},/.test(src("src/components/shell/warmers.ts")), true);
  const boxes = src("src/components/characters/useSubjectBoxes.ts");
  check("(6) the subject-box reads untouched: one GET per picture, as before; no early read of them", [/fetch\(`\/api\/characters\/subject-box\?u=\$\{encodeURIComponent\(url\)\}`\)/.test(boxes), /subject-box/.test(e)], [true, false]);
}

console.log(`character-early golden: ${ok} ok, ${bad} failing`);
if (bad) process.exit(1);
process.exit(0);
