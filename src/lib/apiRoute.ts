import { NextResponse } from "next/server";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OP_HEADER, appEventOf, recordEvent } from "@/lib/accountEvents";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { OWNER_IDS_UNREAD, ownerIdsOf } from "@/lib/storageOwners";
import { settled, valueOf, type Settled } from "@/lib/settled";
import type { TeamRole } from "@/lib/team";
import { claimsOptions } from "@/lib/supabase/jwks";
import { seenRole } from "@/lib/viewAs";
import { viewingAsManager } from "@/lib/viewAsServer";

// The session routes' shared scaffolding. Small, explicit pieces — every route still spells out its own order of checks:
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
// The kill switch (profiles.is_active) is checked HERE, in every session route, and fails CLOSED: a profile that cannot
// be read refuses the request (503); a missing profile row refuses it too (403). An active answer is remembered for
// ACTIVE_TTL_MS per server instance, counted from when its reads began (a deactivated answer never is). A miss with an
// expired entry starts the account's reads beside the profile read (SP-W5 11 — the answer is the fresh reads' alone; a
// profile naming another account reads them again), and concurrent misses for one person share one set of reads (a
// refusal there refuses each of them). The session is read with getClaims() — the JWT
// verified locally against the project's signing keys — instead of one Auth round trip per request. The middleware
// still runs first (session refresh, its own fail-open is_active read, the cross-site check).
//   requireActiveUser() → { user } | { refusal }: the gate every route opens with.
//   requireUser()       → the user | null (no session); THROWS SessionRefusal (403 / 503) — for callers whose catch turns
//                         a thrown `status` into the answer (the workflow handlers, failed() below).
//   requireActor()      → { account, actor, role, actorColumns } | { refusal } — the same gate in the team's words.
//   currentActor()      → the session's SessionUser or null, never throws, never logs.
//
// Teams (docs/TEAM.md): the session's sub is the PERSON (the actor); `user.id` = the ACCOUNT the person acts for (the data
// owner — every route reads and writes the account's rows). Only the per-PERSON tables (api_tokens, agency_connections)
// use `user.actorId`. `user.ownerIds` = the account's owner-id set (storageOwners.ts) — what every READ-side own-file
// check takes; unread → 503 (fails closed). New file keys use `user.id`.
//
// Event log (accountEvents.ts): requireUser is the app's one choke point, so it notes every write (POST / PATCH / PUT /
// DELETE, from the middleware's OP_HEADER) as one account_events row, written after the response. Status NULL: the gate
// runs before the handler — the rows are the ATTEMPTS. Once per request; a GET never; a logging failure never fails the
// request.

/** The signed-in user as the routes use it: `id` is the ACCOUNT (the data owner); the person is `actorId`. */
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
  /** the team columns exist (profiles.account_id read): the actor columns may be written (team.ts actorOf) */
  actorColumns: boolean;
  /** the ids whose <root>/<id>/… files are the ACCOUNT's — the account first + its former owners
   *  (storageOwners.ownerIdsOf). Every READ-side own-file check takes it; new keys use `id`. */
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
/** the person's identity: the account they act for, their name, their role, whether the team columns exist, the
 *  account's owner-id set */
type Identity = { accountId: string; name: string | null; role: TeamRole; actorColumns: boolean; ownerIds: string[] };
const activeSeen = new Map<string, { at: number; who: Identity }>();
/** SP-W5 11: the miss being read per person on this instance — a concurrent miss joins it (one set of reads; its refusal
 *  is each waiter's). forgetSession drops it: a request after a switch never joins a read that began before it, and that
 *  read leaves nothing remembered. */
const missReads = new Map<string, Promise<Identity>>();
/** profiles.account_id was missing at this time (ms): the profile is read without it for a minute */
let noTeamColumnsAt = 0;
const TEAM_RECHECK_MS = 60_000;

/** The session's claims and the service-role client — injectable (scripts/team-golden.mts drives requireActor with a fake
 *  session and fake profiles; null = the real cookie session and createAdminClient). */
export type SessionDeps = {
  claims: () => Promise<{ sub?: unknown; email?: unknown } | null | undefined>;
  admin: () => SupabaseClient;
  /** the request's op ("POST /api/wardrobe?…" — the middleware's OP_HEADER); absent = none (nothing is noted) */
  op?: () => string | null;
};
let sessionDeps: SessionDeps | null = null;
/** The golden: a fake session + database (null = the real ones). Forgets every remembered answer. */
export function setSessionDeps(d: SessionDeps | null): void {
  sessionDeps = d;
  activeSeen.clear();
  missReads.clear();
  noTeamColumnsAt = 0;
}
const adminOf = (): SupabaseClient => (sessionDeps ? sessionDeps.admin() : createAdminClient());
/** the service-role client the session gate reads with (the golden's fake under setSessionDeps; else createAdminClient)
 *  — POST /api/account/switch writes through it, so the team golden drives the route offline. */
export const sessionAdmin = (): SupabaseClient => adminOf();
/** forget the person's remembered identity — POST /api/account/switch calls it after writing profiles.account_id. Another
 *  server instance may still answer the old account for up to ACTIVE_TTL_MS (accepted). A miss being read is dropped too
 *  (SP-W5 11): the next request reads afresh, and the dropped read remembers nothing. */
export function forgetSession(userId: string): void {
  activeSeen.delete(userId);
  missReads.delete(userId);
}
async function claimsOf(): Promise<{ sub?: unknown; email?: unknown } | null | undefined> {
  if (sessionDeps) return sessionDeps.claims();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims(undefined, claimsOptions()); // OP9 M1: the committed public keys first
  return data?.claims;
}

type PgErr = { code?: string | null; message?: string | null } | null;
const missingColumn = (e: PgErr) => !!e && (e.code === "42703" || e.code === "PGRST204");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** The person's identity: the remembered one while ACTIVE_TTL_MS fresh (from when its reads began), else read — one set
 *  of reads per person at a time (SP-W5 11: a concurrent miss joins the one in flight; its refusal is each waiter's, never
 *  remembered). Active → the identity; else throws SessionRefusal (403 deactivated / removed / no profile, 503 not
 *  checkable). */
async function assertActive(userId: string): Promise<Identity> {
  const hit = activeSeen.get(userId);
  if (hit && Date.now() - hit.at < ACTIVE_TTL_MS) return hit.who;
  const joined = missReads.get(userId);
  if (joined) return joined;
  const began = Date.now();
  const read = readIdentity(userId, hit?.who.accountId ?? null);
  missReads.set(userId, read);
  try {
    const who = await read;
    // forgotten meanwhile (forgetSession: a switch) → answered to the requests that began before it, never remembered
    if (missReads.get(userId) === read) {
      if (activeSeen.size > 1000) activeSeen.clear();
      activeSeen.set(userId, { at: began, who });
    }
    return who;
  } finally {
    if (missReads.get(userId) === read) missReads.delete(userId);
  }
}

/** a member seat's reads: their account_members row, the account's own switch, its owner ids — ONE parallel round-trip */
const memberRowsOf = (admin: SupabaseClient, userId: string, account: string) =>
  Promise.all([
    admin.from("account_members").select("display_name, removed_at, role").eq("member_user_id", userId).eq("account_id", account).maybeSingle(),
    admin.from("profiles").select("is_active").eq("id", account).maybeSingle(),
    ownerIdsOf(admin, account).catch((e) => ({ __ownerErr: e })),
  ]);
/** the account's reads — a member seat's (memberRowsOf) or an owner's (the owner ids) — started at once and kept settled:
 *  an answer never read is never an unhandled rejection, and an error is met where today's order of checks reads it */
type AccountReads =
  | { account: string; member: Promise<Settled<Awaited<ReturnType<typeof memberRowsOf>>>>; owner?: undefined }
  | { account: string; owner: Promise<Settled<string[]>>; member?: undefined };
/** a read started now; a sync throw (the client could not be made, …) is that read's failure, met in order */
const startRead = <T>(start: () => Promise<T>): Promise<T> => {
  try {
    return start();
  } catch (e) {
    return Promise.reject(e);
  }
};
function accountReadsOf(userId: string, account: string): AccountReads {
  if (account === userId) return { account, owner: settled(startRead(() => ownerIdsOf(adminOf(), account))) };
  return { account, member: settled(startRead(() => memberRowsOf(adminOf(), userId, account))) };
}

/** The person's profile (+ for a member: their account_members row and the account's own switch), read with the service
 *  role: active → the identity; else throws SessionRefusal (403 deactivated / removed / no profile, 503 not checkable).
 *  `remembered` = the expired entry's account: its reads start beside the profile read (SP-W5 11 — one trip, not two);
 *  used only when the fresh profile names that same account, else read again for the account it names. */
async function readIdentity(userId: string, remembered: string | null): Promise<Identity> {
  const early = remembered ? accountReadsOf(userId, remembered) : null;
  let row: { is_active?: unknown; username?: unknown; account_id?: unknown } | null;
  let columns = Date.now() - noTeamColumnsAt > TEAM_RECHECK_MS;
  try {
    const admin = adminOf();
    const read = (cols: string) => admin.from("profiles").select(cols).eq("id", userId).maybeSingle();
    let { data, error } = await read(columns ? "is_active, username, account_id" : "is_active, username");
    // the team migration not applied: the profile without account_id — the person owns their own account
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
  // the early reads only for the account the fresh profile names (a switch on another instance → read again for the new one)
  const reads = early && early.account === account ? early : accountReadsOf(userId, account);
  let who: Identity = { accountId: account, name: str(row.username), role: "owner", actorColumns: columns, ownerIds: [account] };
  if (reads.member) {
    // a MEMBER: their row (removed → refused), the account's own switch, and owner ids — all in ONE parallel round-trip
    let m: { display_name?: unknown; removed_at?: unknown; role?: unknown } | null;
    let owner: { is_active?: unknown } | null;
    let ownerIds: string[];
    try {
      const [mr, or, oids] = valueOf(await reads.member);
      if (mr.error) throw new Error(mr.error.message);
      if (or.error) throw new Error(or.error.message);
      m = mr.data as typeof m;
      owner = or.data as typeof owner;
      if (!owner) throw new SessionRefusal(403, ACCOUNT_MISSING);
      if ((m && m.removed_at) || owner.is_active === false) {
        activeSeen.delete(userId);
        throw new SessionRefusal(403, ACCOUNT_DEACTIVATED);
      }
      if (!Array.isArray(oids)) {
        const e = oids.__ownerErr;
        console.error(`requireUser: the account's owner ids could not be read (refused): ${e instanceof Error ? e.message : String(e)}`);
        throw new SessionRefusal(503, OWNER_IDS_UNREAD);
      }
      ownerIds = oids;
    } catch (e) {
      if (e instanceof SessionRefusal) throw e;
      console.error(`requireUser: the member's account could not be read (refused): ${e instanceof Error ? e.message : String(e)}`);
      throw new SessionRefusal(503, ACCOUNT_UNCHECKED);
    }
    // the seat's role is its members row's — an owner seat is an owner everywhere; no row → member
    who = { ...who, name: str(m?.display_name) ?? who.name, role: m?.role === "owner" ? "owner" : "manager", ownerIds };
  } else {
    // the account's owner-id set — one read beside the identity's, remembered with it. Unread → 503 in words (fails closed —
    // never a silent narrowing)
    try {
      who = { ...who, ownerIds: valueOf(await reads.owner) };
    } catch (e) {
      console.error(`requireUser: the account's owner ids could not be read (refused): ${e instanceof Error ? e.message : String(e)}`);
      throw new SessionRefusal(503, OWNER_IDS_UNREAD);
    }
  }
  return who;
}

/** The session's person: the sub and the email, or null (no session). Throws when the session cannot be read. */
async function sessionPerson(): Promise<{ sub: string; email: string | null } | null> {
  const c = await claimsOf();
  if (c && typeof c.sub === "string" && c.sub) return { sub: c.sub, email: typeof c.email === "string" && c.email ? c.email : null };
  return null;
}

/** the request's op for the event log — the middleware's OP_HEADER, ONCE per request (a second gate in the same request
 *  answers null); outside a request scope → null. The golden's deps.op stands in. */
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

/** The signed-in, ACTIVE user from the session cookie, or null when there is no session. Throws SessionRefusal (403
 *  deactivated / no profile, 503 not checkable); routes use requireActiveUser(). `id` = the ACCOUNT the person acts
 *  for; `actorId` = the person. */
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
  // a write is noted in the account's event log (after the response; never fails the request)
  recordEvent(adminOf, appEventOf(await requestOp(), who.accountId, person.sub));
  return { id: who.accountId, email: person.email, actorId: person.sub, actorName: who.name, role: await roleOf(who, person.sub), actorColumns: who.actorColumns, ownerIds: who.ownerIds };
}

/** VA1: the role the routes see — an owner seat reads as a manager while the browser views the site as one (viewAs.ts;
 *  per request, never cached with the identity; only ever narrows) */
async function roleOf(who: Identity, personId: string): Promise<TeamRole> {
  if (who.role !== "owner") return who.role;
  return seenRole(who.role, await viewingAsManager(), { accountId: who.accountId, personId });
}

/** The session's user, or null — never throws, never logs. The workflow handlers ask it when an in-process caller hands
 *  them a bare { id } (who the person is, for the cap and started_by). */
export async function currentActor(): Promise<SessionUser | null> {
  try {
    const person = await sessionPerson();
    if (!person) return null;
    const who = await assertActive(person.sub);
    return { id: who.accountId, email: person.email, actorId: person.sub, actorName: who.name, role: await roleOf(who, person.sub), actorColumns: who.actorColumns, ownerIds: who.ownerIds };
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

/** The same gate in the team's words — { account (the data owner), actor (the signed-in person), role } or { refusal }. */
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
