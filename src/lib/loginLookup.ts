// The login's name, on the server (LG1, 2026-11-05 — docs/TEAM.md "The logins"). Daniel: "make it so i can login with
// daniel, adam can login with adam, rhein can login just with rhein" → "same for andrei"; then "the name should be the
// username that they assign it to them freely, so username can be changed in settings for your account too". SERVER ONLY
// (the service role).
//   resolveLogin(login)        POST /api/auth/sign-in and /api/auth/forgot: lib/auth resolveLoginEmailWith with the lookup
//                              below — an email as typed; a name → the person whose profiles.username it is → their auth
//                              email (one profiles read + one admin read); no such username → <name>@<client domain>
//   usernameEmail(admin, name) the lookup: profiles.username = name → auth.admin.getUserById(id).user.email; none → null
//                              (an orphan profile — no login behind it — is none too); a failed profiles read THROWS (the
//                              route answers 503 in words — never as "wrong login", never as "no such user")
//   loginDeps / setLoginDeps   the service-role client, the cookie server client's auth (the sign-in's session cookies land
//                              on the route's answer) and an anon client's auth (the recovery email, nothing kept) —
//                              injectable: scripts/hardening-golden.mts drives both routes offline with fakes
//   ownUsername / changeUsername   Settings' "Your account" box (GET / PATCH /api/account/profile): the PERSON's username —
//                              the rule (team.ts MEMBER_USERNAME_RE, checked by the route), unique across profiles, and never
//                              another login's local part on the client domain (`admin`, `team`, `agent`, `poctest` — a name
//                              must never shadow a synthetic login) → 409 "That username is taken — pick another."; a change
//                              takes effect at the next sign-in (the session is untouched)
// Nothing here logs a login, a password or an address.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { CLIENT_EMAIL_DOMAIN, resolveLoginEmailWith } from "@/lib/auth";
import { ACCOUNT_COPY } from "@/lib/accountProfile";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { authUserByEmail } from "@/lib/teamStore";

type Auth = SupabaseClient["auth"];

/** the clients the two sign-in routes use (the real ones unless the golden injected fakes) */
export type LoginDeps = {
  /** the service-role client (the username lookup) */
  admin: () => SupabaseClient;
  /** the cookie server client's auth — signInWithPassword there puts the session cookies on the route's answer */
  cookieAuth: () => Promise<Pick<Auth, "signInWithPassword">>;
  /** an anon client's auth (no session kept, the implicit flow: the recovery email's link is the template's token hash) */
  anonAuth: () => Pick<Auth, "resetPasswordForEmail">;
};

const REAL: LoginDeps = {
  admin: () => createAdminClient(),
  cookieAuth: async () => (await createClient()).auth,
  anonAuth: () =>
    createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: "implicit" },
    }).auth,
};
let injected: LoginDeps | null = null;
/** The golden: fakes (null = the real clients). */
export function setLoginDeps(d: LoginDeps | null): void {
  injected = d;
}
export const loginDeps = (): LoginDeps => injected ?? REAL;

/** The auth email of the person whose profiles.username is `username` (already lower-cased + the username's shape), or null. */
export async function usernameEmail(admin: SupabaseClient, username: string): Promise<string | null> {
  const { data, error } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (error) throw new Error(`login lookup: the profiles read failed: ${error.message}`);
  const id = (data as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !id) return null;
  const { data: found, error: userErr } = await admin.auth.admin.getUserById(id);
  if (userErr) {
    // a profile with no login behind it reads as no such username (the fallback); anything else is the service failing
    if (userErr.status === 404 || /not found/i.test(userErr.message ?? "")) return null;
    throw new Error(`login lookup: the login read failed: ${userErr.message}`);
  }
  const email = found?.user?.email;
  return typeof email === "string" && email ? email : null;
}

/** The address a typed login signs in as (lib/auth resolveLoginEmailWith + the lookup — the service-role client is made only
 *  when a name is looked up). Throws when the lookup fails. */
export function resolveLogin(login: string): Promise<string> {
  return resolveLoginEmailWith(login, (name) => usernameEmail(loginDeps().admin(), name));
}

/** an auth-service error the two routes read */
export type AuthFault = { code?: string | null; status?: number | null; name?: string | null; message?: string | null } | null | undefined;
/** Supabase's rate limit (over_request_rate_limit, over_email_send_rate_limit, a 429) */
export const rateLimited = (e: AuthFault): boolean => !!e && ((e.code ?? "").startsWith("over_") || e.status === 429);
/** the auth service not reached / failing (a network error, a 5xx) — not a refused grant */
export const unreachable = (e: AuthFault): boolean => !!e && (e.name === "AuthRetryableFetchError" || (typeof e.status === "number" && (e.status === 0 || e.status >= 500)));

/** The JSON body's string fields (anything else → ""). */
export function bodyStrings(raw: unknown, keys: readonly string[]): Record<string, string> {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(keys.map((k) => [k, typeof o[k] === "string" ? (o[k] as string) : ""]));
}

// ── Settings' "Your account": the person's username ─────────────────────────────────────────────────────────────────

/** a refusal in words (409 — the username is taken, or would shadow another login) */
export class UsernameRefusal extends Error {
  readonly status = 409;
  constructor(message: string) {
    super(message);
    this.name = "UsernameRefusal";
  }
}

/** The person's profiles.username (null = none — the menu shows the email). */
export async function ownUsername(admin: SupabaseClient, personId: string): Promise<string | null> {
  const { data, error } = await admin.from("profiles").select("username").eq("id", personId).maybeSingle();
  if (error) throw new Error(`account: the profile read failed: ${error.message}`);
  const u = (data as { username?: unknown } | null)?.username;
  return typeof u === "string" && u ? u : null;
}

/** The person's username → `username` (already the rule's shape, lower-cased — the route reads it with
 *  accountProfile.readUsernameInput). The same as now → nothing written. Another profile holds it, or another LOGIN is
 *  `<username>@<client domain>` (a synthetic login: `admin`, `team`, …) → UsernameRefusal (409), nothing written. A race on
 *  the unique index (23505) → the same 409. → the username the profile holds now. */
export async function changeUsername(admin: SupabaseClient, personId: string, username: string, clientDomain: string = CLIENT_EMAIL_DOMAIN): Promise<string> {
  const me = personId.toLowerCase();
  if ((await ownUsername(admin, personId)) === username) return username;
  const { data: holder, error: holderErr } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (holderErr) throw new Error(`account: the usernames read failed: ${holderErr.message}`);
  const holderId = (holder as { id?: unknown } | null)?.id;
  if (typeof holderId === "string" && holderId.toLowerCase() !== me) throw new UsernameRefusal(ACCOUNT_COPY.taken);
  // a name must never shadow a synthetic login: `<name>@<client domain>` belonging to anyone else is taken too
  const shadow = await authUserByEmail(admin, `${username}@${clientDomain.toLowerCase()}`);
  if (shadow && shadow !== me) throw new UsernameRefusal(ACCOUNT_COPY.taken);
  const { error } = await admin.from("profiles").update({ username }).eq("id", personId);
  if (error && error.code === "23505") throw new UsernameRefusal(ACCOUNT_COPY.taken);
  if (error) throw new Error(`account: the username write failed: ${error.message}`);
  return username;
}
