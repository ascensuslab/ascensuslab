import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// OAuth / email-confirmation landing: exchange the code for a session cookie.
// Redirects use APP_URL in production (the request origin can be the internal
// deployment URL behind a proxy); dev falls back to the request origin.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const base = process.env.APP_URL?.replace(/\/$/, "") || origin;
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${base}${next}`);
    }
  }
  return NextResponse.redirect(`${base}/login?error=auth`);
}
