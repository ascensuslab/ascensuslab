// Trending — one entry per account type NAME (2026-12-21). The agency's CRM keeps one account type record per market (US,
// FR, DE, …), each with its own id and the same name: the Account type ▾ lists show the type once and stand for all of them.
// The URL still names ONE id (`account_type=` / `type=`): any id of a choice resolves to it. The CRM's feed merges the same
// way (`GET /api/v1/profiles/feed?type=`: same group or same name). Pure (no I/O).
// The order of every list of account types (2026-12-21): the owners' favorites first, in their order (the CRM's `position`,
// the same in every market), then the others by name — compareTypes, the one rule.

import type { AccountType, TypeFavorite } from "@/lib/trending/types";

/** one row of an Account type ▾: `id` = its stable representative (the smallest of `ids`), `ids` = every record it stands
 *  for; `favorite` = any of its records is one, `position` = the first of those (absent on the others) */
export type TypeChoice = { id: string; name: string; ids: string[]; favorite: boolean; position?: number };

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** what the order reads of an account type (a record, a profile's ref, a choice) */
export type TypeOrder = { id?: string; name?: string; favorite?: boolean; position?: number };
/** the favorites first by position (one without a position: after those that have one), then the others by name, case
 *  aside; an equal place falls to the name, then the id — never to the list's own order */
export function compareTypes(a: TypeOrder, b: TypeOrder): number {
  const fav = a.favorite === true;
  if (fav !== (b.favorite === true)) return fav ? -1 : 1;
  if (fav) {
    const x = a.position ?? Infinity;
    const y = b.position ?? Infinity;
    if (x !== y) return x < y ? -1 : 1;
  }
  const an = (a.name ?? "").trim();
  const bn = (b.name ?? "").trim();
  return an.localeCompare(bn, "en", { sensitivity: "base" }) || cmp(an, bn) || cmp(a.id ?? "", b.id ?? "");
}

/** what a profile's ref carries of its type's favorite: nothing for the others, so their refs stay as they were. Pure. */
export const favoriteOf = (t: Pick<AccountType, "favorite" | "position"> | undefined): TypeFavorite => (t?.favorite ? { favorite: true, position: t.position } : {});

/** the choices of a list of account types, one per name (trimmed, case aside), in compareTypes' order — the same
 *  whatever the list's order. A type without a name stands alone. */
export function typeChoicesOf(refs: Iterable<{ id: string; name?: string; favorite?: boolean; position?: number }>): TypeChoice[] {
  // one name per id first (two spellings of one id, mid-rename: the smaller), so an id is never in two choices
  const names = new Map<string, string>();
  // the favorites' ids → the first position said
  const favs = new Map<string, number>();
  for (const r of refs) {
    if (r.favorite === true) favs.set(r.id, Math.min(favs.get(r.id) ?? Infinity, r.position ?? Infinity));
    const name = (r.name ?? "").trim();
    const had = names.get(r.id);
    if (had === undefined || cmp(name, had) < 0) names.set(r.id, name);
  }
  const byName = new Map<string, TypeChoice>();
  for (const [id, name] of [...names].sort((a, b) => cmp(a[0], b[0]))) {
    const key = name ? `name:${name.toLowerCase()}` : `id:${id}`;
    const hit = byName.get(key);
    if (hit) hit.ids.push(id);
    else byName.set(key, { id, name, ids: [id], favorite: false });
  }
  for (const c of byName.values()) {
    const at = c.ids.flatMap((id) => favs.get(id) ?? []);
    if (!at.length) continue;
    c.favorite = true;
    const first = Math.min(...at);
    if (Number.isFinite(first)) c.position = first;
  }
  return [...byName.values()].sort(compareTypes);
}

/** the choice an id belongs to (any market's), else null */
export const typeChoiceOf = (choices: readonly TypeChoice[], id: string | null | undefined): TypeChoice | null =>
  id ? (choices.find((c) => c.ids.includes(id)) ?? null) : null;

/** every id an id stands for: its choice's — itself alone when no choice has it */
export const typeIdsOf = (choices: readonly TypeChoice[], id: string | null | undefined): readonly string[] =>
  id ? (typeChoiceOf(choices, id)?.ids ?? [id]) : [];

/** the row an id checks: its choice's id — the id itself when no choice has it, "" for none (the « All » row) */
export const typeKeyOf = (choices: readonly TypeChoice[], id: string | null | undefined): string => typeChoiceOf(choices, id)?.id ?? id ?? "";
