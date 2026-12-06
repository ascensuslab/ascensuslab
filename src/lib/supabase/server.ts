import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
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
// browser. All writes (credits, generations) go through this. Reused per container.
let cachedAdmin: { key: string; client: SupabaseClient } | null = null;
export function createAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const cacheKey = `${url}\0${serviceKey}`;
  if (cachedAdmin && cachedAdmin.key === cacheKey) return cachedAdmin.client;
  const client = createSupabaseClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  cachedAdmin = { key: cacheKey, client };
  return client;
}
