// The cross-site request refusal (H1 lockdown, 2026-10-24 — security audit S2's chain). PURE (the middleware runs it on
// the edge; scripts/hardening-golden.mts pins it).
//
// The session cookies are SameSite=Lax and storage.realstagram.ai is the SAME SITE as the app, so a page there (or any
// site, through a no-preflight text/plain POST) could act as a signed-in victim. Every /api/* request whose method
// changes something (not GET / HEAD / OPTIONS) must therefore come from the app itself:
//   - an Origin header, when present, must be one of the app's own origins (production: https://www.realstagram.ai
//     and https://realstagram.ai; elsewhere — dev, a preview — also the request's own origin). "null" is refused.
//   - no Origin but a Sec-Fetch-Site header: it must be "same-origin" or "none" (a typed URL / a bookmark).
//     "same-site" is REFUSED: storage.realstagram.ai is same-site.
//   - neither header (node scripts, curl, server-to-server): taken — a browser always sends one of them on a write.
// The machine paths authenticate by signature / bearer / token, never by cookie, so they are exempt: the webhooks,
// the agency's trending push, the MCP, Vercel Cron and pg_cron's tick (the middleware's own public list).
// Answer: 403 { error: "cross-site request refused" }.

import { appOrigins } from "@/lib/brand";

/** the production origins (www and the apex both reach the app) — BR1 (2026-10-29): from the brand (brand.ts appOrigins:
 *  NEXT_PUBLIC_APP_URL's origin + its apex; Realstagram: https://www.realstagram.ai and https://realstagram.ai). The
 *  same-site rule below assumes the storage host is a subdomain of the app's domain (docs/BRAND.md). */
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
