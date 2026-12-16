import { NextRequest } from "next/server";
import { sessionAdmin } from "@/lib/apiRoute";
import { INVITE_COPY, inviteIdOf, type InviteLinkAnswer } from "@/lib/invites";
import { newInviteLink } from "@/lib/inviteStore";
import { answer, appUrlOf, readBody, requireTeamOwner, teamRefusal } from "@/lib/teamGate";

// Copy invite link (SR2 — Settings › Team › Waiting to join; docs/TEAM.md "Invites (SR2, 2026-12-15)"). OWNER ONLY, inside a
// team (lib/teamGate). Its own path so Activity says "Made a new invite link".
//   POST { id } → { url } — a NEW link for a waiting invite (the old one stops), 7 days from now, no email: the owner hands it
//     over themselves. Answered once (no-store); never stored (only its hash) and never logged. Not waiting → 409.

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const id = inviteIdOf(await readBody(req));
  if (!id) return answer({ error: INVITE_COPY.which }, 400);
  try {
    const url = await newInviteLink(sessionAdmin(), g.owner.accountId, id, appUrlOf(req));
    console.info(`invites: ${g.owner.actorId} made a new link for ${id} on ${g.owner.accountId}`);
    return answer({ url } satisfies InviteLinkAnswer);
  } catch (err) {
    return teamRefusal(err);
  }
}
