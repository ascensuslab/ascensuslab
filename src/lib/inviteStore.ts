// Invites to a team — the server's reads and writes (SR2, 2026-12-15 — docs/TEAM.md "Invites (SR2, 2026-12-15)").
// SERVER-ONLY (the service role; every call scoped to the team account in code). The shapes and the words are invites.ts's;
// the table is public.account_invites (supabase/team-2026-12/01-account-invites.sql — RLS on, no policy).
//   listInvites      GET /api/account/invites — the team's waiting invites (open or expired), newest first
//   createInvite     POST — the checks (already on the team → 409 member; already invited → 409 invited + its id), the
//                    row, the email; the email not sent → the row deleted, 502
//   resendInvite     POST …/resend — a NEW link (the old one stops), 7 more days, the email again; a failed send puts the
//                    old link back, 502
//   newInviteLink    POST …/link — a new link with no email (the owner copies it; the old one stops)
//   updateInvite     PATCH — the role, the cap, the name of a waiting invite
//   cancelInvite     DELETE — the link stops; the row stays (cancelled_at / cancelled_by)
//   joinStateOf      the join page (/join/<token>): invalid · used · expired · new (no login yet) · existing (a login)
//   acceptInvite     POST /api/invites/accept (PUBLIC — the token is the key): a new login, or the person's own password;
//                    the seat, the profile (the team), the invite marked accepted; any step failing → the earlier ones undone
// The TOKEN is never stored and never logged: 32 random bytes (base64url) in the link, its sha256 (hex) in the row. A link
// works once (accepted_at), until expires_at (7 days from the last link made), and not after a resend / a copied link (the
// hash is replaced) or a cancel. The table missing → InvitesNotSetUp (the routes: GET answers notSetUp, the writes 503).
// Nothing here logs an email address, a token or a password.
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTH_ERRORS, newPasswordLine } from "@/components/auth/authCopy";
import { ACCOUNT_COPY, usernameOf } from "@/lib/accountProfile";
import { CLIENT_EMAIL_DOMAIN } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import {
  INVITES_TABLE,
  INVITE_COPY,
  INVITE_TOKEN_RE,
  INVITE_TTL_MS,
  capFirst,
  dayMonth,
  inviteCapOf,
  inviteStateOf,
  joinPath,
  type InviteConflict,
  type InvitePatch,
  type InviteView,
  type InvitesAnswer,
  type JoinState,
} from "@/lib/invites";
import { loginDeps, rateLimited, unreachable } from "@/lib/loginLookup";
import { MailError, mailReady, sendMail } from "@/lib/mail";
import { joinEmail } from "@/lib/mailTemplates";
import { MEMBER_CAP_DEFAULT_USD, TEAM_COPY, type InviteInput, type TeamRole } from "@/lib/team";
import {
  TeamRefusal,
  alreadyThere,
  authUserByEmail,
  badAddress,
  freeUsername,
  seatBefore,
  teamNameOf,
  undoLogin,
  undoSeat,
  undoStep,
  upsertSeat,
} from "@/lib/teamStore";

/** the invite table is not there yet (the migration not applied) */
export class InvitesNotSetUp extends Error {
  constructor() {
    super(INVITE_COPY.notSetUp);
    this.name = "InvitesNotSetUp";
  }
}
/** POST's 409 — the body carries the code (member / invited + the invite's id: the dialog offers Resend) */
export class InviteConflictError extends Error {
  constructor(readonly body: InviteConflict) {
    super(body.error);
    this.name = "InviteConflictError";
  }
}

type PgErr = { code?: string | null; message?: string | null } | null;
const tableMissing = (e: PgErr) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || (/account_invites/.test(e.message ?? "") && /does not exist|could not find/i.test(e.message ?? "")));
function check(e: PgErr, what: string): void {
  if (!e) return;
  if (tableMissing(e)) throw new InvitesNotSetUp();
  throw new Error(`invites ${what}: ${e.message || e.code || "no answer from the database"}`);
}

// ── the token ──
/** a new link's token: 32 random bytes, base64url (43 characters) */
export const newInviteToken = (): string => randomBytes(32).toString("base64url");
/** what the row keeps of a token: its sha256, hex */
export const inviteTokenHash = (token: string): string => createHash("sha256").update(token, "utf8").digest("hex");
/** the join link for a token */
export const joinUrlOf = (appUrl: string, token: string): string => `${appUrl.replace(/\/+$/, "")}${joinPath(token)}`;

// ── the rows ──
export type InviteRow = {
  id: string;
  account_id: string;
  email: string;
  display_name: string;
  role: string;
  daily_cap_usd: unknown;
  token_hash: string;
  invited_by: string | null;
  created_at: string;
  last_sent_at: string;
  send_count: number;
  expires_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
};
const COLS =
  "id, account_id, email, display_name, role, daily_cap_usd, token_hash, invited_by, created_at, last_sent_at, send_count, expires_at, accepted_at, accepted_by, cancelled_at, cancelled_by";
const roleOf = (v: unknown): TeamRole => (v === "owner" ? "owner" : "manager");
const capOf = (row: Pick<InviteRow, "role" | "daily_cap_usd">): number | null => {
  if (roleOf(row.role) === "owner") return null;
  const n = row.daily_cap_usd === null || row.daily_cap_usd === undefined ? NaN : Number(row.daily_cap_usd);
  return Number.isFinite(n) && n >= 0 ? n : MEMBER_CAP_DEFAULT_USD;
};
const expiryOf = (now: Date) => new Date(now.getTime() + INVITE_TTL_MS).toISOString();

/** the seat names of these people on the team (who invited) — a failed read → none (a name is a nicety) */
async function seatNamesOf(admin: SupabaseClient, accountId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  try {
    const { data, error } = await admin.from("account_members").select("member_user_id, display_name").eq("account_id", accountId).in("member_user_id", [...ids]);
    if (error) return out;
    for (const r of (data ?? []) as { member_user_id?: unknown; display_name?: unknown }[]) {
      if (typeof r.member_user_id === "string" && typeof r.display_name === "string" && r.display_name) out.set(r.member_user_id, r.display_name);
    }
  } catch {
    // none
  }
  return out;
}

/** one row → what the section shows (open or expired; the caller never passes an accepted or a cancelled one) */
export function inviteViewOf(row: InviteRow, names: ReadonlyMap<string, string>, now: Date = new Date()): InviteView {
  return {
    id: row.id,
    email: row.email,
    name: row.display_name,
    role: roleOf(row.role),
    dailyCapUsd: capOf(row),
    state: inviteStateOf(row, now) === "open" ? "open" : "expired",
    sentAt: row.last_sent_at,
    expiresAt: row.expires_at,
    sendCount: Number(row.send_count) || 0,
    invitedBy: row.invited_by ? { id: row.invited_by, name: names.get(row.invited_by) ?? null } : null,
  };
}

/** GET /api/account/invites: the team's invites neither accepted nor cancelled (open and expired), newest first. The table
 *  missing → { invites: [], notSetUp: true }. */
export async function listInvites(admin: SupabaseClient, accountId: string, now: Date = new Date()): Promise<InvitesAnswer> {
  const { data, error } = await admin
    .from(INVITES_TABLE)
    .select(COLS)
    .eq("account_id", accountId)
    .is("accepted_at", null)
    .is("cancelled_at", null)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error && tableMissing(error)) return { invites: [], notSetUp: true };
  check(error, "read");
  const rows = (data ?? []) as InviteRow[];
  const names = await seatNamesOf(admin, accountId, [...new Set(rows.map((r) => r.invited_by).filter((x): x is string => !!x))]);
  return { invites: rows.map((r) => inviteViewOf(r, names, now)) };
}

/** the team's waiting invite (not accepted, not cancelled — expired or not) by id; none → 409 notOpen */
async function waitingRow(admin: SupabaseClient, accountId: string, id: string): Promise<InviteRow> {
  const { data, error } = await admin.from(INVITES_TABLE).select(COLS).eq("id", id).eq("account_id", accountId).maybeSingle();
  check(error, "read");
  const row = data as InviteRow | null;
  if (!row || row.accepted_at || row.cancelled_at) throw new TeamRefusal(INVITE_COPY.notOpen, 409);
  return row;
}

/** the waiting invite to this address on the team, or null */
async function waitingByEmail(admin: SupabaseClient, accountId: string, email: string): Promise<InviteRow | null> {
  const { data, error } = await admin.from(INVITES_TABLE).select(COLS).eq("account_id", accountId).eq("email", email).is("accepted_at", null).is("cancelled_at", null).limit(1);
  check(error, "read");
  return ((data ?? []) as InviteRow[])[0] ?? null;
}

/** the live seat on the team of the login with this address (null: no login, or no live seat) */
async function liveSeatByEmail(admin: SupabaseClient, accountId: string, email: string): Promise<{ id: string; name: string } | null> {
  const personId = await authUserByEmail(admin, email);
  if (!personId) return null;
  const { data, error } = await admin.from("account_members").select("member_user_id, display_name, removed_at").eq("account_id", accountId).eq("member_user_id", personId).maybeSingle();
  if (error) throw new Error(`invites: the seat read failed: ${error.message}`);
  const r = data as { display_name?: unknown; removed_at?: unknown } | null;
  if (!r || r.removed_at) return null;
  return { id: personId, name: typeof r.display_name === "string" && r.display_name ? r.display_name : TEAM_COPY.unnamedTeam };
}

/** who is inviting: the team, the owner acting, their name (the email's "<inviter> added you …") */
export type Inviter = { accountId: string; actorId: string; actorName: string | null };

/** a failed send in the log: the mail service's status only (its words are mail.ts's line; never the address) */
const sendFault = (e: unknown): string => (e instanceof MailError ? `status ${e.status || "none"}` : e instanceof Error ? e.name : "error");

/** the invitation email for this row and token (throws MailError when it did not go) */
async function sendJoin(admin: SupabaseClient, row: Pick<InviteRow, "account_id" | "email" | "display_name" | "role" | "expires_at">, by: string | null, token: string, appUrl: string): Promise<void> {
  const teamName = await teamNameOf(admin, row.account_id);
  await sendMail({
    to: row.email,
    ...joinEmail({ brand: BRAND, name: row.display_name, teamName, by, role: roleOf(row.role), joinUrl: joinUrlOf(appUrl, token), until: dayMonth(row.expires_at) }),
  });
}

/** POST /api/account/invites. In this order: no sending key → 503 mailNotSetUp (nothing read or written); a login with
 *  that address holding a live seat on the team → 409 member; a waiting invite to it (expired or not) → 409 invited + its id
 *  (the dialog offers Resend); else a new token → the row (the table missing → InvitesNotSetUp; a race on the open index
 *  → 409 invited) → the email; the email not sent → the row deleted → 502 mailFailed. → the new invite's id. */
export async function createInvite(admin: SupabaseClient, who: Inviter, input: InviteInput, appUrl: string, now: Date = new Date()): Promise<{ id: string }> {
  if (!mailReady()) throw new TeamRefusal(TEAM_COPY.mailNotSetUp, 503);
  const seat = await liveSeatByEmail(admin, who.accountId, input.email);
  if (seat) throw new InviteConflictError({ error: INVITE_COPY.member(capFirst(seat.name)), code: "member" });
  const conflictOf = (row: InviteRow) => new InviteConflictError({ error: INVITE_COPY.invited(capFirst(row.display_name), dayMonth(row.last_sent_at)), code: "invited", id: row.id });
  const open = await waitingByEmail(admin, who.accountId, input.email);
  if (open) throw conflictOf(open);
  const token = newInviteToken();
  const at = now.toISOString();
  const row = {
    account_id: who.accountId,
    email: input.email,
    display_name: input.displayName,
    role: input.role,
    daily_cap_usd: inviteCapOf(input.role, input.dailyCapUsd),
    token_hash: inviteTokenHash(token),
    invited_by: who.actorId,
    created_at: at,
    last_sent_at: at,
    send_count: 1,
    expires_at: expiryOf(now),
  };
  const { data, error } = await admin.from(INVITES_TABLE).insert(row).select("id").single();
  if (error && error.code === "23505") {
    const raced = await waitingByEmail(admin, who.accountId, input.email);
    if (raced) throw conflictOf(raced);
  }
  check(error, "write");
  const id = (data as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !id) throw new Error("invites write: no id came back");
  try {
    await sendJoin(admin, row, who.actorName, token, appUrl);
  } catch (e) {
    console.error(`invites: invite ${id}'s email did not go (${sendFault(e)})`);
    await undoStep("invites", "the invite's delete", () => admin.from(INVITES_TABLE).delete().eq("id", id).eq("account_id", who.accountId));
    throw new TeamRefusal(TEAM_COPY.mailFailed, 502);
  }
  return { id };
}

/** a waiting invite's link replaced (compare-and-swap on the old hash: two at once → one wins, the other 409 notOpen) */
async function replaceLink(admin: SupabaseClient, row: InviteRow, patch: Record<string, unknown>): Promise<void> {
  const { data, error } = await admin
    .from(INVITES_TABLE)
    .update(patch)
    .eq("id", row.id)
    .eq("account_id", row.account_id)
    .eq("token_hash", row.token_hash)
    .is("accepted_at", null)
    .is("cancelled_at", null)
    .select("id");
  check(error, "write");
  if (!((data ?? []) as unknown[]).length) throw new TeamRefusal(INVITE_COPY.notOpen, 409);
}

/** POST /api/account/invites/resend { id }: no sending key → 503 (nothing written); a waiting invite (expired or not) → a
 *  NEW link (the old one stops), 7 days from now, sent once more → the email; the email not sent → the old link, expiry
 *  and count put back → 502 mailFailed. */
export async function resendInvite(admin: SupabaseClient, who: Inviter, id: string, appUrl: string, now: Date = new Date()): Promise<void> {
  if (!mailReady()) throw new TeamRefusal(TEAM_COPY.mailNotSetUp, 503);
  const row = await waitingRow(admin, who.accountId, id);
  const token = newInviteToken();
  const hash = inviteTokenHash(token);
  const expires_at = expiryOf(now);
  await replaceLink(admin, row, { token_hash: hash, expires_at, last_sent_at: now.toISOString(), send_count: (Number(row.send_count) || 0) + 1 });
  try {
    await sendJoin(admin, { ...row, expires_at }, who.actorName, token, appUrl);
  } catch (e) {
    console.error(`invites: invite ${id}'s email did not go again (${sendFault(e)})`);
    await undoStep("invites", "the old link's restore", () =>
      admin
        .from(INVITES_TABLE)
        .update({ token_hash: row.token_hash, expires_at: row.expires_at, last_sent_at: row.last_sent_at, send_count: row.send_count })
        .eq("id", id)
        .eq("token_hash", hash),
    );
    throw new TeamRefusal(TEAM_COPY.mailFailed, 502);
  }
}

/** POST /api/account/invites/link { id }: a waiting invite gets a NEW link (the old one stops), 7 days from now, no
 *  email — the owner copies it and hands it over. → the link (answered once; never stored, never logged). */
export async function newInviteLink(admin: SupabaseClient, accountId: string, id: string, appUrl: string, now: Date = new Date()): Promise<string> {
  const row = await waitingRow(admin, accountId, id);
  const token = newInviteToken();
  await replaceLink(admin, row, { token_hash: inviteTokenHash(token), expires_at: expiryOf(now) });
  return joinUrlOf(appUrl, token);
}

/** PATCH /api/account/invites { id, role?, daily_cap_usd?, display_name? }: a waiting invite's role, cap or name. An owner
 *  is never capped (the cap goes); a manager with no cap given keeps the one it had, else the default. → true when
 *  something changed. */
export async function updateInvite(admin: SupabaseClient, accountId: string, patch: InvitePatch): Promise<boolean> {
  const row = await waitingRow(admin, accountId, patch.id);
  const role = patch.role ?? roleOf(row.role);
  const cap = role === "owner" ? null : (patch.dailyCapUsd ?? capOf(row) ?? MEMBER_CAP_DEFAULT_USD);
  const name = patch.displayName ?? row.display_name;
  if (role === roleOf(row.role) && cap === capOf(row) && name === row.display_name) return false;
  const { data, error } = await admin
    .from(INVITES_TABLE)
    .update({ role, daily_cap_usd: cap, display_name: name })
    .eq("id", row.id)
    .eq("account_id", accountId)
    .is("accepted_at", null)
    .is("cancelled_at", null)
    .select("id");
  check(error, "write");
  if (!((data ?? []) as unknown[]).length) throw new TeamRefusal(INVITE_COPY.notOpen, 409);
  return true;
}

/** DELETE /api/account/invites { id }: the link stops (cancelled_at, cancelled_by); the row stays. Not waiting → 409. */
export async function cancelInvite(admin: SupabaseClient, who: Inviter, id: string, now: Date = new Date()): Promise<void> {
  const { data, error } = await admin
    .from(INVITES_TABLE)
    .update({ cancelled_at: now.toISOString(), cancelled_by: who.actorId })
    .eq("id", id)
    .eq("account_id", who.accountId)
    .is("accepted_at", null)
    .is("cancelled_at", null)
    .select("id");
  check(error, "write");
  if (!((data ?? []) as unknown[]).length) throw new TeamRefusal(INVITE_COPY.notOpen, 409);
}

// ── the join page and the accept ──

/** the row a token names (null: not a token's shape, no such hash, or the table missing) */
async function rowOfToken(admin: SupabaseClient, token: string): Promise<InviteRow | null> {
  if (typeof token !== "string" || !INVITE_TOKEN_RE.test(token)) return null;
  const { data, error } = await admin.from(INVITES_TABLE).select(COLS).eq("token_hash", inviteTokenHash(token)).maybeSingle();
  if (error && tableMissing(error)) return null;
  check(error, "read");
  return (data as InviteRow | null) ?? null;
}

/** who invited, for the join page's sentence ("Daniel invited you") — their seat name on the team; null = not known */
async function inviterOf(admin: SupabaseClient, row: InviteRow): Promise<string | null> {
  if (!row.invited_by) return null;
  return capFirst((await seatNamesOf(admin, row.account_id, [row.invited_by])).get(row.invited_by)) || null;
}

/** The join page's state for a token (read on the server; nothing written). A cancelled invite, a replaced link and a
 *  token never made read alike: invalid. */
export async function joinStateOf(admin: SupabaseClient, token: string, now: Date = new Date()): Promise<JoinState> {
  const row = await rowOfToken(admin, token);
  if (!row) return { kind: "invalid" };
  const state = inviteStateOf(row, now);
  if (state === "cancelled") return { kind: "invalid" };
  if (state === "accepted") return { kind: "used" };
  const inviter = await inviterOf(admin, row);
  if (state === "expired") return { kind: "expired", inviter };
  const team = await teamNameOf(admin, row.account_id);
  const role = roleOf(row.role);
  if (await authUserByEmail(admin, row.email)) return { kind: "existing", team, inviter, role, email: row.email };
  const username = (await freeUsername(admin, row.display_name, row.email).catch(() => null)) ?? "";
  return { kind: "new", team, inviter, role, email: row.email, username };
}

/** a row's refusal at the accept: words + status (invalid 404 · used 409 · expired 410) */
function notJoinable(row: InviteRow | null, now: Date): TeamRefusal | null {
  if (!row) return new TeamRefusal(INVITE_COPY.invalid, 404);
  const state = inviteStateOf(row, now);
  if (state === "cancelled") return new TeamRefusal(INVITE_COPY.invalid, 404);
  if (state === "accepted") return new TeamRefusal(INVITE_COPY.used, 409);
  if (state === "expired") return new TeamRefusal(INVITE_COPY.expired(null), 410);
  return null;
}

/** the invite taken for this accept — accepted_at stamped only while it is still open (one wins; two tabs at once → the
 *  other is refused in the row's words). → the stamp (what an undo matches) */
async function claim(admin: SupabaseClient, row: InviteRow, personId: string | null, now: Date): Promise<string> {
  const at = now.toISOString();
  const { data, error } = await admin
    .from(INVITES_TABLE)
    .update({ accepted_at: at, accepted_by: personId })
    .eq("id", row.id)
    .eq("token_hash", row.token_hash)
    .is("accepted_at", null)
    .is("cancelled_at", null)
    .gt("expires_at", at)
    .select("id");
  check(error, "accept");
  if (!((data ?? []) as unknown[]).length) {
    const again = await admin.from(INVITES_TABLE).select(COLS).eq("id", row.id).maybeSingle();
    throw notJoinable((again.data as InviteRow | null) ?? null, now) ?? new TeamRefusal(INVITE_COPY.invalid, 404);
  }
  return at;
}
const unclaim = (admin: SupabaseClient, row: InviteRow, at: string) =>
  undoStep("invites accept", "the invite's release", () => admin.from(INVITES_TABLE).update({ accepted_at: null, accepted_by: null }).eq("id", row.id).eq("accepted_at", at));

/** an auth-service refusal of a password sign-in → the words */
function signInRefusal(e: { code?: string | null; status?: number | null; name?: string | null; message?: string | null } | null | undefined): TeamRefusal {
  if (rateLimited(e)) return new TeamRefusal(AUTH_ERRORS.tooMany, 429);
  if (unreachable(e)) return new TeamRefusal(AUTH_ERRORS.offline, 503);
  return new TeamRefusal(INVITE_COPY.wrongPassword, 401);
}

export type AcceptInput = { token: string; username?: string; password: string; repeat?: string };
export type Accepted = { personId: string; accountId: string; kind: "new" | "existing"; signedIn: boolean };

/** POST /api/invites/accept. The invite (by the token's hash) must be open: invalid 404 · used 409 · expired 410. Then:
 *  A LOGIN WITH THAT ADDRESS EXISTS (a username sent → 409 loginNow — the page was opened before it was made):
 *    the password checked by signing in on the cookie client (wrong → 401 "Wrong password."; 429 / 503 as the service
 *    says) → the invite claimed → the seat (one live already → left as it is; else written: the invite's role, name, cap;
 *    a removed one comes back) → profiles.account_id = the team (they act for it now). A step failing → the seat as it
 *    was, the profile as it was, the invite released.
 *  NO LOGIN YET: the username (the rule; free — no profile holds it and it shadows no other login) and the password (≥ 6,
 *    the two alike) → the invite claimed → auth.admin.createUser (the address confirmed — the link came to it; a login
 *    made meanwhile → 409 loginNow) → the profile (the username, the team, credits 0) → the seat → signed in on the cookie
 *    client (a refusal there → signedIn false: the page sends them to /login). A step failing → the seat, the profile,
 *    the login undone, the invite released.
 *  Nothing logs the token, the address or the password. */
export async function acceptInvite(admin: SupabaseClient, input: AcceptInput, now: Date = new Date()): Promise<Accepted> {
  const row = await rowOfToken(admin, input.token);
  const refused = notJoinable(row, now);
  if (refused || !row) throw refused ?? new TeamRefusal(INVITE_COPY.invalid, 404);
  const accountId = row.account_id;
  const seatInput = { role: roleOf(row.role), displayName: row.display_name, dailyCapUsd: capOf(row), addedBy: row.invited_by };
  const existing = await authUserByEmail(admin, row.email);

  if (existing) {
    if (input.username?.trim()) throw new TeamRefusal(INVITE_COPY.loginNow, 409);
    if (!input.password) throw new TeamRefusal(AUTH_ERRORS.needPassword, 400);
    if (existing === accountId.toLowerCase()) throw new TeamRefusal(INVITE_COPY.invalid, 404);
    let personId: string;
    try {
      const auth = await loginDeps().cookieAuth();
      const { data, error } = await auth.signInWithPassword({ email: row.email, password: input.password });
      if (error || !data?.user) throw signInRefusal(error);
      personId = String(data.user.id).toLowerCase();
    } catch (e) {
      if (e instanceof TeamRefusal) throw e;
      throw new TeamRefusal(AUTH_ERRORS.offline, 503);
    }
    const at = await claim(admin, row, personId, now);
    let before: Awaited<ReturnType<typeof seatBefore>> = null;
    let seatWritten = false;
    let profileWas: unknown = undefined;
    try {
      before = await seatBefore(admin, accountId, personId);
      if (!before || before.removed_at) {
        await upsertSeat(admin, accountId, personId, seatInput);
        seatWritten = true;
      }
      const { data: prof, error: readErr } = await admin.from("profiles").select("account_id").eq("id", personId).maybeSingle();
      if (readErr) throw new Error(`invites accept: the profile read failed: ${readErr.message}`);
      profileWas = (prof as { account_id?: unknown } | null)?.account_id ?? null;
      const { error: pErr } = await admin.from("profiles").update({ account_id: accountId }).eq("id", personId);
      if (pErr) throw new Error(`invites accept: the profile write failed: ${pErr.message}`);
    } catch (e) {
      if (profileWas !== undefined) await undoStep("invites accept", "the profile's restore", () => admin.from("profiles").update({ account_id: profileWas }).eq("id", personId));
      if (seatWritten) await undoSeat(admin, accountId, personId, before, "invites accept");
      await unclaim(admin, row, at);
      throw e;
    }
    return { personId, accountId, kind: "existing", signedIn: true };
  }

  // no login yet: a username and a password of their own
  const name = usernameOf(input.username);
  if ("error" in name) throw new TeamRefusal(name.error, 400);
  const line = newPasswordLine(input.password ?? "", input.repeat ?? input.password ?? "");
  if (line) throw new TeamRefusal(line, 400);
  const username = name.ok;
  const { data: holder, error: holderErr } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (holderErr) throw new Error(`invites accept: the usernames read failed: ${holderErr.message}`);
  if (holder) throw new TeamRefusal(ACCOUNT_COPY.taken, 409);
  // a name must never shadow a synthetic login (`<name>@<client domain>`)
  if (await authUserByEmail(admin, `${username}@${CLIENT_EMAIL_DOMAIN.toLowerCase()}`)) throw new TeamRefusal(ACCOUNT_COPY.taken, 409);

  const at = await claim(admin, row, null, now);
  let made: { id: string } | null = null;
  let madeErr: { code?: string | null; status?: number | null; message?: string | null } | null = null;
  try {
    const { data, error } = await admin.auth.admin.createUser({ email: row.email, password: input.password, email_confirm: true, user_metadata: { display_name: row.display_name } });
    madeErr = error;
    const raw = data?.user?.id;
    if (!error && typeof raw === "string" && raw) made = { id: raw.toLowerCase() };
  } catch (e) {
    madeErr = { message: e instanceof Error ? e.message : String(e) };
  }
  if (!made) {
    await unclaim(admin, row, at);
    if (alreadyThere(madeErr)) throw new TeamRefusal(INVITE_COPY.loginNow, 409);
    if (badAddress(madeErr)) throw new TeamRefusal(TEAM_COPY.badEmail, 400);
    if (madeErr?.code === "weak_password") throw new TeamRefusal(INVITE_COPY.weakPassword, 400);
    throw new Error(`invites accept: the login was not made: ${madeErr?.message || "no login came back"}`);
  }
  const personId = made.id;
  let seatWritten = false;
  try {
    const base = { username, account_id: accountId, credits: 0 };
    const { data: upd, error: updErr } = await admin.from("profiles").update(base).eq("id", personId).select("id");
    let pErr = updErr;
    if (!pErr && !((upd ?? []) as unknown[]).length) ({ error: pErr } = await admin.from("profiles").insert({ id: personId, ...base }));
    if (pErr && pErr.code === "23505") throw new TeamRefusal(ACCOUNT_COPY.taken, 409);
    if (pErr) throw new Error(`invites accept: the profile write failed: ${pErr.message}`);
    await upsertSeat(admin, accountId, personId, seatInput);
    seatWritten = true;
  } catch (e) {
    if (seatWritten) await undoSeat(admin, accountId, personId, null, "invites accept");
    await undoLogin(admin, personId, "invites accept");
    await unclaim(admin, row, at);
    throw e;
  }
  await undoStep("invites accept", "the invite's accepted_by", () => admin.from(INVITES_TABLE).update({ accepted_by: personId }).eq("id", row.id).eq("accepted_at", at));
  let signedIn = false;
  try {
    const auth = await loginDeps().cookieAuth();
    const { error } = await auth.signInWithPassword({ email: row.email, password: input.password });
    signedIn = !error;
  } catch {
    signedIn = false;
  }
  return { personId, accountId, kind: "new", signedIn };
}
