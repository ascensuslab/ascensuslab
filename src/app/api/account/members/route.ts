import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { CLIENT_EMAIL_DOMAIN } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { memberSpendToday } from "@/lib/memberCap";
import { MEMBER_CAP_DEFAULT_USD, TEAM_COPY, readCapValue, readMemberInput, type MembersAnswer, type MemberView } from "@/lib/team";
import { TeamNotSetUp, TeamRefusal, addMember, listMembers, removeMember, setMemberCap } from "@/lib/teamStore";
import type { SupabaseClient } from "@supabase/supabase-js";

// The account's members (TM1, 2026-11-04 — docs/TEAM.md "The Members page"; the Members box on Costs, /credits#members).
// OWNER ONLY: a member gets 403 { error: "Only the account's owner manages its members." }. Session auth (requireActiveUser —
// `user.id` is the account, `user.actorId` the signed-in person, `user.role` theirs). The password is taken once, handed to create_member
// (phase-by, security definer — the login's hash is made in the database) and never stored, logged or answered.
//   GET                                                    → { members, defaultCapUsd } (members: MemberView — today's spend
//                                                            per person, memberSpendToday; a figure that cannot be read = 0)
//   POST   { display_name, username, password, daily_cap_usd? } → { id, members, defaultCapUsd }   (taken → 409; bad → 400)
//   PATCH  { id, daily_cap_usd }                           → { members, defaultCapUsd }            (not a member → 404)
//   DELETE { id }                                          → { members, defaultCapUsd }            (soft: removed_at + the
//                                                            login off; what they made stays, signed)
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

/** the gate: a session, and an OWNER of the account — the account itself or an owner seat (TM1c; a member → 403 in words) */
async function owner(): Promise<{ accountId: string; refused: null } | { accountId: null; refused: NextResponse }> {
  const { user, refusal } = await requireActiveUser();
  if (!user) return { accountId: null, refused: refusal };
  if (user.role !== "owner") return { accountId: null, refused: answer({ error: TEAM_COPY.notOwner }, 403) };
  return { accountId: user.id, refused: null };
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
  const read = readMemberInput(await readBody(req));
  if ("error" in read) return answer({ error: read.error }, 400);
  try {
    const admin = createAdminClient();
    const id = await addMember(admin, o.accountId, read.ok, CLIENT_EMAIL_DOMAIN);
    console.info(`members: ${o.accountId} added ${id} (${read.ok.username})`);
    return answer({ id, ...(await state(admin, o.accountId)) });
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
  try {
    const admin = createAdminClient();
    await removeMember(admin, o.accountId, id);
    console.info(`members: ${o.accountId} removed ${id}`);
    return answer(await state(admin, o.accountId));
  } catch (err) {
    return refusal(err);
  }
}
