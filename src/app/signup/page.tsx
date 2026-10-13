// /signup (slice U7, 2026-10-12): Create account is a view of the one sign-in page now (u7 BRIEF §4) — /signup goes to
// /login?view=invite, keeping an invite link's code (?invite=…, or ?code=… from an older link).

import { redirect } from "next/navigation";

export default async function SignupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const code = one(sp.invite) ?? one(sp.code);
  redirect(code ? `/login?view=invite&invite=${encodeURIComponent(code)}` : "/login?view=invite");
}
