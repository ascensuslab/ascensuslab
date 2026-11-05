import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { encryptKey } from "@/lib/secretBox";
import {
  HUB_OAUTH_COOKIE, HUB_OAUTH_COOKIE_PATH, HUB_OAUTH_TTL_S, authorizeUrl, hubOrigin, noticePath, pkce, safeReturnTo,
} from "@/lib/trending/hubOauth";

// GET /api/agency/oauth/start?return=/settings%23hub — Settings' "Connect my CRM account" (ST1; Costs' before) (TH2, 2026-11-01 — docs/TRENDING.md
// "Trend Hub both ways (TH2)"): a plain link, a full navigation. A browser-navigation /api path (crossSite
// .isBrowserNavigationApiPath): the middleware lets it through without a session and the session is checked HERE — none →
// 302 /login?next=/settings, deactivated → /login?error=deactivated, not checkable → the return path with ?hub=failed (never a
// JSON dead end). A fresh PKCE verifier + state go into ONE httpOnly cookie (rs_hub_oauth, 10 minutes, SameSite=Lax,
// Path=/api/agency/oauth, Secure in production), sealed with the key secret — bound to this user (the callback saves the
// connection only for the user who started it); the person goes to the CRM's authorize page.
// Not configured (no TRENDING_API_URL) or no key secret → back to the return path with ?hub=failed (one log line).

const base = (req: NextRequest): string => process.env.APP_URL?.replace(/\/+$/, "") || req.nextUrl.origin;

export async function GET(req: NextRequest) {
  const returnTo = safeReturnTo(req.nextUrl.searchParams.get("return"));
  const to = (path: string) => {
    const res = NextResponse.redirect(`${base(req)}${path}`, 302);
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  const { user, refusal } = await requireActiveUser();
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
    sealed = encryptKey(JSON.stringify({ state: p.state, verifier: p.verifier, returnTo, at: Date.now(), uid: user.actorId })); // TM1: the person, not the account
  } catch (e) {
    console.warn(`trend hub: ${user.actorId} could not start the sign-in (${e instanceof Error ? e.message.slice(0, 160) : "error"})`);
    return to(noticePath(returnTo, "failed"));
  }
  const res = NextResponse.redirect(authorizeUrl({ origin, challenge: p.challenge, state: p.state }), 302);
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set(HUB_OAUTH_COOKIE, sealed, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: HUB_OAUTH_COOKIE_PATH,
    maxAge: HUB_OAUTH_TTL_S,
  });
  return res;
}
