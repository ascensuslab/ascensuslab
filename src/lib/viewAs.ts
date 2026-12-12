// VA1 (2026-12-12, docs/changes/2026-12-12-view-as-manager-va1.md): "View as a manager" — an owner sees the site the way
// a normal user (a MANAGER seat on the team — the agency's non-owners; no client-domain login exists) sees it, without
// signing in as anyone else. PURE and edge-safe (no next/* import): the cookie, the role a gate sees, the words.
// Bartolic, 12-12: "i want a feature for owners to be able to see the website through normal user eyes and when that
// happens always on top of the website it shows ur looking through that view".
//   - The mode is a per-BROWSER cookie (rs_view_as=manager, a year, until it is turned off) — like the theme, no column.
//   - It only ever NARROWS: while it is on, every owner-only and preview-only gate answers as for a manager (the session's
//     role in a team, the agency owner seat, the RealVoice preview list); nothing reads it to allow anything. Set by hand
//     by anyone, it can only take their own rights away.
//   - The person stays signed in as themself: their own account, their own data. In a team an owner reads as a manager;
//     in a personal account they stay its owner (a manager owns their personal account too) — only the agency's extras
//     (RealVoice, Dubbing, the Voice engine, New models) go.

import type { TeamRole } from "@/lib/team";

/** the cookie: present with VIEW_AS_MANAGER = the mode is on (any other value, or none = off) */
export const VIEW_AS_COOKIE = "rs_view_as";
export const VIEW_AS_MANAGER = "manager";
/** how long the mode lasts once turned on: until it is turned off (a year) */
export const VIEW_AS_MAX_AGE_S = 365 * 86_400;

/** the cookie's value says the mode is on */
export const viewAsOn = (value: string | null | undefined): boolean => value === VIEW_AS_MANAGER;

/** The role the gates see. The mode on and the person acting for ANOTHER account (a seat on a team) → "manager"; their
 *  own personal account → its owner, as before (a manager owns theirs). Never widens: a manager stays a manager. */
export function seenRole(role: TeamRole, viewing: boolean, acting: { accountId: string; personId: string }): TeamRole {
  if (!viewing || role !== "owner") return role;
  return acting.accountId !== acting.personId ? "manager" : role;
}

/** document.cookie's line for the switch: on → a year; off → gone */
export function viewAsCookieLine(on: boolean, secure: boolean): string {
  const tail = `; Path=/; SameSite=Lax${secure ? "; Secure" : ""}`;
  return on ? `${VIEW_AS_COOKIE}=${VIEW_AS_MANAGER}; Max-Age=${VIEW_AS_MAX_AGE_S}${tail}` : `${VIEW_AS_COOKIE}=; Max-Age=0${tail}`;
}

/** The (app) layout's answer to the browser (AccountInfo.viewAs): present = the mode is offered to this person (an agency
 *  owner, or an owner seat acting in a team — anyone the mode changes); `on` = it is on. Absent = never offered. */
export type ViewAsState = { on: boolean };

/** Every string of the mode. */
export const VIEW_AS_COPY = {
  /** the account menu's row while off */
  menuOn: "View as a manager",
  menuOnTitle: "See the site the way a manager on the team sees it: no owner-only or preview features",
  /** the notice on top of every page while on */
  notice: "Viewing as a manager",
  noticeTitle: "Owner-only and preview features are hidden, as for a manager on the team. You are still signed in as yourself.",
  back: "Back to owner view",
} as const;
