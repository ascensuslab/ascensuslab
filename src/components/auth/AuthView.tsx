// The signed-out pages' markup (slice U7, 2026-10-12; Daniel 2026-10-13: email + password only, no sign-in link) on the
// Hairline tokens, desktop and phone from one tree — the layout switch is CSS (src/components/auth/auth.css, ≤ 700 px).
// AU1 (2026-11-08 — the sign-in screens as the inside, the mono field): the strip, the mark large, then the column of
// underline fields (AuthChrome.tsx has the chrome); the sign-in view has no title (the mark is its h1) — the other views keep
// a short title + sub under the mark. Pure: every value and handler comes in as a prop (AuthPage / PasswordPage /
// AuthConfirm hold the state and talk to the auth service), so the login golden renders each to a string.
//   AuthView      /login: signin (+ EM1's "Forgot your password?" — AU1: under the button, centred) · forgot (the recovery email)
//   PasswordView  EM1: /welcome (an invited person: their name + a password, or Later; EM2 `sent` — the first sign-in with a
//                 first password: the sub says the "choose your password" email went) · /reset (a new password)
//   ConfirmView   EM1: /auth/confirm (the moment an emailed link's session is set)
// U7's "Create your account" view (an invite code) is gone (EM1 — people join by an emailed invite).
//
// Real forms where the prototype has none (u7 BRIEF §3): each view is one <form> (Enter in any field submits). While a
// request is going its button's text dims and every input locks (readOnly — the look stays), no spinner (BRIEF-COMMON
// rule 6).

import type { FormEvent, ReactNode } from "react";
import { AUTH_COPY, type AuthErrors, type AuthField, type AuthView as View } from "@/components/auth/authCopy";
import { AuthAmbient, AuthLogo, AuthStrip } from "@/components/auth/AuthChrome";

export type AuthBusy = null | "password" | "forgot";

export interface AuthViewProps {
  view: View;
  email: string;
  password: string;
  errors: AuthErrors;
  busy: AuthBusy;
  /** EM1: the recovery email was asked for (the neutral line shows) */
  sent?: boolean;
  onEmail?: (v: string) => void;
  onPassword?: (v: string) => void;
  onPasswordSignIn?: () => void;
  onForgot?: () => void;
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

/** A label wrapping its text and its input — AU1: an underline row (the label small caps, the value on the line, no box) —
 *  the field's error line under it, then `after` (EM1: the forgot view's "sent" line under its field). */
function Field({
  field, label, type, value, placeholder, autoComplete, locked, errors, onChange, autoFocus, after,
}: {
  field: AuthField; label: string; type: "email" | "password" | "text"; value: string; placeholder: string;
  autoComplete: string; locked: boolean; errors: AuthErrors; onChange?: (v: string) => void;
  autoFocus?: boolean; after?: ReactNode;
}) {
  const bad = !!errors[field];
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
          autoCapitalize={type === "password" ? undefined : field === "name" ? "words" : "none"}
          spellCheck={false}
          readOnly={locked}
          autoFocus={autoFocus}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? errId(field) : undefined}
          onChange={(e) => onChange?.(e.target.value)}
        />
      </label>
      <ErrLine field={field} errors={errors} />
      {after}
    </div>
  );
}

// method="post": a submit before hydration (a slow first load) posts to the page instead of a GET that would put the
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

/** sign in — LG1 (2026-11-05): the first field is the LOGIN (an email or a name — "Login", "you@example.com or your name";
 *  the server resolves a name); `email` stays its prop and field name (the password manager's username). AU1 (2026-11-08 —
 *  say less): no title, no "Invite only." (the mark above is the title; AUTH_COPY.signin.title / sub stay as constants, not
 *  rendered); "Forgot your password?" leaves the password's block for the column's last row, under Sign in, centred. */
function SignIn(p: AuthViewProps) {
  const locked = p.busy !== null;
  return (
    <>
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
      <button type="button" className="hl-auth-lk" onClick={() => p.onView?.("forgot")} aria-disabled={locked || undefined} data-auth-forgot>
        {C.signin.forgot}
      </button>
    </>
  );
}

/** EM1: the recovery email — one field (LG1: the login — an email or a name; the server resolves it as sign in does), the
 *  neutral line once asked for, the way back to sign in */
function Forgot(p: AuthViewProps) {
  const locked = p.busy !== null;
  return (
    <>
      <Title title={C.forgot.title} sub={C.forgot.sub} />
      <form className="hl-auth-form" method="post" noValidate onSubmit={submit(p.onForgot)}>
        <Field field="email" label={C.forgot.emailLabel} type="email" value={p.email} placeholder={C.forgot.emailPlaceholder}
          autoComplete="username" locked={locked} errors={p.errors} onChange={p.onEmail}
          after={p.sent ? <p className="hl-auth-ok" role="status" data-auth-sent>{C.forgot.sent}</p> : null} />
        <button type="submit" className={`hl-auth-btn pri${p.busy === "forgot" ? " busy" : ""}`} aria-disabled={locked || undefined} aria-busy={p.busy === "forgot" || undefined}>
          {C.forgot.button}
        </button>
      </form>
      <Switch text={C.forgot.switchText} button={C.forgot.switchButton} onClick={() => p.onView?.("signin")} locked={locked} />
    </>
  );
}

/** The chrome every signed-out page shares (AU1): the mono field, the strip, and <main> — the page's scroller — holding the
 *  stack: the mark large, then the column. Desktop: the stack in the middle of the window; phone: anchored to the bottom
 *  (the keyboard pushes the page: <main> scrolls). `logoIsTitle`: sign in, where the mark is the page's h1. */
function AuthFrame({ view, logoIsTitle = false, children }: { view: string; logoIsTitle?: boolean; children: ReactNode }) {
  return (
    <div className="hl-auth" data-view={view}>
      <AuthAmbient />
      <AuthStrip />
      <main className="hl-auth-page">
        <div className="hl-auth-in">
          <div className="hl-auth-stack">
            <AuthLogo title={logoIsTitle} />
            <div className="hl-auth-col">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function AuthView(p: AuthViewProps) {
  return (
    <AuthFrame view={p.view} logoIsTitle={p.view === "signin"}>
      {p.view === "signin" && <SignIn {...p} />}
      {p.view === "forgot" && <Forgot {...p} />}
    </AuthFrame>
  );
}

// ── EM1: /welcome and /reset ─────────────────────────────────────────────────────────────────────────────────────────
export interface PasswordViewProps {
  mode: "welcome" | "reset";
  /** the signed-in login (the password manager's username; /reset names it) */
  email: string;
  /** EM2 /welcome?sent=1: the "choose your password" email was sent to `email` (the sub says so) */
  sent?: boolean;
  /** /welcome: the name, prefilled from the invite */
  name: string;
  password: string;
  repeat: string;
  errors: AuthErrors;
  busy: boolean;
  onName?: (v: string) => void;
  onPassword?: (v: string) => void;
  onRepeat?: (v: string) => void;
  onSave?: () => void;
  /** /welcome: skip (the password can be set later through "Forgot your password?") */
  onLater?: () => void;
}

export function PasswordView(p: PasswordViewProps) {
  const welcome = p.mode === "welcome";
  const W = C.welcome;
  const R = C.reset;
  const locked = p.busy;
  return (
    <AuthFrame view={p.mode}>
      <Title title={welcome ? W.title : R.title} sub={welcome ? (p.sent && p.email ? W.sentSub(p.email) : W.sub) : p.email ? R.subFor(p.email) : R.sub} />
      <form className="hl-auth-form" method="post" noValidate onSubmit={submit(p.onSave)}>
        {/* the login, for the password manager to save the new password under (never shown) */}
        <input type="email" name="username" autoComplete="username" value={p.email} readOnly hidden />
        {welcome && (
          <Field field="name" label={W.nameLabel} type="text" value={p.name} placeholder={W.namePlaceholder} autoComplete="name"
            locked={locked} errors={p.errors} onChange={p.onName} />
        )}
        <Field field="newPassword" label={welcome ? W.passwordLabel : R.passwordLabel} type="password" value={p.password}
          placeholder={welcome ? W.passwordPlaceholder : R.passwordPlaceholder} autoComplete="new-password" locked={locked}
          errors={p.errors} onChange={p.onPassword} autoFocus={!welcome} />
        <Field field="repeatPassword" label={welcome ? W.repeatLabel : R.repeatLabel} type="password" value={p.repeat}
          placeholder={welcome ? W.passwordPlaceholder : R.passwordPlaceholder} autoComplete="new-password" locked={locked}
          errors={p.errors} onChange={p.onRepeat} />
        <button type="submit" className={`hl-auth-btn pri create${p.busy ? " busy" : ""}`} aria-disabled={locked || undefined} aria-busy={p.busy || undefined}>
          {welcome ? W.button : R.button}
        </button>
      </form>
      {welcome && (
        <button type="button" className="hl-auth-btn sec" onClick={p.onLater} aria-disabled={locked || undefined} data-auth-later>
          {W.later}
        </button>
      )}
    </AuthFrame>
  );
}

/** EM1: /auth/confirm — the title alone while the emailed link's session is set (then the page it opens) */
export function ConfirmView() {
  return (
    <AuthFrame view="confirm">
      <Title title={C.confirm.title} sub={C.confirm.sub} />
    </AuthFrame>
  );
}
