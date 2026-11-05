"use client";

// EM1 (2026-11-05 — docs/TEAM.md "Emails (EM1)"): /auth/confirm — where an emailed link whose session rides in the
// #fragment lands. Supabase's invite (an admin call — no PKCE) and the Members box's sign-in link (a server call — no code
// verifier to keep) use the IMPLICIT flow: the verify URL redirects to `<redirect_to>#access_token=…&refresh_token=…&type=…`.
// The server never sees a fragment, so /auth/callback (finding no `?code=` / `?token_hash=`) redirects here and the browser
// keeps the fragment across that redirect. Here: the tokens leave the address bar, the session is set (the browser
// client's cookies — the server reads them on the next request), then `next` (/welcome for an invite, the Feed for a
// sign-in link). An error in the fragment, no tokens, or a session that does not take → /login?error=link (its line).
// The browser client is PKCE (lib/supabase/client) and so ignores an implicit fragment by itself — hence setSession here.

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { ConfirmView } from "@/components/auth/AuthView";
import { hashLanding } from "@/components/auth/authCopy";
import "@/components/auth/auth.css";

export default function AuthConfirm() {
  // once per page (React's strict mode runs an effect twice in development: the second run would find the fragment gone)
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const land = hashLanding(window.location.hash, new URLSearchParams(window.location.search).get("next"));
    if ("go" in land) {
      window.location.replace(land.go);
      return;
    }
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    void createClient()
      .auth.setSession(land.tokens)
      .then(({ error }) => window.location.replace(error ? "/login?error=link" : land.next))
      .catch(() => window.location.replace("/login?error=link"));
  }, []);
  return <ConfirmView />;
}
