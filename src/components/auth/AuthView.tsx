// The sign-in page's markup (slice U7, 2026-10-12): the three views of CHANGES §3 (signin · sent · invite) on the
// Hairline tokens, desktop (Login.dc.html, shot 11) and phone (P-Login*.dc.html, phone shots 01–03) from one tree —
// the layout switch is CSS (src/components/auth/auth.css, ≤ 700 px). Pure: every value and handler comes in as a prop
// (AuthPage holds the state and talks to the auth service), so the login golden renders it to a string.
//
// Real forms where the prototype has none (u7 BRIEF §3): the link path and the password path are two <form>s, so Enter
// in Email sends the link and Enter in Password signs in with it; invite is one form. While a request is going its
// button's text dims and every input locks (readOnly — the look stays), no spinner (BRIEF-COMMON rule 6).

import type { FormEvent, ReactNode } from "react";
import { AUTH_COPY, AUTH_ERRORS, type AuthErrors, type AuthField, type AuthView as View } from "@/components/auth/authCopy";
import { AuthAmbient, AuthSplash, AuthWordmark } from "@/components/auth/AuthChrome";

export type AuthBusy = null | "link" | "password" | "invite" | "resend";

export interface AuthViewProps {
  view: View;
  email: string;
  password: string;
  code: string;
  invitePassword: string;
  /** the address the last link went to (the sent view's ink) */
  sentTo: string;
  errors: AuthErrors;
  busy: AuthBusy;
  /** "Send it again" is waiting out its cooldown (the button reads "Sent") */
  cooling: boolean;
  onEmail?: (v: string) => void;
  onPassword?: (v: string) => void;
  onCode?: (v: string) => void;
  onInvitePassword?: (v: string) => void;
  onSendLink?: () => void;
  onPasswordSignIn?: () => void;
  onCreate?: () => void;
  onResend?: () => void;
  onView?: (v: View) => void;
}

const C = AUTH_COPY;
const errId = (f: AuthField) => `hl-auth-err-${f}`;

/** One line under a field, in --m-red; `extra` = a trailing text button (the wrong-password line's "Use a link instead"). */
function ErrLine({ field, errors, extra }: { field: AuthField; errors: AuthErrors; extra?: ReactNode }) {
  const line = errors[field];
  if (!line) return null;
  return (
    <p className="hl-auth-err" id={errId(field)} role="alert">
      {line}
      {extra}
    </p>
  );
}

/** A label wrapping its text and its input (CHANGES §3 "Field"), and the field's error line under it. */
function Field({
  field, label, hint, type, value, placeholder, autoComplete, mono, locked, errors, onChange, extra, autoFocus,
}: {
  field: AuthField; label: string; hint?: string; type: "email" | "password" | "text"; value: string; placeholder: string;
  autoComplete: string; mono?: boolean; locked: boolean; errors: AuthErrors; onChange?: (v: string) => void;
  extra?: ReactNode; autoFocus?: boolean;
}) {
  const bad = !!errors[field];
  return (
    <div className="hl-auth-fw">
      <label className="hl-auth-f">
        <span className="l">
          {label}
          {hint && <span className="h"> {hint}</span>}
        </span>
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
      <ErrLine field={field} errors={errors} extra={extra} />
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
      {/* the link path first (CHANGES §3 "States": Email + the primary), then "or", then the password path */}
      <form className="hl-auth-form" method="post" noValidate onSubmit={submit(p.onSendLink)}>
        <Field field="email" label={C.signin.emailLabel} type="email" value={p.email} placeholder={C.signin.emailPlaceholder}
          autoComplete="username" locked={locked} errors={p.errors} onChange={p.onEmail} />
        <button type="submit" className={`hl-auth-btn pri${p.busy === "link" ? " busy" : ""}`} aria-disabled={locked || undefined} aria-busy={p.busy === "link" || undefined}>
          {C.signin.sendLink}
        </button>
      </form>
      <div className="hl-auth-or">
        <span />
        {C.signin.or}
        <span />
      </div>
      <form className="hl-auth-form" method="post" noValidate onSubmit={submit(p.onPasswordSignIn)}>
        {/* the account's name in the password's own form, for password managers (Chrome: "Password forms should have
            (optionally hidden) username fields") — the visible Email field is the link form's */}
        <input type="email" name="username" autoComplete="username" value={p.email} readOnly hidden />
        <Field field="password" label={C.signin.passwordLabel} type="password" value={p.password}
          placeholder={C.signin.passwordPlaceholder} autoComplete="current-password" locked={locked} errors={p.errors}
          onChange={p.onPassword}
          extra={p.errors.password === AUTH_ERRORS.wrongPassword ? (
            // forgot password = the link path (u7 BRIEF §3)
            <button type="button" className="hl-auth-errbtn" onClick={p.onSendLink} aria-disabled={locked || undefined}>{AUTH_ERRORS.useLink}</button>
          ) : undefined} />
        <button type="submit" className={`hl-auth-btn sec${p.busy === "password" ? " busy" : ""}`} aria-disabled={locked || undefined} aria-busy={p.busy === "password" || undefined}>
          {C.signin.withPassword}
        </button>
      </form>
      <Switch text={C.signin.switchText} button={C.signin.switchButton} onClick={() => p.onView?.("invite")} locked={locked} />
    </>
  );
}

function Sent(p: AuthViewProps) {
  const locked = p.busy !== null;
  return (
    <>
      <span className="hl-auth-tile" aria-hidden>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <path d="M3.5 6h17v12h-17z M3.5 6l8.5 7 8.5-7" />
        </svg>
      </span>
      <h1 className="hl-auth-h">{C.sent.title}</h1>
      <p className="hl-auth-body">
        {C.sent.bodyBefore}
        <span className="to">{p.sentTo}</span>
        {C.sent.bodyAfter}
      </p>
      <div className="hl-auth-row">
        <button type="button" className={`hl-auth-btn sec${p.busy === "resend" ? " busy" : ""}`} onClick={p.onResend}
          aria-disabled={locked || p.cooling || undefined} aria-busy={p.busy === "resend" || undefined}>
          {p.cooling ? C.sent.againWaiting : C.sent.again}
        </button>
        <button type="button" className="hl-auth-btn sec" onClick={() => p.onView?.("signin")} aria-disabled={locked || undefined}>
          {C.sent.usePassword}
        </button>
      </div>
      <ErrLine field="sent" errors={p.errors} />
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
        <Field field="invitePassword" label={C.invite.passwordLabel} hint={C.invite.passwordOptional} type="password"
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
            {p.view === "sent" && <Sent {...p} />}
            {p.view === "invite" && <Invite {...p} />}
          </div>
        </section>
      </main>
    </div>
  );
}
