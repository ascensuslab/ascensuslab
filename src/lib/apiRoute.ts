import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";

// The session routes' shared scaffolding (2026-09-26 cleanup, slice 3). Small,
// explicit pieces — every route still spells out its own order of checks:
//
//   const { user, refusal } = await requireActiveUser();
//   if (!user) return refusal; // 401 not signed in · 403 account deactivated · 503 the account could not be checked
//
//   } catch (err) {
//     return failed(err);
//   }
//
// Not for webhooks/* (signature / token auth) or cron/* (CRON_SECRET).
//
// H1 lockdown (2026-10-24, security audit S5 + scaling P6): the kill switch (profiles.is_active) is checked HERE, in
// every session route — before, only the middleware read it (and failed open). This check fails CLOSED: a profile
// that cannot be read refuses the request (503); a missing profile row refuses it too (403 "account not found"). An
// active answer is remembered for ACTIVE_TTL_MS per server instance (a deactivation lands within seconds; a
// deactivated answer is never remembered). The session itself is read with getClaims() — the JWT verified locally
// against the project's signing keys (cached 10 min) instead of one Auth round trip per request (getUser). The
// middleware still runs first (session refresh, its own fail-open is_active read, the cross-site check).
//   requireActiveUser() → { user } | { refusal }: the gate every route opens with (the 401 / 403 / 503 answer ready).
//   requireUser()       → the user | null (no session); THROWS SessionRefusal (403 / 503) — for callers whose catch
//                         turns a thrown `status` into the answer: the workflow routes' handlers (failure() reads
//                         err.status), failed() below.

/** The signed-in user as the routes use it (the JWT's claims: the id and the email). */
export type SessionUser = { id: string; email: string | null };

export const ACCOUNT_DEACTIVATED = "account deactivated";
export const ACCOUNT_MISSING = "account not found";
export const ACCOUNT_UNCHECKED = "the account could not be checked — try again";

/** A session that must not go on: 403 (deactivated / no profile) or 503 (the check itself failed — fails closed). */
export class SessionRefusal extends Error {
  constructor(
    readonly status: 403 | 503,
    message: string,
  ) {
    super(message);
    this.name = "SessionRefusal";
  }
}

/** how long an "active" answer is trusted per server instance */
export const ACTIVE_TTL_MS = 10_000;
const activeSeen = new Map<string, number>();

/** profiles.is_active for this user, read with the service role: active → returns; else throws SessionRefusal. */
async function assertActive(userId: string): Promise<void> {
  const at = activeSeen.get(userId);
  if (at !== undefined && Date.now() - at < ACTIVE_TTL_MS) return;
  let row: { is_active?: unknown } | null;
  try {
    const { data, error } = await createAdminClient().from("profiles").select("is_active").eq("id", userId).maybeSingle();
    if (error) throw new Error(error.message);
    row = data as { is_active?: unknown } | null;
  } catch (e) {
    console.error(`requireUser: profiles read failed (refused): ${e instanceof Error ? e.message : String(e)}`);
    throw new SessionRefusal(503, ACCOUNT_UNCHECKED);
  }
  if (!row) throw new SessionRefusal(403, ACCOUNT_MISSING);
  if (row.is_active === false) {
    activeSeen.delete(userId);
    throw new SessionRefusal(403, ACCOUNT_DEACTIVATED);
  }
  if (activeSeen.size > 1000) activeSeen.clear();
  activeSeen.set(userId, Date.now());
}

/** The signed-in, ACTIVE user from the session cookie, or null when there is no session. Throws SessionRefusal
 *  (403 deactivated / no profile, 503 not checkable) — see the header; routes use requireActiveUser(). */
export async function requireUser(): Promise<SessionUser | null> {
  let user: SessionUser | null = null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const c = data?.claims;
    if (c && typeof c.sub === "string" && c.sub) user = { id: c.sub, email: typeof c.email === "string" && c.email ? c.email : null };
  } catch (e) {
    // not an auth answer (the signing keys unreachable, …): refused, never let through
    console.error(`requireUser: the session could not be read (refused): ${e instanceof Error ? e.message : String(e)}`);
    throw new SessionRefusal(503, ACCOUNT_UNCHECKED);
  }
  if (!user) return null;
  await assertActive(user.id);
  return user;
}

/** The gate every session route opens with: { user } or { refusal } — 401 not signed in, 403 account deactivated /
 *  not found, 503 the account could not be checked. */
export async function requireActiveUser(): Promise<{ user: SessionUser; refusal: null } | { user: null; refusal: NextResponse }> {
  try {
    const user = await requireUser();
    return user ? { user, refusal: null } : { user: null, refusal: unauthorized() };
  } catch (e) {
    const r = e instanceof SessionRefusal ? e : new SessionRefusal(503, ACCOUNT_UNCHECKED);
    return { user: null, refusal: NextResponse.json({ error: r.message }, { status: r.status }) };
  }
}

/** The 401 every session route answers without a user (the middleware answers the same). */
export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "not signed in" }, { status: 401 });
}

/** An error's message: the Error's own, else String(err). */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The { error } answer, 500 unless a status is given. Pass a string to add a
 * route-specific hint: failed(errorMessage(err) + " — run …sql first").
 * A SessionRefusal answers its own status (403 / 503) whatever is given.
 */
export function failed(err: unknown, status = 500): NextResponse {
  if (err instanceof SessionRefusal) return NextResponse.json({ error: err.message }, { status: err.status });
  return NextResponse.json({ error: errorMessage(err) }, { status });
}
