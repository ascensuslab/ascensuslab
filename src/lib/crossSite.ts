// The cross-site request refusal (H1 lockdown, 2026-10-24 — security audit S2's chain) and the legacy-host redirect (LH1,
// 2026-10-30). PURE (the middleware runs them on the edge; scripts/hardening-golden.mts pins them).
//
// The session cookies are SameSite=Lax. The storage host (BRAND.storageUrl) normally sits on a subdomain of the app's
// own domain — the SAME SITE as the app (docs/BRAND.md "The storage-subdomain rule") — so a page there (or any site,
// through a no-preflight text/plain POST) could act as a signed-in victim. During a host switch the storage host may sit
// on another domain for a while (2026-10-30: the app on www.ascensuslab.com, storage still on storage.realstagram.ai) —
// it is then cross-site, which the rule refuses anyway. Every /api/* request whose method changes something (not GET /
// HEAD / OPTIONS) must therefore come from the app itself:
//   - an Origin header, when present, must be one of the app's own origins (production: the brand's app URL and its
//     apex — brand.ts appOrigins(); elsewhere — dev, a preview — also the request's own origin). "null" is refused.
//   - no Origin but a Sec-Fetch-Site header: it must be "same-origin" or "none" (a typed URL / a bookmark).
//     "same-site" is REFUSED: a storage subdomain is same-site.
//   - neither header (node scripts, curl, server-to-server): taken — a browser always sends one of them on a write.
// The machine paths authenticate by signature / bearer / token, never by cookie, so they are exempt: the webhooks,
// the agency's trending push, the MCP, Vercel Cron and pg_cron's tick (the middleware's own public list).
// Answer: 403 { error: "cross-site request refused" }.
// TH2 (2026-11-01): two browser-navigation /api paths (isBrowserNavigationApiPath — the Trend Hub OAuth start and callback)
// reach their route without a session; they are GETs, and stay under this rule for anything else.
// LG1 (2026-11-05): two public /api paths (isPublicApiPath — the sign-in and the Forgot email) reach their route without a
// session; they are POSTs from the login page and stay under this rule (a storage-origin POST to them is refused).
//
// LH1 (docs/BRAND.md "Switching in place"): a request on a LEGACY app host (LEGACY_APP_HOSTS, server env, a comma list —
// 2026-10-30: www.realstagram.ai and realstagram.ai while that domain stays attached) is 308-redirected to the same path
// and query on the brand's app URL — bookmarks and old links land on the new host — EXCEPT the machine paths, which the
// old host keeps SERVING: Atlas / RunPod callbacks carry the base URL fixed at submit (and never follow a redirect), the
// agency's push and the MCP connectors users already configured name the old host. The middleware asks first, before
// the cross-site rule and the session.

import { appOrigins } from "@/lib/brand";

/** the production origins (www and the apex both reach the app) — BR1 (2026-10-29): from the brand (brand.ts appOrigins:
 *  NEXT_PUBLIC_APP_URL's origin + its apex; with no brand env: https://www.realstagram.ai and https://realstagram.ai).
 *  Refusing "same-site" below covers a storage host on a subdomain of the app's domain; a storage host on another
 *  domain is cross-site and refused as well (docs/BRAND.md). */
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
    pathname.startsWith("/api/cron") ||
    pathname === "/api/workflows/tick"
  );
}

/** TH2 (2026-11-01): the browser-navigation /api paths — a top-level GET a browser lands on (Costs' "Connect my CRM account"
 *  link to the OAuth start; the CRM sending the person back to the callback), where the middleware's JSON 401 would be a
 *  dead end. Without a session the middleware lets them reach their route, which checks the session itself (none → 302
 *  /login). They are NOT machine paths: the cross-site rule still applies to any write, and a legacy host still redirects
 *  them. */
export function isBrowserNavigationApiPath(pathname: string): boolean {
  return pathname === "/api/agency/oauth/start" || pathname === "/api/agency/oauth/callback";
}

/** LG1 (2026-11-05 — docs/TEAM.md "The logins"): the public /api paths — how a person WITHOUT a session gets one: POST
 *  /api/auth/sign-in (a name or an email + the password; the server resolves the name, the session cookies land on its
 *  answer) and POST /api/auth/forgot (the recovery email). Without a session the middleware lets them reach their route
 *  (as the browser-navigation paths). They are NOT machine paths: the cross-site rule applies to them (a page on the storage
 *  host must not sign a browser in as someone else — login CSRF), and a legacy host still redirects them. */
export function isPublicApiPath(pathname: string): boolean {
  return pathname === "/api/auth/sign-in" || pathname === "/api/auth/forgot";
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

/** LH1 — where a request on a legacy app host goes: null = serve it here (not a legacy host, a machine path, or a
 *  malformed app URL); else the same path + query on appUrl's origin (the middleware answers 308). `host` is the Host
 *  header, compared lower-cased without its port; `legacyHosts` are bare hosts (LEGACY_APP_HOSTS split on ","). The app's
 *  own host never redirects, even if listed (no loop). */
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
