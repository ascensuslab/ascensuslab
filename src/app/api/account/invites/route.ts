import { NextRequest } from "next/server";
import { sessionAdmin } from "@/lib/apiRoute";
import { INVITE_COPY, inviteIdOf, readInvitePatch } from "@/lib/invites";
import { cancelInvite, createInvite, listInvites, updateInvite } from "@/lib/inviteStore";
import { readInviteInput } from "@/lib/team";
import { answer, appUrlOf, readBody, requireTeamOwner, teamRefusal } from "@/lib/teamGate";

// Invites to the team (SR2, 2026-12-15 — Settings › Team's "Waiting to join"; docs/TEAM.md "Invites (SR2, 2026-12-15)").
// OWNER ONLY (lib/teamGate requireTeamOwner — a manager → 403 in TEAM_COPY's words); the writes only INSIDE a team (a
// personal account → 403 "Add members from inside a team."). The store is lib/inviteStore.ts; the table account_invites.
//   GET                                                   → { invites } — waiting (open or expired), newest first; the
//                                                           table missing → { invites: [], notSetUp: true }
//   POST   { email, display_name, role, daily_cap_usd? }  → { invites } — the bad field → 400 in words; no sending key → 503;
//                                                           a live seat with that email → 409 { code: "member" }; a waiting
//                                                           invite to it → 409 { code: "invited", id }; the email not sent
//                                                           → 502 (the row deleted); the table missing → 503
//   PATCH  { id, role?, daily_cap_usd?, display_name? }   → { invites } — not waiting → 409
//   DELETE { id }                                         → { invites } — cancelled: the link stops; not waiting → 409
// The email carries a join link (never a password); the routes never answer, store or log the token, and log no address.

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await requireTeamOwner({ inTeam: false });
  if (g.refused) return g.refused;
  try {
    return answer(await listInvites(sessionAdmin(), g.owner.accountId));
  } catch (err) {
    return teamRefusal(err);
  }
}

export async function POST(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const read = readInviteInput(await readBody(req));
  if ("error" in read) return answer({ error: read.error }, 400);
  try {
    const admin = sessionAdmin();
    const { id } = await createInvite(admin, g.owner, read.ok, appUrlOf(req));
    console.info(`invites: ${g.owner.actorId} invited ${id} to ${g.owner.accountId}`);
    return answer(await listInvites(admin, g.owner.accountId));
  } catch (err) {
    return teamRefusal(err);
  }
}

export async function PATCH(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const read = readInvitePatch(await readBody(req));
  if ("error" in read) return answer({ error: read.error }, 400);
  try {
    const admin = sessionAdmin();
    await updateInvite(admin, g.owner.accountId, read.ok);
    return answer(await listInvites(admin, g.owner.accountId));
  } catch (err) {
    return teamRefusal(err);
  }
}

export async function DELETE(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const id = inviteIdOf(await readBody(req));
  if (!id) return answer({ error: INVITE_COPY.which }, 400);
  try {
    const admin = sessionAdmin();
    await cancelInvite(admin, g.owner, id);
    console.info(`invites: ${g.owner.actorId} cancelled ${id} on ${g.owner.accountId}`);
    return answer(await listInvites(admin, g.owner.accountId));
  } catch (err) {
    return teamRefusal(err);
  }
}
