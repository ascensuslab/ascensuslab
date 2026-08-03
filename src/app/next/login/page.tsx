"use client";

// PREVIEW auth (Addendum 07): render wall + 620px form pane. The sign-in
// behavior is the legacy /login ported exactly — username-or-email resolved
// onto the internal domain, invite-only. At the flip this becomes /login and
// success lands on /.

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { resolveLoginEmail, USERNAME_RE } from "@/lib/auth";
import { AuthMark, AuthWall } from "@/components/auth/AuthChrome";

const SIGNUPS_ENABLED = process.env.NEXT_PUBLIC_SIGNUPS_ENABLED === "true";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deactivated = params.get("error") === "deactivated";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const raw = login.trim();
      if (!raw.includes("@") && !USERNAME_RE.test(raw.toLowerCase())) {
        throw new Error("usernames are 2–32 characters: lowercase letters, digits, . _ -");
      }
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: resolveLoginEmail(raw),
        password,
      });
      if (error) throw error;
      router.push("/next");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rs-auth">
      <AuthWall />
      <div className="rs-auth-pane">
        <AuthMark />
        <h1>Log in</h1>
        <p className="rs-auth-sub">Welcome back.</p>
        {deactivated && (
          <div className="rs-auth-err">
            <span>⚠</span>
            <span>This account has been deactivated — contact your admin.</span>
          </div>
        )}
        {error && (
          <div className="rs-auth-err">
            <span>⚠</span>
            <span>{error}</span>
          </div>
        )}
        <form onSubmit={submit}>
          <div className="rs-auth-f">
            <label htmlFor="login">Username or email</label>
            <input
              id="login"
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={login}
              onChange={(e) => setLogin(e.target.value)}
            />
          </div>
          <div className="rs-auth-f">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button className="rs-auth-go" disabled={busy}>
            {busy ? "…" : "Log in"}
          </button>
        </form>
        <div className="rs-auth-alt">
          {SIGNUPS_ENABLED ? (
            <>
              No account? <Link href="/next/signup">Create one</Link>
            </>
          ) : (
            <>Invite-only — accounts are provisioned by your admin.</>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPreview() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
