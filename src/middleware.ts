import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { BRAND } from "@/lib/brand";
import { allowedOrigins, crossSiteRefusal, isBrowserNavigationApiPath, isPublicApiPath, legacyHostRedirect } from "@/lib/crossSite";
import { OP_HEADER } from "@/lib/accountEvents";
import { HUB_AUTO_COOKIE, autoLinkTarget } from "@/lib/trending/hubAuto";
import { claimsOptions } from "@/lib/supabase/jwks";
import { mwServerTiming, mwTimedPath } from "@/lib/mwTiming";
import { lockStep, markActive, markLocked, newLockMemo, readActiveRest, recheck } from "@/lib/mwLock";
import { openGoRewriteOf } from "@/lib/redirectRoutes";

// Refreshes the Supabase session cookie on every request and gates the app: unauthenticated page loads redirect to
// /login; API routes answer 401 JSON.
//   - FIRST, a request on a legacy app host (LEGACY_APP_HOSTS, server env, comma list; unset = none) is 308-redirected to
//     the same path + query on BRAND.appUrl — except the machine paths (crossSite.isMachineApiPath), which the old host
//     keeps serving (docs/BRAND.md "Switching in place").
//   - a write to /api/* (not GET / HEAD / OPTIONS) from another site is refused, 403 { error: "cross-site request
//     refused" } — src/lib/crossSite.ts; the machine paths are exempt.
//   - the session is read with getClaims() (the JWT verified locally against the project's signing keys, cached; a
//     symmetric-key project falls back to the Auth server) — no Auth round trip per request. It refreshes an expiring
//     session first, as getUser() does.
//   - the matcher runs on EVERY /api path (including ones ending in .png / .svg / …).
//   - HA1 (2026-11-28 — src/lib/trending/hubAuto.ts): a signed-in person's top-level page load with no rs_hub_auto cookie
//     goes once through the Trend Hub auto-link (302 /api/agency/oauth/start?silent=1&return=<path+query>) — the session
//     read above is the only signal, no database call for it; the refreshed session cookies ride on that redirect.
// The routes check the session AND the kill switch themselves (apiRoute.requireActiveUser — fails closed); this
// middleware's is_active read fails open on purpose.
// Short per-isolate cache for middleware's fail-open active check on page navigations (never caches deactivated); OP9 M2:
// a stale entry is re-checked in the background (src/lib/mwLock.ts).
// /api/* routes skip this check because every session API route enforces requireActiveUser() fail-closed.
const mwLock = newLockMemo();

export async function middleware(request: NextRequest, event?: NextFetchEvent) {
  const { pathname } = request.nextUrl;

  const legacyHosts = (process.env.LEGACY_APP_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  const legacy = legacyHostRedirect(request.headers.get("host"), request.nextUrl, legacyHosts, BRAND.appUrl);
  if (legacy) return NextResponse.redirect(legacy, 308);

  const refused = crossSiteRefusal({
    method: request.method,
    pathname,
    origin: request.headers.get("origin"),
    secFetchSite: request.headers.get("sec-fetch-site"),
    allowed: allowedOrigins({
      selfOrigin: request.nextUrl.origin,
      production: process.env.VERCEL_ENV === "production",
      appUrl: process.env.APP_URL ?? null,
    }),
  });
  if (refused) return NextResponse.json({ error: refused }, { status: 403 });

  // the request's method + path for the account's event log (src/lib/accountEvents.ts) — the session gate
  // (apiRoute.requireUser) reads it once the person is known and notes a write; never a body. Set for every /api path,
  // dropped for every other: a value a client sent never reaches the gate.
  try {
    if (pathname.startsWith("/api/")) request.headers.set(OP_HEADER, `${request.method} ${pathname}${request.nextUrl.search}`);
    else request.headers.delete(OP_HEADER);
  } catch {
    // headers that cannot be changed: nothing is noted for this request (it is never refused for it)
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims() — the session
  // refresh happens inside this call. A failure (no session, a bad token, the
  // signing keys unreachable) reads as no user.
  let userId: string | null = null;
  const t0 = performance.now(); // OP9 M1: the edge's own Server-Timing (lib/mwTiming.ts), a clock read only
  try {
    const { data } = await supabase.auth.getClaims(undefined, claimsOptions()); // OP9 M1: the committed public keys first
    userId = typeof data?.claims?.sub === "string" && data.claims.sub ? data.claims.sub : null;
  } catch {
    userId = null;
  }
  const claimsMs = performance.now() - t0;
  /** the lock check's read time, "cached" (the 15 s entry answered), "background" (re-checked after the answer, M2) or
   *  "none" (no check on this path) */
  let activeMs: number | "cached" | "background" | "none" = "none";

  const isPublic =
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") || // built but gated (NEXT_PUBLIC_SIGNUPS_ENABLED)
    pathname.startsWith("/auth") ||
    pathname.startsWith("/join/") || // SR2: an invite's join page — the person has no session yet (the token is the key)
    pathname.startsWith("/api/webhooks") || // provider callbacks authenticate by signature, not session
    pathname === "/api/trending/webhook" || // the agency's trending push: TRENDING_WEBHOOK_SECRET bearer
    pathname === "/api/mcp" || pathname.startsWith("/api/mcp/") || // the MCP server: a per-user token in the path, resolved by the route
    pathname === "/api/agency/raw-outfits" || // RI1: the agency's raw-outfit intake — an api_tokens bearer, resolved by the route
    pathname === "/api/agency/character-costs" || // CC1: the characters' costs, read by the CRM — its own api_tokens bearer, resolved by the route
    pathname === "/api/agency/saved-reels" || // SR1: the reels to remake in Saved, read by the CRM — its own api_tokens bearer, resolved by the route
    pathname === "/api/agency/spoken-reels" || // SP1: a model's spoken reel into her Saved folder — its own api_tokens bearer, resolved by the route
    pathname === "/api/media/small" || // CF1: the storage host's Worker asks for a small picture — SMALL_PICTURES_SECRET bearer
    pathname.startsWith("/api/cron") || // Vercel Cron authenticates by CRON_SECRET bearer, not session
    pathname === "/api/workflows/tick" || // pg_cron's minute tick (docs/WORKFLOWS.md): WORKFLOWS_TICK_SECRET bearer
    (process.env.NODE_ENV !== "production" && pathname.startsWith("/dev/")); // MQ1: dev-only previews (app/dev — 404 in production)
  // (crossSite.isMachineApiPath is this list's /api part — scripts/hardening-golden.mts keeps the two in step)

  // a browser-navigation /api path (crossSite.isBrowserNavigationApiPath — the OAuth start and callback) goes on to its
  // route without a session: a JSON 401 is a dead end for a browser; the route checks the session itself (none → 302
  // /login). The public /api paths (crossSite.isPublicApiPath — POST /api/auth/sign-in, /api/auth/forgot and
  // /api/invites/accept) are how a person without a session gets one: they go on the same way; the cross-site rule above
  // still applies to them.
  if (!userId && !isPublic && !isBrowserNavigationApiPath(pathname) && !isPublicApiPath(pathname)) {
    if (pathname.startsWith("/api")) {
      return NextResponse.json({ error: "not signed in" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Per-client kill switch: profiles.is_active = false locks the account out instantly, no deletion.
  // /api/* routes check is_active fail-closed in apiRoute.requireActiveUser() (cached per instance), so skip the
  // redundant Edge→DB hop on API requests; page navigations keep the check with a short active-only isolate cache.
  if (userId && !isPublic && !pathname.startsWith("/api/")) {
    let step = lockStep(mwLock.seen.get(userId), Date.now());
    activeMs = "cached";
    /** the access token the background re-check reads with, taken here in the request */
    let token: string | undefined;
    if (step === "background") {
      const { data: sess } = await supabase.auth.getSession();
      token = sess.session?.access_token;
      // no token to re-check with after the answer: read in the request, as with no entry (never a stale entry left
      // standing with no re-check)
      if (!token) step = "block";
    }
    if (step === "block") {
      // no entry in this isolate (or no token for a re-check): the read runs in the request — a deactivated account is
      // stopped here
      const tActive = performance.now();
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_active")
        .eq("id", userId)
        .maybeSingle();
      activeMs = performance.now() - tActive;
      if (profile && profile.is_active === false) {
        markLocked(mwLock, userId);
        const url = request.nextUrl.clone();
        url.pathname = "/login";
        url.search = "?error=deactivated";
        return NextResponse.redirect(url);
      }
      if (profile) markActive(mwLock, userId, Date.now());
    } else if (step === "background" && token) {
      // OP9 M2: seen active over 15 s ago — the page goes on now; the read runs after the answer with the token taken
      // above (a plain REST fetch: no session refresh, no cookie write). Deactivated → no entry → the next page blocks.
      const uid = userId;
      const bearer = token;
      const later = recheck(mwLock, uid, () => readActiveRest(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, bearer, uid));
      event?.waitUntil(later); // the goldens call middleware(request) alone: the promise runs either way and never rejects
      activeMs = "background";
    }
  }

  // HA1: the Trend Hub auto-link — once per browser until rs_hub_auto is set (the start route sets it on every answer, so
  // nothing loops). Only a signed-in person's top-level page load: never /api, the auth pages, /_next, a file, an RSC fetch
  // or a prefetch (hubAuto.autoLinkTarget). The cookies the session refresh set go with the redirect.
  const autoLink = autoLinkTarget({
    method: request.method,
    pathname,
    search: request.nextUrl.search,
    signedIn: !!userId,
    hasCookie: request.cookies.has(HUB_AUTO_COOKIE),
    header: (name) => request.headers.get(name),
  });
  if (autoLink) {
    const res = NextResponse.redirect(new URL(autoLink, request.nextUrl.origin), 302);
    res.headers.set("Cache-Control", "no-store");
    for (const c of response.cookies.getAll()) res.cookies.set(c);
    return res;
  }

  // OP9 (v): `/o/<labId>`'s open mode goes to its route handler, a real 307 (src/lib/redirectRoutes.ts; `?ne=1` and the
  // not-found stay the page's). The address stays; the request goes on as the page's would (its headers, the refreshed
  // session's cookies), and the cookies the refresh set ride on the answer.
  const openGo = openGoRewriteOf(pathname, request.nextUrl.searchParams);
  if (openGo) {
    const url = request.nextUrl.clone();
    url.pathname = openGo;
    const next = response;
    response = NextResponse.rewrite(url, { request });
    for (const c of next.cookies.getAll()) response.cookies.set(c);
  }

  if (mwTimedPath(pathname)) response.headers.set("Server-Timing", mwServerTiming({ claims: claimsMs, active: activeMs, region: process.env.VERCEL_REGION }));
  return response;
}

export const config = {
  matcher: [
    // every API path (an /api path ending in an image extension must not skip the checks)
    "/api/:path*",
    // everything else except static assets
    // (MQ1: .mp4 too — the empty 360° panels' example turntables, public/figures/mannequin)
    "/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4)$).*)",
  ],
};
