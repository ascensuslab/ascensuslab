import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { decryptKey } from "@/lib/secretBox";
import { saveConnection } from "@/lib/trending/hubConnections";
import { hubAutoCookie, silentCallbackSet, type HubAutoSet } from "@/lib/trending/hubAuto";
import {
  HUB_OAUTH_COOKIE, HUB_OAUTH_COOKIE_PATH, HUB_OAUTH_TTL_S, exchangeCode, hubOrigin, noticePath, readCallbackQuery, revokeToken, safeReturnTo,
  type HubNotice, type HubTokens,
} from "@/lib/trending/hubOauth";

// GET /api/agency/oauth/callback?code&state&iss — the CRM sends the person back here (the contract's FIXED callback;
// docs/TRENDING.md "Trend Hub both ways"). A top-level navigation: the middleware lets this /api path through without a
// session (crossSite.isBrowserNavigationApiPath — a JSON 401 is a dead end for a browser); the session is checked HERE:
// none → 302 /login?next=/settings, deactivated → /login?error=deactivated, not checkable → ?hub=failed.
// Then: the cookie (rs_hub_oauth — sealed, ≤ 10 minutes, single use: cleared on every answer; started by THIS user) →
// readCallbackQuery (state = the cookie's, iss = the CRM's origin, access_denied → ?hub=denied) → the code exchanged
// (PKCE verifier) → the row saved (a pair that cannot be saved is revoked at the CRM) → ?hub=connected. Anything else →
// ?hub=failed, one log line (never a code, a token or a verifier).
//
// HA1 (2026-11-28 — the auto-link, src/lib/trending/hubAuto.ts): when the seal says `silent` (start?silent=1 — prompt=none +
// login_hint), every answer goes back to the sealed return path with NO notice, and one log line: linked → the pair saved
// exactly as above, rs_hub_auto=connected (30 days); the CRM's login_required (no CRM session in this browser, or another
// account's) → rs_hub_auto=tried (1 day); access_denied, interaction_required or anything else → rs_hub_auto=tried (7 days).
// A button connect that succeeds also sets rs_hub_auto=connected (30 days). The CRM's token answer carries no email (its
// IssuedTokens: access_token, token_type, expires_in, refresh_token, scope): the email match is the CRM's — prompt=none is
// answered with a code only when its session's email IS the login_hint.

type Sealed = { state: string; verifier: string; returnTo: string; at: number; uid: string; silent?: boolean };

const base = (req: NextRequest): string => process.env.APP_URL?.replace(/\/+$/, "") || req.nextUrl.origin;

function readSealed(v: string | undefined, now: number): Sealed | null {
  if (!v) return null;
  try {
    const o = JSON.parse(decryptKey(v)) as Partial<Sealed>;
    if (typeof o.state !== "string" || typeof o.verifier !== "string" || typeof o.at !== "number" || typeof o.uid !== "string") return null;
    if (now - o.at > HUB_OAUTH_TTL_S * 1000 || o.at > now + 60_000) return null;
    return { state: o.state, verifier: o.verifier, returnTo: safeReturnTo(o.returnTo), at: o.at, uid: o.uid, ...(o.silent === true ? { silent: true } : {}) };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const to = (path: string, auto?: HubAutoSet) => {
    const res = NextResponse.redirect(`${base(req)}${path}`, 302);
    res.headers.set("Cache-Control", "no-store");
    // single use: whatever happens, the cookie goes
    res.cookies.set(HUB_OAUTH_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: HUB_OAUTH_COOKIE_PATH, maxAge: 0 });
    if (auto) res.cookies.set(hubAutoCookie(auto));
    return res;
  };
  const sealed = readSealed(req.cookies.get(HUB_OAUTH_COOKIE)?.value, Date.now());
  const { user, refusal } = await requireActiveUser();
  if (!user) {
    // HA1: a silent try never ends on /login — back to its page (which gates itself), quietly
    if (sealed?.silent) {
      console.info(`trend hub: no session silent sign-in → back, ${silentCallbackSet("no_session")} (no session)`);
      return to(sealed.returnTo, silentCallbackSet("no_session"));
    }
    if (refusal.status === 401) return to("/login?next=/settings");
    if (refusal.status === 403) return to("/login?error=deactivated");
    return to(noticePath("/settings#hub", "failed"));
  }
  const returnTo = sealed?.returnTo ?? "/settings#hub"; // the box is on Settings
  const back = (notice: HubNotice, why?: string, crmError?: string) => {
    if (sealed?.silent) {
      // HA1: one line per silent outcome; no notice in the URL; the cookie's lifetime by the outcome
      const outcome = notice === "connected" ? "connected" : crmError || notice;
      const set = silentCallbackSet(outcome);
      console.info(`trend hub: ${user.actorId} silent sign-in → ${outcome}, ${set}${why ? ` (${why})` : ""}`);
      return to(returnTo, set);
    }
    if (why) console.info(`trend hub: ${user.actorId} sign-in → ${notice} (${why})`);
    return to(noticePath(returnTo, notice), notice === "connected" ? "connected" : undefined);
  };
  const origin = hubOrigin();
  if (!origin) return back("failed", "not configured (TRENDING_API_URL)");
  if (!sealed) return back("failed", "no sign-in in progress in this browser (the cookie is missing, expired or unreadable)");
  // the sign-in is the PERSON's (user.actorId — the seal carries who started it; a connection is never the account's)
  if (sealed.uid !== user.actorId) return back("failed", "the sign-in was started by another account in this browser");
  const q = readCallbackQuery(req.nextUrl.searchParams, { state: sealed.state, iss: origin });
  if (!q.ok) return back(q.notice, q.why, q.error);
  let tokens: HubTokens;
  try {
    tokens = await exchangeCode({ origin, code: q.code, verifier: sealed.verifier });
  } catch (e) {
    return back("failed", e instanceof Error ? `${e.name}: ${e.message.slice(0, 200)}` : "error");
  }
  try {
    await saveConnection(createAdminClient(), user.actorId, tokens, { origin });
  } catch (e) {
    // the pair cannot be kept (no table, no key secret, the database down): the CRM forgets it (best effort)
    await revokeToken({ origin, token: tokens.refresh, hint: "refresh_token" });
    return back("failed", e instanceof Error ? `${e.name}: ${e.message.slice(0, 200)}` : "error");
  }
  if (!sealed.silent) console.info(`trend hub: ${user.actorId} sign-in → connected`);
  return back("connected");
}
