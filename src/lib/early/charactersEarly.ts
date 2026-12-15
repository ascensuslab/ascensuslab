// OP11 cold open (2026-12-12): a document load of /history also starts the character list (GET /api/characters) with
// the document. History's first rows wait for it (their names and avatars): on www it started after the page's scripts
// (0.87-1.1 s) and ended at about the same time as the Realtime channel's user check.
//   - CHARACTERS_EARLY_START, a statement list inside HISTORY_EARLY_BOOT's try (lib/early/historyEarly.ts; `w` is window):
//     unless the taken mark is there, it writes the start time, then starts the SAME GET fetchCharacters makes (no-store,
//     same-origin) and keeps the promise on window. It never rejects: a non-2xx answer, bad JSON or any failure → null.
//   - takeCharactersEarly(): fetchCharacters' first read on the page takes it ONCE, under 10 s; the taken mark is set
//     first, both keys are cleared. Only a clean answer of the right shape is used (isCharactersAnswer); anything else →
//     the normal GET. With nothing there (every page but a document load of /history) nothing changes.
//   - A character write drops it (characters.ts `write`), so a list read before a write is never used after it.
// C1 (2026-12-13): a document load of one character's page (/characters/<uuid>) starts it too, with the same statement
// (lib/early/characterEarly.ts, which also drops it — with her Made with read — on a write, at its start and its answer,
// and at sign-out).
// P1c (2026-12-13): a document load of /trending (no query) or /saved (no `folder`) starts it too, with the same
// statement, behind the profiles boot's path check (lib/early/profilesEarly.ts): the tiles' names are our characters'.
// CH4 (2026-12-14, walk 7 plan 4, b-results/characters-list-plan.md): a document load of the Characters list
// (/characters, the path exact) starts its two first reads with the document — the cards' numbers (GET
// /api/characters/stats?all=1, STATS_EARLY_START, its own slot) and the list (CHARACTERS_EARLY_START) — in
// CHARACTERS_LIST_EARLY_BOOT, an async inline module of the root layout. Measured on www: both waited for the page's
// code, then the numbers waited for the list's ids (two rounds, back to back).
//   - takeStatsEarly(): useCharacterStats' `?all=1` read (the `early` form: the list page and a character's page) takes
//     it ONCE, under 10 s; the taken mark is set first, both keys are cleared. Only a clean answer (isStatsAllAnswer) is
//     used; anything else → the hook's own GET. characterEarly.ts dropCharacterEarly drops it with the others (a
//     character write, sign-out).
// No dependencies: the root layout (a server component) imports this file directly and through historyEarly.ts,
// characterEarly.ts and profilesEarly.ts.

/** the character list's read (src/lib/characters.ts fetchCharacters) */
export const CHARACTERS_READ_PATH = "/api/characters";
/** where the boot keeps the promise, the time it started (Date.now()) and the take's mark */
export const CHARACTERS_EARLY_KEYS = { answer: "__rsCharactersEarly", at: "__rsCharactersEarlyAt", taken: "__rsCharactersEarlyTaken" } as const;
/** an early read older than this is dropped (History's, the Library's and the Studio's 10 s) */
export const CHARACTERS_EARLY_MAX_MS = 10_000;

const j = JSON.stringify;
export const CHARACTERS_EARLY_START = `if(!w[${j(CHARACTERS_EARLY_KEYS.taken)}]){w[${j(CHARACTERS_EARLY_KEYS.at)}]=Date.now();w[${j(CHARACTERS_EARLY_KEYS.answer)}]=fetch(${j(CHARACTERS_READ_PATH)},{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}`;

type Host = Record<string, unknown>;

/** the early list, once: its promise (the answer or null), or null when there is none, it was taken, or it started more
 *  than CHARACTERS_EARLY_MAX_MS ago (then it is dropped). The taken mark is set first, whatever is there, so a boot that
 *  runs later starts nothing; both keys are cleared. */
export function takeCharactersEarly(host: Host | undefined = typeof window === "undefined" ? undefined : (window as unknown as Host), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[CHARACTERS_EARLY_KEYS.taken] = true;
  const p = host[CHARACTERS_EARLY_KEYS.answer];
  const at = host[CHARACTERS_EARLY_KEYS.at];
  host[CHARACTERS_EARLY_KEYS.answer] = undefined;
  host[CHARACTERS_EARLY_KEYS.at] = undefined;
  if (!p || typeof (p as Promise<unknown>).then !== "function") return null;
  if (typeof at !== "number" || !(now - at >= 0 && now - at <= CHARACTERS_EARLY_MAX_MS)) return null;
  return p as Promise<unknown>;
}

/** the route's clean answer: { characters: [...] } */
export const isCharactersAnswer = (v: unknown): v is { characters: unknown[] } =>
  !!v && typeof v === "object" && Array.isArray((v as { characters?: unknown }).characters);

// ── CH4: the cards' numbers, and the Characters list's boot ──
/** the Characters list page (its document load starts the boot); the path exact — the page reads no query */
export const CHARACTERS_LIST_PATH = "/characters";
/** every character's numbers in one read (src/app/api/characters/stats/route.ts `?all=1`; useCharacterStats' `early` read) */
export const STATS_ALL_PATH = "/api/characters/stats?all=1";
/** where the boot keeps the numbers' promise, its start time (Date.now()) and the take's mark */
export const STATS_EARLY_KEYS = { answer: "__rsCharStatsEarly", at: "__rsCharStatsEarlyAt", taken: "__rsCharStatsEarlyTaken" } as const;
/** an early numbers read older than this is dropped (the list's 10 s) */
export const STATS_EARLY_MAX_MS = 10_000;

export const STATS_EARLY_START = `if(!w[${j(STATS_EARLY_KEYS.taken)}]){w[${j(STATS_EARLY_KEYS.at)}]=Date.now();w[${j(STATS_EARLY_KEYS.answer)}]=fetch(${j(STATS_ALL_PATH)},{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}`;
// the numbers first (the longer read on www: 542-761 ms against the list's 374-588), then the list
export const CHARACTERS_LIST_EARLY_BOOT = `(function(){try{var w=window;if(typeof fetch!=="function")return;if(location.pathname!==${j(CHARACTERS_LIST_PATH)})return;${STATS_EARLY_START}${CHARACTERS_EARLY_START}}catch(e){}})()`;

/** the early numbers read, once: its promise (the answer or null), or null when there is none, it was taken, or it
 *  started more than STATS_EARLY_MAX_MS ago (then it is dropped). The taken mark is set first, whatever is there;
 *  both keys are cleared. */
export function takeStatsEarly(host: Host | undefined = typeof window === "undefined" ? undefined : (window as unknown as Host), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[STATS_EARLY_KEYS.taken] = true;
  const p = host[STATS_EARLY_KEYS.answer];
  const at = host[STATS_EARLY_KEYS.at];
  host[STATS_EARLY_KEYS.answer] = undefined;
  host[STATS_EARLY_KEYS.at] = undefined;
  if (!p || typeof (p as Promise<unknown>).then !== "function") return null;
  if (typeof at !== "number" || !(now - at >= 0 && now - at <= STATS_EARLY_MAX_MS)) return null;
  return p as Promise<unknown>;
}

/** the `?all=1` route's clean answer: { ids: string[], stats: { [id]: … } } */
export const isStatsAllAnswer = (v: unknown): v is { ids: string[]; stats: Record<string, unknown> } => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const { ids, stats } = v as { ids?: unknown; stats?: unknown };
  return Array.isArray(ids) && ids.every((x) => typeof x === "string") && !!stats && typeof stats === "object" && !Array.isArray(stats);
};
