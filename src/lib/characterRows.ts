// "Made with X" — X as ANY subject (the character page's as built, R15 / RB1): Subject 1's column, params.characterIds
// containing X, or a model run's params.run.characterId. One pure module (MP1, 2026-10-27 — opus5-changes/
// 2026-10-27-made-with-paging/BRIEF.md): the character page's reads (useCharacterData — it re-exports this) and the
// Feed's older pages for one character (useJobsFeed loadOlder) ask the same or(). Client-safe, no React.
// (src/lib/search/server.ts repeats the words for the server; kept in step.)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** a character id as the rows store it (a UUID) */
export const isCharacterUuid = (id: string): boolean => UUID_RE.test(id);

/** The PostgREST or() filter for "X as any subject" (see the header). */
export const characterRowsFilter = (id: string): string =>
  UUID_RE.test(id) ? `character_id.eq.${id},params->characterIds.cs.["${id}"],params->run->>characterId.eq.${id}` : `character_id.eq.${id}`;
