import { NextRequest, NextResponse } from "next/server";
import { failed, forgetSession, requireActiveUser, sessionAdmin } from "@/lib/apiRoute";
import { TEAM_COPY } from "@/lib/team";
import { TeamNotSetUp, TeamRefusal, switchAccount } from "@/lib/teamStore";

// Personal / team — the switch (docs/TEAM.md "Personal and team"). A person acts for ONE account at a time:
// profiles.account_id — their own id (personal) or a team they hold a live seat on. acting_account_id() (RLS),
// requireActiveUser and the MCP token all read it, so a switch is one update of that column + a full browser reload.
//   POST { account: "personal" | "<team uuid>" } → { ok: true, account: { id, name } }
//     a team's id must be a LIVE seat of the person (else 403) and the team's account on (else 403); anything else → 400
//   Idempotent.
// The person is `user.actorId`, never `user.id` (the account acted for NOW). After the write the person's remembered
// identity is dropped here (forgetSession); another instance may answer the old account for up to apiRoute.ACTIVE_TTL_MS
// (10 s — accepted). A browser write: the cross-site rule applies. No profiles.account_id column → 503 set-up words.

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };
const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const raw: unknown = await req.json().catch(() => null);
  const want = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>).account : undefined;
  const target = want === "personal" ? "personal" : typeof want === "string" && UUID_RE.test(want.trim()) ? want.trim().toLowerCase() : null;
  if (!target) return answer({ error: TEAM_COPY.badSwitch }, 400);
  // without the actor columns there is no profiles.account_id to write: everyone is their own account
  if (!user.actorColumns) return answer({ error: TEAM_COPY.notSetUp, setup: true }, 503);
  try {
    const account = await switchAccount(sessionAdmin(), { id: user.actorId, name: user.actorName ?? user.email ?? "" }, target);
    forgetSession(user.actorId);
    if (account.id !== user.id) console.info(`switch: ${user.actorId} now acts for ${account.id} (was ${user.id})`);
    return answer({ ok: true, account });
  } catch (err) {
    if (err instanceof TeamRefusal) return answer({ error: err.message }, err.status);
    if (err instanceof TeamNotSetUp) return answer({ error: err.message, setup: true }, 503);
    return failed(err);
  }
}
