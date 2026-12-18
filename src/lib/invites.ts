// Invites to a team (SR2, 2026-12-15 — docs/TEAM.md "Invites (SR2, 2026-12-15)"). PURE, client-safe: the shapes the routes
// answer, the words, the rules both sides read. The store is src/lib/inviteStore.ts (server only); the table
// public.account_invites (supabase/team-2026-12/01-account-invites.sql).
//   An owner invites by email + name + role (+ a manager's daily cap). The email carries a JOIN LINK (/join/<token>), never a
//   password: it works once, for 7 days; Resend / Copy invite link make a new token (the old link stops); Cancel kills it.
//   The person shows under "Waiting to join" until they open the link and sign in (a new login, or the one they have).
//   inviteStateOf(row, now)   open · expired · accepted · cancelled
//   inviteLineOf(inv, me, now) "Sent by you · 15 Dec · 7 days left" / the Expired tag + "Sent by Adam · 2 Dec"
//   lastActiveWord(iso, now)  "Now" (< 5 min) · "14:02" (today) · "Yesterday" · "3 days ago" · "—"
//   readInvitePatch(body)     PATCH /api/account/invites { id, role?, daily_cap_usd?, display_name? }
import { MEMBER_CAP_DEFAULT_USD, MEMBER_NAME_MAX, TEAM_COPY, isTeamRole, readCapValue, type TeamRole } from "@/lib/team";

export const INVITES_TABLE = "account_invites";
export const INVITES_MIGRATION_FILE = "supabase/team-2026-12/01-account-invites.sql";
/** a link works for 7 days from the last one made */
export const INVITE_TTL_DAYS = 7;
export const INVITE_TTL_MS = INVITE_TTL_DAYS * 24 * 3600 * 1000;
/** a token: 32 random bytes, base64url (43 characters, no padding) */
export const INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
/** the join page's path for a token */
export const joinPath = (token: string): string => `/join/${token}`;

export type InviteState = "open" | "expired" | "accepted" | "cancelled";

/** one invite as GET /api/account/invites answers it (open or expired — never an accepted or a cancelled one) */
export type InviteView = {
  id: string;
  email: string;
  name: string;
  role: TeamRole;
  /** a manager's cap; null for an owner */
  dailyCapUsd: number | null;
  state: "open" | "expired";
  /** when it was last emailed */
  sentAt: string;
  /** the link works until then */
  expiresAt: string;
  sendCount: number;
  /** the owner who invited (name = their seat's name on the team; null = not known) */
  invitedBy: { id: string; name: string | null } | null;
};

export type InvitesAnswer = {
  invites: InviteView[];
  /** the table is missing (the migration not applied) — the section shows INVITE_COPY.notSetUp */
  notSetUp?: true;
};

/** POST's 409s: already on the team, or already invited (the answer carries the invite's id — "Resend the invite instead") */
export type InviteConflict = { error: string; code: "member" } | { error: string; code: "invited"; id: string };

/** POST /api/account/invites/link — the new link, answered once (the UI copies it) */
export type InviteLinkAnswer = { url: string };

/** what the join page shows (/join/<token> — read on the server by the token's hash; `offline` = the read itself failed) */
export type JoinState =
  | { kind: "invalid" }
  | { kind: "offline" }
  | { kind: "used" }
  | { kind: "expired"; inviter: string | null }
  | { kind: "new"; team: string; inviter: string | null; role: TeamRole; email: string; username: string }
  | { kind: "existing"; team: string; inviter: string | null; role: TeamRole; email: string };

/** POST /api/invites/accept's answer — the page then goes to `next` */
export type AcceptAnswer = { ok: true; next: string };

export const INVITE_COPY = {
  // the routes
  notSetUp: "Invites are not set up yet.",
  member: (name: string) => `${name} is already on the team.`,
  invited: (name: string, sent: string) => `${name} is already invited (sent ${sent}).`,
  /** resend / link / change / cancel on an invite that is no longer waiting (accepted, cancelled, another team's) */
  notOpen: "That invite is no longer waiting.",
  which: "Which invite? (id)",
  // the join page and the accept route
  invalid: "This invite is no longer valid.",
  used: "This invite was already used.",
  expiredTitle: "This invite has expired",
  expiredAsk: (inviter: string | null) => `Ask ${inviter || "the team's owner"} to send you a new one.`,
  expired: (inviter: string | null) => `This invite has expired. Ask ${inviter || "the team's owner"} to send you a new one.`,
  joinTitle: (team: string) => `Join ${team}`,
  joinSub: (inviter: string | null, role: TeamRole) => `${inviter ? `${inviter} invited you` : "You are invited"} as ${roleWithArticle(role)}.`,
  signInSub: (inviter: string | null, email: string, role: TeamRole) => `${inviter ? `${inviter} invited` : "This invites"} ${email} as ${roleWithArticle(role)}.`,
  email: "Email",
  username: "Username",
  password: "Password",
  repeat: "Repeat password",
  passwordPlaceholder: "At least 6 characters",
  repeatPlaceholder: "Type it again",
  yourPassword: "Your password",
  join: "Join the team",
  signInJoin: "Sign in and join",
  forgot: "Forgot password",
  signIn: "Sign in",
  wrongPassword: "Wrong password.",
  mismatch: "The two passwords differ.",
  /** the auth service's password rule refused it */
  weakPassword: "That password is too easy to guess. Pick another.",
  /** the address got a login between the page and the answer */
  loginNow: "That email has a login now. Reload the page to sign in and join.",
  // the Team section
  title: "Waiting to join",
  /** the table's column heads */
  invitedCol: "Invited",
  inviteCol: "Invite",
  inviteButton: "Invite",
  dialogTitle: "Invite to the team",
  send: "Send invite",
  cancel: "Cancel",
  close: "Close",
  name: "Name",
  role: "Role",
  cap: "Daily cap",
  aDay: "a day",
  ownerLine: "Manages keys and the team. No cap.",
  managerLine: "Makes content. Has a daily cap.",
  hint: (name: string) => `${name.trim() || "They"} ${name.trim() ? "gets" : "get"} an email with a link to join. The link works once, for ${INVITE_TTL_DAYS} days.`,
  resendInstead: "Resend the invite instead",
  sentTo: (email: string) => `Invite sent to ${email}`,
  resent: (email: string) => `Invite sent again to ${email}`,
  linkCopied: "Link copied. The old link stops working.",
  linkNotCopied: "Could not copy the link",
  resend: "Resend",
  resendInvite: "Resend invite",
  copyLink: "Copy invite link",
  changeRoleOrCap: "Change role or cap",
  cancelInvite: "Cancel invite",
  cancelTitle: (name: string) => `Cancel the invite to ${name}?`,
  cancelBody: "The link stops working. You can invite them again at any time.",
  keep: "Keep it",
  cancelled: (name: string) => `Invite to ${name} cancelled`,
  expiredTag: "Expired",
  sentBy: (who: string, day: string) => `Sent by ${who} · ${day}`,
  daysLeft: (n: number) => (n <= 1 ? "1 day left" : `${n} days left`),
  you: "you",
  someone: "someone",
  couldNot: "Could not change the invite",
} as const;

/** "a manager" / "an owner" */
export const roleWithArticle = (r: TeamRole): string => (r === "owner" ? "an owner" : "a manager");

/** "Daniel" for a seat name "daniel" (the emails and the join page start a sentence with it) */
export const capFirst = (s: string | null | undefined): string => {
  const t = (s ?? "").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
};

type StateRow = { accepted_at?: unknown; cancelled_at?: unknown; expires_at?: unknown };
/** a row's state at `now`: cancelled / accepted first, then expired once expires_at has passed (a bad date reads expired) */
export function inviteStateOf(row: StateRow, now: Date = new Date()): InviteState {
  if (row.cancelled_at) return "cancelled";
  if (row.accepted_at) return "accepted";
  const t = typeof row.expires_at === "string" ? Date.parse(row.expires_at) : NaN;
  return Number.isFinite(t) && t > now.getTime() ? "open" : "expired";
}

/** "15 Dec" — in UTC (the server's words and the email's), or the viewer's calendar (`local`); "" when not a date */
export function dayMonth(iso: string | null | undefined, local = false): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(local ? {} : { timeZone: "UTC" }) });
}

/** whole days the link still works (rounded up; 0 once expired) */
export function daysLeftOf(expiresAt: string, now: Date = new Date()): number {
  const t = Date.parse(expiresAt);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.ceil((t - now.getTime()) / (24 * 3600 * 1000)));
}

/** The invite's state line: "Sent by you · 15 Dec · 7 days left" (open), or `expired` + "Sent by Adam · 2 Dec". */
export function inviteLineOf(inv: Pick<InviteView, "state" | "sentAt" | "expiresAt" | "invitedBy">, meId: string, now: Date = new Date()): { expired: boolean; text: string } {
  const who = inv.invitedBy && inv.invitedBy.id === meId ? INVITE_COPY.you : capFirst(inv.invitedBy?.name) || INVITE_COPY.someone;
  const sent = INVITE_COPY.sentBy(who, dayMonth(inv.sentAt, true));
  if (inv.state === "expired") return { expired: true, text: sent };
  return { expired: false, text: `${sent} · ${INVITE_COPY.daysLeft(daysLeftOf(inv.expiresAt, now))}` };
}

/** "Last active": < 5 min → "Now"; today → "14:02"; yesterday → "Yesterday"; earlier → "N days ago"; none → "—". The viewer's
 *  own clock and calendar. */
export function lastActiveWord(iso: string | null | undefined, now: Date = new Date()): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "—";
  if (now.getTime() - t < 5 * 60 * 1000) return "Now";
  const d = new Date(t);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / (24 * 3600 * 1000));
  if (days <= 0) return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

/** an invite's cap for its role: an owner → null (never capped); a manager → the cap given, else the default */
export const inviteCapOf = (role: TeamRole, cap: number | null | undefined): number | null => (role === "owner" ? null : (cap ?? MEMBER_CAP_DEFAULT_USD));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** a body's `id` (a uuid, lower-cased) or "" */
export function inviteIdOf(body: unknown): string {
  const v = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).id : undefined;
  return typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : "";
}

export type InvitePatch = { id: string; role?: TeamRole; dailyCapUsd?: number; displayName?: string };
/** PATCH /api/account/invites { id, role?, daily_cap_usd?, display_name? } → the change, or the words. Nothing to change → the
 *  words too. */
export function readInvitePatch(body: unknown): { ok: InvitePatch } | { error: string } {
  const o = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const id = inviteIdOf(o);
  if (!id) return { error: INVITE_COPY.which };
  const out: InvitePatch = { id };
  if (o.role !== undefined) {
    if (!isTeamRole(o.role)) return { error: TEAM_COPY.badRole };
    out.role = o.role;
  }
  if (o.daily_cap_usd !== undefined && o.daily_cap_usd !== null && o.daily_cap_usd !== "") {
    const cap = readCapValue(o.daily_cap_usd);
    if (cap === null) return { error: TEAM_COPY.badCap };
    out.dailyCapUsd = cap;
  }
  if (o.display_name !== undefined) {
    const n = typeof o.display_name === "string" ? o.display_name.replace(/\s+/g, " ").trim() : "";
    if (!n || n.length > MEMBER_NAME_MAX) return { error: TEAM_COPY.badName };
    out.displayName = n;
  }
  if (out.role === undefined && out.dailyCapUsd === undefined && out.displayName === undefined) return { error: TEAM_COPY.badRole };
  return { ok: out };
}
