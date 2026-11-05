// /welcome (EM1, 2026-11-05 — docs/TEAM.md "Emails (EM1)"): where an invited person lands from the invite email (the link
// → /auth/callback → /auth/confirm, the session set → here). Signed in only: the middleware sends anyone without a session
// to /login. The name is the invite's (user_metadata.display_name — the owner typed it), editable; the person sets a
// password, or skips (Later). The page itself is src/components/auth/PasswordPage.tsx, outside the app shell like /login.
// EM2 (2026-11-05): /welcome?sent=1 — the first sign-in with a first password (AuthPage, authCopy.firstSignInNext): the
// "choose your password" email went; the sub names the address. /welcome without it stays as it was (the old links).

import { redirect } from "next/navigation";
import PasswordPage from "@/components/auth/PasswordPage";
import { sessionLogin } from "@/components/auth/sessionLogin";

export const dynamic = "force-dynamic";

export default async function WelcomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const who = await sessionLogin();
  if (!who) redirect("/login");
  const sent = (await searchParams).sent === "1";
  return <PasswordPage mode="welcome" email={who.email} name={who.name} sent={sent} />;
}
