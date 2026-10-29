// Sign in / Create account (slice U7, 2026-10-12; Daniel 2026-10-13: "the signup should just have email/password fields,
// not an email-me-a-sign-in-link thing, looks confusing" — the link path is gone from the UI): the strings, the error
// lines and the small pure rules of the flow. Spec: design/handoff-agent-2026-10-12/CHANGES.md §3 + the phone
// package's CHANGES §4 "Sign in", less the link. The error lines are the slice's wording (u7 NOTES.md; "Invite only."
// verbatim from the brief). No React here: the login golden reads it as is.

import { BRAND } from "@/lib/brand";

export type AuthView = "signin" | "invite";

export const AUTH_COPY = {
  wordmark: BRAND.name, // BR1: the brand's name
  signin: {
    title: "Sign in",
    sub: "Invite only.",
    emailLabel: "Email",
    emailPlaceholder: "you@example.com",
    passwordLabel: "Password",
    passwordPlaceholder: "Password",
    button: "Sign in",
    switchText: "Have an invite?",
    switchButton: "Create your account",
  },
  invite: {
    title: "Create your account",
    sub: "You need an invite code.",
    codeLabel: "Invite code",
    codePlaceholder: "From your invite email",
    emailLabel: "Email",
    emailPlaceholder: "you@example.com",
    passwordLabel: "Password",
    passwordPlaceholder: "Password",
    create: "Create account",
    switchText: "Already have an account?",
    switchButton: "Sign in",
  },
} as const;

/** The one-line errors (u7 BRIEF §3: "in one line under the field in --m-red"). */
export const AUTH_ERRORS = {
  /** a password that does not match — the auth service does not say whether the email exists, so neither do we */
  wrongPassword: "Wrong email or password.",
  /** an account the service will not make (no invite) */
  inviteOnly: "Invite only.",
  inviteInvalid: "That invite code is not valid or was already used.",
  emailTaken: "That email already has an account. Sign in instead.",
  /** a landing from the callback (an admin-sent link that expired) — the UI sends no links itself */
  linkExpired: "That link has expired or was already used. Sign in with your password.",
  deactivated: "This account is deactivated — ask your admin to restore it.",
  needEmail: "Enter your email.",
  badEmail: "Enter a valid email.",
  needPassword: "Enter your password.",
  needCode: "Enter your invite code.",
  shortPassword: "Use at least 6 characters.",
  tooMany: "Too many tries. Wait a minute, then try again.",
  offline: "Could not reach the server. Try again.",
} as const;

/** Where an error line sits: under which field. */
export type AuthField = "email" | "password" | "code" | "inviteEmail" | "invitePassword";
export type AuthErrors = Partial<Record<AuthField, string>>;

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
  if (code === "email_exists" || code === "user_already_exists" || /already (been )?registered/i.test(msg)) return AUTH_ERRORS.emailTaken;
  if (code === "invite") return AUTH_ERRORS.inviteInvalid;
  if (code === "email_address_invalid" || (code === "validation_failed" && /email/i.test(msg))) return AUTH_ERRORS.badEmail;
  if (code === "weak_password") return AUTH_ERRORS.shortPassword;
  if (code.startsWith("over_") || err.status === 429 || /only request this after/i.test(msg)) return AUTH_ERRORS.tooMany;
  if (code === "otp_expired" || code === "flow_state_expired" || code === "flow_state_not_found" || code === "bad_code_verifier")
    return AUTH_ERRORS.linkExpired;
  if (/failed to fetch|network|load failed/i.test(msg)) return AUTH_ERRORS.offline;
  return msg || AUTH_ERRORS.offline;
}

/** The field an error line belongs under, per path. */
export function errorField(path: "password" | "invite", line: string): AuthField {
  if (path === "password") return line === AUTH_ERRORS.wrongPassword || line === AUTH_ERRORS.needPassword ? "password" : "email";
  if (line === AUTH_ERRORS.inviteInvalid || line === AUTH_ERRORS.needCode) return "code";
  if (line === AUTH_ERRORS.shortPassword || line === AUTH_ERRORS.needPassword) return "invitePassword";
  return "inviteEmail";
}

/** The view a URL asks for (u7 BRIEF §4: `/login`, `/login?view=invite`). */
export function viewFromParam(v: string | null | undefined): AuthView {
  return v === "invite" ? "invite" : "signin";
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

/** A plausible address (the service checks for real; this only catches the typo before a round trip). A bare
 *  username is allowed on the password path — usernames sign in as <name>@clients.realstagram.ai (lib/auth.ts). */
export function looksLikeEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}
