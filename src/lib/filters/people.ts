// The people of a page's Person filter (FL1, 2026-12-14: Saved; the Library next): the team's live people in their own
// order, then the removed ones the page's items name, then "Unknown" — an item with no recorded person, or one whose
// person has no name here. PURE (scripts/saved-golden.mts (fl1)).

import type { TeamPerson } from "@/lib/team";

/** the key of "Unknown" in a filter and in the URL */
export const UNKNOWN_PERSON = "unknown";
export const UNKNOWN_LABEL = "Unknown";
/** the most people a filter keeps (the URL's) */
export const PEOPLE_MAX = 40;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** an actor column → its key in the filter */
export const personKeyOf = (id: string | null | undefined, names: Readonly<Record<string, string>>): string => (id && names[id] ? id : UNKNOWN_PERSON);

/** the section's rows; `met` = the actor columns of the items read so far */
export function peopleRowsOf(live: readonly TeamPerson[], names: Readonly<Record<string, string>>, met: Iterable<string | null | undefined> = []): { key: string; label: string }[] {
  const out = live.map((p) => ({ key: p.id, label: p.name }));
  const have = new Set(out.map((p) => p.key));
  for (const id of met) {
    if (!id || have.has(id) || !names[id]) continue;
    have.add(id);
    out.push({ key: id, label: names[id] });
  }
  return [...out, { key: UNKNOWN_PERSON, label: UNKNOWN_LABEL }];
}

/** the URL's people ("<id>,<id>,unknown") → their keys, each once; anything else left out */
export const readPeopleKeys = (v: string | null | undefined): string[] =>
  [...new Set((v ?? "").toLowerCase().split(",").map((s) => s.trim()).filter((s) => s === UNKNOWN_PERSON || ID_RE.test(s)))].slice(0, PEOPLE_MAX);

/** a row pressed: in or out */
export const togglePerson = (picked: readonly string[], key: string): string[] => (picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]);
