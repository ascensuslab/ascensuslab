import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/components/auth/authCopy";

// The emailed link's landing (slice U7, 2026-10-12 — u7 BRIEF §3): exchange the link for a session cookie, then `next`
// (signed in → /feed, Flow.dc.html). Three link shapes:
//   `?code=`                 the PKCE code (EM1: the recovery email from /login's "Forgot your password?" — this browser
//                            holds its verifier) → exchangeCodeForSession → next (/reset)
//   `?token_hash=&type=`     a template that links here with {{ .TokenHash }} → verifyOtp → next
//   neither                  EM1 (2026-11-05): the IMPLICIT flow — Supabase's invite (an admin call) and the Members box's
//                            sign-in link put the session in the #fragment, which never reaches a server; the browser
//                            keeps the fragment across a redirect, so → /auth/confirm?next=… (it sets the session and
//                            goes on; no fragment there either → /login?error=link)
// An expired or used link — or the service's own `?error_code=` — goes back to sign in with its line (`/login?error=link`).
// Redirects use APP_URL in production (the request origin can be the internal deployment URL behind a proxy); dev
// falls back to the request origin. `next` is a same-site path only (safeNext).
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const base = process.env.APP_URL?.replace(/\/$/, "") || origin;
  const next = safeNext(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  if (code || (tokenHash && type)) {
    const supabase = await createClient();
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: type! });
    if (!error) return NextResponse.redirect(`${base}${next}`);
    return NextResponse.redirect(`${base}/login?error=link`);
  }
  if (searchParams.get("error") || searchParams.get("error_code")) return NextResponse.redirect(`${base}/login?error=link`);
  return NextResponse.redirect(`${base}/auth/confirm?next=${encodeURIComponent(next)}`);
}
