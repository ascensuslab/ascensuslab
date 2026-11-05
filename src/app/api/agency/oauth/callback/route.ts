import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { decryptKey } from "@/lib/secretBox";
import { saveConnection } from "@/lib/trending/hubConnections";
import {
  HUB_OAUTH_COOKIE, HUB_OAUTH_COOKIE_PATH, HUB_OAUTH_TTL_S, exchangeCode, hubOrigin, noticePath, readCallbackQuery, revokeToken, safeReturnTo,
  type HubNotice, type HubTokens,
} from "@/lib/trending/hubOauth";

// GET /api/agency/oauth/callback?code&state&iss — the CRM sends the person back here (TH2, 2026-11-01 — the contract's FIXED
// callback, https://www.ascensuslab.com/api/agency/oauth/callback; docs/TRENDING.md "Trend Hub both ways (TH2)"). A top-level
// navigation: the middleware lets this ONE /api path through without a session (crossSite.isBrowserNavigationApiPath — a
// JSON 401 is a dead end for a browser); the session is checked HERE: none → 302 /login?next=/settings, deactivated →
// /login?error=deactivated, not checkable → the return path with ?hub=failed.
// Then: the cookie (rs_hub_oauth — sealed, ≤ 10 minutes, single use: cleared on every answer; started by THIS user) →
// readCallbackQuery (state = the cookie's, iss = the CRM's origin, the CRM's own error: access_denied → ?hub=denied) → the
// code exchanged (PKCE verifier) → the row saved (connecting again replaces it; a pair that cannot be saved is revoked at
// the CRM) → ?hub=connected. Anything else → ?hub=failed, one log line (never a code, a token or a verifier).

type Sealed = { state: string; verifier: string; returnTo: string; at: number; uid: string };

const base = (req: NextRequest): string => process.env.APP_URL?.replace(/\/+$/, "") || req.nextUrl.origin;

function readSealed(v: string | undefined, now: number): Sealed | null {
  if (!v) return null;
  try {
    const o = JSON.parse(decryptKey(v)) as Partial<Sealed>;
    if (typeof o.state !== "string" || typeof o.verifier !== "string" || typeof o.at !== "number" || typeof o.uid !== "string") return null;
    if (now - o.at > HUB_OAUTH_TTL_S * 1000 || o.at > now + 60_000) return null;
    return { state: o.state, verifier: o.verifier, returnTo: safeReturnTo(o.returnTo), at: o.at, uid: o.uid };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const to = (path: string) => {
    const res = NextResponse.redirect(`${base(req)}${path}`, 302);
    res.headers.set("Cache-Control", "no-store");
    // single use: whatever happens, the cookie goes
    res.cookies.set(HUB_OAUTH_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: HUB_OAUTH_COOKIE_PATH, maxAge: 0 });
    return res;
  };
  const { user, refusal } = await requireActiveUser();
  if (!user) {
    if (refusal.status === 401) return to("/login?next=/settings");
    if (refusal.status === 403) return to("/login?error=deactivated");
    return to(noticePath("/settings#hub", "failed"));
  }
  const sealed = readSealed(req.cookies.get(HUB_OAUTH_COOKIE)?.value, Date.now());
  const returnTo = sealed?.returnTo ?? "/settings#hub"; // ST1: the box is on Settings
  const back = (notice: HubNotice, why?: string) => {
    if (why) console.info(`trend hub: ${user.actorId} sign-in → ${notice} (${why})`);
    return to(noticePath(returnTo, notice));
  };
  const origin = hubOrigin();
  if (!origin) return back("failed", "not configured (TRENDING_API_URL)");
  if (!sealed) return back("failed", "no sign-in in progress in this browser (the cookie is missing, expired or unreadable)");
  // TM1: the sign-in is the PERSON's (user.actorId — the seal carries who started it; a connection is never the account's)
  if (sealed.uid !== user.actorId) return back("failed", "the sign-in was started by another account in this browser");
  const q = readCallbackQuery(req.nextUrl.searchParams, { state: sealed.state, iss: origin });
  if (!q.ok) return back(q.notice, q.why);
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
  console.info(`trend hub: ${user.actorId} sign-in → connected`);
  return back("connected");
}
