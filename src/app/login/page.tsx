"use client";

// Login (Stone, REDESIGN_2026-09 §3): grayscale render wall + a 340 px form column.
// Username-or-email resolved onto the internal domain, invite-only; success lands on /.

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
      router.push("/");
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
        <div className="rs-auth-form">
          <AuthMark />
          <h1>Log in</h1>
          <p className="rs-auth-sub">Welcome back.</p>
          {deactivated && (
            <div className="rs-note err">
              <span>⚠</span>
              <span>This account is deactivated — ask your admin to restore it.</span>
            </div>
          )}
          {error && (
            <div className="rs-note err">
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
            <button className="rs-btn block rs-auth-go" disabled={busy}>
              {busy ? "…" : "Log in"}
            </button>
          </form>
          {SIGNUPS_ENABLED ? (
            <p className="rs-auth-alt">
              No account? <Link href="/signup">Create one</Link>
            </p>
          ) : (
            <p className="rs-auth-foot">Invite-only. Accounts are set up by your admin.</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
