"use client";
// The invite's join page's state (SR2 — /join/<token>; the markup is JoinView.tsx). The server read the invite by the
// token's hash and hands the state in; this holds the fields and sends POST /api/invites/accept { token, username?,
// password, repeat? }. On { ok, next } the browser LOADS `next` (a full load: the new session's cookies, the team's
// identity). The refusals land under their field: a wrong password and the password rules under Password, a taken or
// bad username under Username, anything else under the button. A "used" / "expired" / "invalid" answer (another tab
// took it, an owner cancelled it meanwhile) swaps the page to that state.
import "@/components/auth/auth.css";
import { useState } from "react";
import { AUTH_ERRORS } from "@/components/auth/authCopy";
import { JoinView, joinCheckOf, joinErrorsOf, type JoinErrors } from "@/components/auth/JoinView";
import { INVITE_COPY, type JoinState } from "@/lib/invites";

export function JoinPage({ token, state: first }: { token: string; state: JoinState }) {
  const [state, setState] = useState<JoinState>(first);
  const [username, setUsername] = useState(first.kind === "new" ? first.username : "");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errors, setErrors] = useState<JoinErrors>({});
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (busy || (state.kind !== "new" && state.kind !== "existing")) return;
    const check = joinCheckOf(state.kind, { username, password, repeat });
    if (check) return setErrors(check);
    setErrors({});
    setBusy(true);
    try {
      const body = state.kind === "new" ? { token, username: username.trim().toLowerCase(), password, repeat } : { token, password };
      const res = await fetch("/api/invites/accept", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const out = (await res.json().catch(() => ({}))) as { ok?: boolean; next?: string; error?: string };
      if (res.ok && out.ok) {
        window.location.assign(typeof out.next === "string" && out.next.startsWith("/") && !out.next.startsWith("//") ? out.next : "/");
        return;
      }
      const words = out.error || AUTH_ERRORS.offline;
      if (words === INVITE_COPY.used) setState({ kind: "used" });
      else if (words === INVITE_COPY.invalid) setState({ kind: "invalid" });
      else if (res.status === 410) setState({ kind: "expired", inviter: state.inviter });
      else setErrors(joinErrorsOf(res.status, words));
    } catch {
      setErrors({ form: AUTH_ERRORS.offline });
    }
    setBusy(false);
  };

  return (
    <JoinView
      state={state}
      username={username}
      password={password}
      repeat={repeat}
      errors={errors}
      busy={busy}
      onUsername={setUsername}
      onPassword={setPassword}
      onRepeat={setRepeat}
      onSubmit={() => void send()}
    />
  );
}
