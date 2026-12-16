import { NextRequest } from "next/server";
import { sessionAdmin } from "@/lib/apiRoute";
import { INVITE_COPY, inviteIdOf } from "@/lib/invites";
import { listInvites, resendInvite } from "@/lib/inviteStore";
import { answer, appUrlOf, readBody, requireTeamOwner, teamRefusal } from "@/lib/teamGate";

// Resend an invite (SR2 — Settings › Team › Waiting to join; docs/TEAM.md "Invites (SR2, 2026-12-15)"). OWNER ONLY, inside a
// team (lib/teamGate). Its own path so Activity says "Resent an invite".
//   POST { id } → { invites } — a NEW link (the old one stops), 7 days from now, emailed again. No sending key → 503; not
//     waiting → 409; the email not sent → 502 and the old link works as before.

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const id = inviteIdOf(await readBody(req));
  if (!id) return answer({ error: INVITE_COPY.which }, 400);
  try {
    const admin = sessionAdmin();
    await resendInvite(admin, g.owner, id, appUrlOf(req));
    console.info(`invites: ${g.owner.actorId} resent ${id} on ${g.owner.accountId}`);
    return answer(await listInvites(admin, g.owner.accountId));
  } catch (err) {
    return teamRefusal(err);
  }
}
