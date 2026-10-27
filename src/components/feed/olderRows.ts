// The Feed's older pages (MP1, 2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §B; Daniel: "in character
// history more content doesnt load"): the Feed read the newest 100 rows + the last 100 of each kind and never paged.
// Now useJobsFeed reads older pages per (kind, character) on scroll; the pure rules here (client-safe, no React —
// scripts/feed-ui-golden.mts pins them):
//   - olderKey(kind, characterId): one key per kind × character — `${kind ?? "all"}|${characterId ?? ""}`.
//   - A cursor is the oldest row read: its RAW created_at (Postgres keeps microseconds — Job.startedAt is ms) AND its id.
//     Rows share created_at often (a carousel's slides are inserted together: Anna's 1000 newest rows hold 453 distinct
//     times), so "created_at < the oldest" would drop the oldest's twins at every page edge (the walk lost 8 of Anna's
//     1032). The next page = created_at < at, or = at with id < id (olderThanFilter), read newest first by created_at
//     then id. A read ordered by created_at alone (the hydrate, a backfill) cannot say which twins it cut: its cursor
//     has no id (`exact` false) and the next page starts AT its time (`created_at <= at`; the twins already read merge
//     by id).
//   - noteOldest(map, key, rows, exact): every read's oldest row, kept as the lowest seen per key (a read of the newest
//     rows never moves a key's cursor back up; at the same time an exact cursor is lower than one without an id).
//   - olderCursor(map, kind, characterId): the cursor for a key = its own ?? its kind's (`<kind>|`) ?? everything's
//     (`all|`) — everything newer than the loaded set is already loaded (and filtered client-side); none = nothing to do
//     yet (the first hydrate has not answered).
//   - olderTargetOf(picked, characters, kinds): what the Feed's filter asks for — the kind when exactly one of video ·
//     swap · upscale · carousel is picked (the Feed's Filter has no kind toggle today: Show · Character · Status, so the
//     kind is always none — the mapping is ready for one), the character when exactly one is picked (a lower-case name of
//     ONE saved character, or a character id — /feed?character=<id>); several or none → none.
//   - pickedNamesOf(picked, characters): the picked set as filterItems matches it (names, lower case): an id from
//     /feed?character=<id> becomes that saved character's name (the link's filter never matched before — MP1 fix).

import { isCharacterUuid } from "@/lib/characterRows";

export type OlderKind = "video" | "swap" | "upscale" | "carousel";
export const OLDER_KINDS: readonly OlderKind[] = ["video", "swap", "upscale", "carousel"];
export type OlderState = "more" | "loading" | "done";
export type OlderTarget = { kind?: OlderKind; characterId?: string };
/** the oldest row read: its raw created_at, and its id when the read was ordered by created_at then id (else null —
 *  its twins at that time may not all have been read) */
export type OlderCursor = { at: string; id: string | null };

export const olderKey = (kind?: string | null, characterId?: string | null): string => `${kind ?? "all"}|${characterId ?? ""}`;

/** a is older than b (created_at, then id — a missing id counts as above every id: nothing at that time is known read) */
export function olderThan(a: OlderCursor, b: OlderCursor): boolean {
  if (a.at !== b.at) return a.at < b.at;
  if (a.id === b.id) return false;
  if (a.id === null) return false;
  return b.id === null || a.id < b.id;
}

/** the oldest of `rows` by created_at then id (text compare: PostgREST answers one ISO format, ids are lower-case
 *  UUIDs); `exact` = the read was ordered by both (the id kept), else the id is dropped. null for none */
export function oldestOf(rows: readonly { created_at?: unknown; id?: unknown }[], exact = false): OlderCursor | null {
  let min: OlderCursor | null = null;
  for (const r of rows) {
    const at = r.created_at;
    if (typeof at !== "string" || !at) continue;
    const c: OlderCursor = { at, id: typeof r.id === "string" ? r.id : null };
    if (min === null || olderThan(c, min)) min = c;
  }
  return min && !exact ? { at: min.at, id: null } : min;
}

/** `map` with `key`'s cursor lowered to the rows' oldest (the same map when nothing changes) */
export function noteOldest(
  map: ReadonlyMap<string, OlderCursor>,
  key: string,
  rows: readonly { created_at?: unknown; id?: unknown }[],
  exact = false,
): ReadonlyMap<string, OlderCursor> {
  const o = oldestOf(rows, exact);
  const cur = map.get(key);
  if (o === null || (cur !== undefined && !olderThan(o, cur))) return map;
  const next = new Map(map);
  next.set(key, o);
  return next;
}

/** the cursor an older page of (kind, character) reads below; null = none yet */
export function olderCursor(map: ReadonlyMap<string, OlderCursor>, kind?: string | null, characterId?: string | null): OlderCursor | null {
  return map.get(olderKey(kind, characterId)) ?? (kind ? map.get(olderKey(kind)) : undefined) ?? map.get(olderKey()) ?? null;
}

/** The PostgREST or() of "older than the cursor": created_at < at, or = at with a lower id; without an id, everything
 *  from its time down (`<=`). The time is quoted (it holds ':' '.' '+'). Read it newest first by created_at, then id. */
export function olderThanFilter(c: OlderCursor): string {
  return c.id ? `created_at.lt."${c.at}",and(created_at.eq."${c.at}",id.lt.${c.id})` : `created_at.lte."${c.at}"`;
}

type NamedCharacter = { id: string; name: string };

/** the kind when exactly one of the four is picked; else none */
export function olderKindOf(kinds: Iterable<string>): OlderKind | undefined {
  const k = [...new Set(kinds)];
  return k.length === 1 && (OLDER_KINDS as readonly string[]).includes(k[0]) ? (k[0] as OlderKind) : undefined;
}

/** a picked entry → a saved character's id: the id itself (any case), or the lower-case name of exactly ONE saved one */
function characterIdOf(entry: string, characters: readonly NamedCharacter[]): string | undefined {
  const e = entry.toLowerCase();
  const byId = characters.find((c) => c.id.toLowerCase() === e);
  if (byId) return byId.id;
  if (isCharacterUuid(e)) return e;
  const byName = characters.filter((c) => c.name.toLowerCase() === e);
  return byName.length === 1 ? byName[0].id : undefined;
}

/** what the older pages ask for under the Feed's filter (see the header) */
export function olderTargetOf(picked: ReadonlySet<string>, characters: readonly NamedCharacter[], kinds: Iterable<string> = []): OlderTarget {
  const kind = olderKindOf(kinds);
  const characterId = picked.size === 1 ? characterIdOf([...picked][0], characters) : undefined;
  return { ...(kind ? { kind } : {}), ...(characterId ? { characterId } : {}) };
}

/** the picked set as filterItems matches it: a saved character's id → its lower-case name (the same set when none is) */
export function pickedNamesOf(picked: ReadonlySet<string>, characters: readonly NamedCharacter[]): ReadonlySet<string> {
  let changed = false;
  const out = new Set<string>();
  for (const p of picked) {
    const c = characters.find((x) => x.id.toLowerCase() === p.toLowerCase());
    if (c) changed = true;
    out.add(c ? c.name.toLowerCase() : p);
  }
  return changed ? out : picked;
}
