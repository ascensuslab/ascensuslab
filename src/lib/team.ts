// The team account (docs/TEAM.md). PURE: the shapes, the words and the rules both sides read (teamStore / memberCap /
// apiRoute on the server; useTeam, Settings › Team, the Saved page, the account menu in the browser). An individual account
// looks exactly like a single-user app.
//
// The ACCOUNT = the owner's user id (every row's user_id); a person = an auth user whose profiles.account_id is the
// account (an owner's is their own id). The signed-in person is the ACTOR: the per-person tables (api_tokens,
// agency_connections) and the actor columns (saved_by, started_by, …) are theirs; everything else is the account's.
//   teamMode(people)    ≥ 2 live people → "Saved by X" and the menu's "<person> · <account>" show
//   actorOf(who)        the id the actor columns are written with — null when the columns are missing
//   saverName / whoRowOf  who saved / did it, team mode only (once opened; a Library tile also wears its adder)
//   readInviteInput     the Invite dialog's fields (POST /api/account/invites; also `npm run login:make`)
//   usernameCandidates  the profile name a new login gets, then numbered fallbacks for the unique rule
//   missingColumn(e, c) a read / write refused because column `c` is missing
//   switchRowsOf(seed)  the account menu's rows, one per OTHER workspace the person can act for
import { CLIENT_EMAIL_DOMAIN } from "@/lib/auth";

/** the file that makes the team model (its words in the Members box until it is applied) */
export const TEAM_MIGRATION_FILE = "supabase/phase-by-team-accounts.sql";

export type TeamRole = "owner" | "manager";
export const TEAM_ROLES: readonly TeamRole[] = ["owner", "manager"];
export const isTeamRole = (v: unknown): v is TeamRole => v === "owner" || v === "manager";

/** a person as the UI names them */
export type TeamPerson = { id: string; name: string };

/** a team the person holds a live seat on (account_members: member_user_id = the person, account_id = the team ≠ the
 *  person, removed_at null) — its name is the team account's own self row's display_name */
export type TeamWorkspace = { id: string; name: string; role: TeamRole };

/** where the person can act — their PERSONAL account (their own id) and each team they are a seat on; `current` = the
 *  account acted for (profiles.account_id). POST /api/account/switch moves between them. */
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
  /** the person's workspaces — personal + their teams (the account menu's switch rows) */
  workspaces: TeamWorkspaces;
};

/** an individual account (no members, or the team migration not applied): the person owns their own account */
export function soloSeed(id: string, name: string): TeamSeed {
  const me = { id, name };
  return { mode: false, role: "owner", account: me, actor: me, people: [me], workspaces: { personal: me, teams: [], current: id } };
}

/** the one rule: team UI only shows when there is actually a team */
export const teamMode = (people: readonly unknown[]): boolean => people.length >= 2;

/** the id to write into the actor columns (saved_by, started_by, …), or null — when the columns are missing
 *  (`actorColumns` false) a write carrying one would be refused; nothing is stamped then */
export function actorOf(who: { actorId?: string | null; actorColumns?: boolean } | null | undefined): string | null {
  return who && who.actorColumns && typeof who.actorId === "string" && who.actorId ? who.actorId : null;
}

/** one person of the account as GET /api/account/members answers it (the owners see the list — Settings › Team) */
export type MemberView = {
  /** the person's user id */
  id: string;
  name: string;
  username: string | null;
  role: TeamRole;
  /** managers only (owners are not capped) */
  dailyCapUsd: number | null;
  /** today's spend (UTC day) of what they started — memberCap.memberSpendToday (owners too: the amount alone, no cap) */
  spentTodayUsd: number;
  addedAt: string;
  removedAt: string | null;
  /** who removed the seat (SR2 — account_members.removed_by; null before it, or not a person of the account) */
  removedBy: { id: string; name: string | null } | null;
  /** their newest event on the account (account_events — one read for everyone; null = none recorded) */
  lastActiveAt: string | null;
};

export type MembersAnswer = {
  members: MemberView[];
  /** the cap a new member gets */
  defaultCapUsd: number;
  /** the team migration not applied → the words (the section shows them, Invite is off) */
  notSetUp?: string;
};

// ── the rules (create_member's, checked first in the app for the words) ──
export const MEMBER_USERNAME_RE = /^[a-z0-9._-]{2,32}$/;
export const MEMBER_PASSWORD_MIN = 6;
export const MEMBER_NAME_MAX = 40;
export const MEMBER_CAP_MAX_USD = 1000;
export const MEMBER_CAP_DEFAULT_USD = 25;

export const TEAM_COPY = {
  boxTitle: "Team",
  loading: "Loading…",
  notOwner: "Only the account's owner manages its members.",
  /** the keys' writes (the keys are the OWNER's to manage; a manager reads them) */
  keysOwnerOnly: "Only the owner manages the account's keys.",
  notSetUp: `Team accounts are not set up yet — run ${TEAM_MIGRATION_FILE} first.`,
  owner: "Owner",
  manager: "Manager",
  you: "you",
  noCap: "No cap",
  capOf: (usd: string) => `${usd} a day`,
  displayName: "Name",
  username: "Login",
  loginHint: `the part before @${CLIENT_EMAIL_DOMAIN}`,
  password: "Password",
  cap: "Daily cap (USD)",
  cancel: "Cancel",
  save: "Save",
  remove: "Remove",
  couldNot: "Could not change the members",
  badUsername: `The login is 2–32 lower-case letters, digits, dots, dashes or underscores — the part before @${CLIENT_EMAIL_DOMAIN}.`,
  badPassword: `The password is at least ${MEMBER_PASSWORD_MIN} characters.`,
  badName: `The name is 1–${MEMBER_NAME_MAX} characters.`,
  badCap: `The daily cap is a number of dollars from 0 to ${MEMBER_CAP_MAX_USD}.`,
  usernameTaken: "That login is taken — pick another.",
  notMember: "That person is not on this team.",
  ownerFixed: "The owner is not capped and cannot be removed.",
  // Settings › Team (SR2, 2026-12-15 — the approved mock-up): the members list, its menus, Removed, the confirm
  members: "Members",
  removedGroup: "Removed",
  find: "Find someone",
  person: "Person",
  role: "Role",
  today: "Today",
  dailyCap: "Daily cap",
  lastActive: "Last active",
  email: "Email",
  /** "6 people · 2 waiting to join" (none waiting → the people alone) */
  peopleMeta: (people: number, waiting: number) => `${people} ${people === 1 ? "person" : "people"}${waiting > 0 ? ` · ${waiting} waiting to join` : ""}`,
  /** a manager's today: "$63.10" + " of $100" */
  ofCap: (usd: string) => `of ${usd}`,
  capReached: "Cap reached",
  changeRole: "Change role",
  setCap: "Set daily cap",
  sendReset: "Send password reset",
  exportActivity: "Export their activity",
  removeFromTeam: "Remove from team",
  moreFor: (name: string) => `More for ${name}`,
  roleFor: (name: string) => `Role for ${name}`,
  capFor: (name: string) => `Daily cap for ${name}`,
  ownRole: "You cannot change your own role",
  removeTitle: (name: string) => `Remove ${name} from the team?`,
  removeBody: (name: string) =>
    `${name} loses access right away and goes back to their personal account. What ${name} made stays in the team, signed with their name. You can add them back from Removed at any time.`,
  removed1: (name: string) => `${name} removed`,
  addBack: "Add back",
  restored1: (name: string) => `${name} is back on the team`,
  /** a removed seat: "Was a manager · $100 a day · removed 12 Nov by Daniel" */
  wasLine: (role: TeamRole, capUsd: string | null, day: string, by: string | null) =>
    [`Was ${role === "owner" ? "an owner" : "a manager"}`, capUsd ? `${capUsd} a day` : null, `removed ${day}${by ? ` by ${by}` : ""}`].filter(Boolean).join(" · "),
  foot: "Daily caps reset at midnight UTC. Owners are never capped.",
  resetSent: (name: string) => `Reset email sent to ${name}`,
  resetFailed: "The reset email was not sent. Try again.",
  roleChanged: (name: string, role: TeamRole) => `${name} is now ${role === "owner" ? "an owner" : "a manager"}`,
  capSaved: (name: string, usd: string) => `${name}'s cap is ${usd} a day`,
  /** PATCH /api/account/members/role on your own seat */
  notYourRole: "You cannot change your own role.",
  /** a role change or a removal that would leave the team with no live owner seat */
  lastOwner: "The team needs at least one owner.",
  /** the team account's own self row (it is the team, not a person) */
  teamRowFixed: "The team's own row cannot be changed.",
  /** a write with no person's id */
  which: "Which person? (id)",
  /** POST /api/account/members/restore on a seat that is not removed */
  notRemoved: "That person was not removed.",
  /** POST from a personal account (the person acts for themself) — a personal account adds nobody */
  inviteFromTeam: "Add members from inside a team.",
  /** makeLogin for an address a login already has (409) — nothing created, nothing sent */
  loginExists: "A login with that email exists.",
  /** the server has no sending key (lib/mail.ts mailReady) — answered BEFORE anything is written (503) */
  mailNotSetUp: "Email is not set up on this server.",
  /** the email did not go — what the write did is undone (502) */
  mailFailed: "The email was not sent — nothing was changed. Try again.",
  /** DELETE of the signed-in person's own seat */
  notYourself: "You cannot remove yourself.",
  badEmail: "Enter a valid email address.",
  badRole: "The role is Owner or Manager.",
  alreadyOnTeam: "That person is already on the team.",
  capUsedUp: (usd: string) => `Your daily cap of ${usd} is used up — ask the owner.`,
  capWouldPass: (usd: string, left: string, est: string) => `This run (≈ ${est}) would pass your daily cap of ${usd} (${left} left today) — ask the owner.`,
  /** "Saved by Daniel · 4 Nov" (the name and the date as saverRowOf makes them) */
  savedBy: (nameAndDate: string) => `Saved by ${nameAndDate}`,
  savedByRow: "Saved by",
  // the opened item's who-did-it Info row, team mode only (whoRowOf) — never on a tile, a row or a header
  /** the Feed's and History's lightbox: who started the run that made the output — "By | daniel · 5 Nov" */
  by: "By",
  /** her references' lightbox (the character page): who added the picture — "Added by | daniel · 5 Nov" */
  addedBy: "Added by",
  // personal / team — the account menu's switch rows and POST /api/account/switch's words
  personalWord: "personal",
  teamWord: "team",
  /** a switch row: "Ascensus Lab · team" / "Daniel · personal" */
  switchRow: (name: string, kind: string) => `${name} · ${kind}`,
  /** the switch rows' group (its accessible name) */
  switchGroup: "Switch account",
  /** the tag after the account name in the menu while acting in a TEAM */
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

// ── an invite's fields (POST /api/account/invites; makeLogin reads the same input) ──
/** a plausible address (Supabase Auth checks for real); 254 characters at most */
export const INVITE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const INVITE_EMAIL_MAX = 254;

/** what the Invite dialog sends, read and checked: POST /api/account/invites { email, display_name, role, daily_cap_usd? } */
export type InviteInput = { email: string; displayName: string; role: TeamRole; dailyCapUsd: number };
/** The Invite dialog's input → the values, or the refusal's words. The email trimmed and lower-cased; the name folded
 *  (1–40); the role Owner or Manager (none given → Manager); the cap for a manager (none given → the default $25) — an
 *  owner is never capped (the column's default is written). */
export function readInviteInput(v: unknown): { ok: InviteInput } | { error: string } {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const email = typeof o.email === "string" ? o.email.trim().toLowerCase() : "";
  if (!email || email.length > INVITE_EMAIL_MAX || !INVITE_EMAIL_RE.test(email)) return { error: TEAM_COPY.badEmail };
  const displayName = typeof o.display_name === "string" ? o.display_name.replace(/\s+/g, " ").trim() : "";
  if (!displayName || displayName.length > MEMBER_NAME_MAX) return { error: TEAM_COPY.badName };
  const role = o.role === undefined || o.role === null || o.role === "" ? "manager" : o.role;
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

/** the names the profile of a person added by email may take, best first — an address on the client domain signs in by
 *  its local part (lib/auth resolveLoginEmail), so that one; else the display name's slug, else the address's local
 *  part's; then the same with 2 … 9 (profiles.username is unique). [] = none (the menu shows the email). */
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

/** a MANAGER acting (the keys' writes refuse them): the seat's ROLE alone — an owner seat in a team is an owner and
 *  manages the team's keys; a person with no role owns their own account. The extra fields stay accepted (the callers
 *  hand in the whole user / MCP ctx). */
export const isManagerActor = (who: { role?: TeamRole | null; actorId?: string | null; id?: string; userId?: string } | null | undefined): boolean =>
  !!who && who.role === "manager";

/** the account menu's switch rows — one per workspace OTHER than the current one: in personal, each team (`to` = the
 *  team's id); in a team, the person's own account (`to` = "personal") and any other team. A solo person: none. */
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

/** "Owner" / "Manager" */
export const roleWord = (r: TeamRole): string => (r === "owner" ? TEAM_COPY.owner : TEAM_COPY.manager);

/** the account menu's identity line in team mode: "<person> · <account>" (the owner's own: the name alone); `tag` =
 *  "TEAM" while the person acts in a TEAM account (workspaces.current ≠ their own id), absent otherwise */
export function teamLineOf(seed: Pick<TeamSeed, "mode" | "actor" | "account" | "role"> & { workspaces?: TeamWorkspaces }): { line: string; role: string; tag?: string } | null {
  if (!seed.mode) return null;
  const line = seed.actor.id === seed.account.id || !seed.account.name ? seed.actor.name : `${seed.actor.name} · ${seed.account.name}`;
  const w = seed.workspaces;
  const inTeam = !!w && w.current !== w.personal.id;
  return inTeam ? { line, role: roleWord(seed.role), tag: TEAM_COPY.teamTag } : { line, role: roleWord(seed.role) };
}

/** the name of who saved / added it (a save's `saved_by`, a Library picture's `uploaded_by`), in team mode only — null =
 *  nothing shown. Saves show it once opened (the lightbox's meta line savedMetaOf, the Saved rows saverRowOf); Library
 *  pictures also wear it as a tag on the tile (2026-11-27). */
export function saverName(mode: boolean, savedBy: string | null | undefined, people: Readonly<Record<string, string>>): string | null {
  if (!mode || !savedBy) return null;
  return people[savedBy] ?? null;
}

// one formatter for the page (SF1): toLocaleDateString builds one per call, and a grid asks for two per tile
const SAVED_ON = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
/** "4 Nov" — the day a save was made (the viewer's own calendar); "" when the time is not one */
export function savedOnDate(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? SAVED_ON.format(t) : "";
}

/** the Saved rows' value: "Daniel · 4 Nov" (the date left out when unknown); null = no row */
export function saverRowOf(name: string | null, savedAt: string | null | undefined): string | null {
  if (!name) return null;
  const d = savedOnDate(savedAt);
  return d ? `${name} · ${d}` : name;
}

/** the lightbox's meta line on Saved: the folder line + " · Saved by Daniel · 4 Nov" in team mode (null name = the line
 *  unchanged) */
export function savedMetaOf(sub: string | null | undefined, name: string | null, savedAt: string | null | undefined): string | null {
  const by = saverRowOf(name, savedAt);
  const line = by ? TEAM_COPY.savedBy(by) : null;
  return [sub || null, line].filter((x): x is string => !!x).join(" · ") || null;
}

/** An actor column (workflow_runs.started_by, generations.started_by, character_assets.added_by, …) as an OPENED item's
 *  Info value — "daniel · 5 Nov"; null = no row: an individual account, nothing recorded (older rows, a workflow step's
 *  generation — its run stands for it), or a person the seed does not name (a removed seat). Never on a tile. */
export function whoRowOf(mode: boolean, actorId: string | null | undefined, people: Readonly<Record<string, string>>, at: string | null | undefined): string | null {
  return saverRowOf(saverName(mode, actorId, people), at);
}

/** a seed's people as saverName / whoRowOf read them (id → name) */
export const peopleNames = (people: readonly TeamPerson[]): Record<string, string> => Object.fromEntries(people.map((p) => [p.id, p.name]));

/** the database refused a read or a write because the column is missing (its migration not applied): Postgres 42703 /
 *  PostgREST PGRST204, the message naming it. The caller asks again without it, once. */
export function missingColumn(error: { code?: string | null; message?: string | null; details?: string | null; hint?: string | null } | null | undefined, column: string): boolean {
  if (!error || (error.code !== "42703" && error.code !== "PGRST204")) return false;
  return `${error.message ?? ""} ${error.details ?? ""} ${error.hint ?? ""}`.includes(column);
}
