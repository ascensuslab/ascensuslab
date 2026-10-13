"use client";

// The sign-in page (slice U7, 2026-10-12; CHANGES §3 "Behaviour" made real — u7 BRIEF §2–§4): the state and the auth
// calls behind AuthView. One page for both paths; the view lives in the URL (`/login`, `/login?view=invite`; `/signup`
// redirects here); "sent" is a result, never a URL.
//   signin  "Email me a sign-in link" → signInWithOtp (shouldCreateUser: false — invite only) → sent;
//           "Sign in with password" → signInWithPassword → /feed (signed in lands on the Feed, Flow.dc.html)
//   sent    "Send it again" → the same link again, then "Sent" for 30 s; "Use a password" → signin
//   invite  "Create account" → POST /auth/invite (the code checked + the account made server-side) → the link → sent
// The emailed link opens /auth/callback?next=/feed (the PKCE code exchanged for the session there); a failed or expired
// link comes back here as ?error=link and shows its line under Email.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { resolveLoginEmail, USERNAME_RE } from "@/lib/auth";
import AuthView, { type AuthBusy } from "@/components/auth/AuthView";
import {
  AUTH_ERRORS, MIN_PASSWORD, RESEND_COOLDOWN_S, authErrorLine, errorField, landingError, looksLikeEmail, viewFromParam,
  type AuthErrors, type AuthFailure, type AuthView as View,
} from "@/components/auth/authCopy";
import "@/components/auth/auth.css";

type Path = "link" | "password" | "invite" | "resend";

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
  // the view: the URL's (signin / invite) unless a send just showed "sent" — a result, never a URL
  const urlView = viewFromParam(params.get("view"));
  const [sentView, setSentView] = useState(false);
  const view: View = sentView ? "sent" : urlView;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // an invite link may carry its code (/login?view=invite&invite=…, CHANGES §3 "Open": "an invite link that prefills")
  const [code, setCode] = useState(() => params.get("invite") ?? "");
  const [invitePassword, setInvitePassword] = useState("");
  const [sentTo, setSentTo] = useState("");
  // the landing line from the query (the callback's ?error=link, ?error=deactivated, the service's ?error_code=)
  const [errors, setErrors] = useState<AuthErrors>(() => {
    const line = landingError(new URLSearchParams(params.toString()));
    return line ? { email: line } : {};
  });
  const [busy, setBusy] = useState<AuthBusy>(null);
  const [cooling, setCooling] = useState(false);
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

  // "Send it again" waits RESEND_COOLDOWN_S after a send, reading "Sent" meanwhile (u7 BRIEF §2)
  useEffect(() => {
    if (!cooling) return;
    const t = window.setTimeout(() => setCooling(false), RESEND_COOLDOWN_S * 1000);
    return () => window.clearTimeout(t);
  }, [cooling]);

  const setView = useCallback((v: View) => {
    setErrors({});
    setSentView(v === "sent");
    if (v === "sent") return;
    // the URL holds the view; Next's useSearchParams follows history.pushState, so urlView updates with it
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

  /** The emailed link: invite only (no account → "Invite only."), back through the callback onto the Feed. */
  async function emailLink(to: string) {
    const { error } = await createClient().auth.signInWithOtp({
      email: to,
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback?next=/feed` },
    });
    if (error) throw error;
    setSentTo(to);
    setCooling(true);
  }

  function sendLink() {
    const to = addressOf(email);
    if (!to) return setErrors({ email: email.trim() ? AUTH_ERRORS.badEmail : AUTH_ERRORS.needEmail });
    void run("link", async () => {
      await emailLink(to);
      setView("sent");
    });
  }

  function passwordSignIn() {
    const to = addressOf(email);
    if (!to) return setErrors({ email: email.trim() ? AUTH_ERRORS.badEmail : AUTH_ERRORS.needEmail });
    if (!password) return setErrors({ password: AUTH_ERRORS.needPassword });
    void run("password", async () => {
      const { error } = await createClient().auth.signInWithPassword({ email: to, password });
      if (error) throw error;
      router.push("/feed");
      router.refresh();
    });
  }

  function resend() {
    if (!sentTo || cooling) return;
    void run("resend", () => emailLink(sentTo));
  }

  function create() {
    const c = code.trim();
    if (!c) return setErrors({ code: AUTH_ERRORS.needCode });
    const to = email.trim();
    if (!to) return setErrors({ inviteEmail: AUTH_ERRORS.needEmail });
    if (!looksLikeEmail(to)) return setErrors({ inviteEmail: AUTH_ERRORS.badEmail });
    if (invitePassword && invitePassword.length < MIN_PASSWORD) return setErrors({ invitePassword: AUTH_ERRORS.shortPassword });
    void run("invite", async () => {
      const res = await fetch("/auth/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: c, email: to, password: invitePassword || undefined }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw { code: body.error ?? null, message: body.message ?? null, status: res.status } satisfies AuthFailure;
      }
      // the account exists now: the sign-in link, then "Check your email" (CHANGES §3 "Decisions")
      await emailLink(to);
      setInvitePassword("");
      setView("sent");
    });
  }

  return (
    <AuthView
      view={view}
      email={email}
      password={password}
      code={code}
      invitePassword={invitePassword}
      sentTo={sentTo}
      errors={errors}
      busy={busy}
      cooling={cooling}
      onEmail={(v) => { setEmail(v); if (errors.email || errors.inviteEmail) setErrors({}); }}
      onPassword={(v) => { setPassword(v); if (errors.password) setErrors({}); }}
      onCode={(v) => { setCode(v); if (errors.code) setErrors({}); }}
      onInvitePassword={(v) => { setInvitePassword(v); if (errors.invitePassword) setErrors({}); }}
      onSendLink={sendLink}
      onPasswordSignIn={passwordSignIn}
      onCreate={create}
      onResend={resend}
      onView={setView}
    />
  );
}
