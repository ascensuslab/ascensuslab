// Settings › Account (docs/SETTINGS.md, docs/TEAM.md "The logins"). The PERSON's own (every signed-in person, in a
// personal account or a team alike): their login email (read only), their username — the name they sign in with (lib/auth
// resolveLoginEmailWith) — and, for a manager seat, the daily cap the owners set. PURE (client + server): the words, the
// rule, the answers. The route: src/app/api/account/profile/route.ts; the store: lib/loginLookup.ts (ownUsername,
// changeUsername), lib/memberCap.ts (capToday); the section: src/components/settings/AccountSection.tsx.

import { MEMBER_USERNAME_RE } from "@/lib/team";

export const ACCOUNT_COPY = {
  title: "Account",
  email: "Email",
  username: "Username",
  usernamePlaceholder: "your name",
  save: "Save",
  saved: "Username saved",
  loading: "Loading…",
  password: "Password",
  /** sends the person the password-reset email for their own login (POST /api/auth/forgot) */
  changePassword: "Change password",
  resetSent: "Check your email",
  couldNotReset: "Could not send the email",
  /** "Ascensus Lab · Owner" — in a team only */
  team: "Team",
  /** a manager seat's cap: "$8.20 of $25.00 used today" */
  cap: "Daily cap",
  capOf: (cap: string) => `of ${cap} used today`,
  capNote: "Set by the owners. Resets at midnight UTC.",
  signOut: "Sign out",
  /** PATCH's 400s */
  needUsername: "Enter a username.",
  badUsername: "A username is 2–32 lower-case letters, digits, dots, dashes or underscores.",
  /** PATCH's 409 — another profile holds it, or another login is <name>@<client domain> */
  taken: "That username is taken — pick another.",
} as const;

/** a manager seat's daily cap (USD) and what they started today (UTC) */
export type CapToday = { usd: number; spentUsd: number };
/** GET /api/account/profile — the person's login email and username (null = none yet); `cap` = a manager seat's daily cap
 *  (null: an owner, a seat with no cap, or the spend not readable) */
export type ProfileAnswer = { email: string | null; username: string | null; cap: CapToday | null };
/** PATCH /api/account/profile — the username the profile holds now */
export type UsernameAnswer = { username: string };

/** A username as typed → the stored shape (trimmed, lower-cased) or the words: empty → needUsername; not the rule's shape
 *  (team.ts MEMBER_USERNAME_RE — profiles.username's CHECK) → badUsername. */
export function usernameOf(raw: unknown): { ok: string } | { error: string } {
  if (typeof raw !== "string" || !raw.trim()) return { error: ACCOUNT_COPY.needUsername };
  const name = raw.trim().toLowerCase();
  return MEMBER_USERNAME_RE.test(name) ? { ok: name } : { error: ACCOUNT_COPY.badUsername };
}

/** PATCH's body `{ username }` → usernameOf (anything that is not an object → needUsername) */
export function readUsernameInput(body: unknown): { ok: string } | { error: string } {
  const v = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).username : undefined;
  return usernameOf(v);
}
