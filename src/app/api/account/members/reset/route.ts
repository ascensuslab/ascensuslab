import { NextRequest } from "next/server";
import { sessionAdmin } from "@/lib/apiRoute";
import { loginDeps, rateLimited } from "@/lib/loginLookup";
import { AUTH_ERRORS } from "@/components/auth/authCopy";
import { TEAM_COPY } from "@/lib/team";
import { liveSeatOf } from "@/lib/teamStore";
import { answer, appUrlOf, idOf, readBody, requireTeamOwner, teamRefusal } from "@/lib/teamGate";

// Send password reset (SR2 — a person's ⋯ menu on Settings › Team; docs/TEAM.md "Invites (SR2, 2026-12-15)"). OWNER ONLY,
// inside a team (lib/teamGate). Its own path so Activity says "Sent a member a password reset".
//   POST { id } → { ok: true } — a LIVE seat of the team (404 otherwise; not the team's own row, 400): the auth service's
//     recovery email to that person's login (resetPasswordForEmail, as /api/auth/forgot — the link lands on
//     <APP_URL>/auth/callback?next=/reset). The owner never sees or sets the password. Its rate limit → 429; a refusal →
//     502 resetFailed. Nothing logs the address.

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const g = await requireTeamOwner({ inTeam: true });
  if (g.refused) return g.refused;
  const id = idOf(await readBody(req));
  if (!id) return answer({ error: TEAM_COPY.which }, 400);
  if (id === g.owner.accountId) return answer({ error: TEAM_COPY.teamRowFixed }, 400);
  try {
    const admin = sessionAdmin();
    await liveSeatOf(admin, g.owner.accountId, id);
    const { data, error: userErr } = await admin.auth.admin.getUserById(id);
    const email = data?.user?.email;
    if (userErr || typeof email !== "string" || !email) {
      console.warn(`members: ${id}'s login was not read for a reset: ${userErr?.message ?? "no address"}`);
      return answer({ error: TEAM_COPY.resetFailed }, 502);
    }
    const { error } = await loginDeps().anonAuth().resetPasswordForEmail(email, { redirectTo: `${appUrlOf(req)}/auth/callback?next=/reset` });
    if (rateLimited(error)) return answer({ error: AUTH_ERRORS.tooMany }, 429);
    if (error) {
      // the code and the status only: the auth service's words can repeat the address
      console.warn(`members: the reset for ${id} was refused: ${error.code ?? "no code"} ${error.status ?? ""}`.trimEnd());
      return answer({ error: TEAM_COPY.resetFailed }, 502);
    }
    console.info(`members: ${g.owner.actorId} sent ${id} a password reset`);
    return answer({ ok: true });
  } catch (err) {
    return teamRefusal(err);
  }
}
