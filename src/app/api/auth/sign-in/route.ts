import { NextRequest, NextResponse } from "next/server";
import { AUTH_ERRORS, WELCOME_SENT, firstSignInNext, type SignInAnswer } from "@/components/auth/authCopy";
import { bodyStrings, loginDeps, rateLimited, resolveLogin, unreachable } from "@/lib/loginLookup";

// Sign in by name or email (docs/TEAM.md "The logins"). PUBLIC (crossSite.isPublicApiPath); a browser write, so the
// cross-site rule applies (a storage-origin POST is refused — no login CSRF). The name is resolved HERE:
//   POST { login, password }
//     login empty / no password      → 400 in words
//     login → the address            lib/loginLookup.resolveLogin: with "@" → itself; a name → that username's auth
//                                    email; no such username → <name>@<client domain>; the lookup failing → 503
//     signInWithPassword on the cookie server client — the session cookies land on THIS answer
//       refused (ANY refused grant)  → 401 { error: "Wrong login or password." } — never "no such user", never the address
//       Supabase's rate limit        → 429 · the service not reached → 503
//     → 200 { ok: true, email, first } — `first` = user_metadata.first_password === true (the page then asks for the
//       "choose your password" email). The address is handed out only after a correct password.
// Nothing here logs the login, the address or the password (Supabase's auth log records the sign-in).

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
