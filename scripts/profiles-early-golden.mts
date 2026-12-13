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
            return Promise.resolve({ ok: answer !== "401" && answer !== "503", json: () => (answer === "badjson" ? Promise.reject(new SyntaxError("bad")) : Promise.resolve(OK)) });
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
  return { threw, calls, has: !!p, value, rejected, key: win[K.key], at: win[K.at] };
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
  check("(a) /trending: ONE read, the hook's URL, no-store, same-origin", r.calls, [[E.PROFILES_URL, { cache: "no-store", credentials: "same-origin" }]]);
  check("(a) the URL is the profiles route", E.PROFILES_URL, "/api/trending/profiles");
  check("(a) keeps the answer, its key and its start time", [r.value, r.key, typeof r.at === "number" && Math.abs((r.at as number) - Date.now()) < 5000], [OK, E.PROFILES_URL, true]);
  for (const [p, q] of START) {
    const o = await boot(E.PROFILES_EARLY_BOOT, p, q);
    check(`(a) ${p}${q} reads once`, o.calls.length, 1);
  }
  for (const [p, q] of NOTHING) {
    const o = await boot(E.PROFILES_EARLY_BOOT, p, q);
    check(`(a) ${p}${q} reads nothing`, [o.calls.length, o.has, o.key, o.at], [0, false, undefined, undefined]);
  }
  for (const a of ["401", "503", "offline", "badjson"] as const) {
    const o = await boot(E.PROFILES_EARLY_BOOT, "/trending", "", a);
    check(`(a) ${a} → null, never a rejection or a throw`, [o.value, o.rejected, o.threw], [null, false, false]);
  }
  const n = await boot(E.PROFILES_EARLY_BOOT, "/saved", "", "nofetch");
  check("(a) no fetch → nothing, no throw", [n.has, n.threw], [false, false]);
  const late = await boot(E.PROFILES_EARLY_BOOT, "/trending", "", "ok", { [K.taken]: true });
  check("(a) after the take (its mark, or a drop) → nothing", [late.calls.length, late.has, late.key], [0, false, undefined]);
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
const fakeFetch = (by: "boot" | "page") => (url: string) => {
  gets++;
  return new Promise((resolve) => {
    asked.push({ url: String(url), by, answer: (body, status = 200) => resolve({ ok: status >= 200 && status < 300, status, json: async () => body }) });
  });
};
g.fetch = fakeFetch("page");
const win = globalThis as unknown as Record<string, unknown>;
/** a document load: a fresh window state (no mark, no slot), then the boot as the layout runs it, in this window */
const docLoad = (path: string, search: string) => {
  for (const k of Object.values(K)) delete win[k];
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
  check("(e) profilesEarly.ts imports nothing (the root layout imports it)", /^import /m.test(src("src/lib/early/profilesEarly.ts")), false);
  const tp = src("src/components/trending/TrendingProfiles.tsx");
  check("(e) the hook's one URL is PROFILES_URL (no literal of its own)", [tp.includes('"/api/trending/profiles"'), /fetch\(PROFILES_URL, \{ cache: "no-store" \}\)/.test(tp)], [false, true]);
  check("(e) the take is skipped when the mount started from a copy", /early\.current \?\?= \{ p: fromCopy\.current \? null : takeProfilesEarly\(PROFILES_URL\), done: false \};/.test(tp), true);
}

console.log(`profiles-early golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
