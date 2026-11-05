// EM1 (SERVER ONLY — the cookie session): the signed-in login for /welcome and /reset — the session's JWT claims (getClaims: verified locally, no Auth round
// trip): the email and the invite's name (user_metadata.display_name). null = no session.
import { createClient } from "@/lib/supabase/server";

export async function sessionLogin(): Promise<{ email: string; name: string } | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims().catch(() => ({ data: null }));
  const c = data?.claims;
  if (!c || typeof c.sub !== "string" || !c.sub) return null;
  const meta = (c.user_metadata ?? {}) as Record<string, unknown>;
  const name = typeof meta.display_name === "string" ? meta.display_name.trim().slice(0, 40) : "";
  return { email: typeof c.email === "string" ? c.email : "", name };
}
