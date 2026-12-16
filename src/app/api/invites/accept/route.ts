import { NextRequest, NextResponse } from "next/server";
import { AUTH_ERRORS } from "@/components/auth/authCopy";
import { HOME_HREF } from "@/components/shell/dest";
import { appEventOf, recordEvent } from "@/lib/accountEvents";
import { forgetSession } from "@/lib/apiRoute";
import { type AcceptAnswer } from "@/lib/invites";
import { acceptInvite } from "@/lib/inviteStore";
import { bodyStrings, loginDeps } from "@/lib/loginLookup";
import { teamRefusal } from "@/lib/teamGate";

// Join a team through an invite's link (SR2, 2026-12-15 — the join page /join/<token>; docs/TEAM.md "Invites (SR2,
// 2026-12-15)"). PUBLIC (crossSite.isPublicApiPath): the person has no session yet, or one of another account; the TOKEN is
// the key (32 random bytes — only its sha256 is stored). A browser write, so the cross-site rule applies.
//   POST { token, password, username?, repeat? }
//     the invite open? invalid 404 · used 409 · expired 410 (in words)
//     a login with the invited address → its password (wrong → 401 "Wrong password."; 429 / 503 as the auth service says)
//       → the seat → the profile acts for the team
//     no login yet → the username (2–32, free) and the password (≥ 6, the two alike) → the login (the address confirmed —
//       the link came to it), the profile, the seat
//     either way the invite is marked accepted (the link works no more), the session cookies land on THIS answer
//   → 200 { ok: true, next } — the app's home, or /login when the new login's sign-in did not go through
// lib/inviteStore.acceptInvite; any step failing undoes the ones before. One Activity line on the team ("Joined the team" —
// the gate never sees this route). Nothing here logs the token, the address or the password: the ids only.

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function POST(req: NextRequest) {
  const raw = await req.json().catch(() => null);
  const { token, username, password, repeat } = bodyStrings(raw, ["token", "username", "password", "repeat"]);
  if (!token) return answer({ error: "Which invite? (token)" }, 400);
  if (!password) return answer({ error: AUTH_ERRORS.needPassword }, 400);
  try {
    const admin = loginDeps().admin();
    const done = await acceptInvite(admin, { token, username: username || undefined, password, repeat: repeat || undefined });
    // their next request on this instance reads the profile again (now the team)
    forgetSession(done.personId);
    recordEvent(() => admin, appEventOf("POST /api/invites/accept", done.accountId, done.personId));
    console.info(`invites: ${done.personId} joined ${done.accountId} (${done.kind})`);
    return answer({ ok: true, next: done.signedIn ? HOME_HREF : "/login" } satisfies AcceptAnswer);
  } catch (err) {
    return teamRefusal(err);
  }
}
