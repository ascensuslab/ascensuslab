// OP9 M1 golden (2026-12-12): the middleware's hops — (ii) getClaims with the committed public signing keys (no key fetch
// for a known kid; an unknown kid still fetched), (iii) the edge's Server-Timing on page answers only.
// Run: npm run mw-hops:golden
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { AuthClient } from "@supabase/auth-js";
import { PROJECT_JWKS, claimsOptions, projectRefOf } from "../src/lib/supabase/jwks";
import { mwServerTiming, mwTimedPath } from "../src/lib/mwTiming";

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

console.log(`mw-hops golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
