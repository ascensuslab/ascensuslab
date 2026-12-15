// Trend Hub both ways golden (TH2, 2026-11-01 — opus5-changes/2026-11-01-trend-hub-two-way/BRIEF.md; docs/TRENDING.md "Trend Hub
// both ways (TH2)") — offline, free, NO network: fetch is a stub that plays the agency CRM's token / revoke / Trend Hub routes
// and throws on anything else; the connections table is an in-memory store with phase-bw's rules; nothing is written anywhere.
//   A  the secret box (src/lib/secretBox.ts): the cipher moved, nothing changed — a ciphertext of the old code opens, the
//      provider keys' module re-exports the same error and words, a missing secret is loud
//   B  PKCE (hubOauth.ts): the verifier 43–128 characters of the unreserved set, S256 of RFC 7636's known vector
//   C  the authorize URL: every parameter of the contract §1, the exact production callback, the CRM origin from TRENDING_API_URL
//   D  readCallbackQuery: a state mismatch, a bad / missing iss, error=access_denied, another error, a missing code — each
//      refused in words; a good answer → the code
//   E  safeReturnTo (a path only — //evil, https://…, /\evil, a tab, empty → the default) and noticePath (?hub= before #)
//   F  readTokenAnswer: bad shapes refused (no value in the words); expires_in → expires_at; the refresh rule (< 60 s)
//   G  withHubToken on a fake table: a fresh token → no refresh; < 60 s → refresh first (form body, rotation stored
//      encrypted); one refresh per instance; two instances → one refresh (the lease), the other uses the new pair; the
//      compare-and-set lost → the winner's pair, the old refresh token never sent twice; invalid_grant → revoked → 428;
//      a 401 → one refresh + retry; a 401 after a fresh token → revoked; none / revoked / no table / another deploy's
//      ciphertext → 428 (the row untouched); the CRM down on a refresh → 502, the lease back, nothing revoked
//   H  hubCall's mapping: 2xx as is; 400 / 403 / 404 the same status + the CRM's words (≤ 300); 5xx → 502; timeout → 504;
//      unreachable → 502; not configured → 503; the audit line; no token text in any answer, error or log line
//   I  the allow-list (hubCalls.ts): EVERY action of the contract §2, path by path; list "track", an unknown action, the
//      wrong path for an action, PUT off /api/trends, > 16 KB, > 200 ids refused; an unknown field taken
//   J  markTrend (POST /api/trending/mark): connected → done / undone / doneModel with the character's agency name (our mark
//      written as today; the stored row written ahead of the webhook in store mode); not connected → today's path, no hub
//      call; the connection gone meanwhile → today's path; Trend Hub's refusal → its words
//   K  the Settings box (HubConnectBox.tsx — ST1, 2026-11-05: on Costs before): the three states, the three notices, desktop +
//      phone, the Connect link, Disconnect, the sentence, not configured; readHubNotice; SettingsPage mounts it under the
//      Claude connector in both layouts (CostsNext no more). SR1 REPIN (2026-12-15 — the Settings frame): the box is Trend
//      Hub's CARD in Settings › Connections (HubCard: the tile, the name, a status dot + one line, Connect / Disconnect, the
//      notice), under the Claude connector's; #hub opens Connections
//   L  the 428 words (trendingModel.ts / useCopyData.ts) and the routes / the migration as written
//   M  (HA1, 2026-11-28 — the auto-link, src/lib/trending/hubAuto.ts) the cookie and its lifetimes; autoLinkTarget's rules
//      (a document load yes; an RSC fetch, a prefetch, an iframe, /api, the auth pages, a file, a POST, the cookie present,
//      no session → no); the real middleware on a signed (ES256) session over a stubbed Supabase: a page load → 302 to the
//      start, the refreshed session cookies ride on it, the rest served; start?silent=1 driven offline (no session → back,
//      never /login; a client account (@clients.ascensuslab.com, case-blind) → back + off 365 days, no CRM trip, no database
//      read; connected → back + connected 30 days; not configured / another host / no email / the table down → back +
//      tried 1 day; else the CRM's URL + prompt=none + login_hint = the PERSON's email, the seal silent, tried 1 day); the
//      callback's silent outcomes (linked → saved, no notice, connected 30 days; login_required → 1 day; access_denied /
//      interaction_required / a state mismatch / a failed exchange / no session → 7 days; one log line each); a button
//      connect unchanged but for connected 30 days; Disconnect → off 365 days; the Settings box's line
//   npm run hub:golden        exit 0 = all passed; otherwise the failures, exit 1

import { createCipheriv, createHash, generateKeyPairSync, randomBytes, sign as signWith } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// the brand and the CRM as production has them (read at import — set before the modules load)
process.env.NEXT_PUBLIC_APP_URL = "https://www.ascensuslab.com";
process.env.TRENDING_API_URL = "https://ascensusagency.com";
process.env.ATLAS_KEY_SECRET = "golden-only-secret-trend-hub-0123";
delete process.env.APP_URL;
// M (HA1): a Supabase that only exists in this run — every call to it is answered by the stub below
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://golden-project.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "golden-anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "golden-service-role-key";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Obj = Record<string, unknown>;
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${String(d).slice(0, 600)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && d ? ` — ${String(d).slice(0, 600)}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
async function thrown(p: Promise<unknown> | (() => unknown)): Promise<Any> {
  try {
    await (typeof p === "function" ? p() : p);
    return null;
  } catch (e) {
    return e;
  }
}

// ── the CRM, stubbed ─────────────────────────────────────────────────────────────────────────────────────────────────
const ORIGIN = "https://ascensusagency.com";
type Sent = { url: string; method: string; auth: string; type: string; body: string };
const sent: Sent[] = [];
type Route = (r: Sent) => Promise<Response> | Response;
let crm: Route = () => {
  throw new Error("no CRM route set");
};
const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
// M (HA1): the golden Supabase (auth's JWKS + refresh, PostgREST) — set by section M; anything else on it throws
const SUPA = "https://golden-project.supabase.co";
type SupaAsk = { url: string; method: string; body: string };
let supa: (r: SupaAsk) => Response = () => {
  throw new Error("no Supabase route set");
};
globalThis.fetch = (async (input: unknown, init?: { method?: string; headers?: Record<string, string>; body?: unknown }) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(`${SUPA}/`)) return supa({ url, method: (init?.method ?? "GET").toUpperCase(), body: typeof init?.body === "string" ? init.body : "" });
  if (!url.startsWith(`${ORIGIN}/`)) throw new Error(`hub golden is offline: fetch ${url.slice(0, 80)}`);
  const r: Sent = { url, method: init?.method ?? "GET", auth: String(init?.headers?.Authorization ?? ""), type: String(init?.headers?.["Content-Type"] ?? ""), body: typeof init?.body === "string" ? init.body : "" };
  sent.push(r);
  return crm(r);
}) as typeof fetch;
const form = (r: Sent) => Object.fromEntries(new URLSearchParams(r.body));
const tokenCalls = () => sent.filter((r) => r.url === `${ORIGIN}/api/mcp/oauth/token`);
const hubCalls = () => sent.filter((r) => r.url.startsWith(`${ORIGIN}/api/trends`));

// captured log lines (console.info / warn) — scanned for token text at the end
const logs: string[] = [];
const keep = (f: (...a: unknown[]) => void) => (...a: unknown[]) => {
  logs.push(a.map(String).join(" "));
  void f;
};
console.info = keep(console.info);
console.warn = keep(console.warn);

const Box = await import("@/lib/secretBox");
const PKS = await import("@/lib/providerKeyStore");
const O = await import("@/lib/trending/hubOauth");
const C = await import("@/lib/trending/hubConnections");
const Calls = await import("@/lib/trending/hubCalls");
const Hub = await import("@/lib/trending/hub");
const { markDone } = await import("@/lib/trending/markDone");
const { TrendingSourceError } = await import("@/lib/trending/errors");

// every token text the golden hands out — none may appear in an answer, an error or a log line
const SECRETS = new Set<string>();
const tok = (kind: "at" | "rt", n: number) => {
  const t = `asc_${kind}.golden-${kind}-${n}-${"x".repeat(24)}`;
  SECRETS.add(t);
  return t;
};
const leaks = (v: unknown): string[] => {
  const s = typeof v === "string" ? v : JSON.stringify(v, (_k, x) => (x instanceof Error ? { name: x.name, message: x.message } : x));
  return [...SECRETS].filter((t) => s && s.includes(t));
};

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// A. the secret box
{
  // the cipher exactly as providerKeyStore.ts had it before the move (PK1) — a ciphertext it made must open
  const legacyEncrypt = (plain: string): string => {
    const key = createHash("sha256").update(process.env.ATLAS_KEY_SECRET as string).digest();
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, iv);
    const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
    return `v1:${Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64")}`;
  };
  const old = legacyEncrypt("sk-or-v1-stored-before-the-move");
  check("A a ciphertext made by the pre-move cipher opens with secretBox.decryptKey (same format, same key)", Box.decryptKey(old) === "sk-or-v1-stored-before-the-move");
  const ct = Box.encryptKey("round trip");
  check("A encryptKey → v1:base64(iv | tag | ct), a fresh iv each time; decryptKey opens it", /^v1:[A-Za-z0-9+/]+=*$/.test(ct) && ct !== Box.encryptKey("round trip") && Box.decryptKey(ct) === "round trip");
  check("A providerKeyStore re-exports the SAME error class and words (instanceof holds for every importer)",
    PKS.ProviderKeyConfigError === Box.ProviderKeyConfigError && PKS.KEY_SECRET_MISSING === Box.KEY_SECRET_MISSING);
  const keep2 = process.env.ATLAS_KEY_SECRET;
  delete process.env.ATLAS_KEY_SECRET;
  const e1 = await thrown(() => Box.encryptKey("x"));
  process.env.ATLAS_KEY_SECRET = "short";
  const e2 = await thrown(() => Box.decryptKey(ct));
  process.env.ATLAS_KEY_SECRET = keep2;
  check("A a missing / too-short secret is LOUD: ProviderKeyConfigError with KEY_SECRET_MISSING's words",
    e1 instanceof Box.ProviderKeyConfigError && e1.message === Box.KEY_SECRET_MISSING && e2 instanceof Box.ProviderKeyConfigError && e2.message === Box.KEY_SECRET_MISSING);
  const keysSrc = src("src/lib/providerKeyStore.ts");
  check("A providerKeyStore.ts no longer carries a cipher of its own (it imports secretBox)", /from "@\/lib\/secretBox"/.test(keysSrc) && !/createCipheriv|createDecipheriv|createHash/.test(keysSrc));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// B. PKCE
{
  const ps = Array.from({ length: 20 }, () => O.pkce());
  check("B the verifier: 43–128 characters of the unreserved set [A-Za-z0-9-._~], fresh each time",
    ps.every((p) => p.verifier.length >= 43 && p.verifier.length <= 128 && /^[A-Za-z0-9\-._~]+$/.test(p.verifier)) && new Set(ps.map((p) => p.verifier)).size === 20, ps[0].verifier.length);
  check("B S256 of RFC 7636 Appendix B's vector", O.s256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk") === "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  check("B the challenge = S256(verifier); a state of its own (base64url, ≥ 32 characters)",
    ps.every((p) => p.challenge === O.s256(p.verifier) && /^[A-Za-z0-9_-]{32,}$/.test(p.state) && p.state !== p.verifier));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// C. the authorize URL
{
  check("C the callback in production is EXACTLY the contract's", O.hubCallback() === "https://www.ascensuslab.com/api/agency/oauth/callback" &&
    O.hubCallback("https://www.ascensuslab.com/") === "https://www.ascensuslab.com/api/agency/oauth/callback");
  check("C the CRM origin = TRENDING_API_URL's origin (a path dropped; not configured / not http(s) → null)",
    O.hubOrigin() === ORIGIN && O.hubOrigin("https://ascensusagency.com/api/v1/") === ORIGIN && O.hubOrigin("") === null && O.hubOrigin("ftp://x.example") === null && O.hubOrigin("not a url") === null);
  const url = O.authorizeUrl({ origin: ORIGIN, challenge: "CHAL", state: "STATE" });
  const u = new URL(url);
  check("C GET <origin>/oauth/authorize", u.origin === ORIGIN && u.pathname === "/oauth/authorize", url);
  check("C every parameter, in the contract's order: response_type=code, client_id=ascensuslab, redirect_uri, code_challenge, S256, scope=trends, resource, state",
    eq([...u.searchParams.entries()], [
      ["response_type", "code"], ["client_id", "ascensuslab"], ["redirect_uri", "https://www.ascensuslab.com/api/agency/oauth/callback"], ["code_challenge", "CHAL"],
      ["code_challenge_method", "S256"], ["scope", "trends"], ["resource", "https://ascensusagency.com/api/trends"], ["state", "STATE"],
    ]), [...u.searchParams.entries()]);
  check("C the URL reads exactly as the contract's example (redirect_uri and resource %-encoded)",
    url === "https://ascensusagency.com/oauth/authorize?response_type=code&client_id=ascensuslab&redirect_uri=https%3A%2F%2Fwww.ascensuslab.com%2Fapi%2Fagency%2Foauth%2Fcallback&code_challenge=CHAL&code_challenge_method=S256&scope=trends&resource=https%3A%2F%2Fascensusagency.com%2Fapi%2Ftrends&state=STATE", url);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// D. the way back
{
  const exp = { state: "S1", iss: ORIGIN };
  const q = (s: string) => O.readCallbackQuery(new URLSearchParams(s), exp);
  const good = q(`code=C0DE&state=S1&iss=${encodeURIComponent(ORIGIN)}`);
  check("D a good answer → the code", good.ok === true && (good as Any).code === "C0DE");
  check("D iss with a trailing slash is the same issuer", q(`code=C&state=S1&iss=${encodeURIComponent(ORIGIN + "/")}`).ok === true);
  const r = [q(`code=C&state=S2&iss=${ORIGIN}`), q(`code=C&iss=${ORIGIN}`), q("code=C&state=S1&iss=https://evil.example"), q("code=C&state=S1"),
    q(`error=access_denied&state=S1&iss=${ORIGIN}`), q(`error=server_error&state=S1&iss=${ORIGIN}`), q(`state=S1&iss=${ORIGIN}`)] as Any[];
  check("D a state mismatch / no state → failed, in words", r[0].ok === false && r[0].notice === "failed" && /state/.test(r[0].why) && r[1].ok === false && /state/.test(r[1].why));
  check("D a bad iss / no iss → failed, in words", r[2].notice === "failed" && /iss/.test(r[2].why) && r[3].notice === "failed" && /iss/.test(r[3].why));
  check("D error=access_denied → denied (no Ascensus Lab access)", r[4].ok === false && r[4].notice === "denied" && /access_denied/.test(r[4].why));
  check("D another error → failed, naming the CRM's word", r[5].notice === "failed" && /server_error/.test(r[5].why));
  check("D a missing code → failed, in words", r[6].notice === "failed" && /code/.test(r[6].why));
  check("D the state is checked before the error (a forged access_denied with another state is just failed)", (q(`error=access_denied&state=S9&iss=${ORIGIN}`) as Any).notice === "failed");
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// E. the return path
{
  // ST1 REPIN (2026-11-05): the box moved to Settings — the default return path is /settings#hub (was /credits#hub)
  const D = "/settings#hub";
  check("E a same-origin path is kept", O.safeReturnTo("/settings#hub") === "/settings#hub" && O.safeReturnTo("/credits#hub") === "/credits#hub" && O.safeReturnTo("/trending?view=types") === "/trending?view=types");
  const bad = ["//evil.example", "https://evil.example/x", "", "/\\evil.example", "/\t/evil.example", "/x\ny", "credits", "javascript:alert(1)", `/${"a".repeat(600)}`];
  check("E //evil, https://…, /\\evil, a tab / newline, no leading /, javascript:, > 512 → the default /settings#hub", bad.every((b) => O.safeReturnTo(b) === D) && O.safeReturnTo(null) === D && O.safeReturnTo(42) === D,
    bad.map((b) => O.safeReturnTo(b)));
  check("E noticePath: ?hub= goes before the #fragment, an existing query kept, an old hub= replaced",
    O.noticePath("/settings#hub", "connected") === "/settings?hub=connected#hub" && O.noticePath("/x?a=1", "denied") === "/x?a=1&hub=denied" &&
    O.noticePath("/settings?hub=failed#hub", "connected") === "/settings?hub=connected#hub" && O.noticePath("//evil", "failed") === "/settings?hub=failed#hub");
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// F. the token answer, the refresh rule
{
  const NOW = Date.parse("2026-11-01T15:00:00Z");
  const at = tok("at", 0);
  const rt = tok("rt", 0);
  const ok = O.readTokenAnswer({ access_token: at, refresh_token: rt, expires_in: 3600, scope: "trends", token_type: "Bearer" }, NOW) as Any;
  check("F a good answer → the pair, expires_at = now + expires_in", ok.ok && ok.tokens.access === at && ok.tokens.refresh === rt && ok.tokens.expiresAt === "2026-11-01T16:00:00.000Z" && ok.tokens.scope === "trends", ok);
  check("F no scope in the answer → trends (the one asked)", (O.readTokenAnswer({ access_token: at, refresh_token: rt, expires_in: 60 }, NOW) as Any).tokens.scope === "trends");
  const badOnes = [null, [], "x", { refresh_token: rt, expires_in: 3600 }, { access_token: at, expires_in: 3600 }, { access_token: at, refresh_token: rt },
    { access_token: at, refresh_token: rt, expires_in: 0 }, { access_token: at, refresh_token: rt, expires_in: -5 }, { access_token: at, refresh_token: rt, expires_in: "soon" },
    { access_token: at, refresh_token: rt, expires_in: 3600, token_type: "mac" }, { access_token: at, refresh_token: rt, expires_in: 3600, scope: "editor" },
    { access_token: "short", refresh_token: rt, expires_in: 3600 }, { access_token: `${at} with space`, refresh_token: rt, expires_in: 3600 }];
  const answers = badOnes.map((b) => O.readTokenAnswer(b, NOW) as Any);
  check(`F ${badOnes.length} bad shapes refused (no object, no access / refresh token, no / bad expires_in, not bearer, no trends scope, a malformed token)`,
    answers.every((a) => a.ok === false && typeof a.why === "string" && a.why.length > 0), answers);
  check("F the refusal words never quote a value", answers.every((a) => leaks(a.why).length === 0 && !a.why.includes("short")));
  check("F the refresh rule: 59 s left → refresh; 61 s → not; past / unreadable → refresh",
    O.needsRefresh(new Date(NOW + 59_000).toISOString(), NOW) && !O.needsRefresh(new Date(NOW + 61_000).toISOString(), NOW) &&
    O.needsRefresh(new Date(NOW - 1).toISOString(), NOW) && O.needsRefresh("not a date", NOW));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// G. withHubToken on a fake table
type Row = import("@/lib/trending/hubConnections").HubConnectionRow;
const UID = "11111111-1111-4111-8111-111111111111";
const T0 = Date.parse("2026-11-01T15:00:00Z");
let clock = T0;
const now = () => clock;
const tick = () => new Promise<void>((r) => setImmediate(r));
const sleep = async (ms: number) => {
  clock += ms;
  await tick();
};
function memStore(): import("@/lib/trending/hubConnections").HubConnectionStore & { rows: Map<string, Row>; leases: number; swaps: number } {
  const rows = new Map<string, Row>();
  const s = {
    rows,
    leases: 0,
    swaps: 0,
    async read(u: string) {
      const r = rows.get(u);
      return r ? { ...r } : null;
    },
    async put(row: Row) {
      rows.set(row.user_id, { ...row });
    },
    async remove(u: string) {
      return rows.delete(u);
    },
    async lease(u: string, ct: string, nowIso: string, untilIso: string) {
      const r = rows.get(u);
      if (!r || r.refresh_ciphertext !== ct || r.revoked_at || Date.parse(r.updated_at) > Date.parse(nowIso)) return false;
      r.updated_at = untilIso;
      s.leases++;
      return true;
    },
    async swap(u: string, old: string, patch: Partial<Row>) {
      const r = rows.get(u);
      if (!r || r.refresh_ciphertext !== old || r.revoked_at) return false;
      Object.assign(r, patch);
      s.swaps++;
      return true;
    },
    async release(u: string, ct: string, nowIso: string) {
      const r = rows.get(u);
      if (r && r.refresh_ciphertext === ct) r.updated_at = nowIso;
    },
    async revoke(u: string, words: string, nowIso: string) {
      const r = rows.get(u);
      if (r) Object.assign(r, { revoked_at: nowIso, last_error: words, updated_at: nowIso });
    },
    async touch(u: string, nowIso: string) {
      const r = rows.get(u);
      if (r) r.last_used_at = nowIso;
    },
  };
  return s;
}
const rowOf = (access: string, refresh: string, expiresInMs: number, over: Partial<Row> = {}): Row => ({
  user_id: UID,
  access_ciphertext: Box.encryptKey(access),
  refresh_ciphertext: Box.encryptKey(refresh),
  expires_at: new Date(clock + expiresInMs).toISOString(),
  scope: "trends",
  connected_at: new Date(T0 - 86_400_000).toISOString(),
  updated_at: new Date(clock - 600_000).toISOString(),
  last_used_at: null,
  last_error: null,
  revoked_at: null,
  ...over,
});
const admin = {} as Any; // never touched: every test passes its store
const okCall = (seen: string[]) => async (access: string) => {
  seen.push(access);
  return { status: 200, data: { ok: true } };
};
/** a token route that answers a NEW pair per refresh (n counts them) */
let issued = 0;
const rotating: Route = (r) => {
  if (r.url === `${ORIGIN}/api/mcp/oauth/token`) {
    issued++;
    return json(200, { access_token: tok("at", 100 + issued), refresh_token: tok("rt", 100 + issued), expires_in: 3600, scope: "trends" });
  }
  if (r.url === `${ORIGIN}/api/mcp/oauth/revoke`) return json(200, {});
  return json(200, { ok: true });
};
{
  // a fresh token → no refresh
  sent.length = 0;
  crm = rotating;
  const st = memStore();
  const a1 = tok("at", 1);
  st.rows.set(UID, rowOf(a1, tok("rt", 1), 3_600_000));
  const seen: string[] = [];
  const ans = await C.withHubToken(admin, UID, okCall(seen), { store: st, now, sleep, origin: ORIGIN });
  await tick();
  check("G a fresh token → no refresh; fn gets the access token; last_used_at written", ans.status === 200 && eq(seen, [a1]) && tokenCalls().length === 0 && st.rows.get(UID)?.last_used_at === new Date(clock).toISOString());

  // < 60 s → refresh FIRST
  sent.length = 0;
  const r2 = tok("rt", 2);
  st.rows.set(UID, rowOf(tok("at", 2), r2, 30_000));
  const seen2: string[] = [];
  await C.withHubToken(admin, UID, okCall(seen2), { store: st, now, sleep, origin: ORIGIN });
  const tc = tokenCalls();
  const f = tc[0] ? form(tc[0]) : {};
  const row = st.rows.get(UID) as Row;
  check("G under 60 s left → ONE refresh first: form body grant_type=refresh_token, the old refresh token, client_id=ascensuslab",
    tc.length === 1 && tc[0].type === "application/x-www-form-urlencoded" && eq(f, { grant_type: "refresh_token", refresh_token: r2, client_id: "ascensuslab" }) && tc[0].auth === "", f);
  check("G the rotated pair is stored ENCRYPTED (no token text in the row) and fn got the NEW access token",
    Box.decryptKey(row.refresh_ciphertext) === tok("rt", 100 + issued) && Box.decryptKey(row.access_ciphertext) === seen2[0] && leaks(row).length === 0 && seen2[0] === tok("at", 100 + issued) &&
    row.expires_at === new Date(clock + 3_600_000).toISOString() && row.last_error === null);

  // one refresh per instance: two calls at once share it
  sent.length = 0;
  st.rows.set(UID, rowOf(tok("at", 3), tok("rt", 3), 10_000));
  const s3a: string[] = [];
  const s3b: string[] = [];
  await Promise.all([C.withHubToken(admin, UID, okCall(s3a), { store: st, now, sleep, origin: ORIGIN }), C.withHubToken(admin, UID, okCall(s3b), { store: st, now, sleep, origin: ORIGIN })]);
  check("G two calls in one instance → ONE refresh, both use the new pair", tokenCalls().length === 1 && s3a[0] === s3b[0] && s3a[0] === tok("at", 100 + issued), { calls: tokenCalls().length });
}
{
  // two INSTANCES (no shared memory): the lease — one refreshes, the other waits and uses the new pair
  sent.length = 0;
  const st = memStore();
  const old = tok("rt", 4);
  st.rows.set(UID, rowOf(tok("at", 4), old, 5_000));
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  crm = async (r) => {
    if (r.url === `${ORIGIN}/api/mcp/oauth/token`) {
      await gate; // instance A's refresh is still on the wire
      return json(200, { access_token: tok("at", 41), refresh_token: tok("rt", 41), expires_in: 3600 });
    }
    return json(200, { ok: true });
  };
  const sA: string[] = [];
  const sB: string[] = [];
  const pA = C.withHubToken(admin, UID, okCall(sA), { store: st, now, sleep, origin: ORIGIN });
  await tick();
  await tick();
  // instance B: another process — its own in-flight map
  (globalThis as Any).__rsHubRefresh.clear();
  const pB = C.withHubToken(admin, UID, okCall(sB), { store: st, now, sleep: async (ms) => { if (sB.length === 0 && ms > 0) release(); await sleep(ms); }, origin: ORIGIN });
  await Promise.all([pA, pB]);
  const bodies = tokenCalls().map(form);
  check("G two instances → ONE refresh (the lease): the old refresh token is sent exactly once",
    tokenCalls().length === 1 && bodies.filter((b) => b.refresh_token === old).length === 1 && st.leases === 1, { calls: tokenCalls().length, leases: st.leases });
  check("G … the waiting instance re-reads and uses the NEW pair", sA[0] === tok("at", 41) && sB[0] === tok("at", 41), { sA, sB });
}
{
  // the compare-and-set lost (the lease lapsed, another writer swapped meanwhile): the winner's pair, never a second refresh
  sent.length = 0;
  const st = memStore();
  const old = tok("rt", 5);
  st.rows.set(UID, rowOf(tok("at", 5), old, 5_000));
  const winnerAt = tok("at", 52);
  crm = async (r) => {
    if (r.url === `${ORIGIN}/api/mcp/oauth/token`) {
      // meanwhile another instance wrote ITS pair (rotation won elsewhere)
      const cur = st.rows.get(UID) as Row;
      Object.assign(cur, { access_ciphertext: Box.encryptKey(winnerAt), refresh_ciphertext: Box.encryptKey(tok("rt", 52)), expires_at: new Date(clock + 3_600_000).toISOString() });
      return json(200, { access_token: tok("at", 51), refresh_token: tok("rt", 51), expires_in: 3600 });
    }
    return json(200, { ok: true });
  };
  const seen: string[] = [];
  await C.withHubToken(admin, UID, okCall(seen), { store: st, now, sleep, origin: ORIGIN });
  check("G the compare-and-set lost (0 rows) → the row is re-read and ITS pair used; the old refresh token sent once, never again",
    st.swaps === 0 && seen[0] === winnerAt && tokenCalls().length === 1 && Box.decryptKey((st.rows.get(UID) as Row).refresh_ciphertext) === tok("rt", 52), { seen, swaps: st.swaps });
}
{
  // invalid_grant → revoked → HubNotConnected → 428
  sent.length = 0;
  const st = memStore();
  st.rows.set(UID, rowOf(tok("at", 6), tok("rt", 6), 1_000));
  crm = (r) => (r.url === `${ORIGIN}/api/mcp/oauth/token` ? json(400, { error: "invalid_grant", error_description: "reused" }) : json(200, { ok: true }));
  const e = await thrown(C.withHubToken(admin, UID, okCall([]), { store: st, now, sleep, origin: ORIGIN }));
  const row = st.rows.get(UID) as Row;
  check("G a refresh answered invalid_grant → revoked_at + last_error (words, no token) → HubNotConnected (428, no_hub_connection)",
    e instanceof C.HubNotConnected && e.status === 428 && e.code === "no_hub_connection" && e.why === "revoked" && row.revoked_at === new Date(clock).toISOString() &&
    /invalid_grant/.test(row.last_error ?? "") && leaks(row.last_error).length === 0 && hubCalls().length === 0, { row: row.last_error });
  const viaRoute = await Hub.hubCall(admin, UID, { path: "/api/trends", method: "POST", body: { action: "done", id: "x" } }, { store: st, now, sleep, origin: ORIGIN, log: (l) => logs.push(l) });
  check("G … then hubCall answers 428 { error: the words, code: no_hub_connection } and calls nothing",
    viaRoute.status === 428 && eq(viaRoute.data, { error: "Connect your CRM account on Settings to edit Trend Hub.", code: "no_hub_connection" }) && hubCalls().length === 0, viaRoute);
  // 400 / 401 on the token route with no error word → also revoked
  st.rows.set(UID, rowOf(tok("at", 7), tok("rt", 7), 1_000));
  crm = (r) => (r.url === `${ORIGIN}/api/mcp/oauth/token` ? json(401, {}) : json(200, {}));
  const e2 = await thrown(C.withHubToken(admin, UID, okCall([]), { store: st, now, sleep, origin: ORIGIN }));
  check("G a refresh answered 401 → revoked too", e2 instanceof C.HubNotConnected && !!st.rows.get(UID)?.revoked_at);
}
{
  // the CRM down on a refresh → 502, the lease given back, nothing revoked
  sent.length = 0;
  const st = memStore();
  st.rows.set(UID, rowOf(tok("at", 8), tok("rt", 8), 1_000));
  crm = (r) => (r.url === `${ORIGIN}/api/mcp/oauth/token` ? json(503, { error: "maintenance" }) : json(200, {}));
  const e = await thrown(C.withHubToken(admin, UID, okCall([]), { store: st, now, sleep, origin: ORIGIN }));
  const row = st.rows.get(UID) as Row;
  check("G the token route answering 5xx → HubUnavailable 502, the lease given back (updated_at ≤ now), nothing revoked",
    e instanceof O.HubUnavailable && e.status === 502 && !row.revoked_at && Date.parse(row.updated_at) <= clock && Box.decryptKey(row.refresh_ciphertext) === tok("rt", 8));
}
{
  // a 401 on the call → one refresh + one retry; a 401 after a fresh token → revoked
  sent.length = 0;
  crm = rotating;
  const st = memStore();
  const stale = tok("at", 9);
  st.rows.set(UID, rowOf(stale, tok("rt", 9), 3_600_000));
  const seen: string[] = [];
  const ans = await C.withHubToken(admin, UID, async (access) => {
    seen.push(access);
    return access === stale ? { status: 401, data: { error: "expired" } } : { status: 200, data: { ok: true } };
  }, { store: st, now, sleep, origin: ORIGIN });
  check("G a call answered 401 with a token not just refreshed → one refresh + one retry with the new token → 200",
    ans.status === 200 && seen.length === 2 && seen[0] === stale && seen[1] === tok("at", 100 + issued) && tokenCalls().length === 1 && !st.rows.get(UID)?.revoked_at);
  sent.length = 0;
  st.rows.set(UID, rowOf(tok("at", 10), tok("rt", 10), 3_600_000));
  const e = await thrown(C.withHubToken(admin, UID, async () => ({ status: 401, data: {} }), { store: st, now, sleep, origin: ORIGIN }));
  check("G a 401 after a fresh token → revoked → HubNotConnected (the CRM switched the person off)",
    e instanceof C.HubNotConnected && e.why === "revoked" && !!st.rows.get(UID)?.revoked_at && tokenCalls().length === 1);
}
{
  // none / revoked / no table / another deploy's ciphertext
  const st = memStore();
  const none = await thrown(C.withHubToken(admin, UID, okCall([]), { store: st, now, sleep, origin: ORIGIN }));
  st.rows.set(UID, rowOf(tok("at", 11), tok("rt", 11), 3_600_000, { revoked_at: new Date(T0).toISOString() }));
  const revoked = await thrown(C.withHubToken(admin, UID, okCall([]), { store: st, now, sleep, origin: ORIGIN }));
  const missing = { ...memStore(), async read() { throw new C.HubTableMissing(); } };
  const notSetUp = await thrown(C.withHubToken(admin, UID, okCall([]), { store: missing as Any, now, sleep, origin: ORIGIN }));
  check("G no row / a revoked row / no table (phase-bw not applied) → HubNotConnected (none · revoked · not set up)",
    none instanceof C.HubNotConnected && none.why === "none" && revoked instanceof C.HubNotConnected && revoked.why === "revoked" && notSetUp instanceof C.HubNotConnected && notSetUp.why === "not set up");
  // another deploy's ciphertext (the dev server on the shared database): not connected HERE, the row untouched
  const keep2 = process.env.ATLAS_KEY_SECRET;
  const foreign = rowOf(tok("at", 12), tok("rt", 12), 10_000);
  process.env.ATLAS_KEY_SECRET = "another-deploys-secret-000000000";
  st.rows.set(UID, { ...foreign });
  sent.length = 0;
  const other = await thrown(C.withHubToken(admin, UID, okCall([]), { store: st, now, sleep, origin: ORIGIN }));
  process.env.ATLAS_KEY_SECRET = keep2;
  const after = st.rows.get(UID) as Row;
  check("G a row this server cannot open (another deploy's secret) → not connected here; never leased, revoked, rewritten or sent",
    other instanceof C.HubNotConnected && other.why === "unreadable" && eq(after, foreign) && tokenCalls().length === 0);
  const state = C.stateOfRow(rowOf(tok("at", 13), tok("rt", 13), 1_000), true) as Any;
  check("G the state a browser sees carries no ciphertext and no token", state.state === "connected" && !("access_ciphertext" in state) && !("refresh_ciphertext" in state) && leaks(state).length === 0);
}
{
  // connect again OVERWRITES the row and revokes NOTHING (Fable 2026-11-01: a revoke that cascades per person + client would
  // kill the new pair — the old token dies by the CRM's 30-day idle limit); Disconnect revokes (best effort) + deletes
  sent.length = 0;
  crm = rotating;
  const st = memStore();
  const oldRt = tok("rt", 14);
  st.rows.set(UID, rowOf(tok("at", 14), oldRt, 3_600_000, { revoked_at: null, last_error: "x" }));
  const nt = { access: tok("at", 15), refresh: tok("rt", 15), expiresAt: new Date(clock + 3_600_000).toISOString(), scope: "trends" };
  const st1 = await C.saveConnection(admin, UID, nt, { store: st, now, origin: ORIGIN });
  const rv = sent.filter((r) => r.url === `${ORIGIN}/api/mcp/oauth/revoke`).map(form);
  const row = st.rows.get(UID) as Row;
  check("G connecting again: NO call to the CRM (the old refresh token is not revoked), the row OVERWRITTEN (new pair, errors cleared)",
    rv.length === 0 && sent.length === 0 && Box.decryptKey(row.refresh_ciphertext) === nt.refresh && Box.decryptKey(row.refresh_ciphertext) !== oldRt && row.last_error === null &&
    row.connected_at === new Date(clock).toISOString() && st1.state === "connected", { revokes: rv.length, sent: sent.length });
  const hc = src("src/lib/trending/hubConnections.ts");
  const saveBody = hc.slice(hc.indexOf("export async function saveConnection"), hc.indexOf("export async function deleteConnection"));
  check("G … saveConnection's source calls no revoke; the module revokes only in deleteConnection (the callback revokes a pair it could not save)",
    !/revokeToken\(/.test(saveBody) && (hc.match(/revokeToken\(/g) ?? []).length === 1 && /revokeToken\(\{ origin, token: tokens\.refresh/.test(src("src/app/api/agency/oauth/callback/route.ts")));
  sent.length = 0;
  const gone = await C.deleteConnection(admin, UID, { store: st, origin: ORIGIN });
  check("G Disconnect: the refresh token revoked at the CRM (best effort), the row deleted",
    gone === true && !st.rows.has(UID) && eq(sent.map((r) => form(r).token), [nt.refresh]));
  crm = () => {
    throw new TypeError("fetch failed");
  };
  st.rows.set(UID, rowOf(tok("at", 16), tok("rt", 16), 3_600_000));
  const gone2 = await C.deleteConnection(admin, UID, { store: st, origin: ORIGIN });
  check("G … the CRM unreachable still disconnects (the revoke is best effort)", gone2 === true && !st.rows.has(UID));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// H. hubCall's mapping
{
  const st = memStore();
  const at = tok("at", 20);
  const lines: string[] = [];
  const deps = { store: st, now, sleep, origin: ORIGIN, log: (l: string) => (lines.push(l), logs.push(l)) };
  const call = { path: "/api/trends", method: "POST", body: { action: "done", id: "-1004285810078:3095" } } as const;
  const answer = async (status: number, data: unknown) => {
    st.rows.set(UID, rowOf(at, tok("rt", 20), 3_600_000));
    sent.length = 0;
    crm = (r) => (r.url.startsWith(`${ORIGIN}/api/trends`) ? json(status, data) : json(200, {}));
    return Hub.hubCall(admin, UID, call as Any, deps);
  };
  const a200 = await answer(200, { ok: true, item: { id: "x" } });
  const h0 = hubCalls()[0];
  check("H the call: POST <origin>/api/trends, Authorization: Bearer <the person's token>, JSON body as sent",
    h0 && h0.method === "POST" && h0.auth === `Bearer ${at}` && h0.type === "application/json" && h0.body === JSON.stringify(call.body), h0 && { ...h0, auth: "…" });
  check("H 2xx → the CRM's answer as is", a200.status === 200 && eq(a200.data, { ok: true, item: { id: "x" } }));
  const long = "y".repeat(400);
  const [a400, a403, a404] = [await answer(400, { error: "Unknown id" }), await answer(403, { error: "Admins only" }), await answer(404, { error: long })];
  check("H 400 / 403 / 404 → the SAME status with the CRM's own { error } (capped at 300)",
    a400.status === 400 && eq(a400.data, { error: "Unknown id" }) && a403.status === 403 && eq(a403.data, { error: "Admins only" }) && a404.status === 404 && (a404.data as Obj).error === long.slice(0, 300));
  const a422 = await answer(422, {});
  check("H a 4xx without words → the status + generic words", a422.status === 422 && eq(a422.data, { error: "Trend Hub refused the call (HTTP 422)." }));
  const a500 = await answer(500, { error: "db down" });
  const a503 = await answer(503, null);
  check("H 5xx → 502 in agency.ts's words (the CRM's text appended)",
    a500.status === 502 && eq(a500.data, { error: "The agency feed's Trend Hub call failed (HTTP 500) — “db down”." }) && a503.status === 502 && eq(a503.data, { error: "The agency feed's Trend Hub call failed (HTTP 503)." }));
  st.rows.set(UID, rowOf(at, tok("rt", 20), 3_600_000));
  crm = (r) => {
    if (r.url.startsWith(`${ORIGIN}/api/trends`)) throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    return json(200, {});
  };
  const t504 = await Hub.hubCall(admin, UID, call as Any, deps);
  crm = (r) => {
    if (r.url.startsWith(`${ORIGIN}/api/trends`)) throw new TypeError("fetch failed");
    return json(200, {});
  };
  const t502 = await Hub.hubCall(admin, UID, call as Any, deps);
  check("H a timeout (15 s) → 504; unreachable → 502 — agency.ts's words",
    t504.status === 504 && eq(t504.data, { error: "The agency feed didn't answer within 15 s." }) && t502.status === 502 && eq(t502.data, { error: "Couldn't reach the agency feed (fetch failed)." }), [t504, t502]);
  const nc = await Hub.hubCall(admin, UID, call as Any, { ...deps, origin: null });
  check("H not configured (no TRENDING_API_URL) → 503 in words, nothing sent", nc.status === 503 && eq(nc.data, { error: Hub.HUB_NOT_CONFIGURED }));
  check("H the audit: one line per call — trend hub: <user> <path> <action> → <status> (no body, no token)",
    lines.length === 10 && lines[0] === `trend hub: ${UID} /api/trends done → 200` && lines[1] === `trend hub: ${UID} /api/trends done → 400` &&
    lines.includes(`trend hub: ${UID} /api/trends done → 504 timeout`) && lines.every((l) => !l.includes("-1004285810078") && leaks(l).length === 0), lines);
  check("H the mapping is pure and in one place (mapHubAnswer): a 401 can only mean the connection → 428",
    eq(Hub.mapHubAnswer({ status: 401, data: {} }), { status: 428, data: { error: Calls.HUB_NO_CONNECTION.error, code: "no_hub_connection" } }));
  const everything = [a200, a400, a403, a404, a422, a500, a503, t504, t502, nc];
  check("H no answer carries token text", everything.every((a) => leaks(a).length === 0));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// I. the allow-list
{
  const A = Calls.HUB_ACTIONS as Record<string, readonly string[]>;
  const CONTRACT: Record<string, string[]> = {
    "/api/trends": ["done", "undone", "doneModel", "tag", "assign", "delete", "detectModels", "createTag", "renameTag", "recolorTag", "deleteTag"],
    "/api/trends/profiles": ["add", "delete", "note", "assignModels", "watch", "retry", "doneModel", "scrapeHighlight"],
    "/api/trends/account-types": ["createType", "renameType", "addAccount", "removeMember", "assign", "setModels", "setOrder", "createPersonal", "deletePersonal", "follow", "setNote"],
    "/api/trends/model-briefs": ["brief", "star", "typeNote", "example", "type", "addOther", "editOther"],
  };
  check("I the four paths, exactly the contract's", eq(Object.keys(A).sort(), Object.keys(CONTRACT).sort()));
  for (const [path, actions] of Object.entries(CONTRACT)) {
    const took = actions.filter((action) => Calls.checkHubCall({ path, body: { action, id: "abc" } }).ok);
    check(`I ${path}: every contract §2 action accepted (${actions.length}) and nothing more`, took.length === actions.length && eq([...A[path]].sort(), [...actions].sort()), { took, list: A[path] });
  }
  const no = (v: unknown) => {
    const r = Calls.checkHubCall(v) as Any;
    return r.ok === false && r.error === "Not a Trend Hub call this app makes.";
  };
  check('I list "track" refused (Others To Track — never from Ascensus Lab)', no({ path: "/api/trends/profiles", body: { action: "add", input: "@x", list: "track" } }));
  check("I an unknown action refused", no({ path: "/api/trends", body: { action: "purgeEverything" } }) && no({ path: "/api/trends", body: {} }));
  check("I the wrong path for an action refused (createType on /api/trends, done on /profiles, brief on /account-types)",
    no({ path: "/api/trends", body: { action: "createType", team: "US", name: "x" } }) && no({ path: "/api/trends/profiles", body: { action: "done", id: "x" } }) && no({ path: "/api/trends/account-types", body: { action: "brief", text: "x" } }));
  const put = Calls.checkHubCall({ path: "/api/trends", method: "PUT", body: { links: ["https://www.instagram.com/reel/DAbc/"], team: "US", note: "x" } }) as Any;
  check("I PUT { links, team?, note? } on /api/trends taken (add by link); a single link taken", put.ok && put.call.method === "PUT" && Calls.checkHubCall({ path: "/api/trends", method: "put", body: { links: "https://x.example/r" } }).ok);
  check("I PUT anywhere else, PUT with an action, PUT without links, GET / PATCH / DELETE refused",
    no({ path: "/api/trends/profiles", method: "PUT", body: { links: ["x"] } }) && no({ path: "/api/trends", method: "PUT", body: { links: ["x"], action: "done" } }) &&
    no({ path: "/api/trends", method: "PUT", body: { links: [] } }) && ["GET", "PATCH", "DELETE"].every((m) => no({ path: "/api/trends", method: m, body: { action: "done", id: "x" } })));
  const big = { path: "/api/trends", body: { action: "tag", ids: ["a"], add: ["t"], note: "z".repeat(16 * 1024) } };
  check("I a body over 16 KB refused; one just under taken", no(big) && Calls.checkHubCall({ path: "/api/trends", body: { action: "tag", ids: ["a"], note: "z".repeat(16 * 1024 - 60) } }).ok);
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `id-${i}`);
  check("I ids ≤ 200 (201 refused; not a list of strings refused)", Calls.checkHubCall({ path: "/api/trends", body: { action: "done", ids: ids(200) } }).ok && no({ path: "/api/trends", body: { action: "done", ids: ids(201) } }) &&
    no({ path: "/api/trends", body: { action: "done", ids: "a,b" } }) && no({ path: "/api/trends", body: { action: "done", ids: [1, 2] } }));
  check("I id / typeId / model / market: strings of 1–200 (a number, empty, 201 characters refused)",
    no({ path: "/api/trends", body: { action: "done", id: 42 } }) && no({ path: "/api/trends", body: { action: "done", id: "" } }) && no({ path: "/api/trends/account-types", body: { action: "renameType", typeId: "t".repeat(201), name: "x" } }) &&
    no({ path: "/api/trends/model-briefs", body: { action: "brief", market: 1, model: "valentine", text: "x" } }) && Calls.checkHubCall({ path: "/api/trends/model-briefs", body: { action: "brief", market: "FR", model: "valentine", text: "x" } }).ok);
  const unk = Calls.checkHubCall({ path: "/api/trends", body: { action: "done", id: "x", somethingNew: { deep: true } } }) as Any;
  check("I an unknown FIELD is not refused, and the body goes as sent (nothing rewritten)", unk.ok && eq(unk.call.body, { action: "done", id: "x", somethingNew: { deep: true } }));
  check("I not a path of the contract / not an object / no body → refused", no({ path: "/api/v1/trending", body: { action: "done" } }) && no({ path: "/api/trends/../admin", body: { action: "done" } }) && no(null) && no("x") && no({ path: "/api/trends" }));
  check("I the audit's action word: the body's action, a PUT = add", Calls.hubActionOf({ method: "POST", body: { action: "tag" } }) === "tag" && Calls.hubActionOf({ method: "PUT", body: { links: [] } }) === "add");
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// J. markTrend — the lightbox's Done / Retire
{
  const ELENA = "22222222-2222-4222-8222-222222222222";
  const ID = "-1004285810078:3095";
  const item = (over: Obj = {}): Any => ({
    id: ID, type: "reel", network: "instagram", country: "US", status: "todo", author_handle: "@maker", original_url: "https://www.instagram.com/reel/DAbcdef123/",
    caption: null, tags: [], model: null, models: ["Elena"], models_done: ["Anna"], added_by: { id: "Adam", name: "Adam" },
    created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z", media: [{ kind: "video", url: "https://x.example/a.mp4" }], source: "telegram", ...over,
  });
  type Log = { base: string[]; hub: Obj[]; marks: string[]; rows: Obj[] };
  const world = (connected: boolean, hubAnswer: (c: Obj) => { status: number; data: unknown } = () => ({ status: 200, data: { ok: true } }), it: Any = item()) => {
    const log: Log = { base: [], hub: [], marks: [], rows: [] };
    const base: Any = {
      kind: "agency",
      async get(id: string) { return id === ID ? it : null; },
      async setStatus(id: string, s: string) { log.base.push(`setStatus ${id} ${s}`); return "ok"; },
      async setModelsDone(id: string, names: string[]) { log.base.push(`setModelsDone ${id} ${JSON.stringify(names)}`); return "ok"; },
    };
    const marks: Any = {
      async read() { return []; },
      async upsert(row: Any) { log.marks.push(`upsert ${row.source_key} ${row.character_id}`); return { ...row, marked_at: "2026-11-01T15:00:00Z" }; },
      async remove(_u: string, key: string, cid: string) { log.marks.push(`remove ${key} ${cid}`); return true; },
      async characters() { return [{ id: ELENA, name: "Elena/Valentine", agency_names: ["elena"] }]; },
    };
    const deps: Any = {
      source: () => base,
      marks,
      markDone,
      connected: async () => connected,
      hub: async (_uid: string, call: Any) => { log.hub.push(call); return hubAnswer(call.body); },
      optimistic: async (id: string, patch: Obj) => { log.rows.push({ id, ...patch }); },
    };
    return { deps, log };
  };
  {
    const { deps, log } = world(true);
    const r = await Hub.markTrend(deps, UID, { id: ID, action: "retire" });
    check("J connected · Retire → POST /api/trends { action: \"done\", id } as the person; the app's PATCH NOT called; the stored row written ahead of the webhook",
      eq(log.hub, [{ path: "/api/trends", method: "POST", body: { action: "done", id: ID } }]) && log.base.length === 0 && eq(log.rows, [{ id: ID, status: "done" }]) && eq(r, { ok: true, result: "ok", via: "hub" }), { log, r });
  }
  {
    const { deps, log } = world(true);
    await Hub.markTrend(deps, UID, { id: ID, action: "unretire" });
    check("J connected · Unretire → { action: \"undone\", id }", eq(log.hub.map((c) => c.body), [{ action: "undone", id: ID }]) && log.base.length === 0 && eq(log.rows, [{ id: ID, status: "todo" }]));
  }
  {
    const { deps, log } = world(true);
    const r = (await Hub.markTrend(deps, UID, { id: ID, action: "done", character_id: ELENA })) as Any;
    check("J connected · Done for a character → { action: \"doneModel\", id, model: the agency name as marks.ts resolves it (the item's spelling), done: true }",
      eq(log.hub.map((c) => c.body), [{ action: "doneModel", id: ID, model: "Elena", done: true }]) && log.base.length === 0, log);
    check("J … OUR mark written as today (source_marks, the post key), the row's models_done written ahead, the answer as today + via",
      eq(log.marks, [`upsert post:instagram:DAbcdef123 ${ELENA}`]) && eq(log.rows, [{ id: ID, models_done: ["Anna", "Elena"] }]) && r.ok === true && r.mark?.character_id === ELENA &&
      r.agency?.result === "ok" && r.agency?.name === "Elena" && r.via === "hub", r);
  }
  {
    const { deps, log } = world(true, undefined, item({ models_done: ["Anna", "Elena"] }));
    await Hub.markTrend(deps, UID, { id: ID, action: "undo", character_id: ELENA });
    check("J connected · Undo → { action: \"doneModel\", …, done: false }; our mark removed (every key of the item)",
      eq(log.hub.map((c) => c.body), [{ action: "doneModel", id: ID, model: "Elena", done: false }]) && log.marks.length === 2 && log.marks.every((m) => m.startsWith("remove ")) && log.base.length === 0, log);
  }
  {
    const { deps, log } = world(false);
    const r1 = await Hub.markTrend(deps, UID, { id: ID, action: "retire" });
    const r2 = (await Hub.markTrend(deps, UID, { id: ID, action: "done", character_id: ELENA })) as Any;
    check("J NOT connected → exactly today's path: the app's setStatus / setModelsDone, no Trend Hub call, no row written here, our mark written",
      log.hub.length === 0 && eq(log.base, [`setStatus ${ID} done`, `setModelsDone ${ID} ["Anna","Elena"]`]) && log.rows.length === 0 &&
      eq(log.marks, [`upsert post:instagram:DAbcdef123 ${ELENA}`]) && eq(r1, { ok: true, result: "ok", via: "app" }) && r2.via === "app" && r2.agency?.result === "ok", { log, r1, r2 });
  }
  {
    const { deps, log } = world(true, () => ({ status: 428, data: { error: "x", code: "no_hub_connection" } }));
    const r = await Hub.markTrend(deps, UID, { id: ID, action: "retire" });
    const r2 = (await Hub.markTrend(deps, UID, { id: ID, action: "done", character_id: ELENA })) as Any;
    check("J connected, but the connection went meanwhile (428) → today's path, never a 428 from the mark route",
      eq(r, { ok: true, result: "ok", via: "app" }) && log.base.includes(`setStatus ${ID} done`) && log.base.includes(`setModelsDone ${ID} ["Anna","Elena"]`) && r2.via === "app" && log.rows.length === 0, { r, r2, log });
  }
  {
    const { deps, log } = world(true, () => ({ status: 403, data: { error: "Outside your market" } }));
    const e = await thrown(Hub.markTrend(deps, UID, { id: ID, action: "retire" }));
    const r = (await Hub.markTrend(deps, UID, { id: ID, action: "done", character_id: ELENA })) as Any;
    check("J Trend Hub refuses (403) → Retire answers 403 with the CRM's words; Done keeps our mark and says the refusal in `agency` (as today)",
      e instanceof TrendingSourceError && e.status === 403 && e.message === "Outside your market" && r.agency?.result === "refused" && r.agency?.error === "Outside your market" &&
      log.marks.length === 1 && log.base.length === 0 && log.rows.length === 0, { e: e?.message, r });
  }
  {
    const { deps, log } = world(true);
    deps.connected = async () => { throw new Error("db down"); };
    const r = await Hub.markTrend(deps, UID, { id: ID, action: "retire" });
    check("J the connection check failing reads as not connected → today's path", eq(r, { ok: true, result: "ok", via: "app" }) && log.hub.length === 0);
  }
  const route = src("src/app/api/trending/mark/route.ts");
  check("J the mark route wires markTrend: isHubConnected, hubCall, the store's row writer only in store mode; no 428 of its own",
    /markTrend\(/.test(route) && /isHubConnected\(admin, uid\)/.test(route) && /hubCall\(admin, uid, call\)/.test(route) && /usesStore\(\) \? storedRowWriter\(admin\) : null/.test(route) && !/428/.test(route.replace(/^\/\/.*$/gm, "")));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// K. the Settings box (ST1, 2026-11-05 — on Costs before)
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
{
  const BoxMod = await import("@/components/costs/HubConnectBox");
  type Comp = (p: Any) => ReactElement | null;
  // SR1 REPIN (2026-12-15): HubConnectBoxView / HubConnectBox → HubCard (pure on the HubBox) — the section, its id and its own
  // scroll went with the old column of boxes (the frame mounts Settings › Connections for #connect and #hub)
  const Card = named<Comp>(BoxMod, "HubCard");
  const COPY = named<Any>(BoxMod, "HUB_COPY");
  const readHubNotice = named<(s: string) => Any>(BoxMod, "readHubNotice");
  const html = (el: ReactElement) => renderToStaticMarkup(el);
  const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
  const hubOf = (st: Any, notice: Any = null, busy = false) => ({ st, notice, busy, disconnect: () => {} });
  const card = (st: Any, notice: Any = null, busy = false) => html(h(Card, { hub: hubOf(st, notice, busy) }));
  const none = card({ state: "none", configured: true });
  check("K the card: the Connections card frame (sx-panel se-card), the icon tile, the name \"Trend Hub\"",
    /^<div class="sx-panel se-card" data-hub-box="true"><div class="se-chead"><span class="se-tile" aria-hidden="true"><svg/.test(none) && /<span class="se-cname">Trend Hub<\/span>/.test(none), none.slice(0, 300));
  // ST1 REPIN: the sign-in comes back to Settings (return=/settings%23hub); SR1 REPIN: the one line says what connecting does
  check("K Not connected: a grey dot + \"Not connected · your Trending edits go to the agency CRM under your name\" + a black \"Connect\" — a plain link to /api/agency/oauth/start?return=/settings%23hub",
    /data-hub-state="none"[^>]*><i class="se-dot"><\/i><span>Not connected · your Trending edits go to the agency CRM under your name<\/span>/.test(none) &&
    /<a class="se-btn pri" href="\/api\/agency\/oauth\/start\?return=\/settings%23hub" data-hub-connect="true">Connect<\/a>/.test(none) && !/data-hub-disconnect/.test(none), plain(none));
  const on = card({ state: "connected", configured: true, connected_at: "2026-11-01T14:40:00Z", last_used_at: null });
  check("K Connected: a green dot + \"Connected since 1 November 2026\" + a quiet red Disconnect (a button, confirmed — useHubBox), no Connect",
    /data-hub-state="connected"><i class="se-dot green"><\/i><span class="se-ink">Connected since 1 November 2026<\/span>/.test(on) && /<button type="button" class="se-btn danger" data-hub-disconnect="true">Disconnect<\/button>/.test(on) &&
    !/data-hub-connect/.test(on) && /danger: true/.test(src("src/components/costs/HubConnectBox.tsx")), plain(on));
  const rev = card({ state: "revoked", configured: true, connected_at: "2026-10-01T00:00:00Z", revoked_at: "2026-11-01T00:00:00Z", last_error: "x" });
  check("K Revoked: an amber dot + \"The connection expired — connect again\" + Connect", /data-hub-state="revoked"><i class="se-dot amber"><\/i><span>The connection expired — connect again</.test(rev) && /data-hub-connect/.test(rev) && !/data-hub-disconnect/.test(rev));
  const notices = (["connected", "denied", "failed"] as const).map((n) => card({ state: n === "connected" ? "connected" : "none", configured: true, connected_at: "2026-11-01T14:40:00Z" }, n));
  check("K the three notices after the sign-in, one line each under the head (denied / failed in the refusal colour)",
    /<p class="se-notice" role="status" data-hub-notice="connected">Connected\.<\/p>/.test(notices[0]) &&
    /<p class="se-notice bad" role="status" data-hub-notice="denied">Trend Hub said no: your CRM account has no Ascensus Lab access — ask Adam\.<\/p>/.test(notices[1]) &&
    /<p class="se-notice bad" role="status" data-hub-notice="failed">The connection failed — try again\.<\/p>/.test(notices[2]), notices.map(plain));
  check("K the phone: the same card (the frame's CSS sizes it — no phone markup of its own)", !/phone|cp-/.test(src("src/components/costs/HubConnectBox.tsx").replace(/^\s*\/\/.*$/gm, "")) && /data-hub-notice="failed"/.test(card({ state: "none", configured: true }, "failed")));
  const loading = card(null);
  const nc = card({ state: "none", configured: false });
  const nsu = card({ state: "none", configured: true, notSetUp: "the Trend Hub connections table is missing — run supabase/phase-bw-agency-connections.sql" });
  const unread = card({ state: "none", error: true });
  const busy = card({ state: "connected", configured: true, connected_at: "2026-11-01T14:40:00Z" }, null, true);
  check("K loading → \"Loading…\", no button; not configured / not set up / unread → the words on the state line, no button; Disconnect disabled while busy",
    /data-hub-state="loading"[^>]*><i class="se-dot"><\/i><span>Loading…</.test(loading) && !/se-btn/.test(loading) && /Trend Hub is not configured on this server\./.test(nc) && !/se-btn/.test(nc) &&
    /phase-bw-agency-connections\.sql/.test(nsu) && !/se-btn/.test(nsu) && /Could not read the connection — reload the page\./.test(unread) && !/se-btn/.test(unread) &&
    /<button type="button" class="se-btn danger" disabled="" data-hub-disconnect="true">/.test(busy));
  check("K readHubNotice: ?hub=connected | denied | failed read and taken off (the rest kept); an unknown value taken off, no notice",
    eq(readHubNotice("?hub=connected"), { notice: "connected", search: "" }) && eq(readHubNotice("?a=1&hub=denied"), { notice: "denied", search: "?a=1" }) &&
    eq(readHubNotice("?hub=evil"), { notice: null, search: "" }) && eq(readHubNotice("?a=1"), { notice: null, search: "?a=1" }) && COPY.notices.failed === "The connection failed — try again.");
  // ST1 REPIN (2026-11-05): the box moved from CostsNext to SettingsPage (the same two layouts, one useHubBox() held by the page);
  // Costs mounts it no more. SR1 REPIN (2026-12-15): Settings › Connections holds the one useHubBox() and draws the card under
  // the Claude connector's; the frame opens Connections for #connect and #hub (the sign-in's way back, the 428's link)
  const sectionSrc = src("src/components/settings/ConnectionsSection.tsx");
  const costs = src("src/components/costs/CostsNext.tsx");
  const SP = await import("@/components/settings/SettingsPage");
  const sectionOf = named<(hash: string, seat: Any) => string | null>(SP, "sectionOf");
  check("K Settings › Connections: the card under the Claude connector's, one useHubBox() held by the section; #hub and #connect open it for every seat; CostsNext mounts no box",
    /<ConnectCard st=\{conn\.st\} notSetUp=\{conn\.notSetUp\} take=\{conn\.take\} \/>\n\s*<HubCard hub=\{hub\} \/>/.test(sectionSrc) && (sectionSrc.match(/useHubBox\(\)/g) ?? []).length === 1 &&
    !/useHubBox\(\)/.test(src("src/components/settings/SettingsPage.tsx")) && sectionOf("#hub", { role: "manager", mode: true }) === "connect" && sectionOf("#connect", { role: "owner", mode: false }) === "connect" &&
    !/<HubConnectBox|<HubCard|useHubBox\(\)|<ConnectBox|<ConnectCard/.test(costs));
  const css = src("src/components/settings/settings.css");
  check("K settings.css: the card's rules on the Hairline tokens (the refusal in --m-red), the Connect link drawn as the black button",
    /\.se-card\{/.test(css) && /\.se-notice\.bad\{color:var\(--m-red\)\}/.test(css) && /\.se-btn\.pri\{[^}]*background:var\(--m-btn\)/.test(css) && !/#[0-9a-f]{3,6}\b/i.test(css));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// L. the 428 words, the routes, the migration
{
  const TM = await import("@/components/trending/trendingModel");
  const TR_COPY = named<Any>(TM, "TR_COPY");
  const hubRefusalToast = named<(e: unknown) => Any>(TM, "hubRefusalToast");
  const e428 = Object.assign(new Error(Calls.HUB_NO_CONNECTION.error), { status: 428, code: "no_hub_connection" });
  // ST1 REPIN (2026-11-05): the words and the toast's action point at Settings (the box moved there)
  check("L the 428 words: \"Connect your CRM account on Settings to edit Trend Hub.\" — the toast's action \"Settings\" → /settings#hub",
    TR_COPY.hubConnect === "Connect your CRM account on Settings to edit Trend Hub." && eq(hubRefusalToast(e428), { title: TR_COPY.hubConnect, action: { label: "Settings", href: "/settings#hub" } }));
  check("L another refusal (a 403, a 428 of another kind) → not this toast",
    hubRefusalToast(Object.assign(new Error("x"), { status: 403 })) === null && hubRefusalToast(Object.assign(new Error("x"), { status: 428, code: "no_atlas_key" })) === null && hubRefusalToast(null) === null);
  const ucd = src("src/components/trending/copy/useCopyData.ts");
  check("L useCopyData: a refusal carries the route's `code`; toastHubRefusal toasts the words with the Settings link; markReel routes a failure through it",
    /\.\.\.\(typeof code === "string" \? \{ code \} : \{\}\)/.test(ucd) && /export function toastHubRefusal\(/.test(ucd) && /action: \{ label: t\.action\.label, run: \(\) => window\.location\.assign\(t\.action\.href\) \}/.test(ucd) && /toastHubRefusal\(e\);/.test(ucd));
  const start = src("src/app/api/agency/oauth/start/route.ts");
  const cb = src("src/app/api/agency/oauth/callback/route.ts");
  // TM1 (2026-11-04) repin: the seal and the bind name the PERSON (user.actorId — a connection is never the account's)
  check("L start: session first; ONE cookie rs_hub_oauth — httpOnly, Secure in production, SameSite=Lax, Path=/api/agency/oauth, 10 minutes — sealed with the key secret",
    // HA1 REPIN (2026-11-28): the seal gains `silent: true` for the auto-link's try only — a button connect seals exactly as before
    /requireActiveUser\(\)/.test(start) && /encryptKey\(JSON\.stringify\(\{ state: p\.state, verifier: p\.verifier, returnTo, at: Date\.now\(\), uid: user\.actorId, \.\.\.\(silent \? \{ silent: true \} : \{\}\) \}\)\)/.test(start) &&
    /httpOnly: true,\s*secure: process\.env\.NODE_ENV === "production",\s*sameSite: "lax",\s*path: HUB_OAUTH_COOKIE_PATH,\s*maxAge: HUB_OAUTH_TTL_S/.test(start) &&
    O.HUB_OAUTH_COOKIE === "rs_hub_oauth" && O.HUB_OAUTH_COOKIE_PATH === "/api/agency/oauth" && O.HUB_OAUTH_TTL_S === 600);
  // ST1 REPIN: no session → /login?next=/settings (the box is on Settings); a sign-in without its cookie → /settings#hub
  check("L callback: no session → 302 /login?next=/settings; the cookie cleared on every answer (single use) and bound to the user who started; state + iss checked; the code exchanged; a pair that cannot be saved revoked; ?hub=<notice>",
    /if \(refusal\.status === 401\) return to\("\/login\?next=\/settings"\)/.test(cb) && /const returnTo = sealed\?\.returnTo \?\? "\/settings#hub";/.test(cb) && !/\/credits/.test(cb) && /maxAge: 0/.test(cb) && /if \(sealed\.uid !== user\.actorId\) return back\("failed"/.test(cb) &&
    /readCallbackQuery\(req\.nextUrl\.searchParams, \{ state: sealed\.state, iss: origin \}\)/.test(cb) &&
    /exchangeCode\(\{ origin, code: q\.code, verifier: sealed\.verifier \}\)/.test(cb) && /saveConnection\(/.test(cb) && /revokeToken\(\{ origin, token: tokens\.refresh/.test(cb) &&
    /NextResponse\.redirect\(`\$\{base\(req\)\}\$\{path\}`, 302\)/.test(cb));
  check("L no route logs a code, a verifier or a token (the log lines name the user, the notice and the reason only)",
    [start, cb, src("src/app/api/trending/hub/route.ts"), src("src/app/api/agency/oauth/disconnect/route.ts")].every((s) => !/console\.\w+\([^)]*(q\.code|verifier|tokens\.|access\b)/.test(s)));
  const hubRoute = src("src/app/api/trending/hub/route.ts");
  check("L POST /api/trending/hub: session, checkHubCall (400 in its words), hubCall's { status, data } answered as is",
    /requireActiveUser\(\)/.test(hubRoute) && /checkHubCall\(/.test(hubRoute) && /\{ status: 400 \}/.test(hubRoute) && /NextResponse\.json\(a\.data, \{ status: a\.status/.test(hubRoute));
  const sql = src("supabase/phase-bw-agency-connections.sql");
  check("L phase-bw: the review header; agency_connections with the brief's columns; RLS on, zero policies, service role only; one transaction, idempotent",
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on \"apply\".\n") && /^-- \(PITR is OFF on the project: confirm a backup in the dashboard first\.\)/m.test(sql) &&
    /create table if not exists public\.agency_connections \(/.test(sql) && /user_id\s+uuid primary key references auth\.users \(id\) on delete cascade/.test(sql) &&
    ["access_ciphertext  text not null", "refresh_ciphertext text not null", "expires_at         timestamptz not null", "scope              text not null default 'trends'",
      "connected_at       timestamptz not null default now()", "updated_at         timestamptz not null default now()", "last_used_at       timestamptz", "last_error         text", "revoked_at         timestamptz"].every((c) => sql.includes(c)) &&
    /alter table public\.agency_connections enable row level security;/.test(sql) && !/create policy/i.test(sql) && /revoke all on public\.agency_connections from anon, authenticated;/.test(sql) &&
    /grant all on public\.agency_connections to service_role;/.test(sql) && /^begin;$/m.test(sql) && /^commit;$/m.test(sql) && !/\bdrop\b/i.test(sql.replace(/^--.*$/gm, "")));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// M. the auto-link (HA1, 2026-11-28 — src/lib/trending/hubAuto.ts; docs/changes/2026-11-28-hub-auto-link.md)
{
  const A = await import("@/lib/trending/hubAuto");
  const DAY = 86_400;
  // ── the cookie ──
  check("M rs_hub_auto: connected 30 days · tried 1 day · tried 7 days (the CRM's no) · off 365 days",
    A.HUB_AUTO_COOKIE === "rs_hub_auto" && eq(A.HUB_AUTO, { connected: { value: "connected", maxAge: 30 * DAY }, tried: { value: "tried", maxAge: DAY }, triedWeek: { value: "tried", maxAge: 7 * DAY }, off: { value: "off", maxAge: 365 * DAY } }));
  check("M the cookie: Path=/, httpOnly, SameSite=Lax, Secure in production only",
    eq(A.hubAutoCookie("off", true), { name: "rs_hub_auto", value: "off", httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 365 * DAY }) &&
    A.hubAutoCookie("tried", false).secure === false);
  check("M safeReturnTo moved to the edge-safe hubAuto.ts, unchanged: hubOauth re-exports the SAME function and default",
    O.safeReturnTo === A.safeReturnTo && O.HUB_RETURN_DEFAULT === A.HUB_RETURN_DEFAULT && A.HUB_RETURN_DEFAULT === "/settings#hub");
  const hubAutoSrc = src("src/lib/trending/hubAuto.ts");
  check("M hubAuto.ts imports nothing (the edge middleware loads it — no node:*, no server module)", !/^import /m.test(hubAutoSrc) && !/require\(/.test(hubAutoSrc));

  // ── the middleware's rule (pure) ──
  const DOC: Record<string, string> = { "sec-fetch-dest": "document", "sec-fetch-mode": "navigate", "sec-fetch-site": "none" };
  const ask = (over: Partial<import("@/lib/trending/hubAuto").AutoLinkAsk> & { headers?: Record<string, string> } = {}) => {
    const h = over.headers ?? DOC;
    return A.autoLinkTarget({ method: "GET", pathname: "/feed", search: "", signedIn: true, hasCookie: false, header: (n) => h[n.toLowerCase()] ?? null, ...over });
  };
  check("M a signed-in document load with no cookie → the start, silent, back to the page (path + query)",
    ask() === "/api/agency/oauth/start?silent=1&return=%2Ffeed" &&
    ask({ pathname: "/trending", search: "?view=types&q=a%20b" }) === `/api/agency/oauth/start?silent=1&return=${encodeURIComponent("/trending?view=types&q=a%20b")}` &&
    ask({ headers: { "sec-fetch-mode": "navigate" } }) === "/api/agency/oauth/start?silent=1&return=%2Ffeed", [ask(), ask({ headers: { "sec-fetch-mode": "navigate" } })]);
  const noes: [string, string | null][] = [
    ["no Sec-Fetch header (curl, a script)", ask({ headers: {} })],
    ["an iframe", ask({ headers: { "sec-fetch-dest": "iframe", "sec-fetch-mode": "navigate" } })],
    ["an embed", ask({ headers: { "sec-fetch-dest": "embed", "sec-fetch-mode": "no-cors" } })],
    ["a fetch (dest empty)", ask({ headers: { "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" } })],
    ["an RSC fetch (RSC: 1)", ask({ headers: { ...DOC, rsc: "1" } })],
    ["a router prefetch", ask({ headers: { ...DOC, "next-router-prefetch": "1" } })],
    ["a router state tree", ask({ headers: { ...DOC, "next-router-state-tree": "%5B%5D" } })],
    ["a middleware prefetch", ask({ headers: { ...DOC, "x-middleware-prefetch": "1" } })],
    ["?_rsc=", ask({ search: "?_rsc=abc" })],
    ["Sec-Purpose: prefetch", ask({ headers: { ...DOC, "sec-purpose": "prefetch" } })],
    ["Sec-Purpose: prefetch;prerender", ask({ headers: { ...DOC, "sec-purpose": "prefetch;prerender" } })],
    ["Purpose: prefetch", ask({ headers: { ...DOC, purpose: "prefetch" } })],
    ["/api", ask({ pathname: "/api/agency/connection" })],
    ["/login", ask({ pathname: "/login" })],
    ["/signup", ask({ pathname: "/signup" })],
    ["/auth/callback", ask({ pathname: "/auth/callback" })],
    ["/reset", ask({ pathname: "/reset" })],
    ["/welcome", ask({ pathname: "/welcome" })],
    ["/_next", ask({ pathname: "/_next/data/x.json" })],
    ["/.well-known", ask({ pathname: "/.well-known/security.txt" })],
    ["a file (robots.txt)", ask({ pathname: "/robots.txt" })],
    ["a file (manifest)", ask({ pathname: "/manifest.webmanifest" })],
    ["a POST", ask({ method: "POST" })],
    ["a HEAD", ask({ method: "HEAD" })],
    ["the cookie present (tried)", ask({ hasCookie: true })],
    ["no session", ask({ signedIn: false })],
    ["a //path", ask({ pathname: "//evil.example/x" })],
    ["a path over 512", ask({ pathname: `/${"a".repeat(600)}` })],
  ];
  check("M never: no Sec-Fetch, an iframe / embed / fetch, RSC / router / prefetch / prerender, /api, the auth pages, /_next, a file, a POST / HEAD, the cookie present, no session, an unsafe path",
    noes.every(([, v]) => v === null), noes.filter(([, v]) => v !== null).map(([n]) => n));

  // ── the golden Supabase: auth (JWKS + refresh) and the two tables the routes read ──
  const UIDP = "22222222-2222-4222-8222-222222222222"; // the person
  const TEAM = "33333333-3333-4333-8333-333333333333"; // the account they work in (a member)
  const EMAIL = "Person@Example.COM";
  const kp = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const db = {
    conn: null as Obj | null,
    connDown: false,
    connReads: 0,
    upserts: [] as Obj[],
    profile: { is_active: true, username: "person", account_id: TEAM } as Obj,
    refreshes: 0,
    refreshed: null as Obj | null,
  };
  const b64u = (v: string | Buffer) => Buffer.from(v).toString("base64url");
  const jwtFor = (expS: number) => {
    const head = b64u(JSON.stringify({ alg: "ES256", kid: "golden-kid", typ: "JWT" }));
    const body = b64u(JSON.stringify({ sub: UIDP, email: EMAIL, aud: "authenticated", role: "authenticated", iat: expS - 3600, exp: expS, session_id: "golden-session" }));
    return `${head}.${body}.${b64u(signWith("sha256", Buffer.from(`${head}.${body}`), { key: kp.privateKey, dsaEncoding: "ieee-p1363" }))}`;
  };
  const sessionOf = (expS: number, refresh: string) => ({
    access_token: jwtFor(expS), refresh_token: refresh, expires_at: expS, expires_in: Math.max(0, expS - Math.floor(Date.now() / 1000)), token_type: "bearer",
    user: { id: UIDP, email: EMAIL, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-11-01T00:00:00Z" },
  });
  const COOKIE = "sb-golden-project-auth-token";
  const sessionCookie = (expS: number, refresh = "golden-refresh-1") => `${COOKIE}=base64-${b64u(JSON.stringify(sessionOf(expS, refresh)))}`;
  supa = (r) => {
    const u = new URL(r.url);
    if (u.pathname === "/auth/v1/.well-known/jwks.json") return json(200, { keys: [{ ...kp.publicKey.export({ format: "jwk" }), kid: "golden-kid", alg: "ES256", use: "sig" }] });
    if (u.pathname === "/auth/v1/token") {
      db.refreshes++;
      return json(200, db.refreshed);
    }
    const table = u.pathname.replace(/^\/rest\/v1\//, "");
    if (table === "agency_connections") {
      if (r.method === "GET") db.connReads++;
      if (db.connDown) return json(500, { code: "XX000", message: "the database is down (golden)" });
      if (r.method === "GET") return json(200, db.conn ? [db.conn] : []);
      if (r.method === "POST") {
        const row = JSON.parse(r.body) as Obj;
        db.upserts.push(row);
        db.conn = row;
        return new Response(null, { status: 201 });
      }
      if (r.method === "DELETE") {
        const had = db.conn;
        db.conn = null;
        return json(200, had ? [{ user_id: had.user_id }] : []);
      }
    }
    if (table === "profiles") return json(200, [db.profile]);
    if (r.method === "GET") return json(200, []); // account_members, account_file_owners
    throw new Error(`the golden Supabase has no route for ${r.method} ${u.pathname}`);
  };

  // ── the real middleware on a signed session ──
  const { NextRequest } = await import("next/server");
  const { middleware } = await import("@/middleware");
  const nowS = () => Math.floor(Date.now() / 1000);
  const mw = async (path: string, headers: Record<string, string>, cookies: string[], method = "GET") => {
    const res = await middleware(new NextRequest(`https://www.ascensuslab.com${path}`, { method, headers: { ...headers, ...(cookies.length ? { cookie: cookies.join("; ") } : {}) } }));
    return { status: res.status, loc: res.headers.get("location"), next: res.headers.get("x-middleware-next"), cache: res.headers.get("cache-control"), res };
  };
  const live = sessionCookie(nowS() + 3600);
  const page = await mw("/feed?x=1", DOC, [live]);
  check("M middleware: a signed-in document load with no rs_hub_auto → 302 /api/agency/oauth/start?silent=1&return=/feed?x=1 (no-store)",
    page.status === 302 && page.loc === "https://www.ascensuslab.com/api/agency/oauth/start?silent=1&return=%2Ffeed%3Fx%3D1" && page.cache === "no-store", { status: page.status, loc: page.loc });
  const served = await Promise.all([
    mw("/feed", DOC, [live, "rs_hub_auto=tried"]),
    mw("/feed", DOC, [live, "rs_hub_auto=off"]),
    mw("/feed", { rsc: "1", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" }, [live]),
    mw("/feed", { ...DOC, "sec-purpose": "prefetch" }, [live]),
    mw("/api/agency/connection", DOC, [live]),
    mw("/login", DOC, [live]),
  ]);
  check("M middleware: served as before — the cookie present (tried / off), an RSC fetch, a prefetch, an /api GET, /login",
    served.every((r) => r.status === 200 && r.next === "1"), served.map((r) => [r.status, r.loc]));
  const anon = await mw("/feed", DOC, []);
  check("M middleware: no session → /login as before (the auto-link needs a session)", anon.status === 307 && new URL(anon.loc ?? "x:").pathname === "/login", { status: anon.status, loc: anon.loc });
  db.refreshed = sessionOf(nowS() + 3600, "golden-refresh-2");
  const before = db.refreshes;
  const stale = await mw("/characters", DOC, [sessionCookie(nowS() - 30, "golden-refresh-1")]);
  const carried = stale.res.cookies.get(COOKIE)?.value ?? "";
  check("M middleware: an expiring session is refreshed first and its new cookies ride on the 302 (the next request is signed in)",
    db.refreshes === before + 1 && stale.status === 302 && stale.loc === "https://www.ascensuslab.com/api/agency/oauth/start?silent=1&return=%2Fcharacters" &&
    carried.startsWith("base64-") && Buffer.from(carried.slice(7), "base64url").toString().includes("golden-refresh-2"),
    { refreshes: db.refreshes - before, status: stale.status, loc: stale.loc, carried: carried.slice(0, 20) });
  const mwSrc = src("src/middleware.ts");
  check("M middleware source: the rule asks the session read it already has (signedIn: !!userId) and the cookie — no new database call; after the kill switch",
    /signedIn: !!userId,/.test(mwSrc) && /hasCookie: request\.cookies\.has\(HUB_AUTO_COOKIE\),/.test(mwSrc) && (mwSrc.match(/\.from\(/g) ?? []).length === 1 &&
    mwSrc.indexOf("autoLinkTarget({") > mwSrc.indexOf('.from("profiles")') && /for \(const c of response\.cookies\.getAll\(\)\) res\.cookies\.set\(c\);/.test(mwSrc));

  // ── start?silent=1, driven offline (a fake session through apiRoute.setSessionDeps; the tables through the stub) ──
  const AR = await import("@/lib/apiRoute");
  const { createAdminClient } = await import("@/lib/supabase/server");
  const Start = await import("@/app/api/agency/oauth/start/route");
  const Callback = await import("@/app/api/agency/oauth/callback/route");
  const Disconnect = await import("@/app/api/agency/oauth/disconnect/route");
  const signIn = (email: string | null = EMAIL) => AR.setSessionDeps({ claims: async () => ({ sub: UIDP, ...(email ? { email } : {}) }), admin: () => createAdminClient() });
  const signOut = () => AR.setSessionDeps({ claims: async () => null, admin: () => createAdminClient() });
  const auto = (res: Any) => {
    const c = res.cookies.get("rs_hub_auto");
    return c ? `${c.value}/${c.maxAge}/${c.path}/${c.httpOnly ? "httpOnly" : "-"}/${c.sameSite}` : null;
  };
  const sealOf = (res: Any) => {
    const v = res.cookies.get("rs_hub_oauth")?.value;
    return v ? (JSON.parse(Box.decryptKey(v)) as Obj) : null;
  };
  const start = (qs: string, host = "https://www.ascensuslab.com") => Start.GET(new NextRequest(`${host}/api/agency/oauth/start?${qs}`));
  /** what auto() reads for a set: value / maxAge / path "/" / httpOnly / lax */
  const mark = (set: "connected" | "tried" | "triedWeek" | "off") => `${A.HUB_AUTO[set].value}/${A.HUB_AUTO[set].maxAge}///httpOnly/lax`;
  const RET = "silent=1&return=%2Ffeed%3Fx%3D1";

  signOut();
  const s0 = await start(RET);
  check("M start silent, no session → straight back to the page (never /login), tried 1 day, no seal",
    s0.status === 302 && s0.headers.get("location") === "https://www.ascensuslab.com/feed?x=1" && auto(s0) === mark("tried") && !sealOf(s0), { loc: s0.headers.get("location"), auto: auto(s0) });

  signIn();
  db.conn = { user_id: UIDP, access_ciphertext: "x", refresh_ciphertext: "y", expires_at: "2099-01-01T00:00:00Z", scope: "trends", connected_at: "2026-11-20T00:00:00Z", updated_at: "2026-11-20T00:00:00Z", last_used_at: null, last_error: null, revoked_at: null };
  const s1 = await start(RET);
  check("M start silent, already connected → back, connected 30 days, no CRM trip",
    s1.headers.get("location") === "https://www.ascensuslab.com/feed?x=1" && auto(s1) === mark("connected") && !sealOf(s1), { loc: s1.headers.get("location"), auto: auto(s1) });

  db.conn = null;
  const s2 = await start(RET);
  const loc2 = new URL(s2.headers.get("location") ?? "x:");
  const seal2 = sealOf(s2);
  check("M start silent, not connected → the CRM's authorize URL: the contract's parameters, then prompt=none + login_hint = the PERSON's email (lower-cased)",
    s2.status === 302 && loc2.origin === ORIGIN && loc2.pathname === "/oauth/authorize" &&
    eq([...loc2.searchParams.keys()], ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "scope", "resource", "state", "prompt", "login_hint"]) &&
    loc2.searchParams.get("prompt") === "none" && loc2.searchParams.get("login_hint") === "person@example.com" &&
    loc2.searchParams.get("redirect_uri") === "https://www.ascensuslab.com/api/agency/oauth/callback", loc2.toString());
  check("M start silent: the seal is the PERSON's (uid = the actor, not the team account) and says silent; tried 1 day on the same redirect",
    !!seal2 && seal2.uid === UIDP && seal2.silent === true && seal2.returnTo === "/feed?x=1" && seal2.state === loc2.searchParams.get("state") && auto(s2) === mark("tried"), { seal: seal2 && { ...seal2, verifier: "…" }, auto: auto(s2) });

  const s3 = await start(RET, "http://localhost:3005");
  process.env.APP_URL = "https://www.ascensuslab.com"; // a dev server's .env.local names production
  const s3b = await start(RET, "http://localhost:3005");
  delete process.env.APP_URL;
  check("M start silent on another host (a dev server) → back on THAT host even when APP_URL names production, tried 1 day, no CRM trip (the CRM answers production only)",
    s3.headers.get("location") === "http://localhost:3005/feed?x=1" && s3b.headers.get("location") === "http://localhost:3005/feed?x=1" && auto(s3) === mark("tried") && auto(s3b) === mark("tried") && !sealOf(s3) && !sealOf(s3b),
    { loc: s3.headers.get("location"), locB: s3b.headers.get("location") });
  const keepApi = process.env.TRENDING_API_URL;
  delete process.env.TRENDING_API_URL;
  const s4 = await start(RET);
  process.env.TRENDING_API_URL = keepApi;
  db.connDown = true;
  const s5 = await start(RET);
  db.connDown = false;
  signIn(null);
  const s6 = await start(RET);
  signIn();
  check("M start silent: not configured / the table down / no email on the session → back, tried 1 day, never a notice",
    [s4, s5, s6].every((r) => r.headers.get("location") === "https://www.ascensuslab.com/feed?x=1" && auto(r) === mark("tried") && !sealOf(r)),
    [s4, s5, s6].map((r) => [r.headers.get("location"), auto(r)]));
  // a client account (@clients.ascensuslab.com, case-blind) is never agency staff: its email never travels to the CRM
  db.conn = null;
  const readsBefore = db.connReads;
  signIn("Someone@CLIENTS.AscensusLab.com");
  const sc = await start(RET);
  const scReads = db.connReads - readsBefore;
  signIn(" mia@clients.ascensuslab.com ");
  const sc2 = await start(RET);
  signIn();
  check("M start silent, a client account (@clients.ascensuslab.com, any case) → straight back, rs_hub_auto=off for 365 days, no CRM trip, no seal, no database read",
    [sc, sc2].every((r) => r.status === 302 && r.headers.get("location") === "https://www.ascensuslab.com/feed?x=1" && auto(r) === mark("off") && !sealOf(r)) && scReads === 0 && db.connReads - readsBefore === 0,
    { loc: [sc.headers.get("location"), sc2.headers.get("location")], auto: [auto(sc), auto(sc2)], reads: db.connReads - readsBefore });
  check("M isClientEmail / silentStartDecision: the client domain exactly (case-blind), never a look-alike; decided before the connection is read",
    A.isClientEmail("x@Clients.AscensusLab.com") && A.isClientEmail("  X@CLIENTS.ASCENSUSLAB.COM ") && !A.isClientEmail("x@notclients.ascensuslab.com") &&
    !A.isClientEmail("x@clients.ascensuslab.com.evil.example") && !A.isClientEmail("clients.ascensuslab.com@example.com") && !A.isClientEmail("x@ascensuslab.com") &&
    !A.isClientEmail(null) && !A.isClientEmail("") && A.isClientEmail("x@clients.example.test", ["clients.ascensuslab.com", "@Clients.Example.TEST"]) &&
    eq(A.silentStartDecision({ signedIn: true, connection: "unreadable", configured: true, hostOk: true, email: "a@clients.ascensuslab.com" }), { go: "back", set: "off", why: "a client account (never agency staff)" }) &&
    eq(A.silentStartDecision({ signedIn: true, connection: "not", configured: true, hostOk: true, email: "a@notclients.ascensuslab.com" }), { go: "crm", loginHint: "a@notclients.ascensuslab.com" }) &&
    eq(A.silentStartDecision({ signedIn: false, connection: "not", configured: true, hostOk: true, email: "a@clients.ascensuslab.com" }), { go: "back", set: "tried", why: "no session" }));
  const stSrc = src("src/app/api/agency/oauth/start/route.ts");
  check("M start source: the client domains are Ascensus Lab's AND the brand's (BRAND.clientEmailDomain), and the connection is read only for a non-client",
    /const clientDomains = \[HUB_CLIENT_EMAIL_DOMAIN, BRAND\.clientEmailDomain\];/.test(stSrc) && /user && !isClientEmail\(user\.email, clientDomains\) \? await connectionOf/.test(stSrc) && A.HUB_CLIENT_EMAIL_DOMAIN === "clients.ascensuslab.com");
  const sb = await start("return=%2Fsettings%23hub");
  const locB = new URL(sb.headers.get("location") ?? "x:");
  const sealB = sealOf(sb);
  check("M a button connect is unchanged: no prompt / login_hint, a seal without silent, no rs_hub_auto",
    locB.origin === ORIGIN && !locB.searchParams.has("prompt") && !locB.searchParams.has("login_hint") && !!sealB && !("silent" in sealB) && auto(sb) === null, locB.toString());

  // ── the callback's silent outcomes ──
  const cb = (sealRes: Any, query: string, over: { cookie?: string } = {}) => {
    const sealed = sealRes.cookies.get("rs_hub_oauth")?.value ?? "";
    return Callback.GET(new NextRequest(`https://www.ascensuslab.com/api/agency/oauth/callback?${query}`, { headers: { cookie: over.cookie ?? `rs_hub_oauth=${sealed}` } }));
  };
  const stateOf = (r: Any) => String(sealOf(r)?.state ?? "");
  const iss = `iss=${encodeURIComponent(ORIGIN)}`;
  const silentLines = () => logs.filter((l) => / silent sign-in → /.test(l)).length;
  const goodTokens = () => json(200, { access_token: tok("at", 900), refresh_token: tok("rt", 900), expires_in: 3600, token_type: "Bearer", scope: "trends" });

  crm = (r) => (r.url === `${ORIGIN}/api/mcp/oauth/token` ? goodTokens() : json(404, {}));
  let lines = silentLines();
  let tries = await start(RET);
  const c1 = await cb(tries, `code=C0DE&state=${stateOf(tries)}&${iss}`);
  const saved = db.upserts.at(-1) as Obj | undefined;
  check("M callback silent, linked → the pair saved for the PERSON exactly as a button connect (encrypted), back to the page with NO notice, connected 30 days, the seal cleared, one log line",
    c1.headers.get("location") === "https://www.ascensuslab.com/feed?x=1" && auto(c1) === mark("connected") && c1.cookies.get("rs_hub_oauth")?.maxAge === 0 &&
    !!saved && saved.user_id === UIDP && Box.decryptKey(String(saved.refresh_ciphertext)) === tok("rt", 900) && silentLines() === lines + 1,
    { loc: c1.headers.get("location"), auto: auto(c1), lines: silentLines() - lines });

  const silentAnswer = async (query: (state: string) => string) => {
    db.conn = null; // not connected yet: the start goes to the CRM
    const t = await start(RET);
    lines = silentLines();
    const n = db.upserts.length;
    const r = await cb(t, query(stateOf(t)));
    return { loc: r.headers.get("location"), auto: auto(r), saved: db.upserts.length - n, lines: silentLines() - lines, cleared: r.cookies.get("rs_hub_oauth")?.maxAge === 0 };
  };
  const q = (s: string, rest: string) => `${rest}&state=${s}&${iss}`;
  const lr = await silentAnswer((s) => q(s, "error=login_required"));
  check("M callback silent, login_required → back quietly, tried 1 day, nothing saved, one log line",
    lr.loc === "https://www.ascensuslab.com/feed?x=1" && lr.auto === mark("tried") && lr.saved === 0 && lr.lines === 1 && lr.cleared, lr);
  const week = [
    await silentAnswer((s) => q(s, "error=access_denied")),
    await silentAnswer((s) => q(s, "error=interaction_required")),
    await silentAnswer((s) => q(s, "error=server_error")),
    await silentAnswer(() => q("not-the-state", "code=C0DE")),
  ];
  crm = (r) => (r.url === `${ORIGIN}/api/mcp/oauth/token` ? json(500, { error: "server_error" }) : json(404, {}));
  week.push(await silentAnswer((s) => q(s, "code=C0DE")));
  crm = (r) => (r.url === `${ORIGIN}/api/mcp/oauth/token` ? goodTokens() : json(404, {}));
  check("M callback silent, access_denied / interaction_required / another error / a state mismatch / a failed exchange → back quietly, tried 7 days, nothing saved, one log line each",
    week.every((w) => w.loc === "https://www.ascensuslab.com/feed?x=1" && w.auto === mark("triedWeek") && w.saved === 0 && w.lines === 1 && w.cleared), week);
  db.conn = null;
  tries = await start(RET);
  signOut();
  const c9 = await cb(tries, `code=C0DE&state=${stateOf(tries)}&${iss}`);
  signIn();
  check("M callback silent with no session → back to the page (never /login), tried 7 days",
    c9.headers.get("location") === "https://www.ascensuslab.com/feed?x=1" && auto(c9) === mark("triedWeek"), { loc: c9.headers.get("location"), auto: auto(c9) });

  // a button connect: as before, plus connected 30 days on success only
  db.conn = null;
  const bt = await start("return=%2Fsettings%23hub");
  const b1 = await cb(bt, `code=C0DE&state=${stateOf(bt)}&${iss}`);
  const bt2 = await start("return=%2Fsettings%23hub");
  const b2 = await cb(bt2, `error=access_denied&state=${stateOf(bt2)}&${iss}`);
  check("M callback, a button connect: ?hub=connected as before + connected 30 days; a refusal → ?hub=denied as before, no rs_hub_auto",
    b1.headers.get("location") === "https://www.ascensuslab.com/settings?hub=connected#hub" && auto(b1) === mark("connected") &&
    b2.headers.get("location") === "https://www.ascensuslab.com/settings?hub=denied#hub" && auto(b2) === null, [b1.headers.get("location"), auto(b1), b2.headers.get("location"), auto(b2)]);

  // Disconnect → off for a year
  crm = (r) => (r.url === `${ORIGIN}/api/mcp/oauth/revoke` ? json(200, {}) : json(404, {}));
  const d1 = await Disconnect.POST();
  const dBody = (await d1.json()) as Obj;
  check("M Disconnect → { ok, removed } as before + rs_hub_auto=off for 365 days (never relinked automatically in this browser)",
    d1.status === 200 && dBody.ok === true && dBody.removed === true && auto(d1) === mark("off") && db.conn === null, { status: d1.status, body: dBody, auto: auto(d1) });
  AR.setSessionDeps(null);

  // the callback's source: the email match is the CRM's (its token answer carries none)
  const cbSrc = src("src/app/api/agency/oauth/callback/route.ts");
  check("M the callback says where the email is matched (the CRM: prompt=none answers a code only when its session's email IS the login_hint)",
    /The CRM's token answer carries no email/.test(cbSrc) && /silentCallbackSet\(outcome\)/.test(cbSrc));
  check("M silentCallbackSet: connected → connected; login_required → tried (1 day); anything else → tried (7 days)",
    A.silentCallbackSet("connected") === "connected" && A.silentCallbackSet("login_required") === "tried" &&
    ["access_denied", "interaction_required", "failed", "server_error", ""].every((o) => A.silentCallbackSet(o) === "triedWeek"));

  // the Settings card's word on the auto-link. SR1 REPIN (2026-12-15 — say less: at most one short line per card): the
  // sentence left the card's body and is the Not connected line's tooltip
  const HB = await import("@/components/costs/HubConnectBox");
  const HCOPY = named<Any>(HB, "HUB_COPY");
  const Card = named<(p: Any) => ReactElement>(HB, "HubCard");
  const html = renderToStaticMarkup(h(Card, { hub: { st: { state: "none", configured: true }, notice: null, busy: false, disconnect: () => {} } }));
  const onHtml = renderToStaticMarkup(h(Card, { hub: { st: { state: "connected", configured: true, connected_at: "2026-11-01T14:40:00Z" }, notice: null, busy: false, disconnect: () => {} } }));
  check("M the Settings card: the Not connected line's tooltip — \"Linked automatically when your Lab email has a CRM account with the Ascensus Lab switch (not after a Disconnect).\" (none once connected)",
    HCOPY.auto === "Linked automatically when your Lab email has a CRM account with the Ascensus Lab switch (not after a Disconnect)." &&
    html.includes(`data-hub-state="none" title="${HCOPY.auto}"`) && !onHtml.includes(HCOPY.auto), html.slice(0, 600));
}

// the last gate: nothing the golden handed out as a token ever reached a log line
check("Z no token text in any log line of the run", logs.every((l) => leaks(l).length === 0), logs.filter((l) => leaks(l).length).slice(0, 3));

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log("\nFAILED:");
  for (const f of fails) console.log(`  - ${f}`);
}
process.exit(fails.length ? 1 : 0);
