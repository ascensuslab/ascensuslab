// The people of a page's person filter (FL1, FL3 · 2026-12-14: Saved, the Library): the team's live people in their own
// order, then the removed ones the page's items name. One at a time. Never in it: an item with no recorded person (there
// is no "Unknown"), and the shared login — anyone named "admin", whichever row she comes from (the account's own, a seat,
// someone removed). PURE (scripts/saved-golden.mts (fl1)).

import type { TeamSeed } from "@/lib/team";

/** the name of a login nobody is behind */
const SHARED_LOGIN = "admin";
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type PersonRow = { key: string; label: string };

/** the list's rows (none outside team mode); `names` = every name the page knows, `met` = the actor columns of the items
 *  read so far */
export function peopleRowsOf(team: Pick<TeamSeed, "mode" | "people">, names: Readonly<Record<string, string>> = {}, met: Iterable<string | null | undefined> = []): PersonRow[] {
  if (!team.mode) return [];
  const have = new Set<string>();
  const out: PersonRow[] = [];
  const add = (id: string, name: string) => {
    if (have.has(id) || name.trim().toLowerCase() === SHARED_LOGIN) return;
    have.add(id);
    out.push({ key: id, label: name });
  };
  for (const p of team.people) add(p.id, p.name);
  for (const id of met) if (id && names[id]) add(id, names[id]);
  return out;
}

/** the URL's `who` → its ids, each once (an address of before FL3 may name several, or `unknown`: left out) */
export const readPeopleIds = (v: string | null | undefined): string[] => [...new Set((v ?? "").toLowerCase().split(",").map((s) => s.trim()).filter((s) => ID_RE.test(s)))];

/** the one person who filters: the first of the URL's ids with a row in the list, so nobody filters unseen */
export const pickedPerson = (ids: readonly string[] | undefined, rows: readonly PersonRow[]): string | null => ids?.find((id) => rows.some((r) => r.key === id)) ?? null;
