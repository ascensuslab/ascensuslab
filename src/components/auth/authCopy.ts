// Sign in · Forgot password · Welcome · Reset (slice U7, 2026-10-12; Daniel 2026-10-13: "the signup should just have
// email/password fields, not an email-me-a-sign-in-link thing, looks confusing" — the link path is gone from the UI): the
// strings, the error lines and the small pure rules of the flow. Spec: design/handoff-agent-2026-10-12/CHANGES.md §3 + the
// phone package's CHANGES §4 "Sign in", less the link. The error lines are the slice's wording (u7 NOTES.md; "Invite only."
// verbatim from the brief). No React here: the login golden reads it as is.
// EM1 (2026-11-05 — docs/TEAM.md "Emails (EM1, EM2)"): Supabase Auth sends the token emails (over SMTP, Fable's config); U7's invite-code
// view ("Create your account") is gone — people join by an emailed invite from a team's Members box, land on /welcome to set
// a password; /login has "Forgot your password?" (the recovery email → /reset). /auth/confirm takes an emailed link whose
// session rides in the #fragment (an invite, the Members box's sign-in link — the implicit flow).
// EM2 (2026-11-05 — docs/TEAM.md "Emails (EM1, EM2)"): a person added by email gets their login + a FIRST password by email;
// their first password sign-in (user_metadata.first_password) asks Supabase for the "choose your password" email and lands on
// /welcome?sent=1 (firstSignInNext) — the sub says the email went; the password can be set right there too.
// LG1 (2026-11-05 — docs/TEAM.md "The logins"; Daniel: "make it so i can login with daniel, adam can login with adam, rhein can
// login just with rhein" → "same for andrei"): the field is the LOGIN — an email or a name; the SERVER resolves a name
// (POST /api/auth/sign-in, /api/auth/forgot — lib/auth resolveLoginEmailWith); the page only checks the field is not empty.

import { BRAND } from "@/lib/brand";

/** the two views of /login (`/login`, `/login?view=forgot`) */
export type AuthView = "signin" | "forgot";

export const AUTH_COPY = {
  wordmark: BRAND.name, // BR1: the brand's name
  signin: {
    title: "Sign in",
    sub: "Invite only.",
    /** LG1: an email or a name (the server resolves the name) */
    emailLabel: "Login",
    emailPlaceholder: "you@example.com or your name",
    passwordLabel: "Password",
    passwordPlaceholder: "Password",
    button: "Sign in",
    /** EM1: under the password field */
    forgot: "Forgot your password?",
  },
  /** EM1: /login?view=forgot — the recovery email (LG1: POST /api/auth/forgot — the server resolves the login and asks
   *  Supabase), then the neutral line (a name@<client domain> login has no mailbox: the line says nothing different) */
  forgot: {
    title: "Forgot your password?",
    sub: "We email you a link to set a new one.",
    /** LG1: the login as on sign in (an email or a name — the server resolves it) */
    emailLabel: "Login",
    emailPlaceholder: "you@example.com or your name",
    button: "Send the link",
    sent: "If that login has a mailbox, the email is on its way.",
    switchText: "Remembered it?",
    switchButton: "Sign in",
  },
  /** EM1: /welcome — an invited person, signed in by the invite's link: the name (the invite's) and a password. EM2: the
   *  first sign-in with a first password lands here as /welcome?sent=1 — the sub says the email went (sentSub) */
  welcome: {
    title: `Welcome to ${BRAND.name}`,
    sub: "Set a password to sign in with next time.",
    sentSub: (email: string) => `We emailed ${email} a link to choose your own password. You can also set it right here.`,
    nameLabel: "Your name",
    namePlaceholder: "Your name",
    passwordLabel: "Password",
    repeatLabel: "Repeat the password",
    passwordPlaceholder: "At least 6 characters",
    button: "Save and continue",
    later: "Later",
  },
  /** EM1: /reset — signed in by the recovery link: a new password */
  reset: {
    title: "Set a new password",
    sub: "For this login.",
    subFor: (email: string) => `For ${email}.`,
    passwordLabel: "New password",
    repeatLabel: "Repeat the password",
    passwordPlaceholder: "At least 6 characters",
    button: "Save the password",
  },
  /** EM1: /auth/confirm — the moment between the emailed link and the page it opens */
  confirm: {
    title: "Signing you in",
    sub: "One moment.",
  },
} as const;

/** The one-line errors (u7 BRIEF §3: "in one line under the field in --m-red"). */
export const AUTH_ERRORS = {
  /** a password that does not match — the auth service does not say whether the login exists, so neither do we. LG1: "login"
   *  (the field takes a name or an email); POST /api/auth/sign-in answers these words with 401 for ANY refused grant */
  wrongPassword: "Wrong login or password.",
  /** an account the service will not make (sign-ups are off) */
  inviteOnly: "Invite only.",
  /** a landing from the callback (an emailed link that expired or was used) — EM1: a new link is the way back */
  linkExpired: "That link has expired or was already used. Sign in, or ask for a new link.",
  deactivated: "This account is deactivated — ask your admin to restore it.",
  /** LG1: the login field is empty (an email or a name) */
  needEmail: "Enter your email or name.",
  badEmail: "Enter a valid email.",
  needPassword: "Enter your password.",
  shortPassword: "Use at least 6 characters.",
  tooMany: "Too many tries. Wait a minute, then try again.",
  offline: "Could not reach the server. Try again.",
  // EM1: /welcome and /reset
  needName: "Enter your name.",
  badName: "Your name is 1–40 characters.",
  mismatch: "The two passwords differ.",
  samePassword: "Use a password different from the old one.",
} as const;

/** Where an error line sits: under which field. */
export type AuthField = "email" | "password" | "name" | "newPassword" | "repeatPassword";
export type AuthErrors = Partial<Record<AuthField, string>>;

/** the request a line came from: sign in · the recovery email · /welcome · /reset */
export type AuthPath = "password" | "forgot" | "welcome" | "reset";

/** The minimum password length the auth service accepts (the project's create_client helper and the service default). */
export const MIN_PASSWORD = 6;

/** The auth service's error, reduced to what we read: its code and its message. */
export interface AuthFailure {
  code?: string | null;
  message?: string | null;
  status?: number | null;
}

/** An auth-service failure → the one line the user sees. Unknown codes keep the service's own message (better a true
 *  sentence than a vague one). */
export function authErrorLine(err: AuthFailure): string {
  const code = err.code ?? "";
  const msg = err.message ?? "";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(msg)) return AUTH_ERRORS.wrongPassword;
  if (code === "otp_disabled" || code === "signup_disabled" || code === "user_not_found" || /signups not allowed/i.test(msg))
    return AUTH_ERRORS.inviteOnly;
  if (code === "same_password") return AUTH_ERRORS.samePassword;
  if (code === "email_address_invalid" || (code === "validation_failed" && /email/i.test(msg))) return AUTH_ERRORS.badEmail;
  if (code === "weak_password") return AUTH_ERRORS.shortPassword;
  if (code.startsWith("over_") || err.status === 429 || /only request this after/i.test(msg)) return AUTH_ERRORS.tooMany;
  if (code === "otp_expired" || code === "flow_state_expired" || code === "flow_state_not_found" || code === "bad_code_verifier")
    return AUTH_ERRORS.linkExpired;
  if (/failed to fetch|network|load failed/i.test(msg)) return AUTH_ERRORS.offline;
  return msg || AUTH_ERRORS.offline;
}

/** The field an error line belongs under, per path. */
export function errorField(path: AuthPath, line: string): AuthField {
  if (path === "password") return line === AUTH_ERRORS.wrongPassword || line === AUTH_ERRORS.needPassword ? "password" : "email";
  if (path === "forgot") return "email";
  if (line === AUTH_ERRORS.needName || line === AUTH_ERRORS.badName) return "name";
  if (line === AUTH_ERRORS.mismatch) return "repeatPassword";
  return "newPassword";
}

/** The view a URL asks for (`/login`, EM1: `/login?view=forgot`; U7's `?view=invite` is gone → sign in). */
export function viewFromParam(v: string | null | undefined): AuthView {
  return v === "forgot" ? "forgot" : "signin";
}

/** The line a landing on /login carries: the callback's `?error=link` (an expired or used link — u7 BRIEF §3), the
 *  auth service's own `error_code` when it sends the browser straight back (query or #hash), the middleware's
 *  `?error=deactivated`. */
export function landingError(params: URLSearchParams, hash = ""): string | null {
  const e = params.get("error");
  if (e === "deactivated") return AUTH_ERRORS.deactivated;
  if (e === "link" || e === "auth") return AUTH_ERRORS.linkExpired;
  const h = new URLSearchParams(hash.replace(/^#/, ""));
  const code = params.get("error_code") ?? h.get("error_code");
  if (code || h.get("error")) return AUTH_ERRORS.linkExpired;
  return null;
}

/** The callback's `next`: a same-site path only (never `//host` or a full URL); signed in lands on the Feed. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/feed";
  return next;
}

/** A plausible address (the service checks for real; this only catches the typo before a round trip). LG1 (2026-11-05):
 *  the login page no longer asks it — the field takes a name or an email and the server resolves it (lib/auth
 *  resolveLoginEmailWith); kept for its readers. */
export function looksLikeEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

/** EM1: a new password (/welcome, /reset), checked before the round trip (the service checks again) — the line, or null */
export function newPasswordLine(password: string, repeat: string): string | null {
  if (!password) return AUTH_ERRORS.needPassword;
  if (password.length < MIN_PASSWORD) return AUTH_ERRORS.shortPassword;
  if (password !== repeat) return AUTH_ERRORS.mismatch;
  return null;
}

/** EM1: the name on /welcome, folded — 1–40 characters (the team's rule) — or the line */
export function welcomeNameOf(raw: string): { name: string } | { line: string } {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return { line: AUTH_ERRORS.needName };
  if (name.length > 40) return { line: AUTH_ERRORS.badName };
  return { name };
}

/** EM1: where an emailed link lands when nothing else says, by the service's `type`: an invite → /welcome (set a
 *  password), a recovery → /reset, anything else (a sign-in link) → the Feed */
export function landingNextOf(type: string | null | undefined): string {
  if (type === "invite") return "/welcome";
  if (type === "recovery") return "/reset";
  return "/feed";
}

/** EM2: where a password sign-in lands — the FIRST sign-in with a first password (the login the Members box made:
 *  user_metadata.first_password === true, exactly) → /welcome?sent=1 (AuthPage asks for the "choose your password" email
 *  first and clears the flag); anything else → the Feed */
export const WELCOME_SENT = "/welcome?sent=1";
export function firstSignInNext(user: { user_metadata?: Record<string, unknown> | null } | null | undefined): string {
  return user?.user_metadata?.first_password === true ? WELCOME_SENT : "/feed";
}

/** LG1: POST /api/auth/sign-in's answer once the password was right — the address the login resolved to (the page's EM2
 *  branch asks for the "choose your password" email with it) and the EM2 flag (user_metadata.first_password === true — the
 *  route reads it through firstSignInNext). A refusal answers { error } (400 · 401 · 429 · 503) and never the address. */
export type SignInAnswer = { ok: true; email: string; first: boolean };
/** LG1: POST /api/auth/forgot's answer — always the same once the login is not empty (a name nobody has, an address with no
 *  login: the same neutral answer); a refusal answers { error } (400 · 429 · 503) */
export type ForgotAnswer = { ok: true };

/** EM1: /auth/confirm's decision on the address it opened with. The implicit flow (an invite, the Members box's sign-in
 *  link) puts the session in the #fragment, which the server never sees — /auth/callback sends the browser here and the
 *  fragment rides along. The tokens → set the session, then `next` (same-site; none → by the link's type); an error in
 *  the fragment, or no tokens → /login?error=link (its line). */
export type HashLanding = { go: string } | { tokens: { access_token: string; refresh_token: string }; next: string };
export function hashLanding(hash: string, next: string | null | undefined): HashLanding {
  const h = new URLSearchParams(hash.replace(/^#/, ""));
  if (h.get("error") || h.get("error_code") || h.get("error_description")) return { go: "/login?error=link" };
  const access_token = h.get("access_token") ?? "";
  const refresh_token = h.get("refresh_token") ?? "";
  if (!access_token || !refresh_token) return { go: "/login?error=link" };
  return { tokens: { access_token, refresh_token }, next: next ? safeNext(next) : landingNextOf(h.get("type")) };
}

/** EM1: a session in the #fragment that reached /login (the service fell back to the site URL — a redirect not on its
 *  list) → /auth/confirm with the fragment; else null */
export function strayLandingOf(hash: string): string | null {
  const h = new URLSearchParams(hash.replace(/^#/, ""));
  return h.get("access_token") && h.get("refresh_token") ? `/auth/confirm${hash.startsWith("#") ? hash : `#${hash}`}` : null;
}
