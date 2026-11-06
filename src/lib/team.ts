// The team account (TM1, 2026-11-04 — docs/TEAM.md; opus5-changes/2026-11-04-team-accounts/BRIEF.md). PURE: the shapes, the
// words and the rules both sides read (the server's teamStore / memberCap / apiRoute, the browser's useTeam, MembersBox,
// the Saved page, the account menu). Daniel's decisions (docs/changes/2026-11-04-team-plan.md): one login per person, made
// by the owner; Owner + Member; the team's keys with a per-member daily cap; an individual account looks exactly as today.
//
// The model: the ACCOUNT = the owner's user id (every row's user_id); a person = an auth user whose profiles.account_id is
// the account (an owner's is their own id). The signed-in person is the ACTOR: the per-person tables (api_tokens,
// agency_connections) and the actor columns (saved_by, started_by, …) are theirs; everything else is the account's.
//   teamMode(people)    the one rule: ≥ 2 live people → "Saved by X" and the menu's "<person> · <account>" show (2026-11-05:
//                       readTeamSeed also counts acting in ANOTHER account — a team account — as team mode, one seat or many)
//   actorOf(who)        the id the actor columns are written with — null before phase-by (the columns are not there)
//   saverName(…)        "Saved by X" on the Saved page: the saver's name in team mode, else null; shown only once the
//                       item is opened (savedMetaOf — the lightbox's meta line; saverRowOf — the Saved rows), never on a tile
//   readMemberInput     the internal "Add a member" input (create_member's rules — teamStore.addMember; no form uses it since TM1d)
//   readInviteInput     EM1 (2026-11-05): the Members box's add-by-email form, checked — email · name · role · cap (EM3: the
//                       form is "Add to the team" — it seats a login that ALREADY exists; logins are made internally, by
//                       teamStore.makeLogin through `npm run login:make` — docs/TEAM.md "Making a login")
//   usernameCandidates  EM1: the profile name a new login gets (EM3: teamStore.makeLogin — a client-domain address → its local
//                       part; else the name's slug), then numbered fallbacks for profiles.username's unique rule
//   whoRowOf(…)         WD1 (2026-11-06): any actor column as an opened item's Info value ("daniel · 5 Nov") — the Feed's and
//                       History's "By", her references' "Added by"; team mode only, never on a tile (docs/TEAM.md "Who did it")
//   missingColumn(e, c) WD1: a read / write refused because column `c` is not there yet (its migration not applied)
//   switchRowsOf(seed)  TM1e (2026-11-04 late — personal / team): the account menu's rows, one per OTHER workspace the person
//                       can act for ("Ascensus Lab · team" in personal, "Daniel · personal" in the team) — none for a solo person
import { CLIENT_EMAIL_DOMAIN } from "@/lib/auth";

/** the file that makes the team model (its words in the Members box until it is applied) */
export const TEAM_MIGRATION_FILE = "supabase/phase-by-team-accounts.sql";

export type TeamRole = "owner" | "member";
export const TEAM_ROLES: readonly TeamRole[] = ["owner", "member"];
export const isTeamRole = (v: unknown): v is TeamRole => v === "owner" || v === "member";

/** a person as the UI names them */
export type TeamPerson = { id: string; name: string };

/** TM1e: a team the person holds a live seat on (account_members: member_user_id = the person, account_id = the team ≠ the
 *  person, removed_at null) — its name is the team account's own self row's display_name ("Ascensus Lab") */
export type TeamWorkspace = { id: string; name: string; role: TeamRole };

/** TM1e (2026-11-04 late — Daniel: "personal/team is seperate thing, so like a team is like a new account and then other
 *  people can join"): where the person can act — their PERSONAL account (their own id) and each team they are a seat on;
 *  `current` = the account acted for (profiles.account_id). POST /api/account/switch moves between them. */
export type TeamWorkspaces = {
  /** the person themself (their own account — the id is the person's) */
  personal: TeamPerson;
  /** the person's live seats on other accounts (the teams) */
  teams: TeamWorkspace[];
  /** the account acted for right now: the person's own id (personal) or a team's */
  current: string;
};

/** what the (app) layout seeds into AppShell → useTeam() */
export type TeamSeed = {
  /** ≥ 2 live people on the account (teamMode) — "Saved by X" and the menu's team line show only then */
  mode: boolean;
  /** the signed-in person's role */
  role: TeamRole;
  /** the account (the owner): its id is every row's user_id; its name the owner's */
  account: TeamPerson;
  /** the signed-in person */
  actor: TeamPerson;
  /** the account's live people (the owner first), id → name for the "Saved by" chips */
  people: TeamPerson[];
  /** TM1e: the person's workspaces — personal + their teams (the account menu's switch rows) */
  workspaces: TeamWorkspaces;
};

/** an individual account (no members, or phase-by not applied): the person is the owner of their own account */
export function soloSeed(id: string, name: string): TeamSeed {
  const me = { id, name };
  return { mode: false, role: "owner", account: me, actor: me, people: [me], workspaces: { personal: me, teams: [], current: id } };
}

/** the one rule (Daniel, 2026-11-04: "this only will show up if there is actually a team, not an individual") */
export const teamMode = (people: readonly unknown[]): boolean => people.length >= 2;

/** the id to write into the actor columns (saved_by, started_by, …), or null — before phase-by the columns are not
 *  there (`actorColumns` false) and a write carrying one would be refused; nothing is stamped then */
export function actorOf(who: { actorId?: string | null; actorColumns?: boolean } | null | undefined): string | null {
  return who && who.actorColumns && typeof who.actorId === "string" && who.actorId ? who.actorId : null;
}

/** one person of the account as GET /api/account/members answers it (the owner sees the list) */
export type MemberView = {
  /** the person's user id */
  id: string;
  name: string;
  username: string | null;
  role: TeamRole;
  /** members only (owners are not capped) */
  dailyCapUsd: number | null;
  /** today's spend (UTC day) of what they started — memberCap.memberSpendToday */
  spentTodayUsd: number;
  addedAt: string;
  removedAt: string | null;
};

export type MembersAnswer = {
  members: MemberView[];
  /** the cap a new member gets */
  defaultCapUsd: number;
  /** phase-by not applied → the words (the box shows them, Add is off) */
  notSetUp?: string;
};

/** EM2: POST /api/account/members' answer — which path the add took + the list as GET. EM3 (2026-11-05): "existing" is
 *  the only path left (the box seats a login that already exists — the seat + "you're on the team" emailed; logins are made
 *  internally, teamStore.makeLogin); the field stays so the box and the goldens keep their shape. No credential in it. */
export type MemberAddedAnswer = MembersAnswer & { added: "existing" };

// ── the rules (create_member's, checked first in the app for the words) ────────────────────────────────────────────
export const MEMBER_USERNAME_RE = /^[a-z0-9._-]{2,32}$/;
export const MEMBER_PASSWORD_MIN = 6;
export const MEMBER_NAME_MAX = 40;
export const MEMBER_CAP_MAX_USD = 1000;
export const MEMBER_CAP_DEFAULT_USD = 25;

export const TEAM_COPY = {
  boxTitle: "Members",
  loading: "Loading…",
  notOwner: "Only the account's owner manages its members.",
  /** the keys' writes (Fable, 2026-11-04 — the keys are the OWNER's to manage; a member reads them) */
  keysOwnerOnly: "Only the owner manages the account's keys.",
  /** K2 (2026-11-06): a character's Krea 2 LoRA (characters.lora_*) is set by an owner only — the keys' rule (PATCH /api/characters
   *  answers a member sending `lora` 403 with these words; the MCP's character_update refuses it the same; her page shows a member
   *  the row read-only) */
  loraOwnerOnly: "Only an owner sets a character's LoRA.",
  notSetUp: `Team accounts are not set up yet — run ${TEAM_MIGRATION_FILE} first.`,
  intro: "Each person signs in with their own login and works on this account's characters, saves and runs. Paid runs use this account's keys, up to each member's daily cap.",
  owner: "Owner",
  member: "Member",
  you: "you",
  noCap: "no cap",
  capOf: (usd: string) => `${usd} a day`,
  spentToday: (usd: string) => `${usd} today`,
  addedOn: (date: string) => `added ${date}`,
  removed: "removed",
  add: "Add a member",
  addTitle: "Add a member",
  displayName: "Name",
  username: "Login",
  loginHint: `the part before @${CLIENT_EMAIL_DOMAIN}`,
  password: "Password",
  cap: "Daily cap (USD)",
  create: "Add",
  cancel: "Cancel",
  setCap: "Set cap",
  save: "Save",
  remove: "Remove",
  removeTitle: (name: string) => `Remove ${name}?`,
  removeBody: "They fall back to their personal account. What they made in the team stays, signed with their name.",
  removed1: (name: string) => `${name} removed`,
  added1: (name: string) => `${name} added`,
  shownOnce: (username: string) => `${username}@${CLIENT_EMAIL_DOMAIN} can sign in now. The password is not shown again — hand it over yourself.`,
  couldNot: "Could not change the members",
  badUsername: `The login is 2–32 lower-case letters, digits, dots, dashes or underscores — the part before @${CLIENT_EMAIL_DOMAIN}.`,
  badPassword: `The password is at least ${MEMBER_PASSWORD_MIN} characters.`,
  badName: `The name is 1–${MEMBER_NAME_MAX} characters.`,
  badCap: `The daily cap is a number of dollars from 0 to ${MEMBER_CAP_MAX_USD}.`,
  usernameTaken: "That login is taken — pick another.",
  notMember: "That person is not a member of this account.",
  ownerFixed: "The owner is not capped and cannot be removed.",
  // EM1 (2026-11-05): add by email. EM2: the app emailed a new login + a first password itself (lib/mail.ts). EM3 (2026-11-05 —
  // Daniel: "ok can we instead make accounts internally for now and then we can only add team as team once they already
  // exists"): the box seats a login that ALREADY exists ("you're on the team" emailed); an unknown email is refused in words,
  // nothing made or sent; logins are made internally (teamStore.makeLogin — `npm run login:make`)
  invite: "Add to the team",
  inviteTitle: "Add someone who already has a login",
  inviteHint: "They get an email that they are on the team and find it in their account menu. Accounts are made internally for now.",
  email: "Email",
  role: "Role",
  inviteSend: "Add",
  invited1: (name: string) => `${name} added — the email is on its way`,
  /** POST from a personal account (the person acts for themself) — a personal account adds nobody */
  inviteFromTeam: "Add members from inside a team.",
  /** EM3: the box's add for an address no login has (404) — nothing created, nothing sent */
  noLogin: "No login with that email yet — accounts are made internally for now.",
  /** EM3: makeLogin for an address a login already has (409) — nothing created, nothing sent */
  loginExists: "A login with that email exists.",
  /** EM2: the server has no sending key (lib/mail.ts mailReady) — answered BEFORE anything is written (503) */
  mailNotSetUp: "Email is not set up on this server.",
  /** EM2: the email did not go — what the add wrote is undone (502) */
  mailFailed: "The email was not sent — nothing was changed. Try again.",
  /** EM2: DELETE of the signed-in person's own seat */
  notYourself: "You cannot remove yourself.",
  badEmail: "Enter a valid email address.",
  badRole: "The role is Owner or Member.",
  alreadyOnTeam: "That person is already on the team.",
  capUsedUp: (usd: string) => `Your daily cap of ${usd} is used up — ask the owner.`,
  capWouldPass: (usd: string, left: string, est: string) => `This run (≈ ${est}) would pass your daily cap of ${usd} (${left} left today) — ask the owner.`,
  /** "Saved by Daniel · 4 Nov" (the name and the date as saverRowOf makes them) */
  savedBy: (nameAndDate: string) => `Saved by ${nameAndDate}`,
  savedByRow: "Saved by",
  // WD1 (2026-11-06 — Daniel: "if you click on it on the lightbox, for example, it should show who added that image"): the
  // opened item's Info row, team mode only (whoRowOf) — never on a tile, a row or a header
  /** the Feed's and History's lightbox: who started the run that made the output — "By | daniel · 5 Nov" */
  by: "By",
  /** her references' lightbox (the character page): who added the picture — "Added by | daniel · 5 Nov" */
  addedBy: "Added by",
  // TM1e (2026-11-04 late): personal / team — the account menu's switch rows and POST /api/account/switch's words
  personalWord: "personal",
  teamWord: "team",
  /** a switch row: "Ascensus Lab · team" / "Daniel · personal" */
  switchRow: (name: string, kind: string) => `${name} · ${kind}`,
  /** the switch rows' group (its accessible name) */
  switchGroup: "Switch account",
  /** the tag after the account name in the menu while acting in a TEAM (Daniel, 2026-11-05: "just add like Ascensus Lab [TEAM]") */
  teamTag: "TEAM",
  /** a team without a self row's name (never on production — every account has its self row) */
  unnamedTeam: "Team",
  notOnTeam: "You are not on that team.",
  teamOff: "That team is switched off.",
  badSwitch: "Which account? Send personal or a team's id.",
  couldNotSwitch: "Could not switch",
  switched: (name: string) => `Now in ${name}`,
} as const;

/** the code a capped member's refusal carries (402) */
export const MEMBER_CAP_CODE = "member_cap";

/** what the Add form sends, read and checked: the refusal's words, or the values */
export type MemberInput = { displayName: string; username: string; password: string; dailyCapUsd: number };
export function readMemberInput(v: unknown): { ok: MemberInput } | { error: string } {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const displayName = typeof o.display_name === "string" ? o.display_name.replace(/\s+/g, " ").trim() : "";
  if (!displayName || displayName.length > MEMBER_NAME_MAX) return { error: TEAM_COPY.badName };
  const username = typeof o.username === "string" ? o.username.trim().toLowerCase() : "";
  if (!MEMBER_USERNAME_RE.test(username)) return { error: TEAM_COPY.badUsername };
  const password = typeof o.password === "string" ? o.password : "";
  if (password.length < MEMBER_PASSWORD_MIN) return { error: TEAM_COPY.badPassword };
  const cap = o.daily_cap_usd === undefined || o.daily_cap_usd === null || o.daily_cap_usd === "" ? MEMBER_CAP_DEFAULT_USD : readCapValue(o.daily_cap_usd);
  if (cap === null) return { error: TEAM_COPY.badCap };
  return { ok: { displayName, username, password, dailyCapUsd: cap } };
}

// ── EM1 (2026-11-05): add by email (EM3: a login that already exists gets the seat; makeLogin reads the same input) ──────
/** a plausible address (Supabase Auth checks for real); 254 characters at most */
export const INVITE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const INVITE_EMAIL_MAX = 254;

/** what the Add form sends, read and checked: POST /api/account/members { email, display_name, role, daily_cap_usd? } */
export type InviteInput = { email: string; displayName: string; role: TeamRole; dailyCapUsd: number };
/** The Add form's input → the values, or the refusal's words. The email trimmed and lower-cased; the name folded
 *  (1–40); the role Owner or Member (none given → Member); the cap for a member (none given → the default $25) — an
 *  owner is never capped (the column's default is written). */
export function readInviteInput(v: unknown): { ok: InviteInput } | { error: string } {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const email = typeof o.email === "string" ? o.email.trim().toLowerCase() : "";
  if (!email || email.length > INVITE_EMAIL_MAX || !INVITE_EMAIL_RE.test(email)) return { error: TEAM_COPY.badEmail };
  const displayName = typeof o.display_name === "string" ? o.display_name.replace(/\s+/g, " ").trim() : "";
  if (!displayName || displayName.length > MEMBER_NAME_MAX) return { error: TEAM_COPY.badName };
  const role = o.role === undefined || o.role === null || o.role === "" ? "member" : o.role;
  if (!isTeamRole(role)) return { error: TEAM_COPY.badRole };
  if (role === "owner") return { ok: { email, displayName, role, dailyCapUsd: MEMBER_CAP_DEFAULT_USD } };
  const cap = o.daily_cap_usd === undefined || o.daily_cap_usd === null || o.daily_cap_usd === "" ? MEMBER_CAP_DEFAULT_USD : readCapValue(o.daily_cap_usd);
  if (cap === null) return { error: TEAM_COPY.badCap };
  return { ok: { email, displayName, role, dailyCapUsd: cap } };
}

/** a text → a profiles.username (^[a-z0-9._-]{2,32}$): accents dropped, lower-cased, spaces → dots, anything else out;
 *  "" when fewer than 2 characters are left */
export function usernameSlug(text: string): string {
  const s = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 32)
    .replace(/[._-]+$/g, "");
  return MEMBER_USERNAME_RE.test(s) ? s : "";
}

/** EM1: the names the profile of a person added by email may take, best first — an address on the client domain signs in by its
 *  local part (lib/auth resolveLoginEmail), so that one; else the display name's slug, else the address's local part's;
 *  then the same with 2 … 9 (profiles.username is unique). [] = none (the profile keeps no name; the menu shows the email). */
export function usernameCandidates(displayName: string, email: string, clientDomain: string = CLIENT_EMAIL_DOMAIN): string[] {
  const at = email.lastIndexOf("@");
  const local = at > 0 ? email.slice(0, at).toLowerCase() : "";
  const domain = at > 0 ? email.slice(at + 1).toLowerCase() : "";
  const base = domain === clientDomain.toLowerCase() && MEMBER_USERNAME_RE.test(local) ? local : usernameSlug(displayName) || usernameSlug(local);
  if (!base) return [];
  const out = [base];
  for (let n = 2; n <= 9; n++) out.push(`${base.slice(0, 32 - String(n).length)}${n}`);
  return out;
}

/** a daily cap in dollars (a number, or its text), 0 – 1000 to the cent; null = not one */
export function readCapValue(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.trim().replace(/^\$/, "")) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > MEMBER_CAP_MAX_USD) return null;
  return Math.round(n * 100) / 100;
}

/** create_member's refusals ("member: <code>" in the exception) → the words and the status */
export function memberRefusalOf(message: string): { status: 400 | 403 | 409; error: string } | null {
  const m = /member: ([a-z_]+)/.exec(message);
  switch (m?.[1]) {
    case "not_owner":
      return { status: 403, error: TEAM_COPY.notOwner };
    case "bad_username":
      return { status: 400, error: TEAM_COPY.badUsername };
    case "bad_password":
      return { status: 400, error: TEAM_COPY.badPassword };
    case "bad_name":
      return { status: 400, error: TEAM_COPY.badName };
    case "bad_cap":
      return { status: 400, error: TEAM_COPY.badCap };
    case "bad_domain":
      return { status: 400, error: "The sign-in domain of this server is not set up for new logins." };
    case "username_taken":
      return { status: 409, error: TEAM_COPY.usernameTaken };
    default:
      return null;
  }
}

/** a MEMBER acting (the keys' writes refuse them): the seat's ROLE alone (ST1, 2026-11-05 — TM1c's seat role: an owner seat in a
 *  team is an owner and manages the team's keys; a person with no role is the owner of their own account). Before ST1 any person
 *  acting in another account counted as a member — since TM1e the team is its own account nobody signs in as, so even an owner
 *  seat could not add the team's keys. The extra fields stay accepted (the callers hand in the whole user / MCP ctx). */
export const isMemberActor = (who: { role?: TeamRole | null; actorId?: string | null; id?: string; userId?: string } | null | undefined): boolean =>
  !!who && who.role === "member";

/** TM1e: the account menu's switch rows — one per workspace OTHER than the current one: in personal, each team
 *  ("Ascensus Lab · team", `to` = the team's id); in a team, the person's own account ("Daniel · personal", `to` =
 *  "personal") and any other team. A solo person (no teams, acting for themself): none. */
export type SwitchRow = { to: string; label: string };
export function switchRowsOf(seed: Pick<TeamSeed, "workspaces">): SwitchRow[] {
  const w = seed.workspaces;
  if (!w) return [];
  const label = (name: string, kind: string) => (name ? TEAM_COPY.switchRow(name, kind) : kind);
  const rows: SwitchRow[] = [];
  if (w.current !== w.personal.id) rows.push({ to: "personal", label: label(w.personal.name, TEAM_COPY.personalWord) });
  for (const t of w.teams) if (t.id !== w.current && t.id !== w.personal.id) rows.push({ to: t.id, label: label(t.name, TEAM_COPY.teamWord) });
  return rows;
}

/** "Owner" / "Member" */
export const roleWord = (r: TeamRole): string => (r === "owner" ? TEAM_COPY.owner : TEAM_COPY.member);

/** the account menu's identity line in team mode: "<person> · <account>" (the owner's own: the name alone); `tag` = "TEAM" while
 *  the person acts in a TEAM account (workspaces.current ≠ their own id — Daniel, 2026-11-05: "Ascensus Lab [TEAM]"), absent otherwise */
export function teamLineOf(seed: Pick<TeamSeed, "mode" | "actor" | "account" | "role"> & { workspaces?: TeamWorkspaces }): { line: string; role: string; tag?: string } | null {
  if (!seed.mode) return null;
  const line = seed.actor.id === seed.account.id || !seed.account.name ? seed.actor.name : `${seed.actor.name} · ${seed.account.name}`;
  const w = seed.workspaces;
  const inTeam = !!w && w.current !== w.personal.id;
  return inTeam ? { line, role: roleWord(seed.role), tag: TEAM_COPY.teamTag } : { line, role: roleWord(seed.role) };
}

/** the name of who saved it (a save's `saved_by`), in team mode only (an individual account: never) — null = nothing shown.
 *  Never on a tile (Daniel, 2026-11-04): only once the item is opened — the lightbox's meta line (savedMetaOf) and the
 *  Saved rows' "Saved by | <name> · <date>" (saverRowOf). */
export function saverName(mode: boolean, savedBy: string | null | undefined, people: Readonly<Record<string, string>>): string | null {
  if (!mode || !savedBy) return null;
  return people[savedBy] ?? null;
}

/** "4 Nov" — the day a save was made (the viewer's own calendar); "" when the time is not one */
export function savedOnDate(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
}

/** the Saved rows' value: "Daniel · 4 Nov" (the date left out when unknown); null = no row */
export function saverRowOf(name: string | null, savedAt: string | null | undefined): string | null {
  if (!name) return null;
  const d = savedOnDate(savedAt);
  return d ? `${name} · ${d}` : name;
}

/** the lightbox's meta line on Saved: the folder line as it was + " · Saved by Daniel · 4 Nov" in team mode (null name =
 *  the line exactly as before) */
export function savedMetaOf(sub: string | null | undefined, name: string | null, savedAt: string | null | undefined): string | null {
  const by = saverRowOf(name, savedAt);
  const line = by ? TEAM_COPY.savedBy(by) : null;
  return [sub || null, line].filter((x): x is string => !!x).join(" · ") || null;
}

/** WD1 (2026-11-06 — docs/TEAM.md "Who did it"): an actor column (workflow_runs.started_by, generations.started_by,
 *  character_assets.added_by, …) as an OPENED item's Info value — "daniel · 5 Nov" (saverName + saverRowOf: the person's name,
 *  the day it was done); null = no row: an individual account, nothing recorded (the rows before 2026-11-04, a workflow
 *  step's generation — its run stands for it), or a person the seed does not name (a removed seat). Never on a tile. */
export function whoRowOf(mode: boolean, actorId: string | null | undefined, people: Readonly<Record<string, string>>, at: string | null | undefined): string | null {
  return saverRowOf(saverName(mode, actorId, people), at);
}

/** WD1: a seed's people as saverName / whoRowOf read them (id → name) */
export const peopleNames = (people: readonly TeamPerson[]): Record<string, string> => Object.fromEntries(people.map((p) => [p.id, p.name]));

/** WD1: the database refused a read or a write because the column is not there (the migration that adds it is not applied):
 *  Postgres 42703 / PostgREST PGRST204, the message naming it. The caller asks again without it, once. */
export function missingColumn(error: { code?: string | null; message?: string | null; details?: string | null; hint?: string | null } | null | undefined, column: string): boolean {
  if (!error || (error.code !== "42703" && error.code !== "PGRST204")) return false;
  return `${error.message ?? ""} ${error.details ?? ""} ${error.hint ?? ""}`.includes(column);
}
