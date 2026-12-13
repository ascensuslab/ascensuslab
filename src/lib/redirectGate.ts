// OP9 (v), 2026-12-13: the session gate of an address that only sends the person on (src/lib/redirectRoutes.ts). These
// answer from a route handler, so no (app) layout runs: the route asks the API routes' own gate (apiRoute.requireActiveUser,
// the lock check, remembered 10 s per instance) beside its target's reads, and gives the target only when the gate lets
// the person on. The target's reads are the cookie-bound client's (RLS: the acting account's own rows), so a redirect
// never names another account's id; a refused person's target is dropped unread by anyone.
// The middleware has already sent a person with no session to /login; this one also stops a locked account inside the
// middleware's 15 s window. SERVER ONLY.

import { NextResponse } from "next/server";
import { ACCOUNT_DEACTIVATED, requireActiveUser } from "@/lib/apiRoute";

/** where the person goes instead of the target: null = on to it. No session → /login; a locked account →
 *  /login?error=deactivated (as the layout and the middleware send it); any other refusal (no profile, the check failed)
 *  → `unchecked`, a page whose own layout decides, with nothing of the target in the answer. */
export async function redirectGate(unchecked: string): Promise<string | null> {
  let refusal: NextResponse | null;
  try {
    ({ refusal } = await requireActiveUser());
  } catch {
    return unchecked; // it never throws; if it did, nothing of the target goes out
  }
  if (!refusal) return null;
  if (refusal.status === 401) return "/login";
  const body = (await refusal.json().catch(() => null)) as { error?: unknown } | null;
  return refusal.status === 403 && body?.error === ACCOUNT_DEACTIVATED ? "/login?error=deactivated" : unchecked;
}

/** the gate and the target's reads side by side (one round trip, not two); the target only when the gate lets the person
 *  on. A target that fails or finds nothing → `none`. */
export async function gatedTarget(paths: { unchecked: string; none: string }, target: () => Promise<string | null>): Promise<string> {
  const [stop, to] = await Promise.all([redirectGate(paths.unchecked), target().catch(() => null)]);
  return stop ?? to ?? paths.none;
}

/** a real 307 to a path of this site, as a relative Location (as next.config's redirects answer: the browser resolves it
 *  against the address it asked for, whatever host the server sees); never stored (the target is the person's own). Only
 *  a site path goes out ("/…", never "//…"): anything else → History. */
export function redirect307(_request: Request, path: string): NextResponse {
  const to = path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\") ? path : "/history";
  return new NextResponse(null, { status: 307, headers: { Location: to, "Cache-Control": "private, no-store" } });
}
