import { NextRequest } from "next/server";
import { forgetSession, sessionAdmin } from "@/lib/apiRoute";
import { TEAM_COPY, isTeamRole } from "@/lib/team";
import { setMemberRole } from "@/lib/teamStore";
import { answer, idOf, membersState, readBody, requireTeamOwner, teamRefusal } from "@/lib/teamGate";

// A person's role on the team (SR2 — Settings › Team's Role menu; docs/TEAM.md "Invites (SR2, 2026-12-15)"). OWNER ONLY,
// inside a team (lib/teamGate). Its own path so Activity says "Changed a member's role".
//   PATCH { id, role: "owner" | "manager" } → { members, defaultCapUsd }
//     not your own seat (400 "You cannot change your own role."), not the team's own row (400), a live seat (404); the
//     team never ends without an owner (400 "The team needs at least one owner."). To owner: no cap; to manager: the
//     default cap ($25). The person's next request on this instance reads the new role.

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const body = await readBody(req);
  const id = idOf(body);
  if (!id) return answer({ error: TEAM_COPY.which }, 400);
  if (!isTeamRole(body.role)) return answer({ error: TEAM_COPY.badRole }, 400);
  if (id === g.owner.accountId) return answer({ error: TEAM_COPY.teamRowFixed }, 400);
  if (id === g.owner.actorId) return answer({ error: TEAM_COPY.notYourRole }, 400);
  try {
    const admin = sessionAdmin();
    const changed = await setMemberRole(admin, g.owner.accountId, id, body.role);
    if (changed) {
      forgetSession(id);
      console.info(`members: ${g.owner.actorId} made ${id} ${body.role} on ${g.owner.accountId}`);
    }
    return answer(await membersState(admin, g.owner.accountId));
  } catch (err) {
    return teamRefusal(err);
  }
}
