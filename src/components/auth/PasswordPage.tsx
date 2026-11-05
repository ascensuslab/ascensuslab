"use client";

// EM1 (2026-11-05 — docs/TEAM.md "Emails (EM1)"): /welcome and /reset — the state and the one auth call behind
// PasswordView. Both are signed in already (the emailed link made the session: /auth/callback or /auth/confirm); the
// middleware sends anyone without a session to /login.
//   welcome  an invited person: their name (the invite's, editable) + a password → updateUser({ password, data:
//            { display_name } }) → the Feed. "Later" → the Feed (the password can be set any time through "Forgot your
//            password?" on /login). The team already knows them by the name the owner typed (the seat, written at invite).
//            EM2: /welcome?sent=1 — the first sign-in with a first password; the "choose your password" email went
//            (`sent`: the sub names the address); setting it right here works the same.
//   reset    the recovery link's session: a new password → updateUser({ password }) → the Feed.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PasswordView } from "@/components/auth/AuthView";
import { authErrorLine, errorField, newPasswordLine, welcomeNameOf, type AuthErrors, type AuthFailure } from "@/components/auth/authCopy";
import "@/components/auth/auth.css";

const asFailure = (e: unknown): AuthFailure =>
  e && typeof e === "object"
    ? { code: (e as { code?: string }).code ?? null, message: (e as { message?: string }).message ?? null, status: (e as { status?: number }).status ?? null }
    : { message: String(e) };

export default function PasswordPage({ mode, email, name: initialName = "", sent = false }: { mode: "welcome" | "reset"; email: string; name?: string; sent?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errors, setErrors] = useState<AuthErrors>({});
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const toFeed = () => {
    router.push("/feed");
    router.refresh();
  };

  function save() {
    if (busyRef.current) return;
    let displayName: string | null = null;
    if (mode === "welcome") {
      const n = welcomeNameOf(name);
      if ("line" in n) return setErrors({ [errorField(mode, n.line)]: n.line });
      displayName = n.name;
    }
    const line = newPasswordLine(password, repeat);
    if (line) return setErrors({ [errorField(mode, line)]: line });
    busyRef.current = true;
    setBusy(true);
    setErrors({});
    void (async () => {
      try {
        const { error } = await createClient().auth.updateUser(displayName ? { password, data: { display_name: displayName } } : { password });
        if (error) throw error;
        toFeed();
      } catch (e) {
        const l = authErrorLine(asFailure(e));
        setErrors({ [errorField(mode, l)]: l });
        busyRef.current = false;
        setBusy(false);
      }
    })();
  }

  return (
    <PasswordView
      mode={mode}
      email={email}
      sent={sent}
      name={name}
      password={password}
      repeat={repeat}
      errors={errors}
      busy={busy}
      onName={(v) => { setName(v); if (errors.name) setErrors({}); }}
      onPassword={(v) => { setPassword(v); if (errors.newPassword || errors.repeatPassword) setErrors({}); }}
      onRepeat={(v) => { setRepeat(v); if (errors.repeatPassword) setErrors({}); }}
      onSave={save}
      onLater={() => { if (!busyRef.current) toFeed(); }}
    />
  );
}
