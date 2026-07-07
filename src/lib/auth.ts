// Invite-only auth rules (Phase F). Username-only clients authenticate as
// <username>@clients.realstagram.ai — a synthetic address on a domain we own;
// accounts are auto-confirmed at creation so nothing is ever emailed to it.

export const CLIENT_EMAIL_DOMAIN = "clients.realstagram.ai";

// Must be a valid email localpart — mirrors the CHECK on profiles.username
// and the validation in the create_client SQL helper.
export const USERNAME_RE = /^[a-z0-9._-]{2,32}$/;

// One rule everywhere: input with @ is a real email; anything else is a
// username on the internal domain.
export function resolveLoginEmail(input: string): string {
  const v = input.trim();
  return v.includes("@") ? v : `${v.toLowerCase()}@${CLIENT_EMAIL_DOMAIN}`;
}
