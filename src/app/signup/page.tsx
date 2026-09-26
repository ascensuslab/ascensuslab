"use client";

// Signup (Addendum 07, Stone chrome since REDESIGN_2026-09 §3): shipped gated. While
// NEXT_PUBLIC_SIGNUPS_ENABLED is unset the form is replaced by the invite-only
// note — the product stays invite-only until Daniel opens signups (and runs the
// grant trigger SQL). Flipping the env var lights up the real form.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthMark, AuthWall } from "@/components/auth/AuthChrome";

const SIGNUPS_ENABLED = process.env.NEXT_PUBLIC_SIGNUPS_ENABLED === "true";

function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { display_name: name.trim() } },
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
    <>
      <div className="rs-auth-grant">
        <span className="n">1,000</span>
        <span className="l">free credits to start — 10 images, no card required.</span>
      </div>
      {error && (
        <div className="rs-note err">
          <span>⚠</span>
          <span>{error}</span>
        </div>
      )}
      <form onSubmit={submit}>
        <div className="rs-auth-f">
          <label htmlFor="name">Name</label>
          <input
            id="name"
            type="text"
            required
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="rs-auth-f">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="rs-auth-f">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <span className="rs-auth-legal">Minimum 8 characters.</span>
        </div>
        <button className="rs-btn block rs-auth-go" disabled={busy}>
          {busy ? "…" : "Create account"}
        </button>
      </form>
      <p className="rs-auth-alt">
        Already have an account? <Link href="/login">Log in</Link>
      </p>
      <p className="rs-auth-legal">
        By creating an account you agree to the Terms of Service and Privacy Policy.
      </p>
    </>
  );
}

export default function SignupPage() {
  return (
    <div className="rs-auth">
      <AuthWall />
      <div className="rs-auth-pane">
        <div className="rs-auth-form">
          <AuthMark />
          <h1>Create your account</h1>
          <p className="rs-auth-sub">
            {SIGNUPS_ENABLED
              ? "Start generating in under a minute."
              : "Signups are not open yet."}
          </p>
          {SIGNUPS_ENABLED ? (
            <SignupForm />
          ) : (
            <>
              <div className="rs-auth-grant">
                <span className="l">
                  Realstagram is currently invite-only — accounts are provisioned
                  by your admin. Ask for an invite, then log in.
                </span>
              </div>
              <p className="rs-auth-alt">
                Have an account? <Link href="/login">Log in</Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
