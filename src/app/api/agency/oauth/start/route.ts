import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { encryptKey } from "@/lib/secretBox";
import { createAdminClient } from "@/lib/supabase/server";
import { getConnectionState } from "@/lib/trending/hubConnections";
import { BRAND } from "@/lib/brand";
import { HUB_CLIENT_EMAIL_DOMAIN, hubAutoCookie, isClientEmail, silentHostOk, silentStartDecision, type HubAutoSet } from "@/lib/trending/hubAuto";
import {
  HUB_OAUTH_COOKIE, HUB_OAUTH_COOKIE_PATH, HUB_OAUTH_TTL_S, authorizeUrl, hubCallback, hubOrigin, noticePath, pkce, safeReturnTo,
} from "@/lib/trending/hubOauth";

// GET /api/agency/oauth/start?return=/settings%23hub — Settings' "Connect my CRM account": a plain link, a full
// navigation (docs/TRENDING.md "Trend Hub both ways"). A browser-navigation /api path: the middleware lets it through
// without a session and the session is checked HERE — none → 302 /login?next=/settings, deactivated →
// /login?error=deactivated, not checkable → ?hub=failed (never a JSON dead end). A fresh PKCE verifier + state go into ONE
// httpOnly cookie (rs_hub_oauth, 10 minutes, SameSite=Lax, Path=/api/agency/oauth, Secure in production), sealed with the
// key secret and bound to this user (the callback saves the connection only for the user who started it).
// Not configured (no TRENDING_API_URL) or no key secret → back to the return path with ?hub=failed (one log line).
//
// ?silent=1 (HA1, 2026-11-28 — the middleware's auto-link; src/lib/trending/hubAuto.ts): never a screen of ours, never
// /login, never a notice. hubAuto.silentStartDecision: no session → straight back; a client account (@clients.ascensuslab.com
// or BRAND.clientEmailDomain) → back, rs_hub_auto=off (365 days), no CRM trip, no database read; already connected → back,
// rs_hub_auto=connected (30 days); the connection unreadable, not configured, not the callback's host or no email → back,
// rs_hub_auto=tried (1 day); else the same seal (+ silent: true) and the CRM's authorize URL + prompt=none + login_hint (the
// PERSON's email), with rs_hub_auto=tried (1 day) on that redirect — whatever happens next, nothing loops. Every way back is
// one log line. A button connect (no silent) is unchanged.

const base = (req: NextRequest): string => process.env.APP_URL?.replace(/\/+$/, "") || req.nextUrl.origin;

/** the person's connection for the silent decision: connected / not / unreadable (the database or the key secret down) */
async function connectionOf(userId: string): Promise<"connected" | "not" | "unreadable"> {
  try {
    return (await getConnectionState(createAdminClient(), userId)).state === "connected" ? "connected" : "not";
  } catch {
    return "unreadable";
  }
}

export async function GET(req: NextRequest) {
  const returnTo = safeReturnTo(req.nextUrl.searchParams.get("return"));
  const silent = req.nextUrl.searchParams.get("silent") === "1";
  const to = (path: string) => {
    const res = NextResponse.redirect(`${base(req)}${path}`, 302);
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  // HA1: a silent try goes back to the host the page was on (APP_URL may name production while this is a dev server), marked
  const home = (path: string, auto: HubAutoSet) => {
    const res = NextResponse.redirect(`${req.nextUrl.origin}${path}`, 302);
    res.headers.set("Cache-Control", "no-store");
    res.cookies.set(hubAutoCookie(auto));
    return res;
  };
  const { user, refusal } = await requireActiveUser();
  let loginHint: string | null = null;
  if (silent) {
    const clientDomains = [HUB_CLIENT_EMAIL_DOMAIN, BRAND.clientEmailDomain];
    const d = silentStartDecision({
      signedIn: !!user,
      clientDomains,
      connection: user && !isClientEmail(user.email, clientDomains) ? await connectionOf(user.actorId) : "not",
      configured: !!hubOrigin(),
      hostOk: silentHostOk([req.headers.get("host"), req.nextUrl.host], hubCallback()),
      email: user?.email,
    });
    if (d.go === "back") {
      console.info(`trend hub: ${user?.actorId ?? "no session"} silent start → back, ${d.set} (${d.why})`);
      return home(returnTo, d.set);
    }
    loginHint = d.loginHint;
  }
  if (!user) {
    if (refusal.status === 401) return to("/login?next=/settings");
    if (refusal.status === 403) return to("/login?error=deactivated");
    return to(noticePath(returnTo, "failed"));
  }
  const origin = hubOrigin();
  let sealed: string;
  const p = pkce();
  try {
    if (!origin) throw new Error("Trend Hub is not configured on this server (TRENDING_API_URL)");
    sealed = encryptKey(JSON.stringify({ state: p.state, verifier: p.verifier, returnTo, at: Date.now(), uid: user.actorId, ...(silent ? { silent: true } : {}) })); // the person, not the account
  } catch (e) {
    console.warn(`trend hub: ${user.actorId} could not start the sign-in${silent ? " (silent → back, tried)" : ""} (${e instanceof Error ? e.message.slice(0, 160) : "error"})`);
    return silent ? home(returnTo, "tried") : to(noticePath(returnTo, "failed"));
  }
  const res = NextResponse.redirect(authorizeUrl({ origin, challenge: p.challenge, state: p.state, ...(loginHint ? { silent: { loginHint } } : {}) }), 302);
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set(HUB_OAUTH_COOKIE, sealed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: HUB_OAUTH_COOKIE_PATH,
    maxAge: HUB_OAUTH_TTL_S,
  });
  // HA1: the silent try marks this browser for a day on the way out — a failure anywhere after this can never loop
  if (silent) res.cookies.set(hubAutoCookie("tried"));
  return res;
}
