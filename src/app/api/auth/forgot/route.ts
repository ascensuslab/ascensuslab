import { NextRequest, NextResponse } from "next/server";
import { AUTH_ERRORS, type ForgotAnswer } from "@/components/auth/authCopy";
import { bodyStrings, loginDeps, rateLimited, resolveLogin } from "@/lib/loginLookup";

// "Forgot your password?" by name or email (LG1, 2026-11-05 — docs/TEAM.md "The logins", "Emails (EM1, EM2, EM3)"). PUBLIC (no
// session — crossSite.isPublicApiPath); a browser write, so the cross-site rule applies.
//   POST { login }
//     login empty                    → 400 in words
//     login → the address            lib/loginLookup.resolveLogin (as the sign-in: an email as typed, a name → its person's
//                                    address, no such username → <name>@<client domain>); the lookup failing → 503 in words
//     an anon server client's resetPasswordForEmail(address, { redirectTo: <APP_URL>/auth/callback?next=/reset }) — Supabase
//       sends the branded recovery email; the templates carry {{ .TokenHash }} → /auth/callback verifies it on the server, so
//       the link works from any device
//       Supabase's rate limit        → 429 in words
//     → 200 { ok: true } ALWAYS otherwise — a name nobody has, an address with no login, a refusal of the service: the same
//       neutral answer (the page's "If that login has a mailbox, the email is on its way.")
// Nothing here logs the login or the address.

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function POST(req: NextRequest) {
  const { login } = bodyStrings(await req.json().catch(() => null), ["login"]);
  if (!login.trim()) return answer({ error: AUTH_ERRORS.needEmail }, 400);
  let email: string;
  try {
    email = await resolveLogin(login);
  } catch (e) {
    console.error(`forgot: the login could not be resolved: ${e instanceof Error ? e.message : String(e)}`);
    return answer({ error: AUTH_ERRORS.offline }, 503);
  }
  // where the emailed link lands: APP_URL in production (the request origin can be the internal deployment URL), else
  // the request's own origin (dev) — as the members route and the callback do
  const appUrl = process.env.APP_URL?.replace(/\/$/, "") || new URL(req.url).origin;
  try {
    const { error } = await loginDeps().anonAuth().resetPasswordForEmail(email, { redirectTo: `${appUrl}/auth/callback?next=/reset` });
    if (rateLimited(error)) return answer({ error: AUTH_ERRORS.tooMany }, 429);
    if (error) console.warn(`forgot: the recovery email was refused: ${error.code ?? error.status ?? ""} ${error.message}`);
  } catch (e) {
    console.warn(`forgot: the recovery email was not asked for: ${e instanceof Error ? e.message : String(e)}`);
  }
  const out: ForgotAnswer = { ok: true };
  return answer(out);
}
