"use client";

// The sign-in page (slice U7, 2026-10-12; Daniel 2026-10-13: email + password only — the sign-in link is gone from the
// UI): the state and the auth calls behind AuthView. One page for both views; the view lives in the URL (`/login`,
// `/login?view=invite`; `/signup` redirects here).
//   signin  "Sign in" → signInWithPassword → /feed (signed in lands on the Feed, Flow.dc.html)
//   invite  "Create account" → POST /auth/invite (the code checked + the account made server-side, with the password)
//           → signInWithPassword → /feed
// An admin-sent link still opens /auth/callback?next=/feed (the PKCE code exchanged for the session there); a failed or
// expired one comes back here as ?error=link and shows its line under Email.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { resolveLoginEmail, USERNAME_RE } from "@/lib/auth";
import AuthView, { type AuthBusy } from "@/components/auth/AuthView";
import {
  AUTH_ERRORS, MIN_PASSWORD, authErrorLine, errorField, landingError, looksLikeEmail, viewFromParam,
  type AuthErrors, type AuthFailure, type AuthView as View,
} from "@/components/auth/authCopy";
import "@/components/auth/auth.css";

type Path = "password" | "invite";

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
  // an invite link may carry its code (/login?view=invite&invite=…, CHANGES §3 "Open": "an invite link that prefills")
  const [code, setCode] = useState(() => params.get("invite") ?? "");
  const [invitePassword, setInvitePassword] = useState("");
  // the landing line from the query (the callback's ?error=link, ?error=deactivated, the service's ?error_code=)
  const [errors, setErrors] = useState<AuthErrors>(() => {
    const line = landingError(new URLSearchParams(params.toString()));
    return line ? { email: line } : {};
  });
  const [busy, setBusy] = useState<AuthBusy>(null);
  const busyRef = useRef(false);

  // what only the browser sees: the service's #error=… after a failed link (the hash never reaches the server), and a
  // stray ?code= (the service fell back to the site URL with the PKCE code) handed to the callback
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const pkce = sp.get("code");
    if (pkce && !sp.get("view")) {
      window.location.replace(`/auth/callback?code=${encodeURIComponent(pkce)}&next=/feed`);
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
    // the URL holds the view; Next's useSearchParams follows history.pushState, so the view updates with it
    const url = v === "invite" ? "/login?view=invite" : "/login";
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

  async function signIn(to: string, pw: string) {
    const { error } = await createClient().auth.signInWithPassword({ email: to, password: pw });
    if (error) throw error;
    router.push("/feed");
    router.refresh();
  }

  function passwordSignIn() {
    const to = addressOf(email);
    if (!to) return setErrors({ email: email.trim() ? AUTH_ERRORS.badEmail : AUTH_ERRORS.needEmail });
    if (!password) return setErrors({ password: AUTH_ERRORS.needPassword });
    void run("password", () => signIn(to, password));
  }

  function create() {
    const c = code.trim();
    if (!c) return setErrors({ code: AUTH_ERRORS.needCode });
    const to = email.trim();
    if (!to) return setErrors({ inviteEmail: AUTH_ERRORS.needEmail });
    if (!looksLikeEmail(to)) return setErrors({ inviteEmail: AUTH_ERRORS.badEmail });
    if (!invitePassword) return setErrors({ invitePassword: AUTH_ERRORS.needPassword });
    if (invitePassword.length < MIN_PASSWORD) return setErrors({ invitePassword: AUTH_ERRORS.shortPassword });
    void run("invite", async () => {
      const res = await fetch("/auth/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: c, email: to, password: invitePassword }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw { code: body.error ?? null, message: body.message ?? null, status: res.status } satisfies AuthFailure;
      }
      // the account exists now, with that password: straight in
      await signIn(to, invitePassword);
    });
  }

  return (
    <AuthView
      view={view}
      email={email}
      password={password}
      code={code}
      invitePassword={invitePassword}
      errors={errors}
      busy={busy}
      onEmail={(v) => { setEmail(v); if (errors.email || errors.inviteEmail) setErrors({}); }}
      onPassword={(v) => { setPassword(v); if (errors.password) setErrors({}); }}
      onCode={(v) => { setCode(v); if (errors.code) setErrors({}); }}
      onInvitePassword={(v) => { setInvitePassword(v); if (errors.invitePassword) setErrors({}); }}
      onPasswordSignIn={passwordSignIn}
      onCreate={create}
      onView={setView}
    />
  );
}
