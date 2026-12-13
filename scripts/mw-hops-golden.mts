// OP9 M1 golden (2026-12-12): the middleware's hops — (ii) getClaims with the committed public signing keys (no key fetch
// for a known kid; an unknown kid still fetched), (iii) the edge's Server-Timing on page answers only.
// Run: npm run mw-hops:golden
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { AuthClient } from "@supabase/auth-js";
import { PROJECT_JWKS, claimsOptions, projectRefOf } from "../src/lib/supabase/jwks";
import { mwServerTiming, mwTimedPath } from "../src/lib/mwTiming";
import { MW_ACTIVE_TTL_MS, lockStep, markActive, markLocked, newLockMemo, readActiveRest, recheck } from "../src/lib/mwLock";

let pass = 0;
let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
  }
};

// (ii) the committed keys
const PROD = "https://ufjvirqpzggpmxshkssd.supabase.co";
check("projectRefOf", [projectRefOf(PROD), projectRefOf("https://ycsjvrpgftelhpvbtwib.supabase.co"), projectRefOf("http://127.0.0.1:54321"), projectRefOf(undefined), projectRefOf("https://evil.example/ufjvirqpzggpmxshkssd.supabase.co")], ["ufjvirqpzggpmxshkssd", "ycsjvrpgftelhpvbtwib", null, null, null]);
check("claimsOptions: the production project's keys; another project or none → {} (the library fetches as before)", [claimsOptions(PROD).jwks?.keys.map((k) => k.kid), claimsOptions("https://ycsjvrpgftelhpvbtwib.supabase.co"), claimsOptions(undefined)], [["22ccdc39-8583-4783-ab11-fa29650921eb"], {}, {}]);
check("the committed keys are public only (no private part), verify-only", Object.values(PROJECT_JWKS).flatMap((s) => s.keys).map((k) => ["d", "p", "q", "dp", "dq", "qi", "k"].some((f) => f in k) || JSON.stringify(k.key_ops) !== '["verify"]'), [false]);

// behaviour: a JWT signed by a key of ours, verified by auth-js with the keys passed in — no fetch for a known kid
const b64u = (b: ArrayBuffer | Uint8Array | string) => Buffer.from(typeof b === "string" ? b : new Uint8Array(b as ArrayBuffer)).toString("base64url");
const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const pub = (await webcrypto.subtle.exportKey("jwk", pair.publicKey)) as Record<string, unknown>;
const jwk = { ...pub, alg: "ES256", kid: "test-kid-1", use: "sig", key_ops: ["verify"], ext: true } as never;
const sign = async (kid: string) => {
  const h = b64u(JSON.stringify({ alg: "ES256", typ: "JWT", kid }));
  const p = b64u(JSON.stringify({ sub: "aaaaaaaa-0000-4000-8000-000000000001", exp: Math.floor(Date.now() / 1000) + 600, role: "authenticated" }));
  const sig = await webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, Buffer.from(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
};
let fetched: string[] = [];
const fakeFetch = (async (u: string) => {
  fetched.push(String(u));
  return new Response(JSON.stringify(String(u).includes("jwks") ? { keys: [{ ...(jwk as object), kid: "test-kid-2" }] } : {}), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;
const auth = new AuthClient({ url: "https://abcdefghijabcdefghij.supabase.co/auth/v1", fetch: fakeFetch, persistSession: false, autoRefreshToken: false, storageKey: `mw-hops-${Date.now()}` });
fetched = [];
const known = await auth.getClaims(await sign("test-kid-1"), { jwks: { keys: [jwk] } });
check("a known kid verifies with the keys passed in, no network", [known.data?.claims?.sub, known.error, fetched], ["aaaaaaaa-0000-4000-8000-000000000001", null, []]);
fetched = [];
const unknown = await auth.getClaims(await sign("test-kid-2"), { jwks: { keys: [jwk] } });
check("an unknown kid (a rotation) is fetched from the well-known URL, then verifies", [unknown.data?.claims?.sub, fetched.filter((u) => u.includes("/.well-known/jwks.json")).length], ["aaaaaaaa-0000-4000-8000-000000000001", 1]);
fetched = [];
const forged = await auth.getClaims(`${(await sign("test-kid-1")).slice(0, -6)}AAAAAA`, { jwks: { keys: [jwk] } });
check("a bad signature with a known kid is refused (the keys verify, they do not wave through)", [forged.data, !!forged.error], [null, true]);

// (iii) Server-Timing
check("mwServerTiming", [
  mwServerTiming({ claims: 12.345, active: 171.04, region: "sin1" }),
  mwServerTiming({ claims: 3, active: "cached", region: "fra1" }),
  mwServerTiming({ claims: 0.4, active: "none", region: null }),
  mwServerTiming({ claims: Number.NaN, active: -1, region: 'x"; evil=1' }),
], [
  'mw-claims;dur=12.3, mw-active;dur=171, mw-region;desc="sin1"',
  'mw-claims;dur=3, mw-active;dur=0;desc="cached", mw-region;desc="fra1"',
  'mw-claims;dur=0.4, mw-active;dur=0;desc="none"',
  'mw-claims;dur=0, mw-active;dur=0, mw-region;desc="xevil1"',
]);
check("mwTimedPath: pages yes, /api never", ["/studio", "/feed", "/login", "/", "/api/studio/open", "/api", "/api/"].map(mwTimedPath), [true, true, true, true, false, false, false]);

// M2: the lock check in the background
check("lockStep: no entry → block; under 15 s → fresh; 15 s or more → background; a clock gone back → background", [
  lockStep(undefined, 1000), lockStep(1000, 1000), lockStep(1000, 1000 + MW_ACTIVE_TTL_MS - 1), lockStep(1000, 1000 + MW_ACTIVE_TTL_MS), lockStep(1000, 999),
], ["block", "fresh", "fresh", "background", "background"]);
{
  const U = "aaaaaaaa-0000-4000-8000-000000000001";
  const m = newLockMemo();
  markActive(m, U, 1000);
  let calls = 0;
  let release: (v: boolean | null) => void = () => {};
  const gate = new Promise<boolean | null>((r) => { release = r; });
  const p1 = recheck(m, U, () => { calls++; return gate; }, () => 50_000);
  const p2 = recheck(m, U, () => { calls++; return Promise.resolve(false); }, () => 50_000);
  await new Promise((r) => setTimeout(r, 0));
  check("one re-check per person in flight (a second page view joins it)", [p1 === p2, calls, m.inflight.size], [true, 1, 1]);
  release(true);
  await p1;
  check("active → the entry renewed, nothing in flight", [m.seen.get(U), m.inflight.size], [50_000, 0]);
  await recheck(m, U, async () => null, () => 60_000);
  check("an error / no row → nothing changes (fail open, as today)", m.seen.get(U), 50_000);
  let rejected = false;
  await recheck(m, U, async () => { throw new Error("boom"); }, () => 60_000).catch(() => { rejected = true; });
  check("a read that throws: never rejects, nothing changes", [rejected, m.seen.get(U), m.inflight.size], [false, 50_000, 0]);
  await recheck(m, U, async () => false, () => 70_000);
  check("deactivated → the entry deleted (the next page view blocks on a real read)", [m.seen.has(U), lockStep(m.seen.get(U), 70_001)], [false, "block"]);
  // a locked account: how many page views pass after the switch is turned off (sequential page views, the middleware's branches)
  const sim = newLockMemo();
  let locked = false;
  const view = async (now: number): Promise<"page" | "307"> => {
    const step = lockStep(sim.seen.get(U), now);
    if (step === "block") {
      if (locked) { markLocked(sim, U); return "307"; }
      markActive(sim, U, now);
      return "page";
    }
    if (step === "background") await recheck(sim, U, async () => !locked, () => now);
    return "page";
  };
  const seen: string[] = [];
  seen.push(await view(0));
  seen.push(await view(5_000));
  locked = true; // turned off at 6 s
  seen.push(await view(10_000)); // inside the 15 s entry: a page, as before the change
  seen.push(await view(30_000)); // stale entry: passes now, the re-check finds it locked
  seen.push(await view(31_000)); // no entry: blocks on a real read → 307
  seen.push(await view(40_000));
  check("a locked account: the pages inside the 15 s entry as before, then ONE more page, then 307 on every page view", seen, ["page", "page", "page", "page", "307", "307"]);
}
{
  let asked: { url: string; headers: Record<string, string> } | null = null;
  const answer = (status: number, body: unknown) => (async (u: string, init?: RequestInit) => { asked = { url: String(u), headers: init?.headers as Record<string, string> }; return new Response(JSON.stringify(body), { status }); }) as typeof fetch;
  const U = "aaaaaaaa-0000-4000-8000-000000000001";
  const r1 = await readActiveRest("https://x.supabase.co", "anon-k", "tok-1", U, answer(200, [{ is_active: true }]));
  check("readActiveRest: the REST row with the person's own token, no cookie", [r1, asked!.url, asked!.headers], [true, `https://x.supabase.co/rest/v1/profiles?select=is_active&id=eq.${U}`, { apikey: "anon-k", Authorization: "Bearer tok-1", Accept: "application/json" }]);
  check("readActiveRest: false / no row / 401 / a throw", [
    await readActiveRest("https://x.supabase.co", "a", "t", U, answer(200, [{ is_active: false }])),
    await readActiveRest("https://x.supabase.co", "a", "t", U, answer(200, [])),
    await readActiveRest("https://x.supabase.co", "a", "t", U, answer(401, { message: "JWT expired" })),
    await readActiveRest("https://x.supabase.co", "a", "t", U, (async () => { throw new TypeError("offline"); }) as typeof fetch),
  ], [false, null, null, null]);
}

// wiring
const mw = readFileSync("src/middleware.ts", "utf8");
const layout = readFileSync("src/app/(app)/layout.tsx", "utf8");
const api = readFileSync("src/lib/apiRoute.ts", "utf8");
check("wiring: the middleware, the (app) layout and the API gate pass the keys; the header only behind mwTimedPath, once", [
  mw.includes("await supabase.auth.getClaims(undefined, claimsOptions());"),
  layout.includes("await supabase.auth.getClaims(undefined, claimsOptions()).catch(() => ({ data: null }));"),
  api.includes("await supabase.auth.getClaims(undefined, claimsOptions());"),
  mw.includes('if (mwTimedPath(pathname)) response.headers.set("Server-Timing", mwServerTiming({ claims: claimsMs, active: activeMs, region: process.env.VERCEL_REGION }));'),
  mw.split('"Server-Timing"').length - 1,
  /activeMs = performance\.now\(\) - tActive;\s*if \(profile && profile\.is_active === false\)/.test(mw),
], [true, true, true, true, 1, true]);
{
  const lockAt = mw.indexOf("let step = lockStep(mwLock.seen.get(userId), Date.now());");
  const blk = mw.slice(mw.indexOf('if (step === "block") {'), mw.indexOf('} else if (step === "background" && token) {'));
  const bg = mw.slice(mw.indexOf('} else if (step === "background" && token) {'), mw.indexOf("// HA1: the Trend Hub auto-link"));
  const pre = mw.slice(lockAt, mw.indexOf('if (step === "block") {'));
  check("wiring M2: the step from lockStep; the token taken in the request, none → the block path; block reads in the request and stops a deactivated account; background: readActiveRest only (no cookie client after the answer), waitUntil", [
    lockAt > 0,
    pre.includes("const { data: sess } = await supabase.auth.getSession();") && pre.includes("token = sess.session?.access_token;") && pre.includes('if (!token) step = "block";'),
    blk.includes('.from("profiles")') && blk.includes("markLocked(mwLock, userId);") && blk.includes('url.search = "?error=deactivated";') && blk.includes("return NextResponse.redirect(url);") && blk.includes("if (profile) markActive(mwLock, userId, Date.now());"),
    /recheck\(mwLock, uid, \(\) => readActiveRest\(process\.env\.NEXT_PUBLIC_SUPABASE_URL!, process\.env\.NEXT_PUBLIC_SUPABASE_ANON_KEY!, bearer, uid\)\)/.test(bg),
    bg.includes("event?.waitUntil(later);"),
    !bg.includes(".from(") && !/supabase\./.test(bg),
    !mw.includes("mwActiveSeen"),
    mw.includes("if (userId && !isPublic && !pathname.startsWith(\"/api/\")) {"),
  ], [true, true, true, true, true, true, true, true]);
}

// M2, the real middleware offline: a signed-in session (a JWT signed by the test key, the keys served by a fake
// well-known URL), the profile read answered by a fake REST — a locked account is stopped by the block path
{
  const BASE = "https://mwhopsgoldenproject0.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_URL = BASE;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "golden-anon";
  const active: Record<string, boolean> = {};
  const reads: { id: string; via: "client" | "plain"; bearer: string | null }[] = [];
  const refreshSubs: Record<string, string> = {};
  const refreshes: string[] = [];
  const was = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (u.pathname.endsWith("/.well-known/jwks.json")) return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "content-type": "application/json" } });
    // OP9 (v)'s pin: a session refresh (an expired access token + a refresh token the fake knows) → a new session
    if (u.pathname === "/auth/v1/token") {
      const rt = String((JSON.parse(String(init?.body ?? "{}")) as { refresh_token?: unknown }).refresh_token ?? "");
      const sub = refreshSubs[rt];
      if (!sub) return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400, headers: { "content-type": "application/json" } });
      refreshes.push(rt);
      const access_token = await signFor(sub);
      return new Response(JSON.stringify({ access_token, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `${rt}-next`, user: { id: sub, aud: "authenticated", role: "authenticated", email: "golden@example.com" } }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u.pathname === "/rest/v1/profiles") {
      const id = (u.searchParams.get("id") ?? "").replace(/^eq\./, "");
      reads.push({ id, via: h.has("x-client-info") ? "client" : "plain", bearer: h.get("authorization") });
      const rows = id in active ? [{ is_active: active[id] }] : [];
      const one = (h.get("accept") ?? "").includes("vnd.pgrst.object");
      return new Response(JSON.stringify(one ? (rows[0] ?? null) : rows), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  const signFor = async (sub: string) => {
    const hd = b64u(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "test-kid-1" }));
    const pl = b64u(JSON.stringify({ sub, email: "golden@example.com", role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 }));
    const sig = await webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, Buffer.from(`${hd}.${pl}`));
    return `${hd}.${pl}.${b64u(sig)}`;
  };
  const cookieFor = async (sub: string) => {
    const token = await signFor(sub);
    const session = { access_token: token, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "golden-refresh", user: { id: sub, aud: "authenticated", role: "authenticated", email: "golden@example.com" } };
    return { token, cookie: `sb-mwhopsgoldenproject0-auth-token=base64-${b64u(JSON.stringify(session))}; rs_hub_auto=1` };
  };
  const { NextRequest } = await import("next/server");
  const { middleware } = await import("../src/middleware");
  const DOC = { "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", "sec-fetch-site": "none" };
  const view = async (sub: string, path = "/feed") => {
    const { cookie } = await cookieFor(sub);
    const res = await middleware(new NextRequest(`https://www.ascensuslab.com${path}`, { method: "GET", headers: { ...DOC, cookie } }));
    return { status: res.status, location: res.headers.get("location"), timing: res.headers.get("server-timing") ?? "" };
  };
  const realNow = Date.now;
  const at = (ms: number) => { Date.now = () => realNow() + ms; };
  try {
    const L = "bbbbbbbb-0000-4000-8000-00000000000b";
    active[L] = false;
    reads.length = 0;
    const l1 = await view(L);
    const l2 = await view(L);
    check("block path, a locked account with no entry: 307 to /login?error=deactivated, read in the request, no entry left (the next view reads again)", [l1.status, l1.location && new URL(l1.location).pathname + new URL(l1.location).search, l2.status, reads.map((r) => r.via)], [307, "/login?error=deactivated", 307, ["client", "client"]]);
    const A = "cccccccc-0000-4000-8000-00000000000c";
    active[A] = true;
    reads.length = 0;
    const a1 = await view(A);
    const a2 = await view(A);
    check("an active account: the first view reads in the request, the next one inside 15 s does not", [a1.status, /mw-active;dur=\d/.test(a1.timing), a2.status, a2.timing.includes('mw-active;dur=0;desc="cached"'), reads.length], [200, true, 200, true, 1]);
    // 20 s later, switched off: this view passes and re-checks in the background with the token, then the next one is a 307
    active[A] = false;
    at(20_000);
    const { token: tokA } = await cookieFor(A);
    const a3 = await view(A);
    await new Promise((r) => setTimeout(r, 20));
    const bgRead = reads.at(-1);
    at(21_000);
    const a4 = await view(A);
    check("20 s later, switched off: one more page (desc background), the re-check by a plain fetch with the person's token, then 307", [a3.status, a3.timing.includes('mw-active;dur=0;desc="background"'), bgRead?.via, bgRead?.bearer?.split(".").length === 3 && bgRead?.bearer?.startsWith("Bearer "), tokA.split(".").length, a4.status, a4.location && new URL(a4.location).search], [200, true, "plain", true, 3, 307, "?error=deactivated"]);
    // OP9 (v): `/o/<labId>`'s open mode is rewritten to its route (a real 307 there); ?ne=1 and ?missing=1 go on to the page
    at(0);
    const O = "dddddddd-0000-4000-8000-00000000000d";
    active[O] = true;
    const { cookie: cookieO } = await cookieFor(O);
    const seeO = async (path: string, withCookie = true) => {
      const res = await middleware(new NextRequest(`https://www.ascensuslab.com${path}`, { method: "GET", headers: { ...DOC, ...(withCookie ? { cookie: cookieO } : {}) } }));
      return [res.status, res.headers.get("x-middleware-rewrite"), res.headers.get("x-middleware-next"), res.headers.get("location") && new URL(res.headers.get("location")!).pathname, /mw-claims;dur=/.test(res.headers.get("server-timing") ?? "")];
    };
    const G = "eeeeeeee-0000-4000-8000-00000000000e";
    check("OP9 (v) the real middleware: /o/<labId> → rewritten to /o/<labId>/go (the query kept, the timing on it); ?ne=1, ?missing=1 and /o/<labId>/go itself → the page/route as they are; signed out → /login first", [
      await seeO(`/o/${G}:0`),
      await seeO(`/o/${G}%3A0?y=1`),
      await seeO(`/o/${G}:0?ne=1`),
      await seeO(`/o/${G}:0?missing=1`),
      await seeO(`/o/${G}:0/go`),
      await seeO(`/o/${G}:0`, false),
    ], [
      [200, `https://www.ascensuslab.com/o/${G}:0/go`, null, null, true],
      [200, `https://www.ascensuslab.com/o/${G}%3A0/go?y=1`, null, null, true],
      [200, null, "1", null, true],
      [200, null, "1", null, true],
      [200, null, "1", null, true],
      [307, null, null, "/login", false],
    ]);
    // the rewrite carries the request: a session the middleware just refreshed reaches the route (its cookie header, as
    // NextResponse.next({ request }) passes it to a page), and the new cookies ride on the answer
    {
      const now = Math.floor(Date.now() / 1000);
      const hd = b64u(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "test-kid-1" }));
      const pl = b64u(JSON.stringify({ sub: O, email: "golden@example.com", role: "authenticated", aud: "authenticated", exp: now - 60 }));
      const sig = await webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, Buffer.from(`${hd}.${pl}`));
      const oldToken = `${hd}.${pl}.${b64u(sig)}`;
      refreshSubs["golden-refresh-o"] = O;
      const session = { access_token: oldToken, token_type: "bearer", expires_in: -60, expires_at: now - 60, refresh_token: "golden-refresh-o", user: { id: O, aud: "authenticated", role: "authenticated", email: "golden@example.com" } };
      const res = await middleware(new NextRequest(`https://www.ascensuslab.com/o/${G}:0`, { method: "GET", headers: { ...DOC, cookie: `sb-mwhopsgoldenproject0-auth-token=base64-${b64u(JSON.stringify(session))}; rs_hub_auto=1` } }));
      const tokenIn = (cookies: string): string | null => {
        const m = /sb-mwhopsgoldenproject0-auth-token=base64-([A-Za-z0-9_-]+)/.exec(cookies);
        if (!m) return null;
        try {
          return (JSON.parse(Buffer.from(m[1], "base64url").toString("utf8")) as { access_token?: string }).access_token ?? null;
        } catch {
          return null;
        }
      };
      const fwd = tokenIn(res.headers.get("x-middleware-request-cookie") ?? "");
      const set = tokenIn(res.headers.get("set-cookie") ?? "");
      check("OP9 (v) a refreshed session: /o/<labId> is still rewritten; the route gets the NEW session in its cookie header (the request goes with the rewrite) and the answer sets it", [
        res.headers.get("x-middleware-rewrite"), refreshes.includes("golden-refresh-o"),
        (res.headers.get("x-middleware-override-headers") ?? "").split(",").includes("cookie"),
        !!fwd && fwd !== oldToken, fwd === set,
      ], [`https://www.ascensuslab.com/o/${G}:0/go`, true, true, true, true]);
    }
  } finally {
    Date.now = realNow;
    globalThis.fetch = was;
  }
}

console.log(`mw-hops golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
