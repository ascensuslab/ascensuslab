// Settings' "Your account" box (LG1 §6, 2026-11-05 — docs/SETTINGS.md, docs/TEAM.md "The logins"). Daniel: "the name should be
// the username that they assign it to them freely, so username can be changed in settings for your account too". The
// PERSON's own (every signed-in person, in a personal account or a team alike): their login email (read only) and their
// username — the name they sign in with (lib/auth resolveLoginEmailWith). PURE (client + server): the words, the rule, the
// answers. The route: src/app/api/account/profile/route.ts; the store: lib/loginLookup.ts (ownUsername, changeUsername); the
// box: src/components/settings/AccountBox.tsx.

import { MEMBER_USERNAME_RE } from "@/lib/team";

/** /settings#account lands on the box */
export const ACCOUNT_ANCHOR = "account";

export const ACCOUNT_COPY = {
  title: "Your account",
  email: "Email",
  username: "Username",
  usernamePlaceholder: "your name",
  /** under the field */
  rule: "2–32 lower-case letters, digits, dots, dashes or underscores — the name you sign in with",
  save: "Save",
  saved: "Username saved",
  loading: "Loading…",
  couldNot: "Could not save the username",
  /** PATCH's 400s */
  needUsername: "Enter a username.",
  badUsername: "A username is 2–32 lower-case letters, digits, dots, dashes or underscores.",
  /** PATCH's 409 — another profile holds it, or another login is <name>@<client domain> */
  taken: "That username is taken — pick another.",
} as const;

/** GET /api/account/profile — the person's login email and username (null = none yet) */
export type ProfileAnswer = { email: string | null; username: string | null };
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
