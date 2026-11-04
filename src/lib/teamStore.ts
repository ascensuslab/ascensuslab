// The team account — the server's reads and writes (TM1, 2026-11-04 — docs/TEAM.md). SERVER-ONLY (the service role; every
// call scoped to the account in code). The shapes and the words are team.ts's.
//   readTeamSeed(admin, accountId, actor)    the (app) layout's seed: the account's live people, its name, team mode
//   readPeople(admin, accountId)             id → display name (Saved's "Saved by X"); any failure → {} (no chip)
//   listMembers(admin, accountId)            the Members box's list (removed ones last), without the spend
//   addMember(admin, ownerId, input, domain) create_member (phase-by — security definer): the login, the profile, the row
//   setMemberCap(admin, accountId, id, usd)  a member's daily cap
//   removeMember(admin, accountId, id)       soft: removed_at + profiles.is_active = false (their session fails at
//                                            requireUser within seconds; their MCP tokens at the next call); rows stay
// phase-by not applied (the table or the function missing) → TeamNotSetUp (the box shows TEAM_COPY.notSetUp).
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MEMBER_CAP_DEFAULT_USD,
  TEAM_COPY,
  memberRefusalOf,
  soloSeed,
  teamMode,
  type MemberInput,
  type MemberView,
  type TeamPerson,
  type TeamRole,
  type TeamSeed,
} from "@/lib/team";

/** phase-by is not applied (account_members / create_member missing) */
export class TeamNotSetUp extends Error {
  constructor() {
    super(TEAM_COPY.notSetUp);
    this.name = "TeamNotSetUp";
  }
}
/** a refusal in words (400 / 403 / 404 / 409) */
export class TeamRefusal extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 = 400) {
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

/** The (app) layout's seed. `actor` = the signed-in person ({ id, name, role } as the profile read says). Any failure (the
 *  table missing, a hiccup) → the individual seed (the page looks exactly as today). */
export async function readTeamSeed(admin: SupabaseClient, accountId: string, actor: { id: string; name: string; role: TeamRole }): Promise<TeamSeed> {
  try {
    const rows = await rowsOf(admin, accountId);
    const live = liveOf(rows);
    const people: TeamPerson[] = live.map((r) => ({ id: r.member_user_id, name: r.display_name }));
    const owner = live.find((r) => r.role === "owner" && r.member_user_id === accountId);
    const me = live.find((r) => r.member_user_id === actor.id);
    const account = { id: accountId, name: owner?.display_name ?? (actor.id === accountId ? actor.name : "") };
    if (!people.length) return { ...soloSeed(actor.id, actor.name), account, role: actor.role };
    return { mode: teamMode(people), role: actor.role, account, actor: { id: actor.id, name: me?.display_name ?? actor.name }, people };
  } catch (e) {
    if (!(e instanceof TeamNotSetUp)) console.error(`(app) layout: the team was not read (as an individual account): ${e instanceof Error ? e.message : String(e)}`);
    return { ...soloSeed(actor.id, actor.name), role: actor.role, account: { id: accountId, name: actor.id === accountId ? actor.name : "" } };
  }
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
  const live = liveOf(rows);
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

/** soft: removed_at + the login switched off (profiles.is_active = false); nothing they made moves */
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
  const { error: pErr } = await admin.from("profiles").update({ is_active: false }).eq("id", id).eq("account_id", accountId);
  if (pErr) throw new Error(`team remove: the login was not switched off: ${pErr.message}`);
}
