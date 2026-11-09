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
//   makeLogin(admin, { email, displayName }, appUrl)   EM3 (2026-11-05): a login made INTERNALLY with NO team seat (`npm run
//                                            login:make` — scripts/make-login.mts, Fable on Daniel's word): a FIRST password,
//                                            the login, the profile (a personal account) + "your login + first password"
//                                            (lib/mail.ts); a login with that address already → 409; a send that fails undoes
//                                            it (502)
//   addByEmail(admin, accountId, input, …)   EM2 → EM3 → EM4 (2026-11-09): POST /api/account/members — a login that exists →
//                                            the seat + "you're on the team" (the login never touched); an address with NO
//                                            login → the login made (a first password), the seat, the profile (the team) +
//                                            the invitation; a send that fails undoes what the add wrote (502)
//   setMemberCap(admin, accountId, id, usd)  a member's daily cap
//   removeMember(admin, accountId, id)       soft: removed_at — any live seat, owner or member (EM2; the route keeps the
//                                            account's self row and the person's own seat); a person acting for this team
//                                            falls back to their PERSONAL account (profiles.account_id = their own id — the
//                                            route forgets their identity); the login is NEVER switched off (EM1 follow-up);
//                                            rows stay, signed
// phase-by not applied (the table or the function missing) → TeamNotSetUp (the box shows TEAM_COPY.notSetUp).
import type { SupabaseClient } from "@supabase/supabase-js";
import { BRAND } from "@/lib/brand";
import { firstPassword } from "@/lib/firstPassword";
import { MailError, mailReady, sendMail } from "@/lib/mail";
import { accessEmail, inviteEmail, teamEmail } from "@/lib/mailTemplates";
import {
  MEMBER_CAP_DEFAULT_USD,
  TEAM_COPY,
  memberRefusalOf,
  readInviteInput,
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
/** a refusal in words (400 / 403 / 404 / 409; EM2: 502 — the email did not go, the writes undone; 503 — no sending key) */
export class TeamRefusal extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 | 502 | 503 = 400) {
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
    // team mode: ≥ 2 live people (TM1's rule) — OR the person acts in ANOTHER account, i.e. a team account (TM1e: the team is its own
    // account; 2026-11-05 Daniel removed the only other seat and "the whole team thing is gone" — the Members box, the team line
    // and the switch rows hid with one person left; a team account is a team with one seat too)
    const mode = teamMode(people) || actor.id !== accountId;
    return { mode, role, account, actor: person, people, workspaces };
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

// ── EM1 → EM4 (2026-11-05 … 2026-11-09): logins and seats by email ──────────────────────────────────────────────────
// THE RULE (docs/TEAM.md "Emails (EM1 … EM4)"): Supabase Auth sends the TOKEN emails (recovery, magic link, confirmation,
// email change — its templates over SMTP, Fable's config); the APP sends exactly three emails of its own, through the mail
// service's HTTP API from lib/mail.ts (the one file that names it): "your login + first password" (accessEmail — makeLogin:
// a login with no team, `npm run login:make`), "you're on the team" (teamEmail — addByEmail: the Members box seating a login
// that already exists) and "you're invited" (inviteEmail — addByEmail: the Members box making a login for its seat, EM4).

/** the auth user Supabase knows by this address (the admin API's listing — the auth schema is not served by PostgREST;
 *  the project holds tens of logins, one page) → its id, or null. Confirmed or not, a login is a login (EM3). LG1
 *  (2026-11-05): exported — lib/loginLookup.changeUsername asks it whether a username would shadow a synthetic login. */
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
const alreadyThere = (e: AuthErr) => !!e && (e.code === "email_exists" || e.code === "user_already_exists" || /already (been )?registered/i.test(e.message ?? ""));
const badAddress = (e: AuthErr) => !!e && (e.code === "email_address_invalid" || e.code === "email_address_not_authorized" || (e.code === "validation_failed" && /email/i.test(e.message ?? "")));
/** `label` = the caller's log / error prefix ("login make" — makeLogin; "team add" — addByEmail) */
function authRefusal(e: AuthErr, label: string, what: string): Error {
  if (badAddress(e)) return new TeamRefusal(TEAM_COPY.badEmail, 400);
  return new Error(`${label}: ${what}: ${e?.message || e?.code || "no answer from the auth service"}`);
}

/** EM4 — the login itself, shared by makeLogin and addByEmail's new path: a FIRST password (lib/firstPassword) →
 *  auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name, first_password: true } }).
 *  → the new id + the first password (it lives in the caller and the email only), or null when the auth service says the
 *  address has a login already (made between the caller's listing and here — nothing was made). An address it refuses →
 *  TeamRefusal 400 badEmail; any other refusal → an Error under `label`. */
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

/** EM2: the person's seat on the account as it was BEFORE the add (null = none) — what a failed send puts back */
type SeatBefore = { role: unknown; display_name: unknown; daily_cap_usd: unknown; added_by: unknown; added_at: unknown; removed_at: unknown } | null;
async function seatBefore(admin: SupabaseClient, accountId: string, personId: string): Promise<SeatBefore> {
  const { data, error } = await admin
    .from("account_members")
    .select("role, display_name, daily_cap_usd, added_by, added_at, removed_at")
    .eq("account_id", accountId)
    .eq("member_user_id", personId)
    .maybeSingle();
  check(error, "seat read");
  return (data as SeatBefore) ?? null;
}

/** EM3 — the username part of a profile (split out of finishProfile): the first of usernameCandidates(name, email) no
 *  profile holds yet (one read), or null (nothing usable — the menu shows the email) */
async function freeUsername(admin: SupabaseClient, displayName: string, email: string): Promise<string | null> {
  const wanted = usernameCandidates(displayName, email);
  if (!wanted.length) return null;
  const { data: taken, error } = await admin.from("profiles").select("username").in("username", wanted);
  check(error, "names read");
  const used = new Set(((taken ?? []) as { username?: unknown }[]).map((r) => r.username));
  return wanted.find((w) => !used.has(w)) ?? null;
}

/** a new login's profile (the trigger on auth.users made it — id only): a name for the menu (a name already there is kept,
 *  else freeUsername), `accountId` as the account they act for (EM3, makeLogin: their OWN id — a personal account; EM4,
 *  addByEmail's new path: THE TEAM — their first sign-in lands in it), credits 0 as create_member's. profiles.is_active is
 *  never written here (a new login is on by default). → the username the profile holds now (null = none) */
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
async function undoStep(label: string, what: string, step: () => PromiseLike<{ error: { message?: string | null } | null }>): Promise<void> {
  try {
    const { error } = await step();
    if (error) console.error(`${label}: undo: ${what} failed: ${error.message || "no answer"}`);
  } catch (e) {
    console.error(`${label}: undo: ${what} failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** the seat back as it was: none before → the row deleted; a removed (or live) one before → its values written back */
async function undoSeat(admin: SupabaseClient, accountId: string, personId: string, before: SeatBefore): Promise<void> {
  if (!before) {
    await undoStep("team add", "the seat's delete", () => admin.from("account_members").delete().eq("account_id", accountId).eq("member_user_id", personId));
    return;
  }
  const { role, display_name, daily_cap_usd, added_by, added_at, removed_at } = before;
  await undoStep("team add", "the seat's restore", () =>
    admin.from("account_members").update({ role, display_name, daily_cap_usd, added_by, added_at, removed_at }).eq("account_id", accountId).eq("member_user_id", personId),
  );
}

/** EM3: a login made by makeLogin, undone in this order: the profile row (it points at the login), then the login.
 *  `label` = the log prefix (EM4: addByEmail's new path undoes its login the same way, as "team add") */
async function undoLogin(admin: SupabaseClient, personId: string, label = "login make"): Promise<void> {
  await undoStep(label, "the profile's delete", () => admin.from("profiles").delete().eq("id", personId));
  await undoStep(label, "the login's delete", () => admin.auth.admin.deleteUser(personId));
}

/** EM4: a login made by addByEmail for its seat, undone in this order: the seat (it had none — the login is new), the
 *  profile row, the login */
async function undoNewLogin(admin: SupabaseClient, accountId: string, personId: string): Promise<void> {
  await undoSeat(admin, accountId, personId, null);
  await undoLogin(admin, personId, "team add");
}

/** an error after the writes → the answer: a send that did not go → 502 in words; anything else as it is */
const afterUndo = (e: unknown): unknown => (e instanceof MailError ? new TeamRefusal(TEAM_COPY.mailFailed, 502) : e);

/** EM3 — a login made INTERNALLY (Daniel, 2026-11-05: "ok can we instead make accounts internally for now and then we can
 *  only add team as team once they already exists"): `npm run login:make -- --email <email> --name "<name>"` (scripts/
 *  make-login.mts — Fable runs it, on Daniel's word; docs/TEAM.md "Making a login"). EM4 (2026-11-09): kept for a login
 *  with NO team seat (a personal account); the box makes a team's logins itself (addByEmail); the login itself is
 *  createFirstLogin, shared with it. `appUrl` = where the email's button lands (`<appUrl>/login`).
 *    FIRST: no sending key (mailReady false)  → TeamRefusal 503 mailNotSetUp, nothing read or written
 *    the email / the name (readInviteInput's rules) not valid → TeamRefusal 400 in words, nothing read or written
 *    a login with this address already      → TeamRefusal 409 loginExists, nothing written or sent (the box seats it)
 *    else → firstPassword() → auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name,
 *    first_password: true } }) → the profile (finishProfile: the first free username, account_id = the person's OWN id — a
 *    personal account; credits 0) → accessEmail sent (the login, the first password, Sign in). Anything after the createUser
 *    fails → undone: the profile row, then the login (each failure logged) → a failed send answers 502 mailFailed; anything
 *    else is rethrown as it is.
 *  The first password lives in this call and the email only: never returned, never in a log line. → { id, username } */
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

/** EM2 → EM3 → EM4 — POST /api/account/members' store (EM4, Daniel 2026-11-09: "they need to have the option, THROUGH the
 *  app in the settings to add people to the team, and even if they dont have an account they should be able to just add
 *  email and they will recieve an email invitation to the team and in the email they will get a password and then they
 *  will be able to change the password"). `accountId` = the TEAM (the route refuses a personal account first); `by` = the
 *  person adding (added_by); `appUrl` = where the email's buttons land (`<appUrl>/login`, `<appUrl>/login?view=forgot`);
 *  `byName` = their name, for the invitation's "<by> added you to …" ("" / null → "you were added to …").
 *    FIRST: no sending key (mailReady false)  → TeamRefusal 503 mailNotSetUp, nothing read or written
 *    no login with this address (EM4)        → createFirstLogin (a FIRST password; createUser — confirmed, user_metadata
 *                                               { display_name, first_password: true }) → the seat → the profile
 *                                               (finishProfile: account_id = THE TEAM — their first sign-in lands in it;
 *                                               the first free username; credits 0) → inviteEmail (who added them, the
 *                                               team, the login + the first password, Sign in) → "new". Anything after the
 *                                               createUser fails → undone, best effort, in this order: the seat, the profile
 *                                               row, the login (each failure logged, never thrown) → a failed send answers
 *                                               502 mailFailed; anything else is rethrown as it is. The auth service says
 *                                               the address has a login (a race with the listing) → listed again, then the
 *                                               path below.
 *    a login, confirmed OR not               → a live seat on this team → 409 alreadyOnTeam, nothing written or sent; else
 *    (an unconfirmed one can still use          the seat (a removed one comes back) → teamEmail (the team's name, the login,
 *    Forgot — its link confirms it)             the Forgot link) → "existing"; a failed send puts the seat back as it was →
 *                                               502 mailFailed. The login — its password, metadata, profile — is NEVER touched.
 *  The first password lives in this call and the email only: never in the answer, never in a log line, never in an error.
 *  → the id + the path. */
export async function addByEmail(
  admin: SupabaseClient,
  accountId: string,
  input: InviteInput,
  appUrl: string,
  by: string = accountId,
  byName: string | null = null,
): Promise<{ id: string; added: "new" | "existing" }> {
  if (!mailReady()) throw new TeamRefusal(TEAM_COPY.mailNotSetUp, 503);
  const base = appUrl.replace(/\/+$/, "");
  let id = await authUserByEmail(admin, input.email);
  if (!id) {
    // EM4: no login with this address — made here, for the seat
    const teamName = (await accountNamesOf(admin, [accountId])).get(accountId) ?? TEAM_COPY.unnamedTeam;
    const made = await createFirstLogin(admin, "team add", input.email, input.displayName);
    if (made) {
      try {
        await writeSeat(admin, accountId, made.id, input, by);
        await finishProfile(admin, accountId, made.id, input);
        await sendMail({ to: input.email, ...inviteEmail({ brand: BRAND, name: input.displayName, email: input.email, password: made.secret, teamName, by: byName, loginUrl: `${base}/login` }) });
      } catch (e) {
        await undoNewLogin(admin, accountId, made.id);
        throw afterUndo(e);
      }
      return { id: made.id, added: "new" };
    }
    // made between the listing and the createUser (a race): listed again, then as a login that exists
    id = await authUserByEmail(admin, input.email);
    if (!id) throw new Error("team add: the address has a login but it was not found");
  }
  const before = await seatBefore(admin, accountId, id);
  if (before && !before.removed_at) throw new TeamRefusal(TEAM_COPY.alreadyOnTeam, 409);
  const teamName = (await accountNamesOf(admin, [accountId])).get(accountId) ?? TEAM_COPY.unnamedTeam;
  await writeSeat(admin, accountId, id, input, by);
  try {
    await sendMail({ to: input.email, ...teamEmail({ brand: BRAND, name: input.displayName, email: input.email, teamName, loginUrl: `${base}/login`, forgotUrl: `${base}/login?view=forgot` }) });
  } catch (e) {
    await undoSeat(admin, accountId, id, before);
    throw afterUndo(e);
  }
  return { id, added: "existing" };
}

/** a live seat of the account, owner or member (none, or removed → 404 notMember) */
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
 *  acting for the team anyway (another server instance for up to ACTIVE_TTL_MS — accepted, as the switch).
 *  EM2 (2026-11-05 — Daniel removes his `daniel` owner seat to add the gmail again): ANY live seat goes, owner or member;
 *  the route refuses the account's own self row (ownerFixed) and the signed-in person's own seat (notYourself). */
export async function removeMember(admin: SupabaseClient, accountId: string, id: string): Promise<void> {
  await liveSeat(admin, accountId, id);
  const { error } = await admin
    .from("account_members")
    .update({ removed_at: new Date().toISOString() })
    .eq("account_id", accountId)
    .eq("member_user_id", id)
    .is("removed_at", null);
  check(error, "remove");
  const { error: pErr } = await admin.from("profiles").update({ account_id: id }).eq("id", id).eq("account_id", accountId);
  if (pErr) throw new Error(`team remove: the person was not moved to their personal account: ${pErr.message}`);
}
