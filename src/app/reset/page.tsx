// /reset (EM1, 2026-11-05 — docs/TEAM.md "Emails (EM1)"): where the recovery email ("Forgot your password?" on /login)
// lands — the link → /auth/callback (the PKCE code exchanged for the session) → here. Signed in only: the middleware sends
// anyone without a session to /login. A new password + repeat → the Feed. The page itself is
// src/components/auth/PasswordPage.tsx, outside the app shell like /login.

import { redirect } from "next/navigation";
import PasswordPage from "@/components/auth/PasswordPage";
import { sessionLogin } from "@/components/auth/sessionLogin";

export const dynamic = "force-dynamic";

export default async function ResetPage() {
  const who = await sessionLogin();
  if (!who) redirect("/login");
  return <PasswordPage mode="reset" email={who.email} />;
}
