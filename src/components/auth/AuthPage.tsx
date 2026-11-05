"use client";

// The sign-in page (slice U7, 2026-10-12; Daniel 2026-10-13: email + password only — the sign-in link is gone from the
// UI): the state and the auth calls behind AuthView. One page for both views; the view lives in the URL (`/login`,
// `/login?view=forgot`; `/signup` redirects here).
//   signin  "Sign in" → signInWithPassword → /feed (signed in lands on the Feed, Flow.dc.html). EM2 (2026-11-05): the FIRST
//           sign-in with a first password (user_metadata.first_password — the Members box made the login and emailed it)
//           → resetPasswordForEmail (Supabase sends the "choose your password" email) + the flag cleared (updateUser —
//           both best effort, never blocking) → /welcome?sent=1 (firstSignInNext)
//   forgot  EM1 (2026-11-05): "Forgot your password?" → resetPasswordForEmail (Supabase Auth sends the branded email over
//           its SMTP — Fable's config) → the neutral line, whatever the address (a name@<client domain> login has
//           no mailbox — the line says nothing different). The link opens /auth/callback?next=/reset (the PKCE code — this
//           browser holds its verifier) → /reset.
// U7's "Create your account" view (an invite code, POST /auth/invite) is gone (EM1): people join by an emailed invite
// from a team's Members box. An emailed link opens /auth/callback (a `?code=` exchanged there; a #fragment session handed
// to /auth/confirm); a failed or expired one comes back here as ?error=link and shows its line under Email.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { resolveLoginEmail, USERNAME_RE } from "@/lib/auth";
import AuthView, { type AuthBusy } from "@/components/auth/AuthView";
import {
  AUTH_ERRORS, WELCOME_SENT, authErrorLine, errorField, firstSignInNext, landingError, looksLikeEmail, strayLandingOf, viewFromParam,
  type AuthErrors, type AuthFailure, type AuthView as View,
} from "@/components/auth/authCopy";
import "@/components/auth/auth.css";

type Path = "password" | "forgot";

const asFailure = (e: unknown): AuthFailure =>
  e && typeof e === "object"
    ? { code: (e as { code?: string }).code ?? null, message: (e as { message?: string }).message ?? null, status: (e as { status?: number }).status ?? null }
    : { message: String(e) };

/** The address a typed value signs in as: an email as typed, a bare username on the internal domain (lib/auth.ts —
 *  "one rule everywhere"); null = neither (the line asks for an email). */
function addressOf(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (v.includes("@")) return looksLikeEmail(v) ? v : null;
  return USERNAME_RE.test(v.toLowerCase()) ? resolveLoginEmail(v) : null;
}

export default function AuthPage() {
  const router = useRouter();
  const params = useSearchParams();
  const view: View = viewFromParam(params.get("view"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // EM1: the recovery email was asked for (the neutral line)
  const [sent, setSent] = useState(false);
  // the landing line from the query (the callback's ?error=link, ?error=deactivated, the service's ?error_code=)
  const [errors, setErrors] = useState<AuthErrors>(() => {
    const line = landingError(new URLSearchParams(params.toString()));
    return line ? { email: line } : {};
  });
  const [busy, setBusy] = useState<AuthBusy>(null);
  const busyRef = useRef(false);

  // what only the browser sees: the service's #error=… after a failed link (the hash never reaches the server), a stray
  // ?code= (the service fell back to the site URL with the PKCE code) handed to the callback, and (EM1) a stray #fragment
  // session (the same fallback, the implicit flow) handed to /auth/confirm
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const pkce = sp.get("code");
    if (pkce && !sp.get("view")) {
      window.location.replace(`/auth/callback?code=${encodeURIComponent(pkce)}&next=/feed`);
      return;
    }
    const stray = strayLandingOf(window.location.hash);
    if (stray) {
      window.location.replace(stray);
      return;
    }
    if (window.location.hash.includes("error")) {
      const line = landingError(new URLSearchParams(), window.location.hash);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a one-time read of the URL fragment, after mount
      if (line) setErrors({ email: line });
    }
  }, []);

  const setView = useCallback((v: View) => {
    setErrors({});
    setSent(false);
    // the URL holds the view; Next's useSearchParams follows history.pushState, so the view updates with it
    const url = v === "forgot" ? "/login?view=forgot" : "/login";
    if (window.location.pathname + window.location.search !== url) window.history.pushState(null, "", url);
  }, []);

  /** One request at a time: the button's text dims, the inputs lock (u7 BRIEF §3). */
  async function run(path: Path, fn: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(path);
    setErrors({});
    try {
      await fn();
    } catch (e) {
      const line = authErrorLine(asFailure(e));
      setErrors({ [errorField(path, line)]: line });
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  }

  function passwordSignIn() {
    const to = addressOf(email);
    if (!to) return setErrors({ email: email.trim() ? AUTH_ERRORS.badEmail : AUTH_ERRORS.needEmail });
    if (!password) return setErrors({ password: AUTH_ERRORS.needPassword });
    void run("password", async () => {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email: to, password });
      if (error) throw error;
      const next = firstSignInNext(data.user);
      if (next === WELCOME_SENT) {
        // EM2: the first sign-in with a first password — the "choose your password" email (Supabase's recovery template,
        // → /auth/callback → /reset), then the flag off so it fires once. Best effort: neither blocks the sign-in.
        await supabase.auth
          .resetPasswordForEmail(to, { redirectTo: `${window.location.origin}/auth/callback?next=/reset` })
          .then(({ error: e }) => e && console.warn(`first sign-in: the choose-your-password email was not sent: ${e.message}`))
          .catch((e: unknown) => console.warn(`first sign-in: the choose-your-password email was not sent: ${e instanceof Error ? e.message : String(e)}`));
        await supabase.auth
          .updateUser({ data: { first_password: false } })
          .then(({ error: e }) => e && console.warn(`first sign-in: the first-sign-in flag was not cleared: ${e.message}`))
          .catch((e: unknown) => console.warn(`first sign-in: the first-sign-in flag was not cleared: ${e instanceof Error ? e.message : String(e)}`));
      }
      router.push(next);
      router.refresh();
    });
  }

  /** EM1: the recovery email — Supabase Auth sends it (or, for an address it does not know, says nothing: the same line) */
  function sendReset() {
    const to = addressOf(email);
    if (!to) return setErrors({ email: email.trim() ? AUTH_ERRORS.badEmail : AUTH_ERRORS.needEmail });
    setSent(false);
    void run("forgot", async () => {
      const { error } = await createClient().auth.resetPasswordForEmail(to, { redirectTo: `${window.location.origin}/auth/callback?next=/reset` });
      if (error) throw error;
      setSent(true);
    });
  }

  return (
    <AuthView
      view={view}
      email={email}
      password={password}
      errors={errors}
      busy={busy}
      sent={sent}
      onEmail={(v) => { setEmail(v); setSent(false); if (errors.email) setErrors({}); }}
      onPassword={(v) => { setPassword(v); if (errors.password) setErrors({}); }}
      onPasswordSignIn={passwordSignIn}
      onForgot={sendReset}
      onView={setView}
    />
  );
}
