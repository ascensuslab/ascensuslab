// OP9 M2 (2026-12-12; his word 13:07Z on the audit's card "Let pages open without waiting for the account lock check?" →
// "Check in the background"; plan: audit-1207/wave3/op9.md "The middleware's hops" (i)). The middleware's lock check
// (profiles.is_active) per isolate:
//   - no entry for the person            → "block": the read runs in the request, as before (a deactivated answer → 307
//                                           /login?error=deactivated; an active one makes the entry);
//   - an entry under MW_ACTIVE_TTL_MS     → "fresh": no read, as before;
//   - an entry older than that            → "background": the page goes on NOW and the read runs after the answer
//                                           (event.waitUntil). Active → the entry is renewed; deactivated → the entry is
//                                           DELETED, so the next page view blocks on a real read and gets the 307; an
//                                           error or no row → nothing changes (fail open, as today).
// One background read per person in flight (a second page view joins it). The background read is a plain fetch to the
// REST endpoint with the access token captured in the request: it never refreshes or writes the session (no cookie client
// runs after the answer). Every /api route stays the closed gate (apiRoute.requireActiveUser).
// Edge-safe, no imports.

export const MW_ACTIVE_TTL_MS = 15_000;
/** the entries kept per isolate before they are all dropped (as before) */
const MAX_SEEN = 1000;

export type LockStep = "block" | "fresh" | "background";

/** what this page view does about the lock check. Pure. A clock that went back reads as stale (background). */
export function lockStep(seenAt: number | undefined, now: number, ttl = MW_ACTIVE_TTL_MS): LockStep {
  if (seenAt === undefined) return "block";
  const age = now - seenAt;
  return age >= 0 && age < ttl ? "fresh" : "background";
}

export type LockMemo = { seen: Map<string, number>; inflight: Map<string, Promise<void>> };
export const newLockMemo = (): LockMemo => ({ seen: new Map(), inflight: new Map() });

/** the person was read active now */
export function markActive(memo: LockMemo, userId: string, now: number): void {
  if (memo.seen.size > MAX_SEEN) memo.seen.clear();
  memo.seen.set(userId, now);
}
/** the person was read deactivated: no entry, so the next page view blocks on a real read */
export function markLocked(memo: LockMemo, userId: string): void {
  memo.seen.delete(userId);
}

/** the background re-check, once per person in flight: `read` answers true (active), false (deactivated) or null (an
 *  error, no row: nothing changes). Never rejects. */
export function recheck(memo: LockMemo, userId: string, read: () => Promise<boolean | null>, now: () => number = Date.now): Promise<void> {
  const running = memo.inflight.get(userId);
  if (running) return running;
  const p = Promise.resolve()
    .then(read)
    .then((active) => {
      if (active === true) markActive(memo, userId, now());
      else if (active === false) markLocked(memo, userId);
    })
    .catch(() => {})
    .finally(() => {
      memo.inflight.delete(userId);
    });
  memo.inflight.set(userId, p);
  return p;
}

/** profiles.is_active through the REST endpoint with the person's own access token (RLS: select own row): true, false,
 *  or null for any error / no row. A plain fetch: no session refresh, no cookie. */
export async function readActiveRest(base: string, anonKey: string, token: string, userId: string, fetchImpl: typeof fetch = fetch): Promise<boolean | null> {
  try {
    const res = await fetchImpl(`${base}/rest/v1/profiles?select=is_active&id=eq.${encodeURIComponent(userId)}`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as unknown;
    const row = Array.isArray(rows) ? (rows[0] as { is_active?: unknown } | undefined) : undefined;
    if (!row) return null;
    return row.is_active === false ? false : true;
  } catch {
    return null;
  }
}
