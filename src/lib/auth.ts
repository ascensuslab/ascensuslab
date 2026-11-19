// Invite-only auth rules. Username-only clients authenticate as <username>@<client email domain> — a synthetic address
// on a domain we own (BRAND.clientEmailDomain, docs/BRAND.md); accounts are auto-confirmed at creation so nothing is
// ever emailed to it. The create_client SQL helper takes the same domain as its p_email_domain (accounts are made by
// hand in the SQL editor; no app code calls it).
import { BRAND } from "@/lib/brand";

export const CLIENT_EMAIL_DOMAIN = BRAND.clientEmailDomain;

// Must be a valid email localpart — mirrors the CHECK on profiles.username
// and the validation in the create_client SQL helper.
export const USERNAME_RE = /^[a-z0-9._-]{2,32}$/;

// One rule everywhere: input with @ is a real email; anything else is a
// username on the internal domain.
export function resolveLoginEmail(input: string): string {
  const v = input.trim();
  return v.includes("@") ? v : `${v.toLowerCase()}@${CLIENT_EMAIL_DOMAIN}`;
}

/** The address a typed login signs in as (docs/TEAM.md "The logins"), resolved ON THE SERVER (POST /api/auth/sign-in
 *  and /api/auth/forgot — lib/loginLookup.ts hands in the lookup). Input with @ → itself (trimmed, as typed); else the
 *  name, trimmed and lower-cased, looked up as a profiles.username → that person's auth email; no such username (or
 *  not a username's shape) → `<name>@<client domain>` (the synthetic logins). Pure: `lookup` (username → email | null)
 *  is the only reach outside; it may throw (the caller answers). */
export async function resolveLoginEmailWith(login: string, lookup: (username: string) => Promise<string | null>): Promise<string> {
  const v = login.trim();
  if (v.includes("@")) return v;
  const name = v.toLowerCase();
  const found = USERNAME_RE.test(name) ? await lookup(name) : null;
  return found ?? `${name}@${CLIENT_EMAIL_DOMAIN}`;
}
