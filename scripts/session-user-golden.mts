// OP9 (2026-12-12): the client's signed-in person from the session's checked token (src/lib/useUser.ts sessionUserOf),
// not from GET /auth/v1/user. A REAL auth-js client (the same getClaims the browser runs) on a fake network: ES256 keys
// made here, the session in a memory storage, every request counted. Run: npm run session-user:golden
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { AuthClient } from "@supabase/auth-js";
import { sessionUserOf } from "@/lib/useUser";
import { claimsOptions } from "@/lib/supabase/jwks";

const subtle = (globalThis.crypto ?? webcrypto).subtle;
let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${ok || detail === undefined ? "" : `  → ${JSON.stringify(detail)}`}`);
}
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
// the code lines only (comment lines dropped)
const code = (t: string) => t.split("\n").filter((l) => !/^\s*(\/\/|\/\*\*|\*)/.test(l)).join("\n");

const PERSON = "11111111-1111-4111-8111-111111111111";
const EMAIL = "person@example.com";
const URL_ = "http://127.0.0.1:54399/auth/v1";

type Pair = { priv: CryptoKey; jwk: JsonWebKey & { kid: string } };
async function keyPair(kid: string): Promise<Pair> {
  const k = (await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const pub = (await subtle.exportKey("jwk", k.publicKey)) as JsonWebKey;
  return { priv: k.privateKey, jwk: { ...pub, kid, alg: "ES256", use: "sig", key_ops: ["verify"] } };
}
const b64u = (b: Uint8Array | string) => Buffer.from(typeof b === "string" ? Buffer.from(b) : b).toString("base64url");
async function sign(key: CryptoKey, kid: string, over: Record<string, unknown> = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "ES256", typ: "JWT", kid }));
  const body = b64u(JSON.stringify({ sub: PERSON, email: EMAIL, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600, ...over }));
  const sig = new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, Buffer.from(`${head}.${body}`)));
  return `${head}.${body}.${b64u(sig)}`;
}

type Net = { user: "ok" | "refuse"; jwks: { keys: JsonWebKey[] } | "down" };
let seq = 0;
/** a real auth client whose session holds `token` (none = signed out), on a fake network; → the client + its requests */
function client(token: string | null, net: Net) {
  const calls: string[] = [];
  const storageKey = `golden-${++seq}`; // auth-js keeps its JWKS cache per storage key
  const mem = new Map<string, string>();
  if (token) {
    const at = Math.floor(Date.now() / 1000) + 3600; // the SESSION is fresh (no refresh); the token's own exp decides
    mem.set(storageKey, JSON.stringify({ access_token: token, token_type: "bearer", expires_in: 3600, expires_at: at, refresh_token: "r", user: { id: PERSON, email: EMAIL, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } }));
  }
  const fetchFake = async (input: RequestInfo | URL): Promise<Response> => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push(u.pathname);
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (u.pathname.endsWith("/.well-known/jwks.json")) return net.jwks === "down" ? json(500, { msg: "down" }) : json(200, net.jwks);
    if (u.pathname.endsWith("/user"))
      return net.user === "ok"
        ? json(200, { id: PERSON, email: EMAIL, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" })
        : json(403, { code: "bad_jwt", msg: "invalid JWT" });
    return json(404, {});
  };
  const auth = new AuthClient({
    url: URL_,
    storageKey,
    storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) },
    autoRefreshToken: false,
    persistSession: true,
    detectSessionInUrl: false,
    fetch: fetchFake as typeof fetch,
  });
  return { auth, calls, count: (end: string) => calls.filter((p) => p.endsWith(end)).length };
}

const K1 = await keyPair("k1");
const FOREIGN = await keyPair("k1"); // ANOTHER key that claims the pinned key's id
const K2 = await keyPair("k2");
const pinned = { jwks: { keys: [K1.jwk as never] } };

console.log("session-user golden — the client's person from the session's checked token");

{
  const c = client(await sign(K1.priv, "k1"), { user: "refuse", jwks: { keys: [] } });
  const u = await sessionUserOf(c.auth, pinned);
  check("A a token signed by the pinned key → the person (id + email), with 0 requests", JSON.stringify(u) === JSON.stringify({ id: PERSON, email: EMAIL }) && c.calls.length === 0, { u, calls: c.calls });
}
{
  const c = client(await sign(FOREIGN.priv, "k1"), { user: "refuse", jwks: { keys: [] } });
  const u = await sessionUserOf(c.auth, pinned);
  check("B a token signed by ANOTHER key under the pinned key's id → refused: the auth server is asked (1 /user) and its no stands (null)", u === null && c.count("/user") === 1 && c.count("/jwks.json") === 0, { u, calls: c.calls });
}
{
  const c = client(await sign(K1.priv, "k1"), { user: "ok", jwks: { keys: [] } });
  const fake = await sign(FOREIGN.priv, "k1", { sub: "22222222-2222-4222-8222-222222222222" });
  const r = await c.auth.getClaims(fake, pinned);
  check("B' getClaims itself refuses a wrongly signed token with the pinned keys (no claims, an error)", !r.data && !!r.error, { data: r.data, error: r.error?.message });
}
{
  const past = Math.floor(Date.now() / 1000) - 60;
  const c = client(await sign(K1.priv, "k1", { exp: past }), { user: "refuse", jwks: { keys: [] } });
  const u = await sessionUserOf(c.auth, pinned);
  check("C an expired token → not taken from its claims; the auth server's no stands (null, 1 /user)", u === null && c.count("/user") === 1, { u, calls: c.calls });
}
{
  const c = client(null, { user: "ok", jwks: { keys: [] } });
  const u = await sessionUserOf(c.auth, pinned);
  check("D signed out (no session) → null, 0 requests", u === null && c.calls.length === 0, { u, calls: c.calls });
}
{
  const c = client(await sign(K2.priv, "k2"), { user: "refuse", jwks: { keys: [K2.jwk] } });
  const u = await sessionUserOf(c.auth, pinned);
  check("E a key not pinned (a rotation) → one JWKS fetch finds it → the person, 0 /user", u?.id === PERSON && c.count("/jwks.json") === 1 && c.count("/user") === 0, { u, calls: c.calls });
}
{
  const c = client(await sign(K2.priv, "k2"), { user: "ok", jwks: "down" });
  const u = await sessionUserOf(c.auth, pinned);
  check("F a key not pinned and the JWKS fetch failing → the auth server is asked and its yes stands", u?.id === PERSON && c.count("/user") === 1, { u, calls: c.calls });
}
{
  const c = client(await sign(K1.priv, "k1", { email: undefined }), { user: "refuse", jwks: { keys: [] } });
  const u = await sessionUserOf(c.auth, pinned);
  check("G a token with no email → { id } only (useCredits reads email ?? null)", JSON.stringify(u) === JSON.stringify({ id: PERSON }), u);
}
{
  const thrower = { getClaims: async () => { throw new Error("boom"); }, getUser: async () => { throw new Error("boom"); } };
  const u = await sessionUserOf(thrower as never, pinned);
  check("H both checks throwing → null, never a throw", u === null);
}

// the production wiring
{
  const prod = claimsOptions("https://ufjvirqpzggpmxshkssd.supabase.co");
  check("I on production the keys passed are the committed ones (kid 22ccdc39…)", prod.jwks?.keys[0]?.kid === "22ccdc39-8583-4783-ab11-fa29650921eb");
  const uu = src("src/lib/useUser.ts");
  check("I sessionUserOf's keys default to claimsOptions(), and cachedUser's fetcher asks sessionUserOf(createClient().auth)",
    /opts: ReturnType<typeof claimsOptions> = claimsOptions\(\)/.test(uu) && /const user = await sessionUserOf\(createClient\(\)\.auth\);/.test(uu));
  check("I getClaims is asked with those keys; getUser only once in the file (the fallback)",
    /auth\.getClaims\(undefined, opts\)/.test(uu) && (code(uu).match(/\.getUser\(/g) ?? []).length === 1);
  const callers = ["src/components/runTray/useRunTray.ts", "src/lib/useUserRowsChannel.ts", "src/lib/useCredits.ts"];
  const direct = callers.filter((f) => /auth\.getUser\(/.test(code(src(f))) || !/await cachedUser\(\)|cachedUser\(\)\.then/.test(src(f)));
  check("I the run tray, the Realtime rows channel and the credits all ask cachedUser(), none getUser() itself", direct.length === 0, direct);
}

console.log(failed ? `session-user golden: ${failed} FAILED, ${passed} passed` : `session-user golden: ${passed}/${passed}`);
process.exit(failed ? 1 : 0);
