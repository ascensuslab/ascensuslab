// The sign-in page's markup (slice U7, 2026-10-12; Daniel 2026-10-13: email + password only, no sign-in link): the two
// views (signin · invite) on the Hairline tokens, desktop (Login.dc.html, shot 11) and phone (P-Login*.dc.html) from one
// tree — the layout switch is CSS (src/components/auth/auth.css, ≤ 700 px). Pure: every value and handler comes in as a
// prop (AuthPage holds the state and talks to the auth service), so the login golden renders it to a string.
//
// Real forms where the prototype has none (u7 BRIEF §3): sign in is one <form> (Enter in either field signs in), invite
// is one form. While a request is going its button's text dims and every input locks (readOnly — the look stays), no
// spinner (BRIEF-COMMON rule 6).

import type { FormEvent } from "react";
import { AUTH_COPY, type AuthErrors, type AuthField, type AuthView as View } from "@/components/auth/authCopy";
import { AuthAmbient, AuthSplash, AuthWordmark } from "@/components/auth/AuthChrome";

export type AuthBusy = null | "password" | "invite";

export interface AuthViewProps {
  view: View;
  email: string;
  password: string;
  code: string;
  invitePassword: string;
  errors: AuthErrors;
  busy: AuthBusy;
  onEmail?: (v: string) => void;
  onPassword?: (v: string) => void;
  onCode?: (v: string) => void;
  onInvitePassword?: (v: string) => void;
  onPasswordSignIn?: () => void;
  onCreate?: () => void;
  onView?: (v: View) => void;
}

const C = AUTH_COPY;
const errId = (f: AuthField) => `hl-auth-err-${f}`;

/** One line under a field, in --m-red. */
function ErrLine({ field, errors }: { field: AuthField; errors: AuthErrors }) {
  const line = errors[field];
  if (!line) return null;
  return (
    <p className="hl-auth-err" id={errId(field)} role="alert">
      {line}
    </p>
  );
}

/** A label wrapping its text and its input (CHANGES §3 "Field"), and the field's error line under it. */
function Field({
  field, label, type, value, placeholder, autoComplete, mono, locked, errors, onChange, autoFocus,
}: {
  field: AuthField; label: string; type: "email" | "password" | "text"; value: string; placeholder: string;
  autoComplete: string; mono?: boolean; locked: boolean; errors: AuthErrors; onChange?: (v: string) => void;
  autoFocus?: boolean;
}) {
  const bad = !!errors[field];
  return (
    <div className="hl-auth-fw">
      <label className="hl-auth-f">
        <span className="l">{label}</span>
        <input
          type={type}
          name={field}
          className={mono ? "mono" : undefined}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoCapitalize={type === "password" ? undefined : "none"}
          spellCheck={false}
          readOnly={locked}
          autoFocus={autoFocus}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? errId(field) : undefined}
          onChange={(e) => onChange?.(e.target.value)}
        />
      </label>
      <ErrLine field={field} errors={errors} />
    </div>
  );
}

// method="post": a submit before hydration (a slow first load) posts to /login instead of a GET that would put the
// email — or the password — in the URL; once hydrated, onSubmit prevents it and the page talks to the auth service.
const submit = (fn?: () => void) => (e: FormEvent) => {
  e.preventDefault();
  fn?.();
};

/** The switch line (CHANGES §3 "Switch line"): mute text + an ink text button. */
function Switch({ text, button, onClick, locked }: { text: string; button: string; onClick?: () => void; locked: boolean }) {
  return (
    <div className="hl-auth-sw">
      {text}
      <button type="button" onClick={onClick} aria-disabled={locked || undefined}>
        {button}
      </button>
    </div>
  );
}

function Title({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="hl-auth-t">
      <h1>{title}</h1>
      <span>{sub}</span>
    </div>
  );
}

function SignIn(p: AuthViewProps) {
  const locked = p.busy !== null;
  return (
    <>
      <Title title={C.signin.title} sub={C.signin.sub} />
      <form className="hl-auth-form" method="post" noValidate onSubmit={submit(p.onPasswordSignIn)}>
        <Field field="email" label={C.signin.emailLabel} type="email" value={p.email} placeholder={C.signin.emailPlaceholder}
          autoComplete="username" locked={locked} errors={p.errors} onChange={p.onEmail} />
        <Field field="password" label={C.signin.passwordLabel} type="password" value={p.password}
          placeholder={C.signin.passwordPlaceholder} autoComplete="current-password" locked={locked} errors={p.errors}
          onChange={p.onPassword} />
        <button type="submit" className={`hl-auth-btn pri${p.busy === "password" ? " busy" : ""}`} aria-disabled={locked || undefined} aria-busy={p.busy === "password" || undefined}>
          {C.signin.button}
        </button>
      </form>
      <Switch text={C.signin.switchText} button={C.signin.switchButton} onClick={() => p.onView?.("invite")} locked={locked} />
    </>
  );
}

function Invite(p: AuthViewProps) {
  const locked = p.busy !== null;
  return (
    <>
      <Title title={C.invite.title} sub={C.invite.sub} />
      <form className="hl-auth-form" method="post" noValidate onSubmit={submit(p.onCreate)}>
        <Field field="code" label={C.invite.codeLabel} type="text" value={p.code} placeholder={C.invite.codePlaceholder}
          autoComplete="off" mono locked={locked} errors={p.errors} onChange={p.onCode} />
        <Field field="inviteEmail" label={C.invite.emailLabel} type="email" value={p.email} placeholder={C.invite.emailPlaceholder}
          autoComplete="email" locked={locked} errors={p.errors} onChange={p.onEmail} />
        <Field field="invitePassword" label={C.invite.passwordLabel} type="password"
          value={p.invitePassword} placeholder={C.invite.passwordPlaceholder} autoComplete="new-password" locked={locked}
          errors={p.errors} onChange={p.onInvitePassword} />
        <button type="submit" className={`hl-auth-btn pri create${p.busy === "invite" ? " busy" : ""}`} aria-disabled={locked || undefined} aria-busy={p.busy === "invite" || undefined}>
          {C.invite.create}
        </button>
      </form>
      <Switch text={C.invite.switchText} button={C.invite.switchButton} onClick={() => p.onView?.("signin")} locked={locked} />
    </>
  );
}

export default function AuthView(p: AuthViewProps) {
  return (
    <div className="hl-auth" data-view={p.view}>
      <AuthAmbient />
      <main className="hl-auth-page">
        {/* desktop: the left side; phone: the band on top with the wordmark on its faded edge */}
        <div className="hl-auth-band">
          <AuthSplash />
          <div className="hl-auth-mk-p">
            <AuthWordmark />
          </div>
        </div>
        {/* desktop: the right glass panel, the wordmark at 40 / 28; phone: the form column on the veil */}
        <section className="hl-auth-panel">
          <div className="hl-auth-mk-d">
            <AuthWordmark />
          </div>
          <div className="hl-auth-col">
            {p.view === "signin" && <SignIn {...p} />}
            {p.view === "invite" && <Invite {...p} />}
          </div>
        </section>
      </main>
    </div>
  );
}
