// Trend Hub both ways — the OAuth 2.1 sign-in (TH2, 2026-11-01 — the agency's contract §1,
// docs/changes/2026-11-01-trend-hub-two-way.md; docs/TRENDING.md "Trend Hub both ways (TH2)"). SERVER-ONLY (node:crypto).
// Each person connects their CRM account once: the authorization code flow with PKCE S256, the PUBLIC client `ascensuslab`
// (no client secret), scope `trends`, the resource `<CRM origin>/api/trends`, the callback FIXED and exact
// `${BRAND.appUrl}/api/agency/oauth/callback` — production https://www.ascensuslab.com/api/agency/oauth/callback. The CRM
// origin is TRENDING_API_URL's origin (no new env name). The CRM refuses any other callback, so the dance cannot be
// completed from a dev server (a dev callback is Adam's to register later).
//
// Pure (the golden pins them): pkce() / s256() · authorizeUrl() · readCallbackQuery() · safeReturnTo() / noticePath() ·
// readTokenAnswer() · needsRefresh(). Server: exchangeCode() · refreshTokens() · revokeToken() — form bodies, 15 s each.
// Nothing of a token ever appears in an error's words, a log line or a URL: the errors below carry the CRM's status and
// its `error` CODE (a short word like invalid_grant), never a body.

import { createHash, randomBytes } from "node:crypto";
import { BRAND } from "@/lib/brand";

export const HUB_CLIENT_ID = "ascensuslab";
export const HUB_SCOPE = "trends";
/** the OAuth state cookie (one, httpOnly, 10 minutes, Path /api/agency/oauth) */
export const HUB_OAUTH_COOKIE = "rs_hub_oauth";
export const HUB_OAUTH_COOKIE_PATH = "/api/agency/oauth";
export const HUB_OAUTH_TTL_S = 600;
/** where a person lands after the dance when no (safe) return path was given */
export const HUB_RETURN_DEFAULT = "/settings#hub"; // ST1 (2026-11-05): the box is on Settings (was /credits#hub)
/** a token is refreshed FIRST when it has less than this left */
export const HUB_REFRESH_MARGIN_MS = 60_000;
const TIMEOUT_MS = 15_000;

// ── where ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/** the CRM's origin = TRENDING_API_URL's (null = not configured, or not an http(s) URL) */
export function hubOrigin(apiUrl: string | null | undefined = process.env.TRENDING_API_URL): string | null {
  if (!apiUrl || !apiUrl.trim()) return null;
  try {
    const u = new URL(apiUrl.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
  } catch {
    return null;
  }
}
/** the audience the tokens are for */
export const hubResource = (origin: string): string => `${origin}/api/trends`;
/** the fixed callback: the brand's app URL + /api/agency/oauth/callback */
export const hubCallback = (appUrl: string = BRAND.appUrl): string => `${appUrl.replace(/\/+$/, "")}/api/agency/oauth/callback`;

// ── PKCE ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const b64url = (b: Buffer): string => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** S256: base64url(sha256(verifier)) — RFC 7636 §4.2 */
export const s256 = (verifier: string): string => b64url(createHash("sha256").update(verifier, "ascii").digest());
/** a fresh verifier (64 characters of the unreserved set — RFC 7636 asks 43–128), its S256 challenge and a state */
export function pkce(rand: (n: number) => Buffer = randomBytes): { verifier: string; challenge: string; state: string } {
  const verifier = b64url(rand(48));
  return { verifier, challenge: s256(verifier), state: b64url(rand(24)) };
}

/** the CRM's authorize URL — every parameter of the contract §1, in its order */
export function authorizeUrl(o: { origin: string; challenge: string; state: string; redirectUri?: string }): string {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: HUB_CLIENT_ID,
    redirect_uri: o.redirectUri ?? hubCallback(),
    code_challenge: o.challenge,
    code_challenge_method: "S256",
    scope: HUB_SCOPE,
    resource: hubResource(o.origin),
    state: o.state,
  });
  return `${o.origin}/oauth/authorize?${q.toString()}`;
}

// ── the way back ───────────────────────────────────────────────────────────────────────────────────────────────────
export type HubNotice = "connected" | "denied" | "failed";
export type CallbackRead = { ok: true; code: string } | { ok: false; notice: Exclude<HubNotice, "connected">; why: string };

const strip = (s: string): string => s.trim().replace(/\/+$/, "");
/** The callback's query against what this browser started (the cookie's state) and the CRM's origin (RFC 9207 `iss`):
 *  state first, then iss, then the CRM's own `error` (access_denied = the person has no Ascensus Lab access → "denied"),
 *  then the code. Every refusal in words (`why` — for the log; it names no value). */
export function readCallbackQuery(q: URLSearchParams, expect: { state: string; iss: string }): CallbackRead {
  const state = q.get("state") ?? "";
  if (!state || !expect.state || state !== expect.state) return { ok: false, notice: "failed", why: "the answer's state does not match this browser's sign-in" };
  const iss = q.get("iss");
  if (!iss || strip(iss) !== strip(expect.iss)) return { ok: false, notice: "failed", why: "the answer did not come from the CRM (iss)" };
  const error = q.get("error");
  if (error) {
    const word = error.replace(/[^a-z_]/gi, "").slice(0, 40) || "error";
    return word === "access_denied"
      ? { ok: false, notice: "denied", why: "the CRM said access_denied (no Ascensus Lab access, or the person said no)" }
      : { ok: false, notice: "failed", why: `the CRM answered ${word}` };
  }
  const code = q.get("code") ?? "";
  if (!code || code.length > 2048) return { ok: false, notice: "failed", why: "the answer carries no code" };
  return { ok: true, code };
}

/** A same-origin PATH only: starts with one "/", no "//" or "/\" (a protocol-relative host), no whitespace or control
 *  character (browsers drop tabs / newlines — "/\t/evil" becomes "//evil"), ≤ 512 characters; else /settings#hub. */
export function safeReturnTo(v: unknown): string {
  if (typeof v !== "string" || v.length === 0 || v.length > 512) return HUB_RETURN_DEFAULT;
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return HUB_RETURN_DEFAULT;
  if (/[\s\u0000-\u001f\u007f\\]/.test(v)) return HUB_RETURN_DEFAULT;
  return v;
}

/** the return path with `hub=<notice>` in its query (before its #fragment) */
export function noticePath(returnTo: string, notice: HubNotice): string {
  const safe = safeReturnTo(returnTo);
  const hashAt = safe.indexOf("#");
  const head = hashAt < 0 ? safe : safe.slice(0, hashAt);
  const hash = hashAt < 0 ? "" : safe.slice(hashAt);
  const qAt = head.indexOf("?");
  const path = qAt < 0 ? head : head.slice(0, qAt);
  const sp = new URLSearchParams(qAt < 0 ? "" : head.slice(qAt + 1));
  sp.set("hub", notice);
  return `${path}?${sp.toString()}${hash}`;
}

// ── the token route's answer ───────────────────────────────────────────────────────────────────────────────────────
export type HubTokens = { access: string; refresh: string; expiresAt: string; scope: string };
const TOKEN_RE = /^[\x21-\x7e]{8,4096}$/;
/** { access_token, refresh_token, expires_in, scope? } → the pair + expires_at (now + expires_in); a bad shape refused in
 *  words that never quote a value */
export function readTokenAnswer(data: unknown, now: number = Date.now()): { ok: true; tokens: HubTokens } | { ok: false; why: string } {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, why: "the token answer is not an object" };
  const d = data as Record<string, unknown>;
  if (typeof d.access_token !== "string" || !TOKEN_RE.test(d.access_token)) return { ok: false, why: "the token answer has no access token" };
  if (typeof d.refresh_token !== "string" || !TOKEN_RE.test(d.refresh_token)) return { ok: false, why: "the token answer has no refresh token" };
  const exp = typeof d.expires_in === "number" ? d.expires_in : typeof d.expires_in === "string" ? Number(d.expires_in) : NaN;
  if (!Number.isFinite(exp) || exp <= 0 || exp > 366 * 86_400) return { ok: false, why: "the token answer has no usable expires_in" };
  if (d.token_type !== undefined && !(typeof d.token_type === "string" && /^bearer$/i.test(d.token_type))) return { ok: false, why: "the token answer is not a bearer token" };
  const scope = d.scope === undefined ? HUB_SCOPE : typeof d.scope === "string" ? d.scope.trim() : "";
  if (!scope.split(/\s+/).includes(HUB_SCOPE)) return { ok: false, why: "the token answer does not grant the trends scope" };
  return { ok: true, tokens: { access: d.access_token, refresh: d.refresh_token, expiresAt: new Date(now + exp * 1000).toISOString(), scope } };
}

/** the refresh rule: refresh FIRST when the token has under a minute left (or its expiry does not read) */
export function needsRefresh(expiresAt: string, now: number = Date.now()): boolean {
  const t = Date.parse(expiresAt);
  return !Number.isFinite(t) || t - now < HUB_REFRESH_MARGIN_MS;
}

// ── the server calls ────────────────────────────────────────────────────────────────────────────────────────────────
/** The CRM's token route said no to a grant (400 / 401, or `error: invalid_grant`): the code or the refresh token is dead —
 *  for a refresh, the connection is revoked. `code` = the CRM's error word, never a body. */
export class HubGrantRefused extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`Trend Hub refused the sign-in (HTTP ${status}${code ? `, ${code}` : ""}).`);
    this.name = "HubGrantRefused";
  }
}
/** The CRM could not be used just now: unreachable (502), timed out (504), a 5xx or an unreadable answer (502). Nothing
 *  is revoked. The words are agency.ts's. */
export class HubUnavailable extends Error {
  constructor(message: string, readonly status: 502 | 503 | 504) {
    super(message);
    this.name = "HubUnavailable";
  }
}

type Answer = { status: number; data: unknown };
const errWord = (data: unknown): string => {
  const e = data && typeof data === "object" ? (data as Record<string, unknown>).error : null;
  return typeof e === "string" ? e.replace(/[^a-z_]/gi, "").slice(0, 40) : "";
};

async function postForm(url: string, form: Record<string, string>): Promise<Answer> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new HubUnavailable(`The agency feed didn't answer within ${TIMEOUT_MS / 1000} s.`, 504);
    }
    // the reason, not the request: a fetch error names the host at most
    throw new HubUnavailable(`Couldn't reach the agency feed (${e instanceof Error ? e.message.slice(0, 120) : "network error"}).`, 502);
  }
  return { status: res.status, data: await res.json().catch(() => null) };
}

/** the token route's answer → the pair; a refused grant → HubGrantRefused; the CRM down → HubUnavailable */
function tokensOf(a: Answer, what: string, now: number): HubTokens {
  if (a.status >= 200 && a.status < 300) {
    const r = readTokenAnswer(a.data, now);
    if (r.ok) return r.tokens;
    throw new HubUnavailable(`The agency feed's ${what} answer wasn't usable (${r.why}).`, 502);
  }
  const code = errWord(a.data);
  if (a.status === 400 || a.status === 401 || code === "invalid_grant") throw new HubGrantRefused(a.status, code);
  throw new HubUnavailable(`The agency feed's ${what} failed (HTTP ${a.status}${code ? `, ${code}` : ""}).`, 502);
}

/** the authorization code (+ the verifier) → the first pair */
export async function exchangeCode(o: { origin: string; code: string; verifier: string; redirectUri?: string }, now: () => number = Date.now): Promise<HubTokens> {
  const a = await postForm(`${o.origin}/api/mcp/oauth/token`, {
    grant_type: "authorization_code",
    code: o.code,
    code_verifier: o.verifier,
    redirect_uri: o.redirectUri ?? hubCallback(),
    client_id: HUB_CLIENT_ID,
  });
  return tokensOf(a, "sign-in", now());
}

/** a refresh token → a NEW pair (rotation: the old refresh token dies with this call — never send it twice) */
export async function refreshTokens(o: { origin: string; refresh: string }, now: () => number = Date.now): Promise<HubTokens> {
  const a = await postForm(`${o.origin}/api/mcp/oauth/token`, { grant_type: "refresh_token", refresh_token: o.refresh, client_id: HUB_CLIENT_ID });
  return tokensOf(a, "token refresh", now());
}

/** best effort: the CRM forgets the token (a disconnect, a replaced connection) — never throws; true = it said 2xx */
export async function revokeToken(o: { origin: string; token: string; hint?: "refresh_token" | "access_token" }): Promise<boolean> {
  try {
    const a = await postForm(`${o.origin}/api/mcp/oauth/revoke`, { token: o.token, token_type_hint: o.hint ?? "refresh_token", client_id: HUB_CLIENT_ID });
    return a.status >= 200 && a.status < 300;
  } catch {
    return false;
  }
}
