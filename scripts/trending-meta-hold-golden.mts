// Trending meta hold golden (MH1, 2026-12-14): the agency's filter lists (GET /api/v1/trending/meta) held 10 min per
// instance, a read in flight shared, a failure (or the store's table fallback) never held, Server-Timing on
// GET /api/trending/meta — offline (a fetch stub for the agency, a fake session + database, no network).
//   (a) the hold: the TTL edges (10 min held, 10 min + 1 ms read again), copies out, one hold per kind, forget
//   (b) in flight: concurrent calls share one read; a failed read fails every caller and holds nothing
//   (c) the agency source: one upstream GET for two meta() calls, the answer = readMeta's, the failure words unchanged,
//       a failure never held
//   (d) the stored source: the table fallback after an agency failure is never held; the agency's success is
//   (e) agencyNames reads /meta through the same hold (both directions); its own names hold + profiles union unchanged
//   (f) the route: the body byte-identical to NextResponse.json(meta)'s (+ Content-Type), Server-Timing auth / held /
//       agency / json in order, held;dur=0 then 1, the failure answer unchanged, signed out → 401
//   (g) wiring (source text)
//                                                                  npm run trending:meta-hold-golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { META_HOLD_MS, META_TIMING_PARTS, forgetHeldMeta, heldMeta, metaTimingOf, type MetaHoldTimings } from "@/lib/trending/metaHold";
import { readMeta } from "@/lib/trending/shape";
import type { TrendingMeta } from "@/lib/trending/types";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const section = (s: string) => console.log(`· ${s}`);
let unhandled = 0;
process.on("unhandledRejection", () => {
  unhandled++;
});
const tick = () => new Promise((r) => setTimeout(r, 0));
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const LISTS: TrendingMeta = {
  countries: ["DE", "US"],
  networks: ["instagram", "tiktok"],
  tags: [{ slug: "gym", name: "Gym" }],
  models: [{ id: "m1", name: "Aria" }],
  added_by: [{ id: "u1", name: "Adam" }],
};
/** a deferred read: resolve / reject later; `n` counts the reads started */
function deferredRead() {
  const st = { n: 0, res: [] as ((v: TrendingMeta) => void)[], rej: [] as ((e: unknown) => void)[] };
  const read = () => {
    st.n++;
    return new Promise<TrendingMeta>((res, rej) => {
      st.res.push(res);
      st.rej.push(rej);
    });
  };
  return { st, read };
}

// ── (a) the hold ──
section("(a) the hold: TTL edges, copies, one per kind, forget");
{
  forgetHeldMeta();
  let clock = 1_000_000;
  const now = () => clock;
  let reads = 0;
  const read = async () => {
    reads++;
    return structuredClone(LISTS);
  };
  const t1: MetaHoldTimings = {};
  const a1 = await heldMeta("agency", read, t1, now);
  check("a1 first call reads once", reads, 1);
  check("a1 the answer = the read's", a1, LISTS);
  check("a1 timings: held 0, agency measured", [t1.held, typeof t1.agency], [0, "number"]);
  // the first caller's answer is a copy too: changing it never changes what is held
  a1.models.push({ id: "x", name: "x" });
  a1.added_by.length = 0;
  clock += META_HOLD_MS; // exactly 10 min after the answer
  const t2: MetaHoldTimings = {};
  const a2 = await heldMeta("agency", read, t2, now);
  check("a2 at 10 min: held (no read)", [reads, t2.held, "agency" in t2], [1, 1, false]);
  check("a2 the held answer = the first", a2, LISTS);
  clock += 1; // 10 min + 1 ms
  const t3: MetaHoldTimings = {};
  await heldMeta("agency", read, t3, now);
  check("a3 at 10 min + 1 ms: read again", [reads, t3.held], [2, 0]);
  check("a3 META_HOLD_MS = 10 min", META_HOLD_MS, 600_000);
  // copies: a caller that changes its answer never changes the held lists
  const mine = await heldMeta("agency", read, undefined, now);
  mine.tags.push({ slug: "x", name: "x" });
  mine.countries.length = 0;
  const again = await heldMeta("agency", read, undefined, now);
  check("a4 a changed answer leaves the held lists as they were", again, LISTS);
  check("a4 each answer is its own copy", mine === again || mine.tags === again.tags, false);
  check("a4 no read for them", reads, 2);
  // one hold per kind
  await heldMeta("other", read, undefined, now);
  check("a5 another kind reads for itself", reads, 3);
  await heldMeta("agency", read, undefined, now);
  check("a5 the agency's hold is untouched", reads, 3);
  // forget
  forgetHeldMeta();
  await heldMeta("agency", read, undefined, now);
  check("a6 forgetHeldMeta → read again", reads, 4);
  // no timings object = the same answer
  forgetHeldMeta();
  check("a7 no timings object: the same answer", await heldMeta("agency", read, undefined, now), LISTS);
}

// ── (b) in flight ──
section("(b) in flight: shared, a failure fails every caller and holds nothing");
{
  forgetHeldMeta();
  const { st, read } = deferredRead();
  const ts: MetaHoldTimings[] = [{}, {}, {}];
  const ps = ts.map((t) => heldMeta("agency", read, t));
  await tick();
  check("b1 three calls in flight → one read", st.n, 1);
  st.res[0](structuredClone(LISTS));
  const got = await Promise.all(ps);
  check("b1 each gets the answer", got, [LISTS, LISTS, LISTS]);
  check("b1 each its own copy", got[0] === got[1] || got[0].tags === got[2].tags, false);
  check("b1 each: held 0 + its wait measured", ts.map((t) => [t.held, typeof t.agency]), [[0, "number"], [0, "number"], [0, "number"]]);
  const t4: MetaHoldTimings = {};
  await heldMeta("agency", read, t4);
  check("b2 after it: held, no read", [st.n, t4.held], [1, 1]);

  forgetHeldMeta();
  const d = deferredRead();
  const qs = [heldMeta("agency", d.read), heldMeta("agency", d.read)].map((p) => p.then(() => "ok", (e: Error) => e.message));
  await tick();
  check("b3 two calls on a failing read → one read", d.st.n, 1);
  d.st.rej[0](new Error("agency down"));
  check("b3 both get the failure", await Promise.all(qs), ["agency down", "agency down"]);
  const after = heldMeta("agency", d.read);
  await tick();
  check("b4 the failure is not held: the next call reads again", d.st.n, 2);
  d.st.res[1](structuredClone(LISTS));
  check("b4 …and its success answers", await after, LISTS);

  // a failure after an expired hold: the old lists are not served
  forgetHeldMeta();
  let clock = 5_000_000;
  const now = () => clock;
  await heldMeta("agency", async () => structuredClone(LISTS), undefined, now);
  clock += META_HOLD_MS + 1;
  const late = await heldMeta("agency", async () => {
    throw new Error("down again");
  }, undefined, now).then(() => "served", (e: Error) => e.message);
  check("b5 expired + a failing read → the failure (no stale lists)", late, "down again");
  // a read that throws before its promise
  forgetHeldMeta();
  const sync = await heldMeta("agency", (() => {
    throw new Error("thrown at once");
  }) as () => Promise<TrendingMeta>).then(() => "served", (e: Error) => e.message);
  check("b6 a read that throws at once → that error, nothing in flight", sync, "thrown at once");
  let n7 = 0;
  await heldMeta("agency", async () => {
    n7++;
    return structuredClone(LISTS);
  });
  check("b6 …the next call reads", n7, 1);
  // forgotten while in flight → answered, never held
  forgetHeldMeta();
  const f = deferredRead();
  const pf = heldMeta("agency", f.read);
  await tick();
  forgetHeldMeta();
  f.st.res[0](structuredClone(LISTS));
  check("b7 forgotten in flight: still answered", await pf, LISTS);
  const pf2 = heldMeta("agency", f.read);
  await tick();
  check("b7 …but not held (the next call reads)", f.st.n, 2);
  f.st.res[1](structuredClone(LISTS));
  await pf2;
}

// ── the agency stub (fetch) + env ──
process.env.TRENDING_API_URL = "https://agency.example";
process.env.TRENDING_API_KEY = "golden-key";
delete process.env.TRENDING_SOURCE;
const RAW = {
  countries: ["us", "de", ""],
  networks: ["Instagram", "tiktok", "bad net!"],
  tags: [{ slug: "gym", name: "Gym" }, "fitness"],
  models: [{ id: "m1", name: "Aria" }, "Elena"],
  added_by: [{ id: "u1", name: "Adam" }],
  extra: "ignored",
};
const hits: string[] = [];
let metaStatus = 200;
let metaBody: unknown = RAW;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  hits.push(u.pathname);
  if (u.pathname === "/api/v1/trending/meta") return new Response(JSON.stringify(metaBody), { status: metaStatus, headers: { "Content-Type": "application/json" } });
  if (u.pathname === "/api/v1/profiles") return new Response(JSON.stringify({ profiles: [{ handle: "p1", network: "instagram", models: ["Valentine"] }] }), { status: 200 });
  return new Response("{}", { status: 404 });
}) as typeof fetch;
const metaHits = () => hits.filter((h) => h === "/api/v1/trending/meta").length;
const WANT = readMeta(RAW);

const { agencySource } = await import("@/lib/trending/agency");
const { storedSource } = await import("@/lib/trending/stored");
const { agencyNames, forgetAgencyNames } = await import("@/lib/trending/agencyNames");
const { TrendingSourceError } = await import("@/lib/trending/errors");

// ── (c) the agency source ──
section("(c) the agency source: one upstream read, readMeta's answer, failures unchanged and never held");
{
  forgetHeldMeta();
  hits.length = 0;
  const s = agencySource();
  const t1: MetaHoldTimings = {};
  const a = await s.meta(t1);
  const b = await s.meta();
  check("c1 two meta() → one GET /api/v1/trending/meta", metaHits(), 1);
  check("c1 the answer = readMeta(the agency's)", a, WANT);
  check("c1 the held answer byte-identical", JSON.stringify(b), JSON.stringify(WANT));
  check("c1 timings filled", [t1.held, typeof t1.agency], [0, "number"]);
  const [x, y] = await Promise.all([agencySource().meta(), agencySource().meta()]);
  check("c2 a new source object shares the same hold", [metaHits(), x, y], [1, WANT, WANT]);

  forgetHeldMeta();
  metaStatus = 500;
  metaBody = { error: "boom" };
  const e1 = await s.meta().then(() => null, (e: unknown) => [e instanceof TrendingSourceError, (e as Error).message, (e as { status?: number }).status]);
  check("c3 a failure: the same TrendingSourceError words and status as before", e1, [true, "The agency feed's meta failed (HTTP 500) — “boom”.", 502]);
  metaStatus = 200;
  metaBody = RAW;
  await s.meta();
  check("c3 the failure was not held: the next call reads the agency", metaHits(), 3);
  metaStatus = 200;
  metaBody = null;
  forgetHeldMeta();
  const e2 = await s.meta().then(() => null, (e: Error) => e.message);
  check("c4 an unreadable answer: the same words as before, not held", [e2, metaHits()], ["The agency feed's meta answer wasn't readable JSON.", 4]);
  metaBody = RAW;
}

// ── a fake admin for the store's table read and the session ──
const UID = "57ca70db-0fd8-4c77-aaf6-28ac44cef6bb";
type Row = Record<string, unknown>;
const TABLE_ROWS: Row[] = [
  { country: "FR", network: "instagram", tags: ["beach"], models: ["Katzu"], added_by: "u9" },
  { country: "DE", network: "tiktok", tags: ["gym", "beach"], models: [], added_by: "u1" },
];
const dbReads: string[] = [];
function fakeAdmin(): SupabaseClient {
  const from = (table: string) => {
    dbReads.push(table);
    const answer = () => {
      if (table === "trending_items") return { data: TABLE_ROWS, error: null };
      if (table === "account_file_owners") return { data: [{ owner_id: UID }], error: null };
      return { data: [], error: null };
    };
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "is", "neq", "gt", "or", "limit", "order", "in", "not"]) b[m] = () => b;
    b.maybeSingle = async () => (table === "profiles" ? { data: { is_active: true, username: "golden", account_id: UID }, error: null } : { data: null, error: null });
    b.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(answer()).then(res, rej);
    return b;
  };
  return { from } as unknown as SupabaseClient;
}

// ── (d) the stored source ──
section("(d) the stored source: the table fallback is never held; the agency's success is");
{
  forgetHeldMeta();
  hits.length = 0;
  dbReads.length = 0;
  const s = storedSource(fakeAdmin(), { ask: () => {} });
  metaStatus = 503;
  metaBody = { error: "busy" };
  const warn = console.warn;
  console.warn = () => {};
  const f1 = await s.meta();
  check("d1 the agency fails → the table's lists (as before)", f1, {
    countries: ["DE", "FR"],
    networks: ["instagram", "tiktok"],
    tags: [{ slug: "beach", name: "beach" }, { slug: "gym", name: "gym" }],
    models: [{ id: "Katzu", name: "Katzu" }],
    added_by: [{ id: "u1", name: "u1" }, { id: "u9", name: "u9" }],
  });
  await s.meta();
  console.warn = warn;
  // RT1 (2026-12-16): a 503 is asked once more before it fails, so each failed load = 2 GETs
  check("d2 the fallback is not held: the next load tries the agency again", [metaHits(), dbReads.filter((t) => t === "trending_items").length], [4, 2]);
  metaStatus = 200;
  metaBody = RAW;
  const t: MetaHoldTimings = {};
  const ok = await s.meta(t);
  const okAgain = await s.meta();
  check("d3 the agency answers → held (one more GET, no table read)", [metaHits(), dbReads.filter((x) => x === "trending_items").length], [5, 2]);
  check("d3 the stored source's answer = the agency's", [ok, okAgain], [WANT, WANT]);
  check("d3 its timings come through", [t.held, typeof t.agency], [0, "number"]);
}

// ── (e) agencyNames ──
section("(e) agencyNames reads /meta through the same hold");
{
  forgetHeldMeta();
  forgetAgencyNames();
  hits.length = 0;
  const s = agencySource();
  await s.meta(); // the route's read
  const n1 = await agencyNames(s);
  check("e1 after the route's read: no /meta GET, one /profiles GET", [metaHits(), hits.filter((h) => h === "/api/v1/profiles").length], [1, 1]);
  check("e1 the names: /meta's models + the profiles' (unchanged union)", n1.names, ["Aria", "Elena", "Valentine"]);
  check("e1 not from its own hold yet", n1.cached, false);
  const n2 = await agencyNames(s);
  check("e2 its own 10-min names hold unchanged", [n2.cached, metaHits()], [true, 1]);
  forgetHeldMeta();
  forgetAgencyNames();
  hits.length = 0;
  await agencyNames(s);
  await s.meta(); // the route after it
  check("e3 the other way: agencyNames' read is the route's hold", metaHits(), 1);
}

// ── (f) the route ──
section("(f) the route: the same body, Server-Timing, failures, signed out");
{
  const AR = await import("@/lib/apiRoute");
  const Route = await import("@/app/api/trending/meta/route");
  const signIn = () => AR.setSessionDeps({ claims: async () => ({ sub: UID, email: "golden@example.com" }), admin: () => fakeAdmin() });
  signIn();
  forgetHeldMeta();
  hits.length = 0;
  const r1 = await Route.GET();
  const body1 = await r1.text();
  const today = NextResponse.json(WANT);
  check("f1 status 200", r1.status, 200);
  check("f1 the body byte-identical to NextResponse.json(meta)'s", body1, await today.text());
  check("f1 the same Content-Type", r1.headers.get("content-type"), NextResponse.json(WANT).headers.get("content-type"));
  const st1 = r1.headers.get("server-timing") ?? "";
  check("f2 first: auth, held=0, agency, json — in that order", st1.split(", ").map((p) => p.split(";")[0]), ["auth", "held", "agency", "json"]);
  check("f2 held;dur=0", /(^|, )held;dur=0(,|$)/.test(st1), true);
  const r2 = await Route.GET();
  const st2 = r2.headers.get("server-timing") ?? "";
  check("f3 second: held;dur=1, no agency part", [st2.split(", ").map((p) => p.split(";")[0]), /held;dur=1(,|$)/.test(st2)], [["auth", "held", "json"], true]);
  check("f3 the held body byte-identical", await r2.text(), body1);
  check("f3 one upstream GET for both", metaHits(), 1);
  check("f4 the parts' order", META_TIMING_PARTS, ["auth", "held", "agency", "json"]);
  check("f4 metaTimingOf: a part not measured is left out", metaTimingOf({ auth: 1.04, held: 1, json: 0.26 }), "auth;dur=1, held;dur=1, json;dur=0.3");

  // the agency failing → the answer as before (failed(err, err.status)), nothing held
  forgetHeldMeta();
  metaStatus = 502;
  metaBody = { error: "gateway" };
  const r3 = await Route.GET();
  const e = new TrendingSourceError("The agency feed's meta failed (HTTP 502) — “gateway”.", 502);
  const before = AR.failed(e, 502);
  check("f5 a failure: the same status and body as before", [r3.status, await r3.text()], [before.status, await before.text()]);
  metaStatus = 200;
  metaBody = RAW;
  const r4 = await Route.GET();
  check("f5 not held: the next GET reads the agency and answers", [r4.status, await r4.text(), metaHits()], [200, body1, 3]);

  AR.setSessionDeps({ claims: async () => null, admin: () => fakeAdmin() });
  const r5 = await Route.GET();
  check("f6 signed out → 401 as before", [r5.status, await r5.text()], [401, JSON.stringify({ error: "not signed in" })]);
  check("f6 …and no agency read", metaHits(), 3);
  AR.setSessionDeps(null);
}

// ── (g) wiring ──
section("(g) wiring");
{
  const ag = src("src/lib/trending/agency.ts");
  check("g1 the agency's meta goes through heldMeta(\"agency\", …, t)", /async meta\(t\?: MetaHoldTimings\) \{\s*return heldMeta\(\s*"agency",/.test(ag), true);
  check("g1 …its read is the old one (GET /api/v1/trending/meta → readMeta)", /call\("GET", "\/api\/v1\/trending\/meta"\);\s*if \(a\.status !== 200 \|\| !a\.data\) fail\(a, "meta"\);\s*return readMeta\(a\.data\);/.test(ag), true);
  const so = src("src/lib/trending/stored.ts");
  check("g2 the stored source passes t to the agency and keeps the table fallback outside the hold", /return await a\.meta\(t\);[\s\S]{0,400}\.from\("trending_items"\)\s*\.select\("country, network, tags, models, added_by"\)/.test(so) && !/heldMeta/.test(so), true);
  const mo = src("src/lib/trending/mock.ts");
  check("g3 the mock is not held (its lists are fixed)", /async meta\(\) \{\s*return META;/.test(mo) && !/heldMeta/.test(mo), true);
  const rt = src("src/app/api/trending/meta/route.ts");
  check("g4 the route exports GET only", (rt.match(/^export /gm) ?? []).length, 1);
  check("g4 the route passes its timings to the source", /getSource\(user\.id\)\.meta\(t\)/.test(rt), true);
  const an = src("src/lib/trending/agencyNames.ts");
  check("g5 agencyNames still reads source.meta() (the hold) and keeps its own TTL", /const meta = await source\.meta\(\);/.test(an) && /AGENCY_NAMES_TTL_MS = 10 \* 60 \* 1000/.test(an), true);
}

globalThis.fetch = realFetch;
await tick();
check("no unhandled rejection", unhandled, 0);
console.log(`\ntrending-meta-hold golden: ${pass}/${pass + fail} ${fail ? "FAIL" : "OK"}`);
process.exit(fail ? 1 : 0);
