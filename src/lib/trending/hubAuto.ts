// Trend Hub auto-link (HA1, 2026-11-28 — docs/changes/2026-11-28-hub-auto-link.md; docs/TRENDING.md "Trend Hub both ways").
// PURE and edge-safe (no node:* import — the middleware imports it); scripts/hub-golden.mts (M) pins it.
//
// Adam (owner): a person added on Ascensus Lab whose email already has a CRM account is linked to Trend Hub with no click.
// Linking server-to-server on the email alone was refused on 2026-11-01 (a security weakening) and is NOT built: no shared
// key, no "acting user" header. Instead the browser makes the SAME trip as Settings' button, silently — standard OIDC
// `prompt=none` + `login_hint=<the person's own Lab email>`. The CRM answers at once and never shows a screen:
//   code + state            → linked (the callback saves the pair exactly as a button connect does)
//   error=login_required    → no CRM session in this browser, or the CRM session's email ≠ login_hint
//   error=access_denied     → no CRM account / no Trend Hub / the « Ascensus Lab » switch off
//   error=interaction_required → any other case
// The trip:
//   - the middleware: a signed-in person's top-level page load (GET, Sec-Fetch-Dest document / Sec-Fetch-Mode navigate, not
//     an RSC fetch or a prefetch, not /api, the auth pages, /_next or a file) with NO rs_hub_auto cookie → 302
//     /api/agency/oauth/start?silent=1&return=<path+query> (autoLinkTarget — no database call)
//   - start?silent=1: never a screen of ours, never /login, never a notice (silentStartDecision); the try itself sets
//     rs_hub_auto=tried for a day on its redirect, so a failure anywhere after it can never loop
//   - the callback, when the seal says silent: back to the page with no notice (silentCallbackSet)
//   - Disconnect: rs_hub_auto=off for a year — someone who disconnected is never relinked automatically in this browser
//     (Settings' button still works and marks it connected again)
// rs_hub_auto: Path=/, httpOnly, SameSite=Lax, Secure in production. It is per BROWSER (no database flag — no migration).

/** the auto-link cookie: present (any value) = the middleware never redirects */
export const HUB_AUTO_COOKIE = "rs_hub_auto";
/** where the middleware sends a page load */
export const HUB_AUTO_START = "/api/agency/oauth/start";

const DAY_S = 86_400;
/** what the cookie says and for how long */
export const HUB_AUTO = {
  /** linked (or already linked): look again in 30 days */
  connected: { value: "connected", maxAge: 30 * DAY_S },
  /** a try went out, or could not go out: try again tomorrow */
  tried: { value: "tried", maxAge: DAY_S },
  /** the CRM said no (access_denied, interaction_required, anything but login_required): try again in a week */
  triedWeek: { value: "tried", maxAge: 7 * DAY_S },
  /** the person disconnected: never again automatically (a year; the button resets it) */
  off: { value: "off", maxAge: 365 * DAY_S },
} as const;
export type HubAutoSet = keyof typeof HUB_AUTO;

/** the cookie as `res.cookies.set(…)` takes it */
export function hubAutoCookie(set: HubAutoSet, production: boolean = process.env.NODE_ENV === "production") {
  return {
    name: HUB_AUTO_COOKIE,
    value: HUB_AUTO[set].value,
    httpOnly: true,
    secure: production,
    sameSite: "lax" as const,
    path: "/",
    maxAge: HUB_AUTO[set].maxAge,
  };
}

// ── the return path (moved here from hubOauth.ts unchanged, so the edge middleware can use it; hubOauth re-exports it) ──
/** where a person lands after the dance when no (safe) return path was given */
export const HUB_RETURN_DEFAULT = "/settings#hub"; // the box is on Settings

/** A same-origin PATH only: starts with one "/", no "//" or "/\" (a protocol-relative host), no whitespace or control
 *  character (browsers drop tabs / newlines — "/\t/evil" becomes "//evil"), ≤ 512 characters; else /settings#hub. */
export function safeReturnTo(v: unknown): string {
  if (typeof v !== "string" || v.length === 0 || v.length > 512) return HUB_RETURN_DEFAULT;
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return HUB_RETURN_DEFAULT;
  if (/[\s\u0000-\u001f\u007f\\]/.test(v)) return HUB_RETURN_DEFAULT;
  return v;
}

// ── the middleware's question ──
/** never sent to the CRM from these: the API, Next's own paths, the sign-in / account pages, an invite's join page (SR2 —
 *  its path carries the invite's token: it never goes into a return path), well-known files */
const SKIP_PREFIXES = ["/api", "/_next", "/_vercel", "/.well-known", "/login", "/signup", "/auth", "/reset", "/welcome", "/join/"] as const;
/** Next.js router / RSC / data fetches — never a page load */
const ROUTER_HEADERS = ["rsc", "next-router-prefetch", "next-router-state-tree", "next-router-segment-prefetch", "x-middleware-prefetch", "x-nextjs-data"] as const;

/** a top-level page load the person made: Sec-Fetch-Dest document (or, without Dest, Sec-Fetch-Mode navigate) — never an
 *  iframe / embed, never a router fetch, never a prefetch or prerender. No Sec-Fetch header at all (curl, a script) → no. */
export function isTopLevelPageLoad(header: (name: string) => string | null): boolean {
  const dest = (header("sec-fetch-dest") ?? "").trim().toLowerCase();
  const mode = (header("sec-fetch-mode") ?? "").trim().toLowerCase();
  if (dest ? dest !== "document" : mode !== "navigate") return false;
  if (ROUTER_HEADERS.some((n) => header(n) !== null)) return false;
  const purpose = `${header("purpose") ?? ""} ${header("sec-purpose") ?? ""} ${header("x-purpose") ?? ""}`.toLowerCase();
  return !/prefetch|prerender|preview/.test(purpose);
}

export type AutoLinkAsk = {
  method: string;
  pathname: string;
  /** "" or "?…" (nextUrl.search) */
  search: string;
  /** the middleware's own session read (getClaims — no database call) */
  signedIn: boolean;
  /** rs_hub_auto present, whatever its value */
  hasCookie: boolean;
  header: (name: string) => string | null;
};

/** null = serve the page; else the start path the middleware 302s to (silent=1, return = this page's path + query) */
export function autoLinkTarget(a: AutoLinkAsk): string | null {
  if (a.method.toUpperCase() !== "GET" || !a.signedIn || a.hasCookie) return null;
  if (SKIP_PREFIXES.some((p) => a.pathname.startsWith(p))) return null;
  if (a.pathname.slice(a.pathname.lastIndexOf("/") + 1).includes(".")) return null; // a file (robots.txt, a manifest …)
  if (/(^|&)_rsc=/.test(a.search.replace(/^\?/, ""))) return null;
  if (!isTopLevelPageLoad(a.header)) return null;
  const back = `${a.pathname}${a.search}`;
  if (safeReturnTo(back) !== back) return null; // a path the start would not send back as is
  return `${HUB_AUTO_START}?silent=1&return=${encodeURIComponent(back)}`;
}

// ── start?silent=1 ──
/** The CRM sends the person back to the FIXED production callback only: a silent try from any other host (a dev server, a
 *  preview) would end on production without its cookie. True when one of the request's hosts is the callback's. */
export function silentHostOk(hosts: readonly (string | null | undefined)[], callback: string): boolean {
  let want: string;
  try {
    want = new URL(callback).host.toLowerCase();
  } catch {
    return false;
  }
  return hosts.some((h) => typeof h === "string" && h.trim().toLowerCase() === want);
}

/** client accounts' sign-in domain (Phase 2b: `<name>@clients.ascensuslab.com`) — clients are never agency staff, so their
 *  email never travels to the CRM (Fable, 2026-11-28). The route also passes BRAND.clientEmailDomain. */
export const HUB_CLIENT_EMAIL_DOMAIN = "clients.ascensuslab.com";

/** an email at one of the client domains (case-blind; the domain exactly, never a look-alike suffix) */
export function isClientEmail(email: string | null | undefined, domains: readonly string[] = [HUB_CLIENT_EMAIL_DOMAIN]): boolean {
  const e = (email ?? "").trim().toLowerCase();
  return domains.some((d) => {
    const dom = d.trim().toLowerCase().replace(/^@/, "");
    return !!dom && e.endsWith(`@${dom}`);
  });
}

export type SilentStart = { go: "back"; set: "connected" | "tried" | "off"; why: string } | { go: "crm"; loginHint: string };

/** start?silent=1, in order: no session → back (never /login) · a client account (isClientEmail) → back, off 365 days, no
 *  CRM trip (the email never leaves) · already connected → back, connected 30 days · the
 *  connection unreadable / not configured / not the callback's host / no email → back, tried 1 day · else → the CRM with
 *  login_hint = the PERSON's email (trimmed, lower-cased; the CRM compares case-blind). The route sets tried 1 day on the
 *  CRM redirect too. */
export function silentStartDecision(i: {
  signedIn: boolean;
  connection: "connected" | "not" | "unreadable";
  configured: boolean;
  hostOk: boolean;
  email: string | null | undefined;
  /** the client sign-in domains (default: HUB_CLIENT_EMAIL_DOMAIN) */
  clientDomains?: readonly string[];
}): SilentStart {
  if (!i.signedIn) return { go: "back", set: "tried", why: "no session" };
  if (isClientEmail(i.email, i.clientDomains)) return { go: "back", set: "off", why: "a client account (never agency staff)" };
  if (i.connection === "connected") return { go: "back", set: "connected", why: "already connected" };
  if (i.connection === "unreadable") return { go: "back", set: "tried", why: "the connection could not be read" };
  if (!i.configured) return { go: "back", set: "tried", why: "not configured (TRENDING_API_URL)" };
  if (!i.hostOk) return { go: "back", set: "tried", why: "not the callback's host (the CRM answers production only)" };
  const hint = (i.email ?? "").trim().toLowerCase();
  if (!hint || !hint.includes("@") || hint.length > 320 || /[\s\u0000-\u001f\u007f]/.test(hint)) return { go: "back", set: "tried", why: "no email on the session" };
  return { go: "crm", loginHint: hint };
}

// ── the callback ──
/** a silent answer → the cookie: linked → connected (30 days); login_required (no CRM session here, or another account's)
 *  → tried (1 day); access_denied, interaction_required or anything else → tried (7 days) */
export function silentCallbackSet(outcome: string): "connected" | "tried" | "triedWeek" {
  if (outcome === "connected") return "connected";
  if (outcome === "login_required") return "tried";
  return "triedWeek";
}
