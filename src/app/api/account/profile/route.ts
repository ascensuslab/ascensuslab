import { NextRequest, NextResponse } from "next/server";
import { failed, forgetSession, requireActiveUser, sessionAdmin } from "@/lib/apiRoute";
import { readUsernameInput, type ProfileAnswer, type UsernameAnswer } from "@/lib/accountProfile";
import { UsernameRefusal, changeUsername, ownUsername } from "@/lib/loginLookup";

// The person's own account — Settings' "Your account" box (docs/SETTINGS.md). Everything here is the PERSON's
// (`user.actorId`, never `user.id`, the account acted for now): a member changes their own username, never the team's.
//   GET                  → { email, username } (the JWT's email; profiles.username, null = none)
//   PATCH { username }   → trimmed + lower-cased, checked against team.ts MEMBER_USERNAME_RE (profiles.username's CHECK)
//                          else 400; taken by another profile, or another LOGIN is <username>@<client domain> (a name
//                          never shadows a synthetic login) → 409; unchanged → ok, nothing written. The remembered
//                          identity is dropped (forgetSession); the session itself is untouched.
// Session auth; a browser write: the cross-site rule applies.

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
