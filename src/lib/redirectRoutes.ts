// OP9 (v), 2026-12-13 (docs/changes/2026-12-13-op9-real-redirects.md): the addresses that only send the person on answer a
// real 307 from a route handler, before any page byte. They are `/` (and `/?reuse=<id>`), `/runs/<id>` and the open mode
// of `/o/<labId>`. As pages under (app)/loading.tsx's boundary they answered 200 with the whole shell, and the move came
// in the stream (NEXT_REDIRECT + a meta refresh): a second full document load, 0.7–2 s on www (wave3/walks/results-354.md).
// `/o/<labId>` keeps its page for `?ne=1` (CT10's Apply Native Export) and for the not-found answer, so the middleware
// rewrites only its open mode to the route `/o/<labId>/go`. Pure and edge-safe: the middleware imports it.

/** the open mode's not-found: the route sends an unknown or foreign labId back to the page with this flag, and the page
 *  answers the standard not-found at once (no read). The rewrite skips it, so it never loops. */
export const OPEN_MISSING = "missing";

/** `/o/<labId>` in its open mode (not `ne=1`, as ctExport/open.ts openModeOf reads it; no `missing` flag) → the path
 *  the middleware rewrites it to; null = the request goes on to the page */
export function openGoRewriteOf(pathname: string, params: URLSearchParams): string | null {
  const m = /^\/o\/([^/]+)$/.exec(pathname);
  if (!m) return null;
  if (params.get("ne") === "1" || params.has(OPEN_MISSING)) return null;
  return `/o/${m[1]}/go`;
}

/** where an unknown or foreign labId is sent: the page, with the flag (the segment as a path segment, colon encoded) */
export function openMissingPathOf(labId: string): string {
  let seg = labId;
  try {
    seg = decodeURIComponent(labId);
  } catch {
    // not decodable: as it came
  }
  return `/o/${encodeURIComponent(seg)}?${OPEN_MISSING}=1`;
}
