// EM2 (2026-11-05 — docs/TEAM.md "The Members page"): the FIRST password a person added by email gets, in the "your login +
// first password" email (mailTemplates.accessEmail). SERVER ONLY (node:crypto). It is read from an email and typed, so the
// alphabet leaves out the characters that read alike (i l o 0 1): 12 of the 31, drawn with crypto.randomInt (no modulo bias),
// written in three groups of four — "xxxx-xxxx-xxxx" (14 characters; ≈ 59 bits). The person chooses their own through the
// link Supabase emails on their first sign-in (AuthPage — authCopy.firstSignInNext).
import { randomInt } from "node:crypto";

/** the characters a first password is drawn from — no i, l, o, 0, 1 */
export const FIRST_PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
/** what a first password looks like (the golden reads it) */
export const FIRST_PASSWORD_RE = new RegExp(`^[${FIRST_PASSWORD_ALPHABET}]{4}-[${FIRST_PASSWORD_ALPHABET}]{4}-[${FIRST_PASSWORD_ALPHABET}]{4}$`);

/** a fresh first password: "xxxx-xxxx-xxxx" */
export function firstPassword(): string {
  let s = "";
  for (let i = 0; i < 12; i++) {
    if (i > 0 && i % 4 === 0) s += "-";
    s += FIRST_PASSWORD_ALPHABET[randomInt(FIRST_PASSWORD_ALPHABET.length)];
  }
  return s;
}
