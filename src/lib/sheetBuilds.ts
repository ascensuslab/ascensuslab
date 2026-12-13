// SH1 (2026-12-13) — "sheet builds": the generations made to BUILD a character's sheet (her reference slots, extras,
// templates, 360° videos, and their rejected tries). They clutter her page's Generations grid (MadeWith), so that grid
// hides them; nothing else does — they stay in the Feed, the Library, Saved and storage, and nothing is ever deleted.
// Two ways a generation is one:
//   1. her stored list — characters.settings.sheet_builds.hidden (generation ids), written by
//      scripts/references/hide-sheet-gens.mts --go and by the lightbox's Hide / Show on her page
//      (POST /api/characters/sheet-builds);
//   2. the run's marker — a run whose Studio page carries `studio.sheetBuild: true` (run-definition / the Studio routes
//      keep `studio` verbatim as workflow_runs.params.studio): every generation of that run is one, with no list write.
//      A future sheet-building script adds `sheetBuild: true` to the body's `studio` object.
// characters.settings.sheet_builds.shown = the ones the owner showed again by hand: the marker no longer hides them.
// The list is server-only: readSettings (charactersServer) leaves it out, so no character read carries it to a browser;
// the made-with route answers the ids to hide with her first page. Pure, client-safe (the grid and the routes share it).

/** the key under characters.settings */
export const SHEET_BUILDS_KEY = "sheet_builds";
/** the marker on a run's Studio page (workflow_runs.params.studio) */
export const SHEET_BUILD_STAMP = "sheetBuild";
/** the most ids one list keeps (a list past it keeps its newest additions) */
export const SHEET_LIST_MAX = 5000;

export type SheetBuilds = {
  /** generation ids hidden from her Generations grid */
  hidden: string[];
  /** generation ids shown again by hand (a run's marker does not hide them) */
  shown: string[];
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const idsOf = (v: unknown): string[] => {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const x of v) if (typeof x === "string" && UUID_RE.test(x)) out.add(x.toLowerCase());
  return [...out].slice(-SHEET_LIST_MAX);
};

/** her stored lists, from her raw settings (anything else = empty lists) */
export function readSheetBuilds(settings: unknown): SheetBuilds {
  const sb = isObj(settings) ? settings[SHEET_BUILDS_KEY] : null;
  if (!isObj(sb)) return { hidden: [], shown: [] };
  const hidden = idsOf(sb.hidden);
  const h = new Set(hidden);
  return { hidden, shown: idsOf(sb.shown).filter((x) => !h.has(x)) };
}

/** one generation hidden (`hide`) or shown again: it moves to that list and leaves the other */
export function withSheetBuild(sb: SheetBuilds, id: string, hide: boolean): SheetBuilds {
  const low = id.toLowerCase();
  const hidden = sb.hidden.filter((x) => x !== low);
  const shown = sb.shown.filter((x) => x !== low);
  return hide ? { hidden: [...hidden, low].slice(-SHEET_LIST_MAX), shown } : { hidden, shown: [...shown, low].slice(-SHEET_LIST_MAX) };
}

/** ids ADDED to the hidden list (the script's --go): never one the owner showed again, never a removal */
export function addSheetBuilds(sb: SheetBuilds, ids: readonly string[]): SheetBuilds {
  const shown = new Set(sb.shown);
  const have = new Set(sb.hidden);
  const add = ids.map((x) => x.toLowerCase()).filter((x) => UUID_RE.test(x) && !shown.has(x) && !have.has(x));
  return { hidden: [...sb.hidden, ...new Set(add)].slice(-SHEET_LIST_MAX), shown: sb.shown };
}

/** her raw settings with these lists in (every other key kept as stored) */
export function settingsWithSheetBuilds(settings: unknown, sb: SheetBuilds): Record<string, unknown> {
  return { ...(isObj(settings) ? settings : {}), [SHEET_BUILDS_KEY]: { hidden: sb.hidden, shown: sb.shown } };
}

/** a run's params carry the marker (params.studio.sheetBuild === true) */
export function isSheetBuildRun(params: unknown): boolean {
  const st = isObj(params) ? params.studio : null;
  return isObj(st) && st[SHEET_BUILD_STAMP] === true;
}

/** the ids a page hides: her list, plus the rows of marked runs, minus the ones shown again */
export function sheetHiddenOf(sb: SheetBuilds, marked: readonly string[]): string[] {
  const shown = new Set(sb.shown);
  return [...new Set([...sb.hidden, ...marked.map((x) => x.toLowerCase()).filter((x) => !shown.has(x))])];
}

export const SHEET_COPY = {
  show: (n: number) => `Show sheet builds (${n})`,
  hide: (n: number) => `Hide sheet builds (${n})`,
  toggleTip: "The generations made to build her sheet (references, templates, 360° videos and their tries) are hidden here. They stay in the Feed.",
  hideOne: "Hide from her page",
  hideOneTip: "A sheet build: hidden from her Generations here only. It stays in the Feed, the Library and storage.",
  showOne: "Show on her page",
  showOneTip: "Back among her Generations on this page.",
  failed: "Could not change it. Try again.",
} as const;
