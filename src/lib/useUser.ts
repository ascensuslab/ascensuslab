"use client";

// The signed-in user for the client hooks (2026-10-06, docs/INSTANT.md §1 rule 5 + §3) — one
// supabase.auth.getUser() (= one GET /auth/v1/user, the auth server's check of the session) per page instead
// of one per hook instance and call: measured on prod that day, one Studio load asked seven times (useCredits
// twice per instance — the dock, the account popover, the page — and every useUserRowsChannel).
// cachedUser() reads through the client cache (src/lib/clientCache.ts) under "auth:user" with a 30-minute
// TTL (older = answered at once and checked again behind). A null answer — signed out, or the check failed —
// is never kept: the next call asks again, as every call did before. The auth events keep it honest
// (sign-in and sign-out run on this same browser client, then navigate client-side, so the page and its
// cache live on): SIGNED_OUT, or a session of another user, drops the WHOLE client cache — every cached list
// is the signed-in user's (characters, wardrobe, the user); USER_UPDATED drops the user.
// TM1 (2026-11-04 — docs/TEAM.md): the signed-in user is a PERSON; the rows they read are their ACCOUNT's (every row's
// user_id — an owner's is their own id, a member's the owner's). The (app) layout seeds the account (AppShell →
// seedAccount); accountIdOf(user id) answers it for that person, else the id itself (an owner, before the seed, or another
// person signed in since — the seed is per person).

import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { cachedFetch, invalidate, peek, subscribe } from "@/lib/clientCache";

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
    const before = sessionUser !== undefined ? sessionUser : (peek<User>(USER_KEY)?.id ?? id);
    if (event === "SIGNED_OUT" || id !== before) invalidate("");
    else if (event === "USER_UPDATED") invalidate(USER_KEY);
    sessionUser = id;
  });
}

const NO_USER = new Error("no user");

/** The signed-in user (checked by the auth server once per page, then from memory), or null. Never throws. */
export async function cachedUser(): Promise<User | null> {
  watchAuth();
  try {
    return await cachedFetch<User>(
      USER_KEY,
      async () => {
        const {
          data: { user },
        } = await createClient().auth.getUser();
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
export const peekUser = (): User | null => peek<User>(USER_KEY) ?? null;

/** cb() whenever cachedUser()'s answer lands (useSyncExternalStore's subscribe). → unsubscribe */
export const subscribeUser = (cb: () => void): (() => void) => subscribe(USER_KEY, () => cb());

/** TM1: the account the layout read for this person (null = none seeded) */
let seeded: { personId: string; accountId: string } | null = null;
/** AppShell's seed (once per render — the same value every time): `personId` acts for `accountId` */
export function seedAccount(personId: string, accountId: string): void {
  if (!personId || !accountId) return;
  if (seeded?.personId === personId && seeded.accountId === accountId) return;
  seeded = { personId, accountId };
}
/** the ACCOUNT the person reads (the Realtime filters' user_id): the seeded one for that person, else their own id */
export const accountIdOf = (personId: string): string => (seeded && seeded.personId === personId ? seeded.accountId : personId);
