// The team routes' one gate and answers (SR2, 2026-12-15 — docs/TEAM.md "Invites"). SERVER-ONLY. Every write on
// Settings › Team (the members routes, the invite routes) opens with requireTeamOwner():
//   no session / a deactivated account     → requireActiveUser's own refusal (401 / 403 / 503)
//   a manager                              → 403 TEAM_COPY.notOwner
//   `inTeam` and a personal account        → 403 TEAM_COPY.inviteFromTeam ("Add members from inside a team.") — a
//                                            personal account has no team to manage; the team is its own account
// The answers are no-store; a refusal in words (TeamRefusal) answers its own status, the team or the invite tables missing
// answer 503 with the words and `setup: true`.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { InviteConflictError, InvitesNotSetUp } from "@/lib/inviteStore";
import { memberSpendToday } from "@/lib/memberCap";
import { MEMBER_CAP_DEFAULT_USD, TEAM_COPY, type MembersAnswer, type MemberView } from "@/lib/team";
import { TeamNotSetUp, TeamRefusal, listMembers } from "@/lib/teamStore";

/** the owner acting: the ACCOUNT (a team, or their own), the PERSON, their name (null = none) */
export type TeamOwner = { accountId: string; actorId: string; actorName: string | null };

const NO_STORE = { "Cache-Control": "no-store" };
export const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** the gate: a session, an OWNER seat, and (`inTeam`) a team account — the person acting for another account */
export async function requireTeamOwner(opts: { inTeam: boolean }): Promise<{ owner: TeamOwner; refused: null } | { owner: null; refused: NextResponse }> {
  const { user, refusal } = await requireActiveUser();
  if (!user) return { owner: null, refused: refusal };
  if (user.role !== "owner") return { owner: null, refused: answer({ error: TEAM_COPY.notOwner }, 403) };
  if (opts.inTeam && user.id === user.actorId) return { owner: null, refused: answer({ error: TEAM_COPY.inviteFromTeam }, 403) };
  return { owner: { accountId: user.id, actorId: user.actorId, actorName: user.actorName }, refused: null };
}

type Obj = Record<string, unknown>;
/** the JSON body as an object ({} for anything else) */
export async function readBody(req: Request): Promise<Obj> {
  const raw: unknown = await req.json().catch(() => null);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Obj) : {};
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** the body's `id` as a lower-case uuid, or "" */
export const idOf = (body: Obj): string => (typeof body.id === "string" && UUID_RE.test(body.id) ? body.id.toLowerCase() : "");

/** an error → the answer: words with their status; Invite's 409 with its code (+ the invite's id); a table missing → 503 +
 *  setup; anything else → 500 */
export function teamRefusal(err: unknown): NextResponse {
  if (err instanceof TeamRefusal) return answer({ error: err.message }, err.status);
  if (err instanceof InviteConflictError) return answer(err.body, 409);
  if (err instanceof TeamNotSetUp || err instanceof InvitesNotSetUp) return answer({ error: err.message, setup: true }, 503);
  return failed(err);
}

/** where the email's links land: APP_URL in production (the request's origin can be the internal deployment URL), else
 *  the request's own origin (as /auth/callback does) */
export const appUrlOf = (req: Request): string => process.env.APP_URL?.replace(/\/+$/, "") || new URL(req.url).origin;

/** the members routes' answer: every person of the team with today's spend (memberSpendToday — owners' too: the Today
 *  column shows it, uncapped; a figure that cannot be read = 0; a removed person's = 0) */
export async function membersState(admin: SupabaseClient, accountId: string, now: Date = new Date()): Promise<MembersAnswer> {
  const rows = await listMembers(admin, accountId);
  const members: MemberView[] = await Promise.all(
    rows.map(async (m) => {
      if (m.removedAt) return { ...m, spentTodayUsd: 0 };
      const spent = await memberSpendToday(admin, accountId, m.id, now).catch((e: unknown) => {
        console.error(`members: ${m.id}'s spend not read: ${e instanceof Error ? e.message : String(e)}`);
        return 0;
      });
      return { ...m, spentTodayUsd: spent };
    }),
  );
  return { members, defaultCapUsd: MEMBER_CAP_DEFAULT_USD };
}
