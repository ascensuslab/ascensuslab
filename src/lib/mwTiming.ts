// OP9 M1 (2026-12-12, audit-1207/wave3/op9.md "The middleware's hops" (iii)): the middleware's own Server-Timing on page
// answers (documents and RSC navigations; never /api, whose routes write their own), so a real navigation shows in
// DevTools › Network › Timing what the edge spent before the page: the session check (mw-claims), the lock check
// (mw-active: its read, or 0 with desc "cached" when the 15 s entry answered) and the edge region it ran in (mw-region).
// Durations and a region name only: nothing about the person. Edge-safe, no imports.

/** active: the read's ms, "cached" (the 15 s entry answered), "background" (re-checked after the answer, OP9 M2) or "none"
 *  (no lock check on this path: signed out, a public page) */
export type MwTimes = { claims: number; active: number | "cached" | "background" | "none"; region?: string | null };

const ms = (v: number): string => (Number.isFinite(v) && v >= 0 ? (Math.round(v * 10) / 10).toString() : "0");

/** the header's value. Pure. The region keeps [a-z0-9] only. */
export function mwServerTiming(t: MwTimes): string {
  const region = (t.region ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);
  const parts = [`mw-claims;dur=${ms(t.claims)}`, typeof t.active === "number" ? `mw-active;dur=${ms(t.active)}` : `mw-active;dur=0;desc="${t.active}"`];
  if (region) parts.push(`mw-region;desc="${region}"`);
  return parts.join(", ");
}

/** whether this path's answer carries it: page paths only (an /api route's own Server-Timing is never overwritten). Pure. */
export const mwTimedPath = (pathname: string): boolean => !pathname.startsWith("/api/") && pathname !== "/api";
