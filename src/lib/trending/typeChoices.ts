// Trending — one entry per account type NAME (2026-12-21). The agency's CRM keeps one account type record per market (US,
// FR, DE, …), each with its own id and the same name: the Account type ▾ lists show the type once and stand for all of them.
// The URL still names ONE id (`account_type=` / `type=`): any id of a choice resolves to it. The CRM's feed merges the same
// way (`GET /api/v1/profiles/feed?type=`: same group or same name). Pure (no I/O).

/** one row of an Account type ▾: `id` = its stable representative (the smallest of `ids`), `ids` = every record it stands for */
export type TypeChoice = { id: string; name: string; ids: string[] };

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** the choices of a list of account types, by name (trimmed, case aside) — the same whatever the list's order. A type
 *  without a name stands alone. */
export function typeChoicesOf(refs: Iterable<{ id: string; name?: string }>): TypeChoice[] {
  // one name per id first (two spellings of one id, mid-rename: the smaller), so an id is never in two choices
  const names = new Map<string, string>();
  for (const r of refs) {
    const name = (r.name ?? "").trim();
    const had = names.get(r.id);
    if (had === undefined || cmp(name, had) < 0) names.set(r.id, name);
  }
  const byName = new Map<string, TypeChoice>();
  for (const [id, name] of [...names].sort((a, b) => cmp(a[0], b[0]))) {
    const key = name ? `name:${name.toLowerCase()}` : `id:${id}`;
    const hit = byName.get(key);
    if (hit) hit.ids.push(id);
    else byName.set(key, { id, name, ids: [id] });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || cmp(a.id, b.id));
}

/** the choice an id belongs to (any market's), else null */
export const typeChoiceOf = (choices: readonly TypeChoice[], id: string | null | undefined): TypeChoice | null =>
  id ? (choices.find((c) => c.ids.includes(id)) ?? null) : null;

/** every id an id stands for: its choice's — itself alone when no choice has it */
export const typeIdsOf = (choices: readonly TypeChoice[], id: string | null | undefined): readonly string[] =>
  id ? (typeChoiceOf(choices, id)?.ids ?? [id]) : [];

/** the row an id checks: its choice's id — the id itself when no choice has it, "" for none (the « All » row) */
export const typeKeyOf = (choices: readonly TypeChoice[], id: string | null | undefined): string => typeChoiceOf(choices, id)?.id ?? id ?? "";
