// The cross-site request refusal and the legacy-host redirect. PURE (the middleware runs them on the edge;
// scripts/hardening-golden.mts pins them).
//
// Session cookies are SameSite=Lax. The storage host (BRAND.storageUrl) normally sits on a subdomain of the app's
// domain — the SAME SITE (docs/BRAND.md "The storage-subdomain rule") — so a page there (or any site, through a
// no-preflight text/plain POST) could act as a signed-in victim. A storage host on another domain is cross-site and
// refused anyway. Every /api/* request whose method changes something (not GET / HEAD / OPTIONS) must come from the app:
//   - an Origin header, when present, must be one of the app's own origins (production: brand.ts appOrigins(); elsewhere
//     — dev, a preview — also the request's own origin). "null" is refused.
//   - no Origin but a Sec-Fetch-Site header: it must be "same-origin" or "none" (a typed URL / a bookmark).
//     "same-site" is REFUSED: a storage subdomain is same-site.
//   - neither header (node scripts, curl, server-to-server): taken — a browser always sends one of them on a write.
// The machine paths authenticate by signature / bearer / token, never by cookie, so they are exempt: the webhooks, the
// agency's trending push, the MCP, Vercel Cron and pg_cron's tick (the middleware's public list).
// Answer: 403 { error: "cross-site request refused" }.
// The browser-navigation paths (isBrowserNavigationApiPath) and the public paths (isPublicApiPath) reach their route
// without a session but stay under this rule.
//
// Legacy hosts (LEGACY_APP_HOSTS, server env, a comma list; docs/BRAND.md "Switching in place"): a request there is
// 308-redirected to the same path and query on the brand's app URL — EXCEPT the machine paths, which the old host keeps
// SERVING: Atlas / RunPod callbacks carry the base URL fixed at submit (and never follow a redirect), and the agency's
// push and users' MCP connectors name the old host. The middleware asks this first, before the cross-site rule and the
// session.

import { appOrigins } from "@/lib/brand";

/** the production origins (brand.ts appOrigins: NEXT_PUBLIC_APP_URL's origin + its apex). Refusing "same-site" below
 *  covers a storage host on a subdomain of the app's domain; one on another domain is cross-site and refused as well. */
export const APP_ORIGINS: readonly string[] = appOrigins();
export const CROSS_SITE_REFUSED = "cross-site request refused";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** the machine routes (signature / bearer / token auth — the middleware's public list, its /api part) */
export function isMachineApiPath(pathname: string): boolean {
  return (
    pathname.startsWith("/api/webhooks") ||
    pathname === "/api/trending/webhook" ||
    pathname === "/api/mcp" ||
    pathname.startsWith("/api/mcp/") ||
    pathname === "/api/agency/raw-outfits" ||
    pathname === "/api/agency/character-costs" ||
    pathname === "/api/agency/saved-reels" ||
    pathname === "/api/agency/spoken-reels" ||
    pathname === "/api/media/small" ||
    pathname.startsWith("/api/cron") ||
    pathname === "/api/workflows/tick"
  );
}

/** the browser-navigation /api paths — a top-level GET a browser lands on (the OAuth start link in Costs, the CRM's
 *  callback), where the middleware's JSON 401 would be a dead end. Without a session they reach their route, which
 *  checks the session itself (none → 302 /login). NOT machine paths: the cross-site rule still applies to any write,
 *  and a legacy host still redirects them. */
export function isBrowserNavigationApiPath(pathname: string): boolean {
  return pathname === "/api/agency/oauth/start" || pathname === "/api/agency/oauth/callback";
}

/** the public /api paths — how a person WITHOUT a session gets one (docs/TEAM.md "The logins"): POST
 *  /api/auth/sign-in (a name or an email + the password), POST /api/auth/forgot (the recovery email) and POST
 *  /api/invites/accept (SR2 — joining a team through an invite's link: the token is the key). Without a session they
 *  reach their route. NOT machine paths: the cross-site rule applies (a page on the storage host must not sign a browser
 *  in as someone else — login CSRF), and a legacy host still redirects them. */
export function isPublicApiPath(pathname: string): boolean {
  return pathname === "/api/auth/sign-in" || pathname === "/api/auth/forgot" || pathname === "/api/invites/accept";
}

/** the origins a write may come from: the production two, APP_URL's, and — off production — the request's own */
export function allowedOrigins(opts: { selfOrigin: string; production: boolean; appUrl?: string | null }): string[] {
  const out = new Set(APP_ORIGINS);
  if (opts.appUrl) {
    try {
      out.add(new URL(opts.appUrl).origin);
    } catch {
      // a malformed APP_URL adds nothing
    }
  }
  if (!opts.production && opts.selfOrigin) out.add(opts.selfOrigin);
  return [...out];
}

/** null = the request may go on; else the refusal's words (see the header) */
export function crossSiteRefusal(req: {
  method: string;
  pathname: string;
  origin: string | null;
  secFetchSite: string | null;
  allowed: readonly string[];
}): string | null {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return null;
  if (!req.pathname.startsWith("/api/") && req.pathname !== "/api") return null;
  if (isMachineApiPath(req.pathname)) return null;
  if (req.origin !== null && req.origin !== "") {
    return req.allowed.includes(req.origin.trim().toLowerCase().replace(/\/+$/, "")) ? null : CROSS_SITE_REFUSED;
  }
  if (req.secFetchSite !== null && req.secFetchSite !== "") {
    const s = req.secFetchSite.trim().toLowerCase();
    return s === "same-origin" || s === "none" ? null : CROSS_SITE_REFUSED;
  }
  return null;
}

/** Where a request on a legacy app host goes: null = serve it here (not a legacy host, a machine path, or a malformed
 *  app URL); else the same path + query on appUrl's origin (the middleware answers 308). `host` is the Host header,
 *  compared lower-cased without its port; `legacyHosts` are bare hosts. The app's own host never redirects, even if
 *  listed (no loop). */
export function legacyHostRedirect(host: string | null, url: URL, legacyHosts: readonly string[], appUrl: string): URL | null {
  if (!host || legacyHosts.length === 0) return null;
  const bare = (h: string) => h.trim().toLowerCase().replace(/:\d+$/, "");
  const h = bare(host);
  if (!h || !legacyHosts.some((l) => bare(l) === h)) return null;
  if (isMachineApiPath(url.pathname)) return null;
  let app: URL;
  try {
    app = new URL(appUrl);
  } catch {
    return null;
  }
  if (app.hostname.toLowerCase() === h) return null;
  // set on a URL of the app's origin, never parsed from the path: a path like "//evil.example/x" stays a path
  const out = new URL(app.origin);
  out.pathname = url.pathname;
  out.search = url.search;
  return out;
}
