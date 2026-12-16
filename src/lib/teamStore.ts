// The team account — the server's reads and writes (docs/TEAM.md). SERVER-ONLY (the service role; every call scoped to
// the account in code). The shapes and the words are team.ts's.
//   readTeamSeed     the (app) layout's seed: the account's live people, its name, team mode, the person's workspaces
//   switchAccount    POST /api/account/switch — "personal" or a team the person holds a live seat on
//   readPeople       id → display name (Saved's "Saved by X"); any failure → {}
//   listMembers      Settings › Team's list (removed ones last, who removed them, the last active time), without the spend
//   addMember        create_member (security definer): the login, the profile, the row (internal path)
//   makeLogin        a login made INTERNALLY with NO team seat (`npm run login:make`): a first password + an email
//   setMemberCap     a manager's daily cap
//   setMemberRole    PATCH /api/account/members/role — owner ↔ manager; the team always keeps a live owner seat
//   removeMember     soft (removed_at, removed_by); the person falls back to their PERSONAL account; the login stays on
//   restoreMember    POST /api/account/members/restore — Add back: the removed seat live again, its role and cap as they were
//   seatBefore / upsertSeat / undoSeat   a seat written and put back (the invite's accept — inviteStore.ts)
// People join a team through an invite (SR2 — inviteStore.ts; EM4's add-by-email and its first password went with it).
// The team tables missing → TeamNotSetUp (the section shows TEAM_COPY.notSetUp).
import type { SupabaseClient } from "@supabase/supabase-js";
import { BRAND } from "@/lib/brand";
import { firstPassword } from "@/lib/firstPassword";
import { MailError, mailReady, sendMail } from "@/lib/mail";
import { accessEmail } from "@/lib/mailTemplates";
import {
  MEMBER_CAP_DEFAULT_USD,
  TEAM_COPY,
  memberRefusalOf,
  missingColumn,
  readInviteInput,
  soloSeed,
  teamMode,
  usernameCandidates,
  type MemberInput,
  type MemberView,
  type TeamPerson,
  type TeamRole,
  type TeamSeed,
  type TeamWorkspace,
  type TeamWorkspaces,
} from "@/lib/team";

/** the team migration is not applied (account_members / create_member missing) */
export class TeamNotSetUp extends Error {
  constructor() {
    super(TEAM_COPY.notSetUp);
    this.name = "TeamNotSetUp";
  }
}
/** a refusal in words (400 / 403 / 404 / 409; 401 — a wrong password at the invite's accept; 410 — an expired invite; 429 —
 *  the auth service's rate limit; 502 — the email did not go, the writes undone; 503 — no sending key, the service not
 *  reached) */
export class TeamRefusal extends Error {
  constructor(message: string, readonly status: 400 | 401 | 403 | 404 | 409 | 410 | 429 | 502 | 503 = 400) {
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
const roleOf = (v: unknown): TeamRole => (v === "owner" ? "owner" : "manager");

async function rowsOf(admin: SupabaseClient, accountId: string): Promise<MemberRow[]> {
  const { data, error } = await admin.from("account_members").select(MEMBER_COLS).eq("account_id", accountId).order("added_at", { ascending: true }).limit(500);
  check(error, "members read");
  return (data ?? []) as MemberRow[];
}

/** live people, the owner first, then by when they were added */
const liveOf = (rows: readonly MemberRow[]) =>
  rows.filter((r) => !r.removed_at).sort((a, b) => (a.role === "owner" ? -1 : 0) - (b.role === "owner" ? -1 : 0) || a.added_at.localeCompare(b.added_at));
/** the PEOPLE among the live rows. An account with other seats is a TEAM, and its own self row (member_user_id = the
 *  account) is the account's name, not a person: dropped. An individual account keeps its self row (the owner = you). */
const peopleOf = (live: readonly MemberRow[], accountId: string): MemberRow[] =>
  live.some((r) => r.member_user_id !== accountId) ? live.filter((r) => r.member_user_id !== accountId) : [...live];

/** the person's live seats on accounts other than their own (the teams they can switch into). member_user_id is unique
 *  (one seat per person today); the list shape allows more. */
async function seatsOf(admin: SupabaseClient, personId: string): Promise<{ id: string; role: TeamRole }[]> {
  const { data, error } = await admin.from("account_members").select("account_id, role, removed_at").eq("member_user_id", personId).is("removed_at", null).limit(50);
  check(error, "seats read");
  return seatsOfRows((data ?? []) as SeatRow[], personId);
}

export type SeatRow = { account_id?: unknown; role?: unknown; removed_at?: unknown };
export type NameRow = { account_id?: unknown; member_user_id?: unknown; display_name?: unknown };
export type { MemberRow };

/** the seats read's rows → the teams the person can switch into (not their own account, live, once each). Pure. */
export function seatsOfRows(rows: readonly SeatRow[], personId: string): { id: string; role: TeamRole }[] {
  const out: { id: string; role: TeamRole }[] = [];
  for (const r of rows) {
    const id = typeof r.account_id === "string" ? r.account_id.toLowerCase() : "";
    if (!id || id === personId.toLowerCase() || r.removed_at || out.some((x) => x.id === id)) continue;
    out.push({ id, role: roleOf(r.role) });
  }
  return out;
}

/** the accounts' own names — each account's self row (member_user_id = account_id) */
async function accountNamesOf(admin: SupabaseClient, ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const { data, error } = await admin.from("account_members").select("account_id, member_user_id, display_name").in("member_user_id", [...ids]);
  check(error, "names read");
  return namesOfRows((data ?? []) as NameRow[], out);
}

/** the names read's rows → each account's own name (its self row). Pure. */
export function namesOfRows(rows: readonly NameRow[], out = new Map<string, string>()): Map<string, string> {
  for (const r of rows) {
    if (typeof r.member_user_id === "string" && r.member_user_id === r.account_id && typeof r.display_name === "string" && r.display_name.trim()) out.set(r.member_user_id, r.display_name.trim());
  }
  return out;
}

/** the individual seed (no team read, or it failed) — the person's own name; acting for `accountId` */
function individualSeed(accountId: string, actor: { id: string; name: string; role: TeamRole }, teams: TeamWorkspace[] = []): TeamSeed {
  const solo = soloSeed(actor.id, actor.name);
  return { ...solo, role: actor.role, account: { id: accountId, name: actor.id === accountId ? actor.name : "" }, workspaces: { ...solo.workspaces, teams, current: accountId } };
}

/** The (app) layout's seed. `actor` = the signed-in person as the profile read says. Any failure → the individual seed
 *  (no teams to switch to). A SEAT's role is its members row's; the layout passes "manager" for anyone acting for another
 *  account. Includes the workspaces — personal + the teams they hold a live seat on (each named by its self row). */
export async function readTeamSeed(admin: SupabaseClient, accountId: string, actor: { id: string; name: string; role: TeamRole }): Promise<TeamSeed> {
  try {
    const [rows, seats] = await Promise.all([rowsOf(admin, accountId), seatsOf(admin, actor.id)]);
    return await teamSeedOf(rows, seats, (ids) => accountNamesOf(admin, ids), accountId, actor);
  } catch (e) {
    if (!(e instanceof TeamNotSetUp)) console.error(`(app) layout: the team was not read (as an individual account): ${e instanceof Error ? e.message : String(e)}`);
    return individualSeed(accountId, actor);
  }
}

/** readTeamSeed from rows already read (the (app) layout's one-read seed, OP9 shell_seed: the members rows, the seats
 *  rows, the seats' accounts' self rows) — the same shaping, and any failure the same individual seed. */
export async function teamSeedOfRows(
  rows: readonly MemberRow[],
  seatRows: readonly SeatRow[],
  nameRows: readonly NameRow[],
  accountId: string,
  actor: { id: string; name: string; role: TeamRole },
): Promise<TeamSeed> {
  try {
    const names = namesOfRows(nameRows);
    return await teamSeedOf(rows, seatsOfRows(seatRows, actor.id), () => names, accountId, actor);
  } catch (e) {
    console.error(`(app) layout: the team was not read (as an individual account): ${e instanceof Error ? e.message : String(e)}`);
    return individualSeed(accountId, actor);
  }
}

/** The seed from the members rows and the person's seats; `namesOf` answers the names of the seats' accounts the rows did
 *  not name (readTeamSeed: one more read, only when there are such; the (app) layout's one-read seed: from the rows it
 *  already has). Throws what namesOf throws. */
export async function teamSeedOf(
  rows: readonly MemberRow[],
  seats: readonly { id: string; role: TeamRole }[],
  namesOf: (ids: string[]) => Promise<Map<string, string>> | Map<string, string>,
  accountId: string,
  actor: { id: string; name: string; role: TeamRole },
): Promise<TeamSeed> {
  {
    const live = liveOf(rows);
    const people: TeamPerson[] = peopleOf(live, accountId).map((r) => ({ id: r.member_user_id, name: r.display_name }));
    const owner = live.find((r) => r.role === "owner" && r.member_user_id === accountId);
    const me = live.find((r) => r.member_user_id === actor.id);
    const account = { id: accountId, name: owner?.display_name ?? (actor.id === accountId ? actor.name : "") };
    // the teams' names: the account's own (read above) where it is one of them, else their self rows
    const known = new Map<string, string>(owner ? [[accountId, owner.display_name]] : []);
    const unknown = seats.map((t) => t.id).filter((id) => !known.has(id));
    const names = unknown.length ? await namesOf(unknown) : new Map<string, string>();
    const teams: TeamWorkspace[] = seats.map((t) => ({ id: t.id, name: known.get(t.id) ?? names.get(t.id) ?? TEAM_COPY.unnamedTeam, role: t.role }));
    if (!people.length) return individualSeed(accountId, actor, teams);
    const role: TeamRole = actor.id !== accountId && me ? roleOf(me.role) : actor.role;
    const person = { id: actor.id, name: me?.display_name ?? actor.name };
    const workspaces: TeamWorkspaces = { personal: person, teams, current: accountId };
    // team mode: ≥ 2 live people — OR the person acts in ANOTHER account (a team account is a team even with one seat)
    const mode = teamMode(people) || actor.id !== accountId;
    return { mode, role, account, actor: person, people, workspaces };
  }
}

/** POST /api/account/switch's store: the person acts for `target` from their next request on — "personal" (their own
 *  id) or a team they hold a LIVE seat on whose account is on (else TeamRefusal 403, nothing written). One update of
 *  profiles.account_id (read by acting_account_id() for RLS, requireActiveUser and the MCP token). Idempotent. → the
 *  account now acted for. */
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

/** the team account's own name (its self row), or TEAM_COPY.unnamedTeam */
export async function teamNameOf(admin: SupabaseClient, accountId: string): Promise<string> {
  return (await accountNamesOf(admin, [accountId])).get(accountId) ?? TEAM_COPY.unnamedTeam;
}

type ListRow = MemberRow & { removed_by?: string | null };
/** the account's rows with who removed each (SR2's removed_by — the column missing: read again without it) */
async function listRowsOf(admin: SupabaseClient, accountId: string): Promise<ListRow[]> {
  const read = (cols: string) => admin.from("account_members").select(cols).eq("account_id", accountId).order("added_at", { ascending: true }).limit(500);
  let { data, error } = await read(`${MEMBER_COLS}, removed_by`);
  if (error && missingColumn(error, "removed_by")) ({ data, error } = await read(MEMBER_COLS));
  check(error, "members read");
  return (data ?? []) as unknown as ListRow[];
}

/** each person's newest event on the account (account_events: ONE read of the newest 1000, on its (account_id, at)
 *  index) — a person not among them, the table missing or the read failing → none. Never throws. */
export async function lastActiveOf(admin: SupabaseClient, accountId: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  try {
    const { data, error } = await admin.from("account_events").select("actor_id, at").eq("account_id", accountId).order("at", { ascending: false }).limit(1000);
    if (error) return out;
    for (const r of (data ?? []) as { actor_id?: unknown; at?: unknown }[]) {
      if (typeof r.actor_id === "string" && typeof r.at === "string" && !out.has(r.actor_id)) out.set(r.actor_id, r.at);
    }
  } catch {
    // the last active times are a nicety: never a failure of the list
  }
  return out;
}

/** Settings › Team's list: every person of the account (live first, the owner first, then the removed ones, newest
 *  removal first), with their username, who removed them and when they were last active; the spend is the route's
 *  (memberCap). */
export async function listMembers(admin: SupabaseClient, accountId: string): Promise<Omit<MemberView, "spentTodayUsd">[]> {
  const rows = await listRowsOf(admin, accountId);
  const ids = rows.map((r) => r.member_user_id);
  const names = new Map<string, string | null>();
  const [profiles, active] = await Promise.all([
    ids.length ? admin.from("profiles").select("id, username").in("id", ids) : Promise.resolve({ data: [], error: null }),
    lastActiveOf(admin, accountId),
  ]);
  if (profiles.error) throw new Error(`team profiles read: ${profiles.error.message}`);
  for (const p of (profiles.data ?? []) as { id: string; username: string | null }[]) names.set(p.id, p.username ?? null);
  const seatName = new Map(rows.map((r) => [r.member_user_id, r.display_name] as const));
  const live = peopleOf(liveOf(rows), accountId) as ListRow[];
  const gone = rows.filter((r) => !!r.removed_at).sort((a, b) => (b.removed_at ?? "").localeCompare(a.removed_at ?? ""));
  return [...live, ...gone].map((r) => ({
    id: r.member_user_id,
    name: r.display_name,
    username: names.get(r.member_user_id) ?? null,
    role: roleOf(r.role),
    dailyCapUsd: roleOf(r.role) === "manager" ? capOf(r.daily_cap_usd) : null,
    addedAt: r.added_at,
    removedAt: r.removed_at,
    removedBy: r.removed_at && typeof r.removed_by === "string" && r.removed_by ? { id: r.removed_by, name: seatName.get(r.removed_by) ?? null } : null,
    lastActiveAt: active.get(r.member_user_id) ?? null,
  }));
}

/** create_member: the login (`<username>@<domain>`), the profile, the row. Its refusals in words. → the id. */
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

// ── logins and seats (docs/TEAM.md "Emails") ──
// Supabase Auth sends the TOKEN emails (recovery, magic link, confirmation, email change). The APP sends two of its own
// through lib/mail.ts (the one file that names the mail service): accessEmail (makeLogin — `npm run login:make`) and the
// join invitation (inviteStore.ts — Settings › Team's Invite).

/** the auth user Supabase knows by this address (the admin API's listing — the auth schema is not served by PostgREST;
 *  the project holds tens of logins, one page) → its id, or null. Confirmed or not, a login is a login. Exported for
 *  loginLookup.changeUsername. */
export async function authUserByEmail(admin: SupabaseClient, email: string): Promise<string | null> {
  const want = email.toLowerCase();
  const perPage = 1000;
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`team: the logins were not read: ${error.message}`);
    const users = (data?.users ?? []) as { id?: unknown; email?: unknown }[];
    const hit = users.find((u) => typeof u.email === "string" && u.email.toLowerCase() === want);
    if (hit && typeof hit.id === "string") return hit.id.toLowerCase();
    if (users.length < perPage) return null;
  }
  return null;
}

type AuthErr = { code?: string | null; status?: number | null; message?: string | null } | null | undefined;
/** the auth service says the address already has a login (exported for inviteStore's accept) */
export const alreadyThere = (e: AuthErr) => !!e && (e.code === "email_exists" || e.code === "user_already_exists" || /already (been )?registered/i.test(e.message ?? ""));
/** the auth service refuses the address itself */
export const badAddress = (e: AuthErr) => !!e && (e.code === "email_address_invalid" || e.code === "email_address_not_authorized" || (e.code === "validation_failed" && /email/i.test(e.message ?? "")));
/** `label` = the caller's log / error prefix ("login make" — makeLogin) */
function authRefusal(e: AuthErr, label: string, what: string): Error {
  if (badAddress(e)) return new TeamRefusal(TEAM_COPY.badEmail, 400);
  return new Error(`${label}: ${what}: ${e?.message || e?.code || "no answer from the auth service"}`);
}

/** The login itself, for makeLogin: a FIRST password (lib/firstPassword) → auth.admin.createUser (confirmed, user_metadata
 *  { display_name, first_password: true }). → the new id + the first password (it lives in the caller and the email only),
 *  or null when the address got a login meanwhile (nothing was made). An address it refuses → TeamRefusal 400 badEmail; any
 *  other refusal → an Error under `label`. */
async function createFirstLogin(admin: SupabaseClient, label: string, email: string, displayName: string): Promise<{ id: string; secret: string } | null> {
  const secret = firstPassword();
  const { data, error } = await admin.auth.admin.createUser({ email, password: secret, email_confirm: true, user_metadata: { display_name: displayName, first_password: true } });
  if (error) {
    if (alreadyThere(error)) return null;
    throw authRefusal(error, label, "the login was not made");
  }
  const raw = data?.user?.id;
  if (typeof raw !== "string" || !raw) throw new Error(`${label}: no login came back`);
  return { id: raw.toLowerCase(), secret };
}

/** a seat as it is written: the role, the name, the cap (an owner's: the column's default — owners are never capped), who
 *  added it */
export type SeatInput = { role: TeamRole; displayName: string; dailyCapUsd: number | null; addedBy: string | null };
/** the seat: upserted on (account_id, member_user_id) — a removed one comes back (removed_at cleared, added_at now) */
export async function upsertSeat(admin: SupabaseClient, accountId: string, personId: string, input: SeatInput): Promise<void> {
  const { error } = await admin.from("account_members").upsert(
    {
      account_id: accountId,
      member_user_id: personId,
      role: input.role,
      display_name: input.displayName,
      daily_cap_usd: input.role === "manager" ? (input.dailyCapUsd ?? MEMBER_CAP_DEFAULT_USD) : MEMBER_CAP_DEFAULT_USD,
      added_by: input.addedBy,
      added_at: new Date().toISOString(),
      removed_at: null,
    },
    { onConflict: "account_id,member_user_id" },
  );
  check(error, "seat write");
}

/** the person's seat on the account as it was BEFORE a write (null = none) — what a failed step puts back */
export type SeatBefore = { role: unknown; display_name: unknown; daily_cap_usd: unknown; added_by: unknown; added_at: unknown; removed_at: unknown } | null;
export async function seatBefore(admin: SupabaseClient, accountId: string, personId: string): Promise<SeatBefore> {
  const { data, error } = await admin
    .from("account_members")
    .select("role, display_name, daily_cap_usd, added_by, added_at, removed_at")
    .eq("account_id", accountId)
    .eq("member_user_id", personId)
    .maybeSingle();
  check(error, "seat read");
  return (data as SeatBefore) ?? null;
}

/** the username part of a profile: the first of usernameCandidates(name, email) no profile holds yet (one read), or
 *  null (nothing usable — the menu shows the email). Exported for the join page's suggestion (inviteStore.joinStateOf). */
export async function freeUsername(admin: SupabaseClient, displayName: string, email: string): Promise<string | null> {
  const wanted = usernameCandidates(displayName, email);
  if (!wanted.length) return null;
  const { data: taken, error } = await admin.from("profiles").select("username").in("username", wanted);
  check(error, "names read");
  const used = new Set(((taken ?? []) as { username?: unknown }[]).map((r) => r.username));
  return wanted.find((w) => !used.has(w)) ?? null;
}

/** a new login's profile (the trigger on auth.users made it — id only): a name for the menu (one already there is
 *  kept, else freeUsername), `accountId` as the account they act for (makeLogin: their OWN id),
 *  credits 0. profiles.is_active is never written here. → the username the profile holds now (null = none) */
async function finishProfile(admin: SupabaseClient, accountId: string, personId: string, input: { email: string; displayName: string }): Promise<string | null> {
  const { data: prof, error: readErr } = await admin.from("profiles").select("id, username").eq("id", personId).maybeSingle();
  check(readErr, "profile read");
  const had = (prof as { username?: unknown } | null)?.username;
  const kept = typeof had === "string" && had ? had : null;
  const username = kept ? null : await freeUsername(admin, input.displayName, input.email);
  const base = { account_id: accountId, credits: 0 };
  let { error } = await admin.from("profiles").update(username ? { ...base, username } : base).eq("id", personId);
  // a name taken between the read and the write (23505): the profile without it — the menu shows the email
  let lost = false;
  if (error && username && error.code === "23505") {
    ({ error } = await admin.from("profiles").update(base).eq("id", personId));
    lost = true;
  }
  check(error, "profile write");
  return kept ?? (lost ? null : username);
}

/** one undo step, best effort: a failure is logged, never thrown (the next step still runs) */
export async function undoStep(label: string, what: string, step: () => PromiseLike<{ error: { message?: string | null } | null }>): Promise<void> {
  try {
    const { error } = await step();
    if (error) console.error(`${label}: undo: ${what} failed: ${error.message || "no answer"}`);
  } catch (e) {
    console.error(`${label}: undo: ${what} failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** the seat back as it was: none before → the row deleted; a removed (or live) one before → its values written back */
export async function undoSeat(admin: SupabaseClient, accountId: string, personId: string, before: SeatBefore, label = "team join"): Promise<void> {
  if (!before) {
    await undoStep(label, "the seat's delete", () => admin.from("account_members").delete().eq("account_id", accountId).eq("member_user_id", personId));
    return;
  }
  const { role, display_name, daily_cap_usd, added_by, added_at, removed_at } = before;
  await undoStep(label, "the seat's restore", () =>
    admin.from("account_members").update({ role, display_name, daily_cap_usd, added_by, added_at, removed_at }).eq("account_id", accountId).eq("member_user_id", personId),
  );
}

/** a login made here, undone in this order: the profile row (it points at the login), then the login */
export async function undoLogin(admin: SupabaseClient, personId: string, label = "login make"): Promise<void> {
  await undoStep(label, "the profile's delete", () => admin.from("profiles").delete().eq("id", personId));
  await undoStep(label, "the login's delete", () => admin.auth.admin.deleteUser(personId));
}

/** an error after the writes → the answer: a send that did not go → 502 in words; anything else as it is */
const afterUndo = (e: unknown): unknown => (e instanceof MailError ? new TeamRefusal(TEAM_COPY.mailFailed, 502) : e);

/** A login made INTERNALLY, for a personal account with NO team seat: `npm run login:make -- --email <email> --name
 *  "<name>"` (docs/TEAM.md "Making a login"). `appUrl` = where the email's button lands (`<appUrl>/login`).
 *    no sending key → TeamRefusal 503 mailNotSetUp, nothing read or written
 *    the email / the name invalid → TeamRefusal 400, nothing read or written
 *    a login with this address already → TeamRefusal 409 loginExists, nothing written or sent
 *    else → createFirstLogin → the profile (account_id = the person's own id) → accessEmail. Anything after the
 *    createUser fails → undone (the profile row, then the login) → a failed send answers 502 mailFailed.
 *  The first password lives in this call and the email only: never returned, never logged. → { id, username } */
export async function makeLogin(admin: SupabaseClient, input: { email: string; displayName: string }, appUrl: string): Promise<{ id: string; username: string | null }> {
  if (!mailReady()) throw new TeamRefusal(TEAM_COPY.mailNotSetUp, 503);
  const read = readInviteInput({ email: input.email, display_name: input.displayName });
  if ("error" in read) throw new TeamRefusal(read.error, 400);
  const { email, displayName } = read.ok;
  if (await authUserByEmail(admin, email)) throw new TeamRefusal(TEAM_COPY.loginExists, 409);
  const made = await createFirstLogin(admin, "login make", email, displayName);
  // made between the listing and the createUser (a race): a login exists — nothing was made here
  if (!made) throw new TeamRefusal(TEAM_COPY.loginExists, 409);
  const { id, secret } = made;
  try {
    const username = await finishProfile(admin, id, id, { email, displayName });
    await sendMail({ to: email, ...accessEmail({ brand: BRAND, name: displayName, email, password: secret, loginUrl: `${appUrl.replace(/\/+$/, "")}/login` }) });
    return { id, username };
  } catch (e) {
    await undoLogin(admin, id);
    throw afterUndo(e);
  }
}

/** a live seat of the account, owner or member (none, or removed → 404 notMember). Exported as liveSeatOf (the reset
 *  route checks the seat before it asks for the email). */
export const liveSeatOf = (admin: SupabaseClient, accountId: string, id: string): Promise<MemberRow> => liveSeat(admin, accountId, id);
async function liveSeat(admin: SupabaseClient, accountId: string, id: string): Promise<MemberRow> {
  const { data, error } = await admin.from("account_members").select(MEMBER_COLS).eq("account_id", accountId).eq("member_user_id", id).maybeSingle();
  check(error, "member read");
  const r = data as MemberRow | null;
  if (!r || r.removed_at) throw new TeamRefusal(TEAM_COPY.notMember, 404);
  return r;
}

/** a live MEMBER of the account (an owner's cap is not set here) */
async function memberRow(admin: SupabaseClient, accountId: string, id: string): Promise<MemberRow> {
  const r = await liveSeat(admin, accountId, id);
  if (roleOf(r.role) !== "manager") throw new TeamRefusal(TEAM_COPY.ownerFixed, 400);
  return r;
}

export async function setMemberCap(admin: SupabaseClient, accountId: string, id: string, usd: number): Promise<void> {
  await memberRow(admin, accountId, id);
  const { error } = await admin.from("account_members").update({ daily_cap_usd: usd }).eq("account_id", accountId).eq("member_user_id", id).neq("role", "owner");
  check(error, "cap write");
}

/** the account's live OWNER seats that are people (the team's own self row is the team, not a person) */
async function ownerPeopleOf(admin: SupabaseClient, accountId: string): Promise<string[]> {
  const { data, error } = await admin.from("account_members").select("member_user_id, role, removed_at").eq("account_id", accountId).eq("role", "owner").is("removed_at", null).limit(500);
  check(error, "owners read");
  return ((data ?? []) as { member_user_id?: unknown; role?: unknown; removed_at?: unknown }[])
    .filter((r) => r.role === "owner" && !r.removed_at && typeof r.member_user_id === "string" && r.member_user_id !== accountId)
    .map((r) => r.member_user_id as string);
}

/** PATCH /api/account/members/role's store: a live seat's role, owner ↔ manager (the route refuses your own seat and the
 *  team's self row first). The same role → nothing written. To owner: the cap is dropped (the column's default is written —
 *  owners are never capped); to manager: the default cap ($25). The team never ends without a live owner seat: an owner made
 *  a manager when no other owner is left → 400 lastOwner, nothing written; and if two owners demote each other at once, the
 *  count read after the write finds none → the change put back → 400 lastOwner. → true when something changed. */
export async function setMemberRole(admin: SupabaseClient, accountId: string, id: string, role: TeamRole): Promise<boolean> {
  const seat = await liveSeat(admin, accountId, id);
  const was = roleOf(seat.role);
  if (was === role) return false;
  const demoting = was === "owner";
  if (demoting && !(await ownerPeopleOf(admin, accountId)).some((o) => o !== id)) throw new TeamRefusal(TEAM_COPY.lastOwner, 400);
  const write = (r: TeamRole, cap: unknown) =>
    admin.from("account_members").update({ role: r, daily_cap_usd: cap }).eq("account_id", accountId).eq("member_user_id", id).is("removed_at", null);
  const { error } = await write(role, MEMBER_CAP_DEFAULT_USD);
  check(error, "role write");
  if (demoting && (await ownerPeopleOf(admin, accountId)).length === 0) {
    await undoStep("team role", "the role's restore", () => write(was, seat.daily_cap_usd));
    throw new TeamRefusal(TEAM_COPY.lastOwner, 400);
  }
  return true;
}

/** Soft: removed_at (+ removed_by = `by`, once SR2's column is there); nothing they made moves. A removal NEVER switches
 *  off the login (profiles.is_active untouched): a person acting for this team falls back to their personal account
 *  (profiles.account_id = their own id); the route drops their remembered identity. requireActiveUser refuses a removed
 *  seat on other instances within ACTIVE_TTL_MS. Any live seat goes, owner or manager; the route refuses the account's own
 *  self row and the person's own seat. The last owner seat never goes (400 lastOwner — before the write, and after it when
 *  two owners remove each other at once: the seat put back). */
export async function removeMember(admin: SupabaseClient, accountId: string, id: string, by: string | null = null): Promise<void> {
  const seat = await liveSeat(admin, accountId, id);
  const owner = roleOf(seat.role) === "owner";
  if (owner && !(await ownerPeopleOf(admin, accountId)).some((o) => o !== id)) throw new TeamRefusal(TEAM_COPY.lastOwner, 400);
  const at = new Date().toISOString();
  const write = (stamp: Record<string, unknown>) => admin.from("account_members").update(stamp).eq("account_id", accountId).eq("member_user_id", id).is("removed_at", null);
  let { error } = await write(by ? { removed_at: at, removed_by: by } : { removed_at: at });
  if (error && by && missingColumn(error, "removed_by")) ({ error } = await write({ removed_at: at }));
  check(error, "remove");
  if (owner && (await ownerPeopleOf(admin, accountId)).length === 0) {
    await undoStep("team remove", "the seat's restore", () => admin.from("account_members").update({ removed_at: null }).eq("account_id", accountId).eq("member_user_id", id).eq("removed_at", at));
    throw new TeamRefusal(TEAM_COPY.lastOwner, 400);
  }
  const { error: pErr } = await admin.from("profiles").update({ account_id: id }).eq("id", id).eq("account_id", accountId);
  if (pErr) throw new Error(`team remove: the person was not moved to their personal account: ${pErr.message}`);
}

/** POST /api/account/members/restore's store — Add back: a REMOVED seat live again with the role, the name and the cap it
 *  had (removal only stamped it), no new invite. None → 404 notMember; live already → 409 notRemoved. Their profile is not
 *  touched: the team is in their account menu again. (A person may sit on many accounts — unique (account_id,
 *  member_user_id) — so a seat elsewhere never stands in the way.) */
export async function restoreMember(admin: SupabaseClient, accountId: string, id: string): Promise<void> {
  const { data, error } = await admin.from("account_members").select(MEMBER_COLS).eq("account_id", accountId).eq("member_user_id", id).maybeSingle();
  check(error, "member read");
  const r = data as MemberRow | null;
  if (!r) throw new TeamRefusal(TEAM_COPY.notMember, 404);
  if (!r.removed_at) throw new TeamRefusal(TEAM_COPY.notRemoved, 409);
  const write = (stamp: Record<string, unknown>) => admin.from("account_members").update(stamp).eq("account_id", accountId).eq("member_user_id", id).not("removed_at", "is", null);
  let { error: wErr } = await write({ removed_at: null, removed_by: null });
  if (wErr && missingColumn(wErr, "removed_by")) ({ error: wErr } = await write({ removed_at: null }));
  check(wErr, "restore");
}
