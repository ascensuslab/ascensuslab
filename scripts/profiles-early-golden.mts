// P1b (2026-12-13, the audit's GO on b-results/profiles-boot-plan.md): the followed profiles' read starts with the
// document on /trending (no query) and /saved (no folder) — lib/early/profilesEarly.ts, taken by useProfiles' first read.
//   (a) the boot, run as the browser would (a fake window / location / fetch, strict as a module): the one GET on the two
//       documents only; every other path or query starts nothing (/trending?anything, /saved?folder=…); never throws or
//       rejects; the taken mark
//   (b) the same documents as the Trending and Saved boots (their own scripts run on the same list)
//   (c) the take: once, the exact key, 10 s, the keys cleared; the drop; the shape; profilesEarlyOr
//   (d) useProfiles by BEHAVIOUR under a real React 19 client render, the boot run first in the same window:
//       exactly ONE profiles GET per document load on both pages; the boot's answer shown and kept as HK1b's copy; a
//       failed take (401, a bad shape, too old) → the hook's own read with its error as before; the first read only (a
//       reload never takes); a return with a copy takes nothing and leaves the slot alone; a re-run before the first
//       answer (StrictMode's double effect) waits on the same answer; sign-out's drop → the own read
//   (e) the wiring (the layout, AccountMenu, no warmer row, the hook's one URL)
//   (f) P1c (2026-12-13): the same boot starts the character list (charactersEarly's statement, behind the same path
//       check, its own mark): the pages' first list read (useOurCharacters → fetchCharacters) takes it — exactly ONE
//       /api/characters GET per document load on both pages; a failed take → the page's own GET; StrictMode one GET;
//       a character write made on Trending or Saved drops it (at its start and its answer); sign-out drops it
//                                                                    npm run profiles-early:golden   (exit 0 = N/N OK)
import "./fixtures/css-stub.mts";
import { readFileSync } from "node:fs";
import vm from "node:vm";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g?.slice(0, 700)}\n  want ${w?.slice(0, 700)}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

type Mod = typeof import("@/lib/early/profilesEarly");
const E = (await import("@/lib/early/profilesEarly").catch(() => null)) as Mod | null;
if (!E) {
  check("profilesEarly.ts exists (the boot, the take, the drop, the shape)", false, true);
  console.log(`profiles-early golden: ${pass}/${pass + fail} OK`);
  process.exit(1);
}
const K = E.PROFILES_EARLY_KEYS;
const CE = await import("@/lib/early/charactersEarly");
const CK = CE.CHARACTERS_EARLY_KEYS;
const LIST = { characters: [{ id: "c1", name: "Aria", agency_names: ["aria"], avatar_url: null, assets: { face: [], body: [], expressions: [], extra: [] } }] };
const prof = (handle: string) => ({ handle, name: handle.toUpperCase(), avatar_url: null, network: "instagram", country: "", reel_count: 1, post_count: 0, last_check_at: null, status: "ready", expected_count: null });
const profAnswer = (...hs: string[]) => ({ profiles: hs.map(prof), source: "agency" });
const OK = profAnswer("p1", "p2");

// ── (a) the boot ──
type Answer = "ok" | "401" | "503" | "offline" | "badjson" | "nofetch";
async function boot(script: string, path: string, search: string, answer: Answer = "ok", win: Record<string, unknown> = {}) {
  const calls: unknown[][] = [];
  const ctx: Record<string, unknown> = {
    window: win,
    location: { pathname: path, search },
    URLSearchParams,
    localStorage: { getItem: () => null },
    fetch:
      answer === "nofetch"
        ? undefined
        : (...a: unknown[]) => {
            calls.push(a);
            if (answer === "offline") return Promise.reject(new TypeError("Failed to fetch"));
            const body = a[0] === CE.CHARACTERS_READ_PATH ? LIST : OK;
            return Promise.resolve({ ok: answer !== "401" && answer !== "503", json: () => (answer === "badjson" ? Promise.reject(new SyntaxError("bad")) : Promise.resolve(body)) });
          },
  };
  let threw = false;
  try {
    vm.runInNewContext(`"use strict";${script}`, ctx);
  } catch {
    threw = true;
  }
  let value: unknown = "none";
  let rejected = false;
  const p = win[K.answer];
  if (p) await (p as Promise<unknown>).then((v) => (value = v), () => (rejected = true));
  // P1c: the character list's slot
  let list: unknown = "none";
  const lp = win[CK.answer];
  if (lp) await (lp as Promise<unknown>).then((v) => (list = v), () => (rejected = true));
  return { threw, calls, has: !!p, value, rejected, key: win[K.key], at: win[K.at], hasList: !!lp, list, listAt: win[CK.at] };
}
const START = [["/trending", ""], ["/saved", ""], ["/saved", "?type=reel"], ["/saved", "?sort=oldest&q=red"]] as const;
const NOTHING = [
  ["/trending", "?character=00000000-0000-4000-8000-000000000001"],
  ["/trending", "?view=profiles"],
  ["/trending", "?tile=1"],
  ["/trending", "?"],
  ["/saved", "?folder=trash"],
  ["/saved", "?folder=00000000-0000-4000-8000-000000000001"],
  ["/saved", "?type=reel&folder=x"],
  ["/library", ""],
  ["/feed", ""],
  ["/", ""],
  ["/trending/", ""],
  ["/trendingx", ""],
  ["/saved/x", ""],
  ["/savedx", ""],
  ["/studio", ""],
  ["/characters/1df11479-d68b-4e06-ae70-23a7cb250a59", ""],
] as const;
{
  const r = await boot(E.PROFILES_EARLY_BOOT, "/trending", "");
  // P1c REPIN: two reads now — the profiles (the hook's URL), then the character list (fetchCharacters' URL)
  check("(a) /trending: the profiles read (the hook's URL), then the character list (P1c), each once, no-store, same-origin", r.calls, [[E.PROFILES_URL, { cache: "no-store", credentials: "same-origin" }], ["/api/characters", { cache: "no-store", credentials: "same-origin" }]]);
  check("(a) P1c: the list's answer and start time kept in charactersEarly's slot", [r.list, typeof r.listAt === "number" && Math.abs((r.listAt as number) - Date.now()) < 5000], [LIST, true]);
  check("(a) the URL is the profiles route", E.PROFILES_URL, "/api/trending/profiles");
  check("(a) keeps the answer, its key and its start time", [r.value, r.key, typeof r.at === "number" && Math.abs((r.at as number) - Date.now()) < 5000], [OK, E.PROFILES_URL, true]);
  for (const [p, q] of START) {
    const o = await boot(E.PROFILES_EARLY_BOOT, p, q);
    check(`(a) ${p}${q} reads once each (profiles, the list)`, o.calls.map((c) => c[0]), [E.PROFILES_URL, "/api/characters"]);
  }
  for (const [p, q] of NOTHING) {
    const o = await boot(E.PROFILES_EARLY_BOOT, p, q);
    check(`(a) ${p}${q} reads nothing (neither)`, [o.calls.length, o.has, o.key, o.at, o.hasList, o.listAt], [0, false, undefined, undefined, false, undefined]);
  }
  for (const a of ["401", "503", "offline", "badjson"] as const) {
    const o = await boot(E.PROFILES_EARLY_BOOT, "/trending", "", a);
    check(`(a) ${a} → null (both), never a rejection or a throw`, [o.value, o.list, o.rejected, o.threw], [null, null, false, false]);
  }
  const n = await boot(E.PROFILES_EARLY_BOOT, "/saved", "", "nofetch");
  check("(a) no fetch → nothing, no throw", [n.has, n.hasList, n.threw], [false, false, false]);
  // P1c REPIN: each read has its own mark — the profiles' stops only the profiles read, the list's only the list
  const late = await boot(E.PROFILES_EARLY_BOOT, "/trending", "", "ok", { [K.taken]: true });
  check("(a) after the profiles' take (its mark, or a drop) → no profiles read; the list still starts", [late.calls.map((c) => c[0]), late.has, late.key, late.hasList], [["/api/characters"], false, undefined, true]);
  const lateList = await boot(E.PROFILES_EARLY_BOOT, "/saved", "", "ok", { [CK.taken]: true });
  check("(a) P1c: after the list's take (its mark) → no list read; the profiles still start", [lateList.calls.map((c) => c[0]), lateList.has, lateList.hasList], [[E.PROFILES_URL], true, false]);
  const both = await boot(E.PROFILES_EARLY_BOOT, "/trending", "", "ok", { [K.taken]: true, [CK.taken]: true });
  check("(a) both marks → nothing", [both.calls.length, both.has, both.hasList], [0, false, false]);
  check("(a) no `this`, no sloppy-only code (strict module)", /\bthis\b/.test(E.PROFILES_EARLY_BOOT), false);
}

// ── (b) the same documents as the Trending and Saved boots ──
{
  const T = await import("@/lib/early/trendingEarly");
  const S = await import("@/lib/early/savedEarly");
  check("(b) its paths are the Trending boot's and the Saved boot's", [E.PROFILES_EARLY_PATHS.trending, E.PROFILES_EARLY_PATHS.saved], [T.TRENDING_EARLY_PATH, S.SAVED_EARLY_PATH]);
  const rows: [string, boolean, boolean][] = [];
  for (const [p, q] of [...START, ...NOTHING]) {
    const mine = (await boot(E.PROFILES_EARLY_BOOT, p, q)).calls.length > 0;
    const theirs = (await boot(T.TRENDING_EARLY_BOOT, p, q)).calls.length > 0 || (await boot(S.SAVED_EARLY_BOOT, p, q)).calls.length > 0;
    rows.push([`${p}${q}`, mine, theirs]);
  }
  check("(b) it reads on exactly the documents where Trending's or Saved's boot reads", rows.filter(([, a, b]) => a !== b), []);
}

// ── (c) the take, the drop, the shape ──
{
  const NOW = 1_800_000_000_000;
  const p = Promise.resolve(OK);
  const slot = (at = NOW, key: unknown = E.PROFILES_URL): Record<string, unknown> => ({ [K.answer]: p, [K.at]: at, [K.key]: key });
  const h1 = slot();
  check("(c) the take: the hook's key, young → its promise, once", [E.takeProfilesEarly(E.PROFILES_URL, h1, NOW + 5) === p, E.takeProfilesEarly(E.PROFILES_URL, h1, NOW + 6)], [true, null]);
  check("(c) the take sets the mark and clears every key", [h1[K.taken], h1[K.answer], h1[K.at], h1[K.key]], [true, undefined, undefined, undefined]);
  const h2 = slot();
  check("(c) another key → null, and cleared", [E.takeProfilesEarly("/api/trending/profiles?x=1", h2, NOW), h2[K.answer], h2[K.taken]], [null, undefined, true]);
  check("(c) 10 s → still taken; 10 s + 1 ms → null", [E.takeProfilesEarly(E.PROFILES_URL, slot(), NOW + 10_000) === p, E.takeProfilesEarly(E.PROFILES_URL, slot(), NOW + 10_001)], [true, null]);
  check("(c) a start time ahead of now → null; none → null; no promise → null", [E.takeProfilesEarly(E.PROFILES_URL, slot(NOW + 50), NOW), E.takeProfilesEarly(E.PROFILES_URL, { [K.answer]: p, [K.key]: E.PROFILES_URL }, NOW), E.takeProfilesEarly(E.PROFILES_URL, { [K.answer]: OK, [K.at]: NOW, [K.key]: E.PROFILES_URL }, NOW)], [null, null, null]);
  check("(c) no window → null (the server)", E.takeProfilesEarly(E.PROFILES_URL, undefined, NOW), null);
  const h3 = slot();
  E.dropProfilesEarly(h3);
  check("(c) the drop: the mark set, every key cleared, the take then gets nothing", [h3[K.taken], h3[K.answer], h3[K.at], h3[K.key], E.takeProfilesEarly(E.PROFILES_URL, h3, NOW)], [true, undefined, undefined, undefined, null]);
  check("(c) the shape: a clean answer (agency, mock) → yes", [E.isProfilesAnswer(OK), E.isProfilesAnswer({ profiles: [], source: "mock" })], [true, true]);
  for (const [label, v] of [["null", null], ["an error body", { error: "x" }], ["profiles not a list", { profiles: "x", source: "agency" }], ["no source", { profiles: [] }], ["another source", { profiles: [], source: "store" }], ["a list", []]] as const)
    check(`(c) the shape: ${label} → no`, E.isProfilesAnswer(v), false);
  const own = async () => profAnswer("own");
  check("(c) profilesEarlyOr: a clean early answer → it, no own read", await E.profilesEarlyOr(Promise.resolve(OK), own), OK);
  check("(c) profilesEarlyOr: none / null / a bad shape / a rejection → the own read", [
    await E.profilesEarlyOr(null, own),
    await E.profilesEarlyOr(Promise.resolve(null), own),
    await E.profilesEarlyOr(Promise.resolve({ profiles: 1 }), own),
    await E.profilesEarlyOr(Promise.reject(new Error("x")), own),
  ].map((a) => (a as { profiles: { handle: string }[] }).profiles[0].handle), ["own", "own", "own", "own"]);
}

// ── (d) useProfiles by behaviour, the boot run first in the same window ──
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const doc = { nodeType: 9, activeElement: null, body: null, visibilityState: "visible", addEventListener: noop, removeEventListener: noop };
g.window ??= globalThis;
g.document ??= doc;
g.HTMLIFrameElement ??= class {};
g.addEventListener ??= noop;
g.removeEventListener ??= noop;
const container = () => ({ nodeType: 1, tagName: "DIV", nodeName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: doc, addEventListener: noop, removeEventListener: noop });
type Asked = { url: string; by: "boot" | "page"; answer: (body: unknown, status?: number) => void };
const asked: Asked[] = [];
let gets = 0;
// P1c: the character list's reads are counted and answered apart (the profiles checks below count the profiles only)
const listAsked: Asked[] = [];
let listGets = 0;
const fakeFetch = (by: "boot" | "page") => (url: string, init?: { method?: string }) => {
  const isList = String(url) === CE.CHARACTERS_READ_PATH && (!init?.method || init.method === "GET");
  if (isList) listGets++;
  else gets++;
  return new Promise((resolve) => {
    (isList ? listAsked : asked).push({ url: String(url), by, answer: (body, status = 200) => resolve({ ok: status >= 200 && status < 300, status, json: async () => body }) });
  });
};
g.fetch = fakeFetch("page");
const win = globalThis as unknown as Record<string, unknown>;
/** a document load: a fresh window state (no mark, no slot), then the boot as the layout runs it, in this window */
const docLoad = (path: string, search: string) => {
  for (const k of [...Object.values(K), ...Object.values(CK)]) delete win[k];
  vm.runInNewContext(`"use strict";${E!.PROFILES_EARLY_BOOT}`, { window: win, location: { pathname: path, search }, URLSearchParams, fetch: fakeFetch("boot") });
};
{
  const { act, createElement: h, StrictMode } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useProfiles } = await import("@/components/trending/TrendingProfiles");
  const PC = await import("@/components/trending/profilesCopy");
  const { TeamProvider } = await import("@/lib/useTeam");
  const { soloSeed } = await import("@/lib/team");
  const A = "11111111-1111-4111-8111-111111111111";
  type P = ReturnType<typeof useProfiles>;
  let seen: P | null = null;
  let firstRender: string[] | null | undefined;
  const hs = (p: P | null) => (p?.profiles ? p.profiles.map((x) => x.handle) : null);
  function Probe() {
    const p = useProfiles(true);
    if (firstRender === undefined) firstRender = hs(p);
    seen = p;
    return null;
  }
  const mount = async (strict = false) => {
    const root = createRoot(container() as unknown as Element);
    firstRender = undefined;
    const tree = h(TeamProvider, { team: soloSeed(A, "Me"), children: h(Probe) });
    await act(async () => {
      root.render(strict ? h(StrictMode, null, tree) : tree);
    });
    return root;
  };
  const tick = (ms = 5) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  const answer = async (by: "boot" | "page", body: unknown, status = 200) => {
    const i = asked.findIndex((a) => a.by === by);
    if (i < 0) throw new Error(`no ${by} read asked`);
    const [a] = asked.splice(i, 1);
    await act(async () => a.answer(body, status));
    await tick();
  };
  const leave = (root: ReturnType<typeof createRoot>) => act(async () => root.unmount());
  const copyHs = () => { const c = PC.profilesCopyOf(A); return c ? c.profiles.map((x) => x.handle) : null; };
  const fresh = () => {
    asked.length = 0;
    gets = 0;
    PC.clearProfilesCopy();
  };

  // 1. a document load of /trending and of /saved: ONE profiles GET in all, the boot's; its answer shown and kept
  for (const [path, search] of [["/trending", ""], ["/saved", ""]] as const) {
    fresh();
    docLoad(path, search);
    const r = await mount();
    await answer("boot", profAnswer("b1", "b2"));
    check(`(d1) ${path}: exactly ONE profiles GET per document load (the boot's), none by the page`, [gets, asked.length, hs(seen)], [1, 0, ["b1", "b2"]]);
    check(`(d1) ${path}: the boot's answer is kept as HK1b's copy, as a fetched one is`, copyHs(), ["b1", "b2"]);
    check(`(d1) ${path}: the slot is taken (mark set, keys cleared)`, [win[K.taken], win[K.answer], win[K.key]], [true, undefined, undefined]);
    await leave(r);
  }

  // 2. a document with no boot (a query): ONE GET, the page's own, as before
  fresh();
  docLoad("/trending", "?view=profiles");
  let r = await mount();
  check("(d2) /trending?view=profiles: no boot read, ONE GET by the page", [gets, asked.map((a) => [a.by, a.url])], [1, [["page", "/api/trending/profiles"]]]);
  await answer("page", profAnswer("o1"));
  check("(d2) its answer shows", hs(seen), ["o1"]);
  await leave(r);

  // 3. a failed take → the own read, its error as before
  fresh();
  docLoad("/trending", "");
  r = await mount();
  await answer("boot", { error: "nope" }, 401);
  check("(d3) the boot answered 401 → the page reads itself (one more GET)", [gets, asked.map((a) => a.by)], [2, ["page"]]);
  await answer("page", { error: "The agency didn't answer." }, 502);
  check("(d3) the own read's failure shows its error as before", [seen!.error, hs(seen)], ["The agency didn't answer.", null]);
  await leave(r);
  fresh();
  docLoad("/saved", "");
  r = await mount();
  await answer("boot", { profiles: "x", source: "agency" });
  check("(d3) a bad shape → the own read", asked.map((a) => a.by), ["page"]);
  await answer("page", {}, 500);
  check("(d3) …and its failure without words: the HTTP status, as before", seen!.error, "The profiles didn't load (HTTP 500).");
  await leave(r);
  fresh();
  docLoad("/trending", "");
  win[K.at] = Date.now() - 10_500; // started 10.5 s ago
  r = await mount();
  check("(d3) too old → the own read at once; the slot cleared", [asked.map((a) => a.by).sort(), win[K.answer], win[K.taken]], [["boot", "page"], undefined, true]);
  await answer("page", profAnswer("late"));
  check("(d3) the own answer shows", hs(seen), ["late"]);
  asked.length = 0;
  await leave(r);

  // 4. the first read only: a reload never takes (a slot written later stays as it is)
  fresh();
  docLoad("/trending", "");
  r = await mount();
  await answer("boot", profAnswer("b1"));
  const later = Promise.resolve(profAnswer("never"));
  Object.assign(win, { [K.answer]: later, [K.at]: Date.now(), [K.key]: E.PROFILES_URL });
  await act(async () => seen!.reload());
  check("(d4) a reload reads itself; the slot is left alone", [asked.map((a) => a.by), win[K.answer] === later], [["page"], true]);
  await answer("page", profAnswer("r1"));
  check("(d4) the reload's answer shows", hs(seen), ["r1"]);
  await leave(r);

  // 5. a return with HK1b's copy: the copy paints, nothing is taken, the slot is left alone; the fresh read is the page's
  PC.clearProfilesCopy();
  PC.keepProfilesCopy(A, profAnswer("c1"), { since: PC.profilesCopyEpoch() });
  asked.length = 0;
  gets = 0;
  const slotP = Promise.resolve(profAnswer("boot-ignored"));
  Object.assign(win, { [K.answer]: slotP, [K.at]: Date.now(), [K.key]: E.PROFILES_URL, [K.taken]: undefined });
  r = await mount();
  check("(d5) a return with a copy: the copy is the first render's list", firstRender, ["c1"]);
  check("(d5) …it takes no boot answer and leaves the slot alone; its fresh read is its own GET", [win[K.answer] === slotP, win[K.taken], asked.map((a) => a.by), gets], [true, undefined, ["page"], 1]);
  await answer("page", profAnswer("c2"));
  check("(d5) the fresh answer replaces the copy", hs(seen), ["c2"]);
  await leave(r);

  // 6. a re-run before the first answer (StrictMode's double effect): the same answer, no second GET
  fresh();
  docLoad("/saved", "");
  r = await mount(true);
  check("(d6) StrictMode: the effect ran twice, still ONE GET (the boot's)", [gets, asked.map((a) => a.by)], [1, ["boot"]]);
  await answer("boot", profAnswer("s1"));
  check("(d6) the boot's answer shows", [hs(seen), gets], [["s1"], 1]);
  await leave(r);

  // 7. sign-out's drop before the page mounts → the page reads itself
  fresh();
  docLoad("/trending", "");
  E.dropProfilesEarly();
  r = await mount();
  check("(d7) dropped → the page's own GET (the boot's answer is never shown)", asked.map((a) => a.by).sort(), ["boot", "page"]);
  await answer("page", profAnswer("own"));
  check("(d7) the own answer shows", hs(seen), ["own"]);
  asked.length = 0;
  await leave(r);
}

// ── (e) the wiring ──
{
  const l = src("src/app/layout.tsx");
  const modAt = l.indexOf('<script type="module" async dangerouslySetInnerHTML={{ __html: PROFILES_EARLY_BOOT }} />');
  const plainAt = l.search(/<script dangerouslySetInnerHTML=/);
  check("(e) the layout runs the boot as an async module, once, in the body ahead of every plain inline script", [modAt > l.indexOf("<body"), plainAt > modAt, (l.match(/__html: PROFILES_EARLY_BOOT/g) ?? []).length], [true, true, 1]);
  const menu = src("src/components/shell/AccountMenu.tsx");
  const so = menu.slice(menu.indexOf("async function signOut()"), menu.indexOf('router.push("/login")', menu.indexOf("async function signOut()")));
  check("(e) sign-out drops it, after the Supabase sign-out", [/await createClient\(\)\.auth\.signOut\(\);/.test(so), /\n\s*dropProfilesEarly\(\);/.test(so)], [true, true]);
  check("(e) document loads only: the shell's warmers have no profiles row", /profilesEarly|trending\/profiles|PROFILES_URL/.test(src("src/components/shell/warmers.ts")), false);
  // P1c REPIN: it imports charactersEarly.ts (its statement), which imports nothing — the root layout imports both
  const pe = src("src/lib/early/profilesEarly.ts");
  check("(e) profilesEarly.ts imports only charactersEarly.ts, which imports nothing (the root layout imports it)", [pe.match(/^import .*$/gm), /^import /m.test(src("src/lib/early/charactersEarly.ts"))], [['import { CHARACTERS_EARLY_START } from "@/lib/early/charactersEarly";'], false]);
  const bootText = E.PROFILES_EARLY_BOOT;
  const pathCheck = bootText.indexOf('new URLSearchParams(s).has("folder"))))return;');
  check("(e) P1c: the boot holds charactersEarly's statement once, behind the profiles boot's path check (the same two documents)", [bootText.split(CE.CHARACTERS_EARLY_START).length - 1, pathCheck > 0 && bootText.indexOf(CE.CHARACTERS_EARLY_START) > pathCheck], [1, true]);
  const tp = src("src/components/trending/TrendingProfiles.tsx");
  check("(e) the hook's one URL is PROFILES_URL (no literal of its own)", [tp.includes('"/api/trending/profiles"'), /fetch\(PROFILES_URL, \{ cache: "no-store" \}\)/.test(tp)], [false, true]);
  check("(e) the take is skipped when the mount started from a copy", /early\.current \?\?= \{ p: fromCopy\.current \? null : takeProfilesEarly\(PROFILES_URL\), done: false \};/.test(tp), true);
}

// ── (f) P1c: the character list, by behaviour (the boot and the pages' first list read together) ──
{
  const { act, createElement: h, StrictMode } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useOurCharacters } = await import("@/components/trending/useTrendingContext");
  const { invalidate } = await import("@/lib/clientCache");
  const L = await import("@/lib/characters");
  const CH = await import("@/lib/early/characterEarly");
  let names: string[] = [];
  function Chars() {
    names = useOurCharacters().map((c) => c.name);
    return null;
  }
  const mount = async (strict = false) => {
    const root = createRoot(container() as unknown as Element);
    await act(async () => {
      root.render(strict ? h(StrictMode, null, h(Chars)) : h(Chars));
    });
    return root;
  };
  const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  const answerList = async (by: "boot" | "page", body: unknown, status = 200) => {
    const i = listAsked.findIndex((a) => a.by === by);
    if (i < 0) throw new Error(`no ${by} list read asked`);
    const [a] = listAsked.splice(i, 1);
    await act(async () => a.answer(body, status));
    await tick();
  };
  const leave = (root: ReturnType<typeof createRoot>) => act(async () => root.unmount());
  const fresh = () => {
    asked.length = 0;
    listAsked.length = 0;
    gets = 0;
    listGets = 0;
    names = [];
    invalidate(L.CHARACTERS_KEY); // the client cache: a new document has none
  };
  const OTHER = { characters: [{ ...LIST.characters[0], id: "c2", name: "Elena", agency_names: ["elena"] }] };

  // 1. a document load of /trending and of /saved: ONE /api/characters GET in all, the boot's, its list shown
  for (const [path, search] of [["/trending", ""], ["/saved", ""], ["/saved", "?type=reel"]] as const) {
    fresh();
    docLoad(path, search);
    const r = await mount();
    await answerList("boot", LIST);
    check(`(f1) ${path}${search}: exactly ONE /api/characters GET per document load (the boot's), none by the page; the names from it`, [listGets, listAsked.length, names], [1, 0, ["Aria"]]);
    check(`(f1) ${path}${search}: the list's slot is taken (its mark set, its keys cleared)`, [win[CK.taken], win[CK.answer], win[CK.at]], [true, undefined, undefined]);
    await leave(r);
  }
  // 2. no boot (a query / a folder): ONE GET, the page's own, as before
  for (const [path, search] of [["/trending", "?view=profiles"], ["/saved", "?folder=trash"]] as const) {
    fresh();
    docLoad(path, search);
    const r = await mount();
    check(`(f2) ${path}${search}: no boot read, ONE list GET by the page`, [listGets, listAsked.map((a) => a.by)], [1, ["page"]]);
    await answerList("page", OTHER);
    check(`(f2) ${path}${search}: its names show`, names, ["Elena"]);
    await leave(r);
  }
  // 3. a failed take (401, a bad shape, too old) → the page's own GET; its answer shows
  for (const [label, body, status, age] of [["401", { error: "no" }, 401, 0], ["a bad shape", { characters: "x" }, 200, 0], ["too old", LIST, 200, 10_500]] as const) {
    fresh();
    docLoad("/trending", "");
    if (age) win[CK.at] = Date.now() - age;
    const r = await mount();
    if (!age) await answerList("boot", body, status);
    check(`(f3) the boot's list ${label} → the page's own GET`, listAsked.map((a) => a.by).filter((b) => b === "page"), ["page"]);
    await answerList("page", OTHER);
    check(`(f3) ${label}: the own answer's names show`, names, ["Elena"]);
    listAsked.length = 0;
    await leave(r);
  }
  // 4. StrictMode's double effect: still ONE GET (the client cache shares the first read, which takes the boot's)
  fresh();
  docLoad("/saved", "");
  let r = await mount(true);
  await answerList("boot", LIST);
  check("(f4) StrictMode: ONE /api/characters GET (the boot's), the names from it", [listGets, listAsked.length, names], [1, 0, ["Aria"]]);
  await leave(r);
  // 5. a character write made on Trending or Saved drops the list's slot at its start and again at its answer
  for (const path of ["/trending", "/saved"]) {
    fresh();
    docLoad(path, "");
    const p = L.updateCharacter("c1", { name: "Aria 2" } as never).catch(() => null);
    const atStart = [win[CK.answer], win[CK.taken]];
    win[CK.answer] = Promise.resolve(LIST); // a list read that began while the write was in flight
    win[CK.at] = Date.now();
    const w = asked.find((a) => a.url === "/api/characters");
    if (w) asked.splice(asked.indexOf(w), 1);
    await act(async () => w?.answer({ character: { ...LIST.characters[0], name: "Aria 2" } }));
    await p;
    const atAnswer = [win[CK.answer], win[CK.taken]];
    r = await mount();
    check(`(f5) ${path}: a character write drops the list's slot at its start and at its answer; the page then reads itself`, [!!w, atStart, atAnswer, listAsked.map((a) => a.by)], [true, [undefined, true], [undefined, true], ["boot", "page"]]);
    await answerList("page", OTHER);
    check(`(f5) ${path}: the fresh list shows`, names, ["Elena"]);
    listAsked.length = 0;
    await leave(r);
  }
  // 6. sign-out's drop (AccountMenu: dropCharacterEarly) before the page mounts → the page reads itself
  fresh();
  docLoad("/trending", "");
  CH.dropCharacterEarly();
  r = await mount();
  check("(f6) sign-out's drop → the page's own list GET (the boot's list is never shown)", listAsked.map((a) => a.by).sort(), ["boot", "page"]);
  await answerList("page", OTHER);
  check("(f6) the own list shows", names, ["Elena"]);
  await leave(r);
  const menu = src("src/components/shell/AccountMenu.tsx");
  const so = menu.slice(menu.indexOf("async function signOut()"), menu.indexOf('router.push("/login")', menu.indexOf("async function signOut()")));
  check("(f6) sign-out drops the list's slot (dropCharacterEarly), after the Supabase sign-out", /await createClient\(\)\.auth\.signOut\(\);[\s\S]*\n\s*dropCharacterEarly\(\);/.test(so), true);
}

console.log(`profiles-early golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
