"use client";

// Invite-only (Phase F): sign-in is the only action. Accounts are provisioned
// by the admin — no signup, no OAuth. Clients log in with a real email or a
// bare username (resolved onto the internal domain).

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { resolveLoginEmail, USERNAME_RE } from "@/lib/auth";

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
        throw new Error(
          "usernames are 2–32 characters: lowercase letters, digits, . _ -",
        );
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
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>
          Realstagram<span className="brand-dot">·</span>studio
        </h1>
        <p className="auth-invite">Invite-only — accounts are provisioned by your admin.</p>

        <form onSubmit={submit} className="auth-form">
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
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button className="generate" disabled={busy}>
            {busy ? "…" : "Sign in"}
          </button>
        </form>

        {deactivated && (
          <p className="auth-error">
            This account has been deactivated — contact your admin.
          </p>
        )}
        {error && <p className="auth-error">{error}</p>}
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
