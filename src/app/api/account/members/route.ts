import { NextRequest } from "next/server";
import { forgetSession, sessionAdmin } from "@/lib/apiRoute";
import { MEMBER_CAP_DEFAULT_USD, TEAM_COPY, readCapValue, type MembersAnswer } from "@/lib/team";
import { TeamNotSetUp, removeMember, setMemberCap } from "@/lib/teamStore";
import { answer, idOf, membersState as state, readBody, requireTeamOwner, teamRefusal } from "@/lib/teamGate";

// The team's people (docs/TEAM.md "The Members page" — Settings › Team). OWNER ONLY (lib/teamGate requireTeamOwner — a
// manager gets 403 { error: "Only the account's owner manages its members." }); every WRITE only inside a team (a personal
// account → 403 "Add members from inside a team."). Session auth: `user.id` is the account, `user.actorId` the person.
// People JOIN through an invite (SR2 — /api/account/invites; EM4's add-by-email POST went with it).
//   GET                          → { members, defaultCapUsd } — MemberView: the role, the cap, today's spend (memberSpendToday;
//                                  a figure that cannot be read = 0 — owners' too: the Today column shows it uncapped), the
//                                  last active time (account_events), who removed a removed one
//   PATCH  { id, daily_cap_usd } → a live manager's cap (400 bad cap · 400 an owner · 404 not a member)
//   DELETE { id }                → soft (removed_at, removed_by): they fall back to their personal account at once — the
//                                  login is never switched off; what they made in the team stays, signed. Not the team's
//                                  own row (400 teamRowFixed), not your own seat (400 notYourself), never the last owner
//                                  (400 lastOwner)
// The role, Add back and the password reset have their own paths (…/role, …/restore, …/reset) so Activity names each.
// The team migration missing → GET 200 { members: [], notSetUp } (the section shows the words); the writes 503.

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await requireTeamOwner({ inTeam: false });
  if (g.refused) return g.refused;
  try {
    return answer(await state(sessionAdmin(), g.owner.accountId));
  } catch (err) {
    // the section's read on every visit: the table missing is a state, not a failure
    if (err instanceof TeamNotSetUp) return answer({ members: [], defaultCapUsd: MEMBER_CAP_DEFAULT_USD, notSetUp: err.message } satisfies MembersAnswer);
    return teamRefusal(err);
  }
}

export async function PATCH(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const body = await readBody(req);
  const id = idOf(body);
  if (!id) return answer({ error: TEAM_COPY.which }, 400);
  const cap = readCapValue(body.daily_cap_usd);
  if (cap === null) return answer({ error: TEAM_COPY.badCap }, 400);
  try {
    const admin = sessionAdmin();
    await setMemberCap(admin, g.owner.accountId, id, cap);
    // the person's next request on this instance reads the cap again
    forgetSession(id);
    return answer(await state(admin, g.owner.accountId));
  } catch (err) {
    return teamRefusal(err);
  }
}

export async function DELETE(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const id = idOf(await readBody(req));
  if (!id) return answer({ error: TEAM_COPY.which }, 400);
  if (id === g.owner.accountId) return answer({ error: TEAM_COPY.teamRowFixed }, 400);
  // any other seat goes, owner or manager — but never your own (another owner removes you)
  if (id === g.owner.actorId) return answer({ error: TEAM_COPY.notYourself }, 400);
  try {
    const admin = sessionAdmin();
    await removeMember(admin, g.owner.accountId, id, g.owner.actorId);
    // their next request on this instance reads the profile again (now their personal account)
    forgetSession(id);
    console.info(`members: ${g.owner.actorId} removed ${id} from ${g.owner.accountId}`);
    return answer(await state(admin, g.owner.accountId));
  } catch (err) {
    return teamRefusal(err);
  }
}
