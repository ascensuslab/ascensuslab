// The invite's join page (SR2, 2026-12-15 — /join/<token>; docs/TEAM.md "Invites (SR2, 2026-12-15)"): the signed-out
// pages' frame (AuthView's AuthFrame — the strip, the mark, the column of underline fields), one of five states. PURE:
// every value and handler comes in as a prop (JoinPage holds the state and talks to POST /api/invites/accept), so the
// invites golden renders each to a string.
//   invalid    "This invite is no longer valid." (a token never made, a replaced link — Resend / Copy link — a cancel)
//   used       "This invite was already used." + Sign in
//   expired    "This invite has expired" · "Ask <inviter> to send you a new one."
//   new        "Join <team>" · "<inviter> invited you as a manager." — Email (the invite's, read only), Username,
//              Password, Repeat password, "Join the team"
//   existing   "Join <team>" · "<inviter> invited <email> as a manager." — Password, "Sign in and join", Forgot password
//              (→ /login?view=forgot)
// No password is ever shown or sent anywhere but the accept route. joinErrorsOf / joinCheckOf (JoinPage's) live here so the
// golden can read them (JoinPage imports auth.css).
import type { FormEvent } from "react";
import { AUTH_ERRORS, MIN_PASSWORD } from "@/components/auth/authCopy";
import { AuthFrame } from "@/components/auth/AuthView";
import { ACCOUNT_COPY, usernameOf } from "@/lib/accountProfile";
import { INVITE_COPY as C, type JoinState } from "@/lib/invites";

export type JoinField = "username" | "password" | "repeat" | "form";
export type JoinErrors = Partial<Record<JoinField, string>>;

export interface JoinViewProps {
  state: JoinState;
  username: string;
  password: string;
  repeat: string;
  errors: JoinErrors;
  busy: boolean;
  onUsername?: (v: string) => void;
  onPassword?: (v: string) => void;
  onRepeat?: (v: string) => void;
  onSubmit?: () => void;
}

/** (JoinPage) an answer's words → the field they belong under */
export function joinErrorsOf(status: number, error: string): JoinErrors {
  if (status === 401 || error === AUTH_ERRORS.needPassword || error === AUTH_ERRORS.shortPassword || error === C.weakPassword) return { password: error };
  if (error === AUTH_ERRORS.mismatch) return { repeat: error };
  if (error === ACCOUNT_COPY.taken || error === ACCOUNT_COPY.needUsername || error === ACCOUNT_COPY.badUsername) return { username: error };
  return { form: error };
}

/** the checks before the round trip (the server checks again) — the lines, or null */
export function joinCheckOf(kind: "new" | "existing", v: { username: string; password: string; repeat: string }): JoinErrors | null {
  if (kind === "new") {
    const u = usernameOf(v.username);
    if ("error" in u) return { username: u.error };
  }
  if (!v.password) return { password: AUTH_ERRORS.needPassword };
  if (kind === "new" && v.password.length < MIN_PASSWORD) return { password: AUTH_ERRORS.shortPassword };
  if (kind === "new" && v.password !== v.repeat) return { repeat: AUTH_ERRORS.mismatch };
  return null;
}

const errId = (f: JoinField) => `hl-join-err-${f}`;

function Err({ field, errors }: { field: JoinField; errors: JoinErrors }) {
  const line = errors[field];
  if (!line) return null;
  return (
    <p className="hl-auth-err" id={errId(field)} role="alert" data-join-error={field}>
      {line}
    </p>
  );
}

function Field({ field, label, type, value, placeholder, autoComplete, locked, readOnly, errors, onChange, autoFocus }: {
  field: Exclude<JoinField, "form"> | "email"; label: string; type: "email" | "password" | "text"; value: string; placeholder?: string;
  autoComplete: string; locked: boolean; readOnly?: boolean; errors: JoinErrors; onChange?: (v: string) => void; autoFocus?: boolean;
}) {
  const bad = field !== "email" && !!errors[field];
  return (
    <div className="hl-auth-fw">
      <label className="hl-auth-f">
        <span className="l">{label}</span>
        <input
          type={type}
          name={field}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          readOnly={locked || readOnly}
          autoFocus={autoFocus}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? errId(field as JoinField) : undefined}
          onChange={(e) => onChange?.(e.target.value)}
        />
      </label>
      {field !== "email" && <Err field={field} errors={errors} />}
    </div>
  );
}

function Title({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="hl-auth-t">
      <h1>{title}</h1>
      {sub ? <span>{sub}</span> : null}
    </div>
  );
}

const submit = (fn?: () => void) => (e: FormEvent) => {
  e.preventDefault();
  fn?.();
};

export function JoinView(p: JoinViewProps) {
  const s = p.state;
  const locked = p.busy;
  if (s.kind === "invalid" || s.kind === "offline") {
    return (
      <AuthFrame view="join">
        <div data-join={s.kind}>
          <Title title={s.kind === "invalid" ? C.invalid : AUTH_ERRORS.offline} />
        </div>
        <a className="hl-auth-lk" href="/login">
          {C.signIn}
        </a>
      </AuthFrame>
    );
  }
  if (s.kind === "used") {
    return (
      <AuthFrame view="join">
        <div data-join="used">
          <Title title={C.used} />
        </div>
        <a className="hl-auth-btn pri" href="/login" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          {C.signIn}
        </a>
      </AuthFrame>
    );
  }
  if (s.kind === "expired") {
    return (
      <AuthFrame view="join">
        <div data-join="expired">
          <Title title={C.expiredTitle} sub={C.expiredAsk(s.inviter)} />
        </div>
      </AuthFrame>
    );
  }
  const button = `hl-auth-btn pri${p.busy ? " busy" : ""}`;
  if (s.kind === "existing") {
    return (
      <AuthFrame view="join">
        <div data-join="existing" style={{ display: "contents" }}>
          <Title title={C.joinTitle(s.team)} sub={C.signInSub(s.inviter, s.email, s.role)} />
          <form className="hl-auth-form" method="post" noValidate onSubmit={submit(p.onSubmit)}>
            {/* the login, for the password manager (never shown) */}
            <input type="email" name="email" autoComplete="username" value={s.email} readOnly hidden />
            <Field field="password" label={C.password} type="password" value={p.password} placeholder={C.yourPassword} autoComplete="current-password"
              locked={locked} errors={p.errors} onChange={p.onPassword} autoFocus />
            <Err field="form" errors={p.errors} />
            <button type="submit" className={button} aria-disabled={locked || undefined} aria-busy={p.busy || undefined}>
              {C.signInJoin}
            </button>
          </form>
          <a className="hl-auth-lk" href="/login?view=forgot" data-join-forgot>
            {C.forgot}
          </a>
        </div>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame view="join">
      <div data-join="new" style={{ display: "contents" }}>
        <Title title={C.joinTitle(s.team)} sub={C.joinSub(s.inviter, s.role)} />
        <form className="hl-auth-form" method="post" noValidate onSubmit={submit(p.onSubmit)}>
          <Field field="email" label={C.email} type="email" value={s.email} autoComplete="username" locked={locked} readOnly errors={p.errors} />
          <Field field="username" label={C.username} type="text" value={p.username} autoComplete="nickname" locked={locked} errors={p.errors} onChange={p.onUsername} autoFocus />
          <Field field="password" label={C.password} type="password" value={p.password} placeholder={C.passwordPlaceholder} autoComplete="new-password"
            locked={locked} errors={p.errors} onChange={p.onPassword} />
          <Field field="repeat" label={C.repeat} type="password" value={p.repeat} placeholder={C.repeatPlaceholder} autoComplete="new-password"
            locked={locked} errors={p.errors} onChange={p.onRepeat} />
          <Err field="form" errors={p.errors} />
          <button type="submit" className={button} aria-disabled={locked || undefined} aria-busy={p.busy || undefined}>
            {C.join}
          </button>
        </form>
      </div>
    </AuthFrame>
  );
}
