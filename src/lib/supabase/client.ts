import { createBrowserClient } from "@supabase/ssr";

// Browser client — publishable key only; reads are RLS-guarded, writes happen server-side.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
