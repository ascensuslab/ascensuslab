import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { BRAND } from "@/lib/brand";
import { allowedOrigins, crossSiteRefusal, isBrowserNavigationApiPath, isPublicApiPath, legacyHostRedirect } from "@/lib/crossSite";
import { OP_HEADER } from "@/lib/accountEvents";

// Refreshes the Supabase session cookie on every request and gates the app:
// unauthenticated page loads redirect to /login; API routes answer 401 JSON.
// LH1 (2026-10-30, docs/BRAND.md "Switching in place"): FIRST, a request on a legacy app host (LEGACY_APP_HOSTS, server
// env, comma list; unset = none) is 308-redirected to the same path + query on BRAND.appUrl — except the machine paths
// (crossSite.isMachineApiPath: webhooks, the trending push, the MCP, the crons, the tick), which the old host keeps serving.
// H1 lockdown (2026-10-24, security audit S2 + scaling P6):
//   - a write to /api/* (not GET / HEAD / OPTIONS) from another site is refused first, 403 { error: "cross-site request
//     refused" } — src/lib/crossSite.ts (the Origin, else Sec-Fetch-Site; a storage host on a subdomain of the app's
//     domain is same-site, so "same-site" is refused too); the machine paths below are exempt.
//   - the session is read with getClaims() (the JWT verified locally against the project's signing keys, cached; a
//     symmetric-key project falls back to the Auth server, as getUser did) instead of getUser() (one Auth round trip per
//     request). It refreshes an expiring session first, exactly as getUser did (both start from getSession()).
//   - the matcher now runs on EVERY /api path (before, an /api path ending in .png / .svg / … skipped the middleware).
// The routes check the session AND the kill switch themselves (apiRoute.requireActiveUser — fails closed); this
// middleware's is_active read keeps failing open (Daniel's Phase F choice).
export async function middleware(request: NextRequest) {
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

  // WD1 (2026-11-06 — src/lib/accountEvents.ts): the request's method + path for the account's event log — the session gate
  // (apiRoute.requireUser) reads it once the person is known and notes a write; never a body. Set for every /api path, dropped
  // for every other: a value a client sent never reaches the gate.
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
  try {
    const { data } = await supabase.auth.getClaims();
    userId = typeof data?.claims?.sub === "string" && data.claims.sub ? data.claims.sub : null;
  } catch {
    userId = null;
  }

  const isPublic =
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") || // built but gated (NEXT_PUBLIC_SIGNUPS_ENABLED)
    pathname.startsWith("/auth") ||
    pathname.startsWith("/api/webhooks") || // provider callbacks authenticate by signature, not session
    pathname === "/api/trending/webhook" || // the agency's trending push (2026-09-30): TRENDING_WEBHOOK_SECRET bearer
    pathname === "/api/mcp" || pathname.startsWith("/api/mcp/") || // the MCP server (2026-10-02): a per-user token in the path, resolved by the route
    pathname.startsWith("/api/cron") || // Vercel Cron authenticates by CRON_SECRET bearer, not session
    pathname === "/api/workflows/tick"; // pg_cron's minute tick (2026-10-07, docs/WORKFLOWS.md): WORKFLOWS_TICK_SECRET bearer
  // (crossSite.isMachineApiPath is this list's /api part — scripts/hardening-golden.mts keeps the two in step)

  // TH2 (2026-11-01): a browser-navigation /api path (crossSite.isBrowserNavigationApiPath — the Trend Hub OAuth start and
  // callback) goes on to its route without a session: a JSON 401 is a dead end for a browser; the route checks the session
  // itself (none → 302 /login).
  // LG1 (2026-11-05): the two public /api paths (crossSite.isPublicApiPath — POST /api/auth/sign-in and /api/auth/forgot) are
  // how a person without a session gets one: they go on to their route the same way; the cross-site rule above still
  // applies to them (they are not machine paths).
  if (!userId && !isPublic && !isBrowserNavigationApiPath(pathname) && !isPublicApiPath(pathname)) {
    if (pathname.startsWith("/api")) {
      return NextResponse.json({ error: "not signed in" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Per-client kill switch (Phase F): profiles.is_active = false locks the
  // account out instantly, no deletion. The own-row RLS policy makes the flag
  // readable with the user's own session. Missing row / transient error fails
  // open so an infra hiccup can't lock everyone out (the API routes check it
  // again and fail CLOSED — apiRoute.requireActiveUser).
  if (userId && !isPublic) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_active")
      .eq("id", userId)
      .maybeSingle();
    if (profile && profile.is_active === false) {
      if (pathname.startsWith("/api")) {
        return NextResponse.json({ error: "account deactivated" }, { status: 403 });
      }
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "?error=deactivated";
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: [
    // every API path (H1: an /api path ending in an image extension no longer skips the checks)
    "/api/:path*",
    // everything else except static assets
    "/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
