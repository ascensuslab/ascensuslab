import { NextRequest, NextResponse } from "next/server";
import { AUTH_ERRORS, WELCOME_SENT, firstSignInNext, type SignInAnswer } from "@/components/auth/authCopy";
import { bodyStrings, loginDeps, rateLimited, resolveLogin, unreachable } from "@/lib/loginLookup";

// Sign in by name or email (LG1, 2026-11-05 — docs/TEAM.md "The logins"). Daniel: "make it so i can login with daniel, adam can
// login with adam, rhein can login just with rhein" → "same for andrei". PUBLIC (no session — the middleware lets it through:
// crossSite.isPublicApiPath); a browser write, so the cross-site rule applies (a storage-origin POST is refused — no login
// CSRF). The name is resolved HERE and only the sign-in itself learns the address:
//   POST { login, password }
//     login empty / no password      → 400 in words (the page's own lines)
//     login → the address            lib/loginLookup.resolveLogin: with "@" → itself; a name → the person whose
//                                    profiles.username it is → their auth email; no such username → <name>@<client domain>
//                                    (the synthetic logins); the lookup failing → 503 in words
//     the cookie server client's signInWithPassword({ email, password }) — the session cookies land on THIS answer
//       refused (ANY refused grant: a wrong password, a name nobody has, an unconfirmed or banned login)
//                                    → 401 { error: "Wrong login or password." } — never "no such user", never the address
//       Supabase's rate limit        → 429 { error: "Too many tries. …" }
//       the service not reached      → 503 { error: "Could not reach the server. Try again." }
//     → 200 { ok: true, email, first } — `first` = the EM2 flag (user_metadata.first_password === true, firstSignInNext): the
//       page asks for the "choose your password" email with `email` and goes to /welcome?sent=1. The address is handed out
//       only after a correct password.
// The audit line is Supabase's own (its auth log records the sign-in); nothing here logs the login, the address or the
// password.

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function POST(req: NextRequest) {
  const { login, password } = bodyStrings(await req.json().catch(() => null), ["login", "password"]);
  if (!login.trim()) return answer({ error: AUTH_ERRORS.needEmail }, 400);
  if (!password) return answer({ error: AUTH_ERRORS.needPassword }, 400);
  let email: string;
  try {
    email = await resolveLogin(login);
  } catch (e) {
    console.error(`sign-in: the login could not be resolved: ${e instanceof Error ? e.message : String(e)}`);
    return answer({ error: AUTH_ERRORS.offline }, 503);
  }
  try {
    const auth = await loginDeps().cookieAuth();
    const { data, error } = await auth.signInWithPassword({ email, password });
    if (error || !data?.user) {
      if (rateLimited(error)) return answer({ error: AUTH_ERRORS.tooMany }, 429);
      if (unreachable(error)) {
        console.error(`sign-in: the auth service was not reached: ${error?.status ?? ""} ${error?.message ?? ""}`);
        return answer({ error: AUTH_ERRORS.offline }, 503);
      }
      return answer({ error: AUTH_ERRORS.wrongPassword }, 401);
    }
    const out: SignInAnswer = { ok: true, email: data.user.email ?? email, first: firstSignInNext(data.user) === WELCOME_SENT };
    return answer(out);
  } catch (e) {
    console.error(`sign-in: the auth service was not reached: ${e instanceof Error ? e.message : String(e)}`);
    return answer({ error: AUTH_ERRORS.offline }, 503);
  }
}
