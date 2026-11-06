import { NextResponse } from "next/server";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OP_HEADER, appEventOf, recordEvent } from "@/lib/accountEvents";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { OWNER_IDS_UNREAD, ownerIdsOf } from "@/lib/storageOwners";
import type { TeamRole } from "@/lib/team";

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
//
// TM1 — the team account (2026-11-04, docs/TEAM.md): the session's sub is the PERSON (the actor); the profile read below
// also answers profiles.account_id — the ACCOUNT the person acts for (an owner's is their own id; a member's the owner's).
// requireActiveUser() keeps its shape and answers `user.id` = the ACCOUNT (the data owner — every route's `user.id` reads
// and writes the account's rows, the 113 sites unchanged) plus `user.actorId` (the person), `user.actorName`, `user.role`
// and `user.actorColumns` (phase-by's columns are there — team.ts actorOf(user) is what the actor columns are written with).
// Only the per-PERSON tables use `user.actorId` (api_tokens, agency_connections — NOTES.md lists every site). A member's
// identity takes one more read (their account_members row + the account's own switch), cached with the active answer.
// Before phase-by (no account_id column) every user is the owner of their own account, exactly as before.
//   requireActor()      → { account, actor, role, actorColumns } | { refusal } — the same gate in the team's words.
//   currentActor()      → the session's SessionUser or null, never throws, never logs (the workflow handlers' fallback
//                         when an in-process caller hands them a bare { id }: the Studio's Prepare, a Trending copy run).
// OF1 (2026-11-05 — storageOwners.ts): `user.ownerIds` = the ACCOUNT's owner-id set (the account + the former owners whose
// content was moved into it: public.account_file_owners) — what every READ-side own-file check takes (a moved file keeps
// its former account's id in its key). One read beside the identity's, remembered with it (ACTIVE_TTL_MS); unread → 503
// OWNER_IDS_UNREAD (fails closed). The write prefixes of new files stay `user.id`.
// WD1 part 6 (2026-11-06 — src/lib/accountEvents.ts, supabase/phase-ce-account-events.sql; docs/TEAM.md "Who did it"): the
// app's ONE choke point of the event log. The routes share no wrapper that sees the request and the answer, so requireUser —
// which every session route opens with (requireActiveUser, requireActor, the workflow and review handlers) — notes the
// request once the person is known: a write (POST / PATCH / PUT / DELETE, read from the middleware's OP_HEADER — the method +
// the path; the gate never reads a body) → one account_events row (the account, the person, "<METHOD> <path>" with ids as
// :id, the path's and the query's ids) written after the response. Status NULL: the gate runs before the handler — the rows
// are the ATTEMPTS, the outcome is not recorded. Once per request (a request that opens the gate twice is noted once);
// currentActor never notes; a GET never does; a logging failure never fails the request.

/** The signed-in user as the routes use it. TM1: `id` is the ACCOUNT (the data owner); the person is `actorId`. */
export type SessionUser = {
  /** the ACCOUNT's id — every row's user_id (an owner: their own id; a member: the owner's) */
  id: string;
  /** the JWT's email (the person's) */
  email: string | null;
  /** the signed-in PERSON (the JWT's sub): the per-person tables (api_tokens, agency_connections) */
  actorId: string;
  /** the person's name (a member's display name, else the profile's username); null = none (the email stands in) */
  actorName: string | null;
  role: TeamRole;
  /** phase-by's columns are there (profiles.account_id read): the actor columns may be written (team.ts actorOf) */
  actorColumns: boolean;
  /** OF1: the ids whose <root>/<id>/… files are the ACCOUNT's — the account first + its former owners
   *  (storageOwners.ownerIdsOf, public.account_file_owners). Every READ-side own-file check takes it; new keys use `id`. */
  ownerIds: string[];
};

/** requireActor()'s answer: the account (data), the person (actor), the role. */
export type ActorSession = { account: { id: string }; actor: { id: string; name: string | null }; role: TeamRole; actorColumns: boolean };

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

/** how long an "active" answer (with the person's identity) is trusted per server instance */
export const ACTIVE_TTL_MS = 10_000;
/** the person's identity: the account they act for, their name, their role, whether phase-by's columns are there, the
 *  account's owner-id set (OF1) */
type Identity = { accountId: string; name: string | null; role: TeamRole; actorColumns: boolean; ownerIds: string[] };
const activeSeen = new Map<string, { at: number; who: Identity }>();
/** phase-by's profiles.account_id was missing at this time (ms): the profile is read without it for a minute */
let noTeamColumnsAt = 0;
const TEAM_RECHECK_MS = 60_000;

/** The session's claims and the service-role client — injectable (scripts/team-golden.mts drives requireActor with a fake
 *  session and fake profiles; null = the real cookie session and createAdminClient). */
export type SessionDeps = {
  claims: () => Promise<{ sub?: unknown; email?: unknown } | null | undefined>;
  admin: () => SupabaseClient;
  /** WD1: the request's op ("POST /api/wardrobe?…" — the middleware's OP_HEADER); absent = none (nothing is noted) */
  op?: () => string | null;
};
let sessionDeps: SessionDeps | null = null;
/** The golden: a fake session + database (null = the real ones). Forgets every remembered answer. */
export function setSessionDeps(d: SessionDeps | null): void {
  sessionDeps = d;
  activeSeen.clear();
  noTeamColumnsAt = 0;
}
const adminOf = (): SupabaseClient => (sessionDeps ? sessionDeps.admin() : createAdminClient());
/** TM1e: the service-role client the session gate itself reads with (the golden's fake under setSessionDeps; else
 *  createAdminClient) — POST /api/account/switch writes through it, so the team golden drives the route offline. */
export const sessionAdmin = (): SupabaseClient => adminOf();
/** TM1e: forget the person's remembered identity (activeSeen) — POST /api/account/switch calls it after writing
 *  profiles.account_id, so this instance answers the new account on the next request. Another server instance may still
 *  answer the old account for up to ACTIVE_TTL_MS (accepted — docs/TEAM.md "Personal and team"). */
export function forgetSession(userId: string): void {
  activeSeen.delete(userId);
}
async function claimsOf(): Promise<{ sub?: unknown; email?: unknown } | null | undefined> {
  if (sessionDeps) return sessionDeps.claims();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims;
}

type PgErr = { code?: string | null; message?: string | null } | null;
const missingColumn = (e: PgErr) => !!e && (e.code === "42703" || e.code === "PGRST204");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** The person's profile (+ for a member: their account_members row and the account's own switch), read with the service
 *  role: active → the identity; else throws SessionRefusal (403 deactivated / removed / no profile, 503 not checkable). */
async function assertActive(userId: string): Promise<Identity> {
  const hit = activeSeen.get(userId);
  if (hit && Date.now() - hit.at < ACTIVE_TTL_MS) return hit.who;
  let row: { is_active?: unknown; username?: unknown; account_id?: unknown } | null;
  let columns = Date.now() - noTeamColumnsAt > TEAM_RECHECK_MS;
  try {
    const admin = adminOf();
    const read = (cols: string) => admin.from("profiles").select(cols).eq("id", userId).maybeSingle();
    let { data, error } = await read(columns ? "is_active, username, account_id" : "is_active, username");
    // phase-by not applied: the profile without account_id — the person is the owner of their own account
    if (columns && missingColumn(error)) {
      noTeamColumnsAt = Date.now();
      columns = false;
      ({ data, error } = await read("is_active, username"));
    }
    if (error) throw new Error(error.message);
    row = data as typeof row;
  } catch (e) {
    console.error(`requireUser: profiles read failed (refused): ${e instanceof Error ? e.message : String(e)}`);
    throw new SessionRefusal(503, ACCOUNT_UNCHECKED);
  }
  if (!row) throw new SessionRefusal(403, ACCOUNT_MISSING);
  if (row.is_active === false) {
    activeSeen.delete(userId);
    throw new SessionRefusal(403, ACCOUNT_DEACTIVATED);
  }
  const account = columns && typeof row.account_id === "string" && UUID_RE.test(row.account_id) ? row.account_id.toLowerCase() : userId;
  let who: Identity = { accountId: account, name: str(row.username), role: "owner", actorColumns: columns, ownerIds: [account] };
  if (account !== userId) {
    // a MEMBER: their row (removed → refused) and the account's own switch (the owner's account off → so are they)
    let m: { display_name?: unknown; removed_at?: unknown; role?: unknown } | null;
    let owner: { is_active?: unknown } | null;
    try {
      const admin = adminOf();
      const [mr, or] = await Promise.all([
        admin.from("account_members").select("display_name, removed_at, role").eq("member_user_id", userId).eq("account_id", account).maybeSingle(),
        admin.from("profiles").select("is_active").eq("id", account).maybeSingle(),
      ]);
      if (mr.error) throw new Error(mr.error.message);
      if (or.error) throw new Error(or.error.message);
      m = mr.data as typeof m;
      owner = or.data as typeof owner;
    } catch (e) {
      console.error(`requireUser: the member's account could not be read (refused): ${e instanceof Error ? e.message : String(e)}`);
      throw new SessionRefusal(503, ACCOUNT_UNCHECKED);
    }
    if (!owner) throw new SessionRefusal(403, ACCOUNT_MISSING);
    if ((m && m.removed_at) || owner.is_active === false) {
      activeSeen.delete(userId);
      throw new SessionRefusal(403, ACCOUNT_DEACTIVATED);
    }
    // TM1c (2026-11-04): the seat's role is its members row's — an owner seat (Daniel's, Adam's) is an owner everywhere; no row → member
    who = { ...who, name: str(m?.display_name) ?? who.name, role: m?.role === "owner" ? "owner" : "member" };
  }
  // OF1 (2026-11-05): the account's owner-id set — one read beside the identity's, remembered with it. Unread → 503 in
  // words (storageOwners.OwnerIdsUnread: fails closed — never a silent narrowing that would read like the bug)
  try {
    who = { ...who, ownerIds: await ownerIdsOf(adminOf(), account) };
  } catch (e) {
    console.error(`requireUser: the account's owner ids could not be read (refused): ${e instanceof Error ? e.message : String(e)}`);
    throw new SessionRefusal(503, OWNER_IDS_UNREAD);
  }
  if (activeSeen.size > 1000) activeSeen.clear();
  activeSeen.set(userId, { at: Date.now(), who });
  return who;
}

/** The session's person: the sub and the email, or null (no session). Throws when the session cannot be read. */
async function sessionPerson(): Promise<{ sub: string; email: string | null } | null> {
  const c = await claimsOf();
  if (c && typeof c.sub === "string" && c.sub) return { sub: c.sub, email: typeof c.email === "string" && c.email ? c.email : null };
  return null;
}

/** WD1: the request's op for the event log — the middleware's OP_HEADER, ONCE per request (the headers object of a request is
 *  one: a second gate in the same request answers null); outside a request scope → null. The golden's deps.op stands in. */
const notedRequests = new WeakSet<object>();
async function requestOp(): Promise<string | null> {
  if (sessionDeps) return sessionDeps.op ? sessionDeps.op() : null;
  try {
    const h = await headers();
    if (notedRequests.has(h)) return null;
    notedRequests.add(h);
    return h.get(OP_HEADER);
  } catch {
    return null; // no request scope
  }
}

/** The signed-in, ACTIVE user from the session cookie, or null when there is no session. Throws SessionRefusal
 *  (403 deactivated / no profile, 503 not checkable) — see the header; routes use requireActiveUser(). TM1: `id` = the
 *  ACCOUNT the person acts for; `actorId` = the person. */
export async function requireUser(): Promise<SessionUser | null> {
  let person: { sub: string; email: string | null } | null;
  try {
    person = await sessionPerson();
  } catch (e) {
    // not an auth answer (the signing keys unreachable, …): refused, never let through
    console.error(`requireUser: the session could not be read (refused): ${e instanceof Error ? e.message : String(e)}`);
    throw new SessionRefusal(503, ACCOUNT_UNCHECKED);
  }
  if (!person) return null;
  const who = await assertActive(person.sub);
  // WD1: a write is noted in the account's event log (after the response; never fails the request)
  recordEvent(adminOf, appEventOf(await requestOp(), who.accountId, person.sub));
  return { id: who.accountId, email: person.email, actorId: person.sub, actorName: who.name, role: who.role, actorColumns: who.actorColumns, ownerIds: who.ownerIds };
}

/** The session's user, or null — never throws, never logs (no session, no request scope, a refusal: null). The workflow
 *  handlers ask it when an in-process caller hands them a bare { id } (who the person is, for the cap and started_by). */
export async function currentActor(): Promise<SessionUser | null> {
  try {
    const person = await sessionPerson();
    if (!person) return null;
    const who = await assertActive(person.sub);
    return { id: who.accountId, email: person.email, actorId: person.sub, actorName: who.name, role: who.role, actorColumns: who.actorColumns, ownerIds: who.ownerIds };
  } catch {
    return null;
  }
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

/** TM1: the same gate in the team's words — { account (the data owner), actor (the signed-in person), role } or
 *  { refusal } (401 / 403 / 503 as requireActiveUser). */
export async function requireActor(): Promise<(ActorSession & { refusal: null }) | { refusal: NextResponse }> {
  const { user, refusal } = await requireActiveUser();
  if (!user) return { refusal };
  return { account: { id: user.id }, actor: { id: user.actorId, name: user.actorName }, role: user.role, actorColumns: user.actorColumns, refusal: null };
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
