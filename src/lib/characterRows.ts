// "Made with X" — X as ANY subject: Subject 1's column, params.characterIds containing X, or a model run's
// params.run.characterId. One pure module: the character page's reads (useCharacterData — it re-exports this) and the
// Feed's older pages for one character (useJobsFeed loadOlder) ask the same or(). Client-safe, no React.
// The server reads (src/lib/characterRowsServer.ts: the counts, the "made with" pages, Search) ask the same or().

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** a character id as the rows store it (a UUID) */
export const isCharacterUuid = (id: string): boolean => UUID_RE.test(id);

/** The PostgREST or() filter for "X as any subject" (see the header). */
export const characterRowsFilter = (id: string): string =>
  UUID_RE.test(id) ? `character_id.eq.${id},params->characterIds.cs.["${id}"],params->run->>characterId.eq.${id}` : `character_id.eq.${id}`;

/** a sound (an audio run's row) is never a character's "video" */
export const NOT_AUDIO = "params->run->>kind.is.null,params->run->>kind.neq.audio";

/** one "made with" page (GET /api/characters/made-with and useMadeWith read the same number): 150 rows — the heaviest
 *  150 in a row on production are ≈ 2.3 MB of JSON (12-07), well under a server function's 4.5 MB answer */
export const MADE_WITH_PAGE = 150;
