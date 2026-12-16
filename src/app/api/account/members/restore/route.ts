import { NextRequest } from "next/server";
import { forgetSession, sessionAdmin } from "@/lib/apiRoute";
import { TEAM_COPY } from "@/lib/team";
import { restoreMember } from "@/lib/teamStore";
import { answer, idOf, membersState, readBody, requireTeamOwner, teamRefusal } from "@/lib/teamGate";

// Add back (SR2 — Settings › Team › Removed; docs/TEAM.md "Invites (SR2, 2026-12-15)"). OWNER ONLY, inside a team
// (lib/teamGate). Its own path so Activity says "Added a member back".
//   POST { id } → { members, defaultCapUsd } — the removed seat live again with the role, the name and the cap it had; no
//     new invite (they had a login and a seat). Not the team's own row (400); no seat (404); live already (409). The team is
//     in their account menu again; their own account stays where it is.

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const id = idOf(await readBody(req));
  if (!id) return answer({ error: TEAM_COPY.which }, 400);
  if (id === g.owner.accountId) return answer({ error: TEAM_COPY.teamRowFixed }, 400);
  try {
    const admin = sessionAdmin();
    await restoreMember(admin, g.owner.accountId, id);
    forgetSession(id);
    console.info(`members: ${g.owner.actorId} added ${id} back to ${g.owner.accountId}`);
    return answer(await membersState(admin, g.owner.accountId));
  } catch (err) {
    return teamRefusal(err);
  }
}
