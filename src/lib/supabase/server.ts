import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

// Cookie-bound server client: knows who the caller is (session), RLS applies.
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component — middleware refreshes sessions there.
          }
        },
      },
    },
  );
}

// Service-role client: bypasses RLS. Server only — the key must never reach the
// browser. All writes (credits, generations) go through this.
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

// EM1 (2026-11-05): a bare anon client — no cookies, no session — for the server's own auth calls (the Members box's
// sign-in link for a person who already has a login: signInWithOtp). The IMPLICIT flow on purpose: the emailed link
// then carries the session in its #fragment (/auth/callback → /auth/confirm reads it); a PKCE link would need a code
// verifier only this one server call ever held. Supabase Auth sends the email; the app sends none.
export function createAnonClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: "implicit" } },
  );
}
