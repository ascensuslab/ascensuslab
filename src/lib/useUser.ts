"use client";

// The signed-in user for the client hooks (docs/INSTANT.md): one answer per page instead of one per hook instance and
// call. Since OP9 (2026-12-12) that answer comes from the session's own token: getClaims checks its signature here
// against the project's public keys (src/lib/supabase/jwks.ts, the same ones the middleware and the layout use), so a
// page asks the network nothing for it on production. The auth server's check (supabase.auth.getUser() = GET
// /auth/v1/user: 0.75-0.99 s on a cold History open, and once more on every page since the running-jobs tray) is asked
// only when the claims cannot be read or checked (no session, an expired or wrongly signed token, a key the JWKS fetch
// does not find, no WebCrypto), and its answer then stands. The hooks need only the person's id and email (SessionUser).
// The token is not a gate here: every read and channel still goes out with it and RLS / Realtime check it again.
// cachedUser() reads through the client cache (src/lib/clientCache.ts) under "auth:user" with a 30-minute TTL (older =
// answered at once and checked again behind). A null answer — signed out, or the check failed — is never kept: the next
// call asks again. The auth events keep it honest (sign-in and sign-out run on this same browser client, then navigate
// client-side, so the page and its cache live on): SIGNED_OUT, or a session of another user, drops the WHOLE client
// cache — every cached list is the signed-in user's; USER_UPDATED drops the user.
// Teams (docs/TEAM.md): the signed-in user is a PERSON; the rows they read are their ACCOUNT's (every row's user_id — an
// owner's is their own id, a member's the owner's). The (app) layout seeds the account (AppShell → seedAccount);
// accountIdOf(user id) answers it for that person, else the id itself (an owner, before the seed, or another person
// signed in since — the seed is per person).

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { claimsOptions } from "@/lib/supabase/jwks";
import { cachedFetch, invalidate, peek, subscribe } from "@/lib/clientCache";

/** what the hooks use of the signed-in person: the id (reads, Realtime filters, the account) and the email (the menu) */
export type SessionUser = { id: string; email?: string };

export const USER_KEY = "auth:user";
const USER_TTL_MS = 30 * 60_000;

let watching = false;
/** the user id of the last auth event (undefined = none heard yet) */
let sessionUser: string | null | undefined;

function watchAuth(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  // synchronous on purpose: an auth callback must not await another supabase call (the client's lock)
  createClient().auth.onAuthStateChange((event, session) => {
    const id = session?.user?.id ?? null;
    const before = sessionUser !== undefined ? sessionUser : (peek<SessionUser>(USER_KEY)?.id ?? id);
    if (event === "SIGNED_OUT" || id !== before) invalidate("");
    else if (event === "USER_UPDATED") invalidate(USER_KEY);
    sessionUser = id;
  });
}

const NO_USER = new Error("no user");

const userOf = (id: unknown, email: unknown): SessionUser | null =>
  typeof id === "string" && id ? (typeof email === "string" && email ? { id, email } : { id }) : null;

/** The person from the session's token, its signature checked against `opts`' public keys (no network when the key is
 *  among them); when the claims cannot be read or checked, the auth server's answer (getUser) instead. null = no one.
 *  Never throws. Exported for the golden (a real auth client on a fake network). */
export async function sessionUserOf(
  auth: Pick<SupabaseClient["auth"], "getClaims" | "getUser">,
  opts: ReturnType<typeof claimsOptions> = claimsOptions(),
): Promise<SessionUser | null> {
  try {
    const { data, error } = await auth.getClaims(undefined, opts);
    const user = error ? null : userOf(data?.claims?.sub, data?.claims?.email);
    if (user) return user;
  } catch {
    // the server's check below
  }
  try {
    const {
      data: { user },
    } = await auth.getUser();
    return user ? userOf(user.id, user.email) : null;
  } catch {
    return null;
  }
}

/** The signed-in person (from the session's checked token, once per page, then from memory), or null. Never throws. */
export async function cachedUser(): Promise<SessionUser | null> {
  watchAuth();
  try {
    return await cachedFetch<SessionUser>(
      USER_KEY,
      async () => {
        const user = await sessionUserOf(createClient().auth);
        if (!user) throw NO_USER; // not kept
        return user;
      },
      { ttlMs: USER_TTL_MS },
    );
  } catch {
    return null;
  }
}

/** The user cachedUser() last answered, synchronously — null before its first answer on this page. */
export const peekUser = (): SessionUser | null => peek<SessionUser>(USER_KEY) ?? null;

/** cb() whenever cachedUser()'s answer lands (useSyncExternalStore's subscribe). → unsubscribe */
export const subscribeUser = (cb: () => void): (() => void) => subscribe(USER_KEY, () => cb());

/** the account the layout read for this person (null = none seeded) */
let seeded: { personId: string; accountId: string } | null = null;
/** AppShell's seed (once per render — the same value every time): `personId` acts for `accountId` */
export function seedAccount(personId: string, accountId: string): void {
  if (!personId || !accountId) return;
  if (seeded?.personId === personId && seeded.accountId === accountId) return;
  seeded = { personId, accountId };
}
/** the ACCOUNT the person reads (the Realtime filters' user_id): the seeded one for that person, else their own id */
export const accountIdOf = (personId: string): string => (seeded && seeded.personId === personId ? seeded.accountId : personId);
