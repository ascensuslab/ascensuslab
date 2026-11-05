import { NextRequest, NextResponse } from "next/server";
import { failed, forgetSession, requireActiveUser, sessionAdmin } from "@/lib/apiRoute";
import { readUsernameInput, type ProfileAnswer, type UsernameAnswer } from "@/lib/accountProfile";
import { UsernameRefusal, changeUsername, ownUsername } from "@/lib/loginLookup";

// The person's own account — Settings' "Your account" box (LG1 §6, 2026-11-05 — docs/SETTINGS.md, docs/TEAM.md "The logins").
// Daniel: "the name should be the username that they assign it to them freely, so username can be changed in settings for your
// account too". Everything here is the PERSON's (`user.actorId`, the session's sub — never `user.id`, the account acted for
// now): a member seat changes their own username, never the team's.
//   GET                  → { email, username } (the JWT's email; profiles.username, null = none)
//   PATCH { username }   → trimmed + lower-cased, the rule (team.ts MEMBER_USERNAME_RE — profiles.username's CHECK) else 400 in
//                          words; another profile holds it, or another LOGIN is <username>@<client domain> (a synthetic login —
//                          admin, team, agent, poctest: a name never shadows one) → 409 "That username is taken — pick
//                          another."; the same as now → ok, nothing written → { username }. The person's remembered identity is
//                          dropped (forgetSession — the menu's name is the username). A change takes effect at the next sign-in:
//                          the session is untouched.
// Session auth (requireActiveUser — 401 / 403 / 503 as every route); a browser write: the cross-site rule applies.

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const out: ProfileAnswer = { email: user.email, username: await ownUsername(sessionAdmin(), user.actorId) };
    return answer(out);
  } catch (err) {
    return failed(err);
  }
}

export async function PATCH(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readUsernameInput(await req.json().catch(() => null));
  if ("error" in read) return answer({ error: read.error }, 400);
  try {
    const username = await changeUsername(sessionAdmin(), user.actorId, read.ok);
    forgetSession(user.actorId);
    const out: UsernameAnswer = { username };
    return answer(out);
  } catch (err) {
    if (err instanceof UsernameRefusal) return answer({ error: err.message }, err.status);
    return failed(err);
  }
}
