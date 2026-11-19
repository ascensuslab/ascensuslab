"use client";

// /auth/confirm — where an emailed link whose session rides in the #fragment lands. Supabase's invite (an admin call — no
// PKCE) and the Members box's sign-in link use the IMPLICIT flow: the verify URL redirects to
// `<redirect_to>#access_token=…&refresh_token=…&type=…`. The server never sees a fragment, so /auth/callback (finding no
// `?code=` / `?token_hash=`) redirects here and the browser keeps the fragment. Here: the tokens leave the address bar,
// the session is set, then `next`. An error, no tokens, or a session that does not take → /login?error=link.
// The browser client is PKCE (lib/supabase/client) and ignores an implicit fragment by itself — hence setSession here.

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
