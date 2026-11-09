import { NextRequest, NextResponse } from "next/server";
import { failed, forgetSession, requireActiveUser, sessionAdmin } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { memberSpendToday } from "@/lib/memberCap";
import { MEMBER_CAP_DEFAULT_USD, TEAM_COPY, readCapValue, readInviteInput, type MemberAddedAnswer, type MembersAnswer, type MemberView } from "@/lib/team";
import { TeamNotSetUp, TeamRefusal, addByEmail, listMembers, removeMember, setMemberCap } from "@/lib/teamStore";
import type { SupabaseClient } from "@supabase/supabase-js";

// The account's members (TM1, 2026-11-04 — docs/TEAM.md "The Members page"; the Members box on Costs, /credits#members).
// OWNER ONLY: a member gets 403 { error: "Only the account's owner manages its members." }. Session auth (requireActiveUser —
// `user.id` is the account, `user.actorId` the signed-in person, `user.role` theirs). EM1 / EM2 (2026-11-05): POST ADDS by
// email — the app emails the person itself (teamStore.addByEmail → lib/mail.ts; docs/TEAM.md "Emails (EM1 … EM4)").
// EM3 (2026-11-05): POST seated a login that already existed only. EM4 (2026-11-09 — Daniel: "even if they dont have an
// account they should be able to just add email and they will recieve an email invitation to the team"): an address with
// no login gets one here too (teamStore.addByEmail makes it; `npm run login:make` stays for a login with no team).
//   GET                                                    → { members, defaultCapUsd } (members: MemberView — today's spend
//                                                            per person, memberSpendToday; a figure that cannot be read = 0)
//   POST   { email, display_name, role, daily_cap_usd? }   → { added: "new" | "existing", members, defaultCapUsd }
//            only INSIDE A TEAM (the person acting for another account): a personal account → 403 inviteFromTeam;
//            400 in words for a bad email / name / role / cap; then teamStore.addByEmail (the inviter's name handed on for
//            the email — owner() reads it from the session): no sending key → 503 mailNotSetUp (nothing written); no login
//            with that email → the login made, the seat, the profile (the team), the invitation email → "new"; a login
//            (confirmed or not) → the seat + the "you're on the team" email (the login never touched) → "existing";
//            already on the team → 409; the email not sent → 502 mailFailed (what the add wrote undone). No credential
//            anywhere (MemberAddedAnswer); the log line names the ids and the path only.
//   PATCH  { id, daily_cap_usd }                           → { members, defaultCapUsd }            (not a member → 404)
//   DELETE { id }                                          → { members, defaultCapUsd }            (soft: removed_at; they
//                                                            fall back to their personal account — the login is never
//                                                            switched off; what they made in the team stays, signed).
//                                                            EM2: any live seat, owner or member — not the account's self
//                                                            row (400 ownerFixed), not your own (400 notYourself)
// phase-by not applied → GET 200 { members: [], notSetUp } (the box shows the words); the writes 503 with the same words.

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Obj = Record<string, unknown>;
const readBody = async (req: NextRequest): Promise<Obj> => {
  const raw: unknown = await req.json().catch(() => null);
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Obj) : {};
};
const NO_STORE = { "Cache-Control": "no-store" };
const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

function refusal(err: unknown): NextResponse {
  if (err instanceof TeamRefusal) return answer({ error: err.message }, err.status);
  if (err instanceof TeamNotSetUp) return answer({ error: err.message, setup: true }, 503);
  return failed(err);
}

/** the gate: a session, and an OWNER of the account — the account itself or an owner seat (TM1c; a member → 403 in words).
 *  `actorId` = the signed-in person (EM1: the one adding; = accountId in a personal account); `actorName` = their name (EM4:
 *  the invitation's "<name> added you to …"; null = none) */
async function owner(): Promise<{ accountId: string; actorId: string; actorName: string | null; refused: null } | { accountId: null; actorId: null; refused: NextResponse }> {
  const { user, refusal } = await requireActiveUser();
  if (!user) return { accountId: null, actorId: null, refused: refusal };
  if (user.role !== "owner") return { accountId: null, actorId: null, refused: answer({ error: TEAM_COPY.notOwner }, 403) };
  return { accountId: user.id, actorId: user.actorId, actorName: user.actorName, refused: null };
}

async function state(admin: SupabaseClient, accountId: string): Promise<MembersAnswer> {
  const rows = await listMembers(admin, accountId);
  const now = new Date();
  const members: MemberView[] = await Promise.all(
    rows.map(async (m) => {
      // the box shows a live MEMBER's figure only (owners are not capped)
      if (m.removedAt || m.role !== "member") return { ...m, spentTodayUsd: 0 };
      const spent = await memberSpendToday(admin, accountId, m.id, now).catch((e: unknown) => {
        console.error(`members: ${m.id}'s spend not read: ${e instanceof Error ? e.message : String(e)}`);
        return 0;
      });
      return { ...m, spentTodayUsd: spent };
    }),
  );
  return { members, defaultCapUsd: MEMBER_CAP_DEFAULT_USD };
}

export async function GET() {
  const o = await owner();
  if (o.refused) return o.refused;
  try {
    return answer(await state(createAdminClient(), o.accountId));
  } catch (err) {
    // the box's read on every visit to Costs: the table missing is a state, not a failure
    if (err instanceof TeamNotSetUp) return answer({ members: [], defaultCapUsd: MEMBER_CAP_DEFAULT_USD, notSetUp: err.message } satisfies MembersAnswer);
    return refusal(err);
  }
}

export async function POST(req: NextRequest) {
  const o = await owner();
  if (o.refused) return o.refused;
  // EM1: a personal account (the person acting for themself) adds nobody — the team is its own account (TM1e)
  if (o.accountId === o.actorId) return answer({ error: TEAM_COPY.inviteFromTeam }, 403);
  const read = readInviteInput(await readBody(req));
  if ("error" in read) return answer({ error: read.error }, 400);
  // where the email's buttons land: APP_URL in production (the request origin can be the internal deployment URL), else
  // the request's own origin (as /auth/callback does)
  const appUrl = process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
  try {
    const admin = sessionAdmin();
    const done = await addByEmail(admin, o.accountId, read.ok, appUrl, o.actorId, o.actorName);
    console.info(`members: ${o.actorId} added ${done.id} to ${o.accountId} (${done.added})`);
    return answer({ added: done.added, ...(await state(admin, o.accountId)) } satisfies MemberAddedAnswer);
  } catch (err) {
    return refusal(err);
  }
}

export async function PATCH(req: NextRequest) {
  const o = await owner();
  if (o.refused) return o.refused;
  const body = await readBody(req);
  const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id.toLowerCase() : "";
  if (!id) return answer({ error: "which member? (id)" }, 400);
  const cap = readCapValue(body.daily_cap_usd);
  if (cap === null) return answer({ error: TEAM_COPY.badCap }, 400);
  try {
    const admin = createAdminClient();
    await setMemberCap(admin, o.accountId, id, cap);
    return answer(await state(admin, o.accountId));
  } catch (err) {
    return refusal(err);
  }
}

export async function DELETE(req: NextRequest) {
  const o = await owner();
  if (o.refused) return o.refused;
  const body = await readBody(req);
  const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id.toLowerCase() : "";
  if (!id) return answer({ error: "which member? (id)" }, 400);
  if (id === o.accountId) return answer({ error: TEAM_COPY.ownerFixed }, 400);
  // EM2: any other seat goes, owner or member — but never your own (another owner removes you)
  if (id === o.actorId) return answer({ error: TEAM_COPY.notYourself }, 400);
  try {
    const admin = sessionAdmin();
    await removeMember(admin, o.accountId, id);
    // EM1 follow-up: their next request on this instance reads the profile again (now their personal account)
    forgetSession(id);
    console.info(`members: ${o.accountId} removed ${id}`);
    return answer(await state(admin, o.accountId));
  } catch (err) {
    return refusal(err);
  }
}
