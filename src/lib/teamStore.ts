// The team account — the server's reads and writes (TM1, 2026-11-04 — docs/TEAM.md). SERVER-ONLY (the service role; every
// call scoped to the account in code). The shapes and the words are team.ts's.
//   readTeamSeed(admin, accountId, actor)    the (app) layout's seed: the account's live people, its name, team mode;
//                                            TM1e: + the person's workspaces (personal + the teams they are a seat on)
//   switchAccount(admin, person, target)     TM1e: POST /api/account/switch — "personal" or a team the person holds a live
//                                            seat on (else TeamRefusal 403 in words) → profiles.account_id written
//   readPeople(admin, accountId)             id → display name (Saved's "Saved by X"); any failure → {} (no chip)
//   listMembers(admin, accountId)            the Members box's list (removed ones last), without the spend
//   addMember(admin, ownerId, input, domain) create_member (phase-by — security definer): the login, the profile, the row
//                                            (the internal path — no route calls it since TM1d)
//   inviteMember(admin, anon, accountId, …)  EM1 (2026-11-05): POST /api/account/members — Supabase Auth sends the email (the
//                                            app sends none): a new address → inviteUserByEmail + the seat + the profile; a
//                                            login that exists → the seat + a sign-in link (signInWithOtp, no user made)
//   setMemberCap(admin, accountId, id, usd)  a member's daily cap
//   removeMember(admin, accountId, id)       soft: removed_at; a person acting for this team falls back to their PERSONAL
//                                            account (profiles.account_id = their own id — the route forgets their identity);
//                                            the login is NEVER switched off (EM1 follow-up); rows stay, signed
// phase-by not applied (the table or the function missing) → TeamNotSetUp (the box shows TEAM_COPY.notSetUp).
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAnonClient } from "@/lib/supabase/server";
import {
  MEMBER_CAP_DEFAULT_USD,
  TEAM_COPY,
  memberRefusalOf,
  soloSeed,
  teamMode,
  usernameCandidates,
  type InviteInput,
  type MemberInput,
  type MemberView,
  type TeamPerson,
  type TeamRole,
  type TeamSeed,
  type TeamWorkspace,
  type TeamWorkspaces,
} from "@/lib/team";

/** phase-by is not applied (account_members / create_member missing) */
export class TeamNotSetUp extends Error {
  constructor() {
    super(TEAM_COPY.notSetUp);
    this.name = "TeamNotSetUp";
  }
}
/** a refusal in words (400 / 403 / 404 / 409; 429 — EM1: Supabase Auth's email rate limit) */
export class TeamRefusal extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 | 429 = 400) {
    super(message);
    this.name = "TeamRefusal";
  }
}

const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204", "PGRST202", "42883"]);
type PgErr = { code?: string | null; message?: string | null } | null;
const isMissing = (e: PgErr) => !!e && (MISSING.has(e.code ?? "") || /could not find the function|does not exist/i.test(e.message ?? ""));
function check(e: PgErr, what: string): void {
  if (!e) return;
  if (isMissing(e)) throw new TeamNotSetUp();
  throw new Error(`team ${what}: ${e.message || e.code || "no answer from the database"}`);
}

type MemberRow = {
  member_user_id: string;
  role: string;
  display_name: string;
  daily_cap_usd: unknown;
  added_at: string;
  removed_at: string | null;
};
const MEMBER_COLS = "member_user_id, role, display_name, daily_cap_usd, added_at, removed_at";
const capOf = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : MEMBER_CAP_DEFAULT_USD;
};
const roleOf = (v: unknown): TeamRole => (v === "member" ? "member" : "owner");

async function rowsOf(admin: SupabaseClient, accountId: string): Promise<MemberRow[]> {
  const { data, error } = await admin.from("account_members").select(MEMBER_COLS).eq("account_id", accountId).order("added_at", { ascending: true }).limit(500);
  check(error, "members read");
  return (data ?? []) as MemberRow[];
}

/** live people, the owner first, then by when they were added */
const liveOf = (rows: readonly MemberRow[]) =>
  rows.filter((r) => !r.removed_at).sort((a, b) => (a.role === "owner" ? -1 : 0) - (b.role === "owner" ? -1 : 0) || a.added_at.localeCompare(b.added_at));
/** TM1e (2026-11-05): the PEOPLE among the live rows. An account with other seats is a TEAM, and its own self row
 *  (member_user_id = the account — "Ascensus Lab") is the account's name, not a person: dropped from the people and the
 *  Members list. An individual account keeps its self row (the owner = you). */
const peopleOf = (live: readonly MemberRow[], accountId: string): MemberRow[] =>
  live.some((r) => r.member_user_id !== accountId) ? live.filter((r) => r.member_user_id !== accountId) : [...live];

/** TM1e: the person's live seats on accounts other than their own (the teams they can switch into) — the person's
 *  account_members rows with removed_at null and account_id ≠ the person (member_user_id is unique: one seat per person today;
 *  the list shape is the day that changes) */
async function seatsOf(admin: SupabaseClient, personId: string): Promise<{ id: string; role: TeamRole }[]> {
  const { data, error } = await admin.from("account_members").select("account_id, role, removed_at").eq("member_user_id", personId).is("removed_at", null).limit(50);
  check(error, "seats read");
  const out: { id: string; role: TeamRole }[] = [];
  for (const r of (data ?? []) as { account_id?: unknown; role?: unknown; removed_at?: unknown }[]) {
    const id = typeof r.account_id === "string" ? r.account_id.toLowerCase() : "";
    if (!id || id === personId.toLowerCase() || r.removed_at || out.some((x) => x.id === id)) continue;
    out.push({ id, role: roleOf(r.role) });
  }
  return out;
}

/** TM1e: the accounts' own names — each account's self row (member_user_id = account_id; "Ascensus Lab") */
async function accountNamesOf(admin: SupabaseClient, ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const { data, error } = await admin.from("account_members").select("account_id, member_user_id, display_name").in("member_user_id", [...ids]);
  check(error, "names read");
  for (const r of (data ?? []) as { account_id?: unknown; member_user_id?: unknown; display_name?: unknown }[]) {
    if (typeof r.member_user_id === "string" && r.member_user_id === r.account_id && typeof r.display_name === "string" && r.display_name.trim()) out.set(r.member_user_id, r.display_name.trim());
  }
  return out;
}

/** the individual seed (no team read, or it failed) — the person's own name; acting for `accountId` */
function individualSeed(accountId: string, actor: { id: string; name: string; role: TeamRole }, teams: TeamWorkspace[] = []): TeamSeed {
  const solo = soloSeed(actor.id, actor.name);
  return { ...solo, role: actor.role, account: { id: accountId, name: actor.id === accountId ? actor.name : "" }, workspaces: { ...solo.workspaces, teams, current: accountId } };
}

/** The (app) layout's seed. `actor` = the signed-in person ({ id, name, role } as the profile read says). Any failure (the
 *  table missing, a hiccup) → the individual seed (the page looks exactly as today; no teams to switch to).
 *  TM1c's browser half (TM1e): a SEAT's role is its members row's (an owner seat — Daniel's, Adam's on the team — is an owner in
 *  the browser too: the menu's role, Costs › Members); the layout passes "member" for anyone acting for another account.
 *  TM1e: + the workspaces — personal (the person, their name as the account names them) + the teams they hold a live seat on
 *  (each named by its self row); one more read beside the account's rows, and the teams' names only when not already known. */
export async function readTeamSeed(admin: SupabaseClient, accountId: string, actor: { id: string; name: string; role: TeamRole }): Promise<TeamSeed> {
  try {
    const [rows, seats] = await Promise.all([rowsOf(admin, accountId), seatsOf(admin, actor.id)]);
    const live = liveOf(rows);
    const people: TeamPerson[] = peopleOf(live, accountId).map((r) => ({ id: r.member_user_id, name: r.display_name }));
    const owner = live.find((r) => r.role === "owner" && r.member_user_id === accountId);
    const me = live.find((r) => r.member_user_id === actor.id);
    const account = { id: accountId, name: owner?.display_name ?? (actor.id === accountId ? actor.name : "") };
    // the teams' names: the account's own (read above) where it is one of them, else their self rows
    const known = new Map<string, string>(owner ? [[accountId, owner.display_name]] : []);
    const unknown = seats.map((t) => t.id).filter((id) => !known.has(id));
    const names = unknown.length ? await accountNamesOf(admin, unknown) : new Map<string, string>();
    const teams: TeamWorkspace[] = seats.map((t) => ({ id: t.id, name: known.get(t.id) ?? names.get(t.id) ?? TEAM_COPY.unnamedTeam, role: t.role }));
    if (!people.length) return individualSeed(accountId, actor, teams);
    const role: TeamRole = actor.id !== accountId && me ? roleOf(me.role) : actor.role;
    const person = { id: actor.id, name: me?.display_name ?? actor.name };
    const workspaces: TeamWorkspaces = { personal: person, teams, current: accountId };
    return { mode: teamMode(people), role, account, actor: person, people, workspaces };
  } catch (e) {
    if (!(e instanceof TeamNotSetUp)) console.error(`(app) layout: the team was not read (as an individual account): ${e instanceof Error ? e.message : String(e)}`);
    return individualSeed(accountId, actor);
  }
}

/** TM1e — POST /api/account/switch's store: the person (`person.id` = the session's sub; `person.name` the answer's name for
 *  their own account) acts for `target` from their next request on — "personal" (their own id) or a team they hold a LIVE
 *  seat on whose account is on (else TeamRefusal 403 in words, nothing written). One update of profiles.account_id (the
 *  mechanism TM1 already reads: acting_account_id() for RLS, requireActiveUser for the routes, the MCP token per call).
 *  Idempotent: switching to where the person already is writes the same value. → the account now acted for. */
export async function switchAccount(admin: SupabaseClient, person: { id: string; name: string }, target: string): Promise<TeamPerson> {
  const me = person.id.toLowerCase();
  const to = target === "personal" ? me : target.toLowerCase();
  let account: TeamPerson = { id: me, name: person.name };
  if (to !== me) {
    const [seat, profile, self] = await Promise.all([
      admin.from("account_members").select("account_id, role, removed_at").eq("member_user_id", me).eq("account_id", to).maybeSingle(),
      admin.from("profiles").select("is_active").eq("id", to).maybeSingle(),
      admin.from("account_members").select("account_id, member_user_id, display_name").eq("member_user_id", to).eq("account_id", to).maybeSingle(),
    ]);
    check(seat.error, "seat read");
    check(profile.error, "team read");
    check(self.error, "team name read");
    const s = seat.data as { removed_at?: unknown } | null;
    if (!s || s.removed_at) throw new TeamRefusal(TEAM_COPY.notOnTeam, 403);
    const p = profile.data as { is_active?: unknown } | null;
    if (!p) throw new TeamRefusal(TEAM_COPY.notOnTeam, 403);
    if (p.is_active === false) throw new TeamRefusal(TEAM_COPY.teamOff, 403);
    const n = (self.data as { display_name?: unknown } | null)?.display_name;
    account = { id: to, name: typeof n === "string" && n.trim() ? n.trim() : TEAM_COPY.unnamedTeam };
  }
  const { error } = await admin.from("profiles").update({ account_id: account.id }).eq("id", me);
  check(error, "switch write");
  return account;
}

/** id → display name of the account's people (removed ones too — what they saved stays signed). Never throws. */
export async function readPeople(admin: SupabaseClient, accountId: string): Promise<Record<string, string>> {
  try {
    const out: Record<string, string> = {};
    for (const r of await rowsOf(admin, accountId)) out[r.member_user_id] = r.display_name;
    return out;
  } catch {
    return {};
  }
}

/** The Members box's list: every person of the account (live first, the owner first), with their username; the spend is
 *  the route's (memberCap). */
export async function listMembers(admin: SupabaseClient, accountId: string): Promise<Omit<MemberView, "spentTodayUsd">[]> {
  const rows = await rowsOf(admin, accountId);
  const ids = rows.map((r) => r.member_user_id);
  const names = new Map<string, string | null>();
  if (ids.length) {
    const { data, error } = await admin.from("profiles").select("id, username").in("id", ids);
    if (error) throw new Error(`team profiles read: ${error.message}`);
    for (const p of (data ?? []) as { id: string; username: string | null }[]) names.set(p.id, p.username ?? null);
  }
  const live = peopleOf(liveOf(rows), accountId);
  const gone = rows.filter((r) => !!r.removed_at).sort((a, b) => (b.removed_at ?? "").localeCompare(a.removed_at ?? ""));
  return [...live, ...gone].map((r) => ({
    id: r.member_user_id,
    name: r.display_name,
    username: names.get(r.member_user_id) ?? null,
    role: roleOf(r.role),
    dailyCapUsd: r.role === "member" ? capOf(r.daily_cap_usd) : null,
    addedAt: r.added_at,
    removedAt: r.removed_at,
  }));
}

/** create_member (phase-by): the login (`<username>@<domain>`), the profile, the row. Its refusals in words. → the id. */
export async function addMember(admin: SupabaseClient, ownerId: string, input: MemberInput, emailDomain: string): Promise<string> {
  const { data, error } = await admin.rpc("create_member", {
    p_owner: ownerId,
    p_username: input.username,
    p_password: input.password,
    p_display_name: input.displayName,
    p_daily_cap: input.dailyCapUsd,
    p_email_domain: emailDomain,
  });
  if (error) {
    const words = memberRefusalOf(error.message ?? "");
    if (words) throw new TeamRefusal(words.error, words.status);
    check(error, "add");
  }
  if (typeof data !== "string" || !data) throw new Error("team add: no id came back");
  return data;
}

// ── EM1 (2026-11-05): invite by email ───────────────────────────────────────────────────────────────────────────────
// THE RULE (Daniel, 2026-11-04 late — docs/TEAM.md "Emails (EM1)"): Supabase Auth sends every email, over Resend's SMTP
// (the sender, the domain and the branded templates are Fable's config); the app never sends mail and holds no mail key.

/** what the existing person's sign-in link is sent with: an anon client's signInWithOtp (no cookies, no session) */
export type OtpClient = { auth: Pick<SupabaseClient["auth"], "signInWithOtp"> };
let anonDeps: (() => OtpClient) | null = null;
/** the golden: a fake anon client (null = the real one, createAnonClient) */
export function setInviteAnon(f: (() => OtpClient) | null): void {
  anonDeps = f;
}
/** the server's anon client for the sign-in link — the IMPLICIT flow (createAnonClient): the emailed link carries the
 *  session in its #fragment, which /auth/callback hands to /auth/confirm (a PKCE link would need a code verifier that only
 *  this server call ever held) */
export const inviteAnon = (): OtpClient => (anonDeps ? anonDeps() : createAnonClient());

/** the auth user Supabase knows by this address (the admin API's listing — the auth schema is not served by PostgREST;
 *  the project holds tens of logins, one page) or null */
type AuthPerson = { id: string; confirmed: boolean };
async function authUserByEmail(admin: SupabaseClient, email: string): Promise<AuthPerson | null> {
  const want = email.toLowerCase();
  const perPage = 1000;
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`team invite: the logins were not read: ${error.message}`);
    const users = (data?.users ?? []) as { id?: unknown; email?: unknown; email_confirmed_at?: unknown }[];
    const hit = users.find((u) => typeof u.email === "string" && u.email.toLowerCase() === want);
    if (hit && typeof hit.id === "string") return { id: hit.id.toLowerCase(), confirmed: !!hit.email_confirmed_at };
    if (users.length < perPage) return null;
  }
  return null;
}

type AuthErr = { code?: string | null; status?: number | null; message?: string | null } | null | undefined;
const rateLimited = (e: AuthErr) => !!e && (e.status === 429 || (e.code ?? "").startsWith("over_") || /rate limit|only request this after/i.test(e.message ?? ""));
const alreadyThere = (e: AuthErr) => !!e && (e.code === "email_exists" || e.code === "user_already_exists" || /already (been )?registered/i.test(e.message ?? ""));
const badAddress = (e: AuthErr) => !!e && (e.code === "email_address_invalid" || e.code === "email_address_not_authorized" || (e.code === "validation_failed" && /email/i.test(e.message ?? "")));
function authRefusal(e: AuthErr, what: string): Error {
  if (rateLimited(e)) return new TeamRefusal(TEAM_COPY.tooManyInvites, 429);
  if (badAddress(e)) return new TeamRefusal(TEAM_COPY.badEmail, 400);
  return new Error(`team invite: ${what}: ${e?.message || e?.code || "no answer from the auth service"}`);
}

/** the seat: upserted on (account_id, member_user_id) — a removed one comes back (removed_at cleared, added_at now) */
async function writeSeat(admin: SupabaseClient, accountId: string, personId: string, input: InviteInput, by: string): Promise<void> {
  const { error } = await admin.from("account_members").upsert(
    {
      account_id: accountId,
      member_user_id: personId,
      role: input.role,
      display_name: input.displayName,
      daily_cap_usd: input.role === "member" ? input.dailyCapUsd : MEMBER_CAP_DEFAULT_USD,
      added_by: by,
      added_at: new Date().toISOString(),
      removed_at: null,
    },
    { onConflict: "account_id,member_user_id" },
  );
  check(error, "seat write");
}

/** a new person's profile (the trigger made it — id only): a name for the menu (the first free usernameCandidates) and
 *  the team as the account they act for (they land in it on first sign-in); credits 0 as create_member's. A name already
 *  there is kept. profiles.is_active is never written here (a new login is on by default; a switched-off one stays off). */
async function finishProfile(admin: SupabaseClient, accountId: string, personId: string, input: InviteInput): Promise<void> {
  const { data: prof, error: readErr } = await admin.from("profiles").select("id, username").eq("id", personId).maybeSingle();
  check(readErr, "profile read");
  const had = (prof as { username?: unknown } | null)?.username;
  let username: string | null = null;
  if (typeof had !== "string" || !had) {
    const wanted = usernameCandidates(input.displayName, input.email);
    if (wanted.length) {
      const { data: taken, error: takenErr } = await admin.from("profiles").select("username").in("username", wanted);
      check(takenErr, "names read");
      const used = new Set(((taken ?? []) as { username?: unknown }[]).map((r) => r.username));
      username = wanted.find((w) => !used.has(w)) ?? null;
    }
  }
  const base = { account_id: accountId, credits: 0 };
  let { error } = await admin.from("profiles").update(username ? { ...base, username } : base).eq("id", personId);
  // a name taken between the read and the write (23505): the profile without it — the menu shows the email
  if (error && username && error.code === "23505") ({ error } = await admin.from("profiles").update(base).eq("id", personId));
  check(error, "profile write");
}

/** EM1 — POST /api/account/members' store. `accountId` = the TEAM (the route refuses a personal account first); `by` = the
 *  person inviting (added_by); `appUrl` = where the emailed links land (`<appUrl>/auth/callback?next=…`).
 *    no login with this address        → inviteUserByEmail (Supabase sends the branded invite; the user exists at once,
 *                                         user_metadata.display_name = the name) → the seat → the profile (finishProfile)
 *                                         → "new" — the link lands on /welcome (set a password)
 *    a login invited but never signed in → the same (Supabase sends the invite again) → "new"
 *    a login that signs in already       → a live seat on this team → 409 alreadyOnTeam, nothing written, nothing sent;
 *                                         else the sign-in link first (signInWithOtp, shouldCreateUser false — the branded
 *                                         "Sign in" email is the notice, v1) → the seat (a removed one comes back; the
 *                                         login is never touched — a removal never switched it off) → "existing";
 *                                         their profile is not changed (they switch to the team in the account menu)
 *  Supabase's email rate limit (429 / over_*) → TeamRefusal 429 tooManyInvites; a bad address → 400 badEmail — nothing
 *  written in either case. → the person's id and which path. */
export async function inviteMember(
  admin: SupabaseClient,
  anon: OtpClient,
  accountId: string,
  input: InviteInput,
  appUrl: string,
  by: string = accountId,
): Promise<{ id: string; invited: "new" | "existing" }> {
  const callback = `${appUrl.replace(/\/$/, "")}/auth/callback`;
  const toWelcome = `${callback}?next=/welcome`;
  const toFeed = `${callback}?next=/feed`;
  let person = await authUserByEmail(admin, input.email);

  const sendInvite = async (): Promise<string | null> => {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(input.email, { data: { display_name: input.displayName }, redirectTo: toWelcome });
    if (error) {
      if (alreadyThere(error)) return null;
      throw authRefusal(error, "the invite was not sent");
    }
    const id = data?.user?.id;
    if (typeof id !== "string" || !id) throw new Error("team invite: no user came back");
    return id.toLowerCase();
  };

  if (!person || !person.confirmed) {
    const id = await sendInvite();
    if (id) {
      await writeSeat(admin, accountId, id, input, by);
      await finishProfile(admin, accountId, id, input);
      return { id, invited: "new" };
    }
    // Supabase says the address signs in already (made between the listing and the invite): the existing path
    person = await authUserByEmail(admin, input.email);
    if (!person) throw new Error("team invite: the address exists but its login was not found");
    person = { ...person, confirmed: true };
  }

  const { data: seatRow, error: seatErr } = await admin
    .from("account_members")
    .select("removed_at")
    .eq("account_id", accountId)
    .eq("member_user_id", person.id)
    .maybeSingle();
  check(seatErr, "seat read");
  const seat = seatRow as { removed_at?: unknown } | null;
  if (seat && !seat.removed_at) throw new TeamRefusal(TEAM_COPY.alreadyOnTeam, 409);
  const { error: otpErr } = await anon.auth.signInWithOtp({ email: input.email, options: { shouldCreateUser: false, emailRedirectTo: toFeed } });
  if (otpErr) throw authRefusal(otpErr, "the sign-in link was not sent");
  await writeSeat(admin, accountId, person.id, input, by);
  return { id: person.id, invited: "existing" };
}

/** a live MEMBER of the account (an owner's row is not changed here) */
async function memberRow(admin: SupabaseClient, accountId: string, id: string): Promise<MemberRow> {
  const { data, error } = await admin.from("account_members").select(MEMBER_COLS).eq("account_id", accountId).eq("member_user_id", id).maybeSingle();
  check(error, "member read");
  const r = data as MemberRow | null;
  if (!r || r.removed_at) throw new TeamRefusal(TEAM_COPY.notMember, 404);
  if (r.role !== "member") throw new TeamRefusal(TEAM_COPY.ownerFixed, 400);
  return r;
}

export async function setMemberCap(admin: SupabaseClient, accountId: string, id: string, usd: number): Promise<void> {
  await memberRow(admin, accountId, id);
  const { error } = await admin.from("account_members").update({ daily_cap_usd: usd }).eq("account_id", accountId).eq("member_user_id", id).eq("role", "member");
  check(error, "cap write");
}

/** soft: removed_at; nothing they made moves. EM1 follow-up (2026-11-05 — Fable): since TM1f a person has a PERSONAL account
 *  beside the team, so a removal NEVER switches off the login (profiles.is_active is not touched): a person acting for this
 *  team falls back to their personal account (profiles.account_id = their own id — they land there on their next request;
 *  the route drops their remembered identity, forgetSession, as the switch does). requireActiveUser refuses a removed seat
 *  acting for the team anyway (another server instance for up to ACTIVE_TTL_MS — accepted, as the switch). */
export async function removeMember(admin: SupabaseClient, accountId: string, id: string): Promise<void> {
  await memberRow(admin, accountId, id);
  const { error } = await admin
    .from("account_members")
    .update({ removed_at: new Date().toISOString() })
    .eq("account_id", accountId)
    .eq("member_user_id", id)
    .eq("role", "member")
    .is("removed_at", null);
  check(error, "remove");
  const { error: pErr } = await admin.from("profiles").update({ account_id: id }).eq("id", id).eq("account_id", accountId);
  if (pErr) throw new Error(`team remove: the person was not moved to their personal account: ${pErr.message}`);
}
