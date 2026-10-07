import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refreshes the Supabase session cookie on every request and gates the app:
// unauthenticated page loads redirect to /login; API routes answer 401 JSON.
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Do not run code between createServerClient and getUser() — the session
  // refresh happens inside this call.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isPublic =
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") || // built but gated (NEXT_PUBLIC_SIGNUPS_ENABLED)
    pathname.startsWith("/auth") ||
    pathname.startsWith("/api/webhooks") || // provider callbacks authenticate by signature, not session
    pathname === "/api/trending/webhook" || // the agency's trending push (2026-09-30): TRENDING_WEBHOOK_SECRET bearer
    pathname === "/api/mcp" || pathname.startsWith("/api/mcp/") || // the MCP server (2026-10-02): a per-user token in the path, resolved by the route
    pathname.startsWith("/api/cron") || // Vercel Cron authenticates by CRON_SECRET bearer, not session
    pathname === "/api/workflows/tick"; // pg_cron's minute tick (2026-10-07, docs/WORKFLOWS.md): WORKFLOWS_TICK_SECRET bearer

  if (!user && !isPublic) {
    if (pathname.startsWith("/api")) {
      return NextResponse.json({ error: "not signed in" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Per-client kill switch (Phase F): profiles.is_active = false locks the
  // account out instantly, no deletion. The own-row RLS policy makes the flag
  // readable with the user's own session. Missing row / transient error fails
  // open so an infra hiccup can't lock everyone out.
  if (user && !isPublic) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_active")
      .eq("id", user.id)
      .maybeSingle();
    if (profile && profile.is_active === false) {
      if (pathname.startsWith("/api")) {
        return NextResponse.json({ error: "account deactivated" }, { status: 403 });
      }
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "?error=deactivated";
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: [
    // everything except static assets
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
