// C1 + C2 (2026-12-13, the audit's GO on b-results/character-page-plan.md): one character's page (/characters/<id>)
// starts its two heavy first reads before the page's code instead of after it. Measured on www (f6419476, Aria): on a
// document load both left ~1.03 s after navigation start — after the 30 JS files — the references waited for the
// character list (ended 1.49 s at 1440) and Made with for its first page (907 kB raw, ~410 ms on the server; ended
// 2.02 s); on a click from Characters the list is in the client cache already (the references draw at once) and Made
// with's read left only after the RSC answer, the route's code and the mount (~0.6 s), its first picture at 1.37-1.66 s.
//   - CHARACTER_EARLY_BOOT (C1), an async inline MODULE in the root layout beside the others (a plain inline script waits
//     for every stylesheet ahead of it and holds the parser): ONLY on a document whose path is /characters/<id> with
//     <id> a uuid (CHARACTER_PAGE_RE: nothing else, no extra segment, no trailing slash) it starts
//       · her Made with page: the SAME GET useMadeWith's first read makes (madeWithUrl(id), the page's one builder; the
//         id lower-cased as the page does) into its own slot, with its key (the URL), its start time and its taken mark;
//       · the character list: charactersEarly's slot and statement (the read History's boot starts; fetchCharacters'
//         first read takes it — lib/characters.ts readCharacterList; one URL, CHARACTERS_READ_PATH, which that read asks).
//     Each read is started unless its taken mark is there. It never throws and never rejects: a non-2xx answer, bad
//     JSON or any failure → null.
//   - warmMadeWithEarly(path) (C2): a PRESS on a link to /characters/<id> (the shell's warmers, components/shell/
//     warmers.ts — a pattern row with the same uuid test, the same trigger as the other rows: pointerdown for the mouse,
//     click otherwise; never the page on screen) starts the same Made with read into the same slot: written fresh at
//     the press (its time and key, the taken mark cleared, anything there before dropped) unless a young read of the same
//     key is already waiting there (pointerdown + click, a double press: one GET). No list read at a press: the list's
//     client cache has it on every page that links here (Characters, the Studio, History…); fetchCharacters answers
//     from it as before.
//   - takeMadeWithEarly(url): useMadeWith's FIRST read of a page takes it ONCE (the taken mark is set first and the
//     keys cleared, whatever was there), only for its exact key, only when it started under MADE_WITH_EARLY_MAX_MS ago;
//     the hook uses it only when it is a clean answer (isMadeWithAnswer) — anything else (a 401, a 404, offline, bad
//     JSON) → the page's own read, which says its error as before. Later reads (focus, the live tick, older pages) never
//     take.
//   - dropCharacterEarly(): any character write (lib/characters.ts `write`: create, rename / retire, references, upload,
//     delete — at its start AND when it answers) and a sheet-build hide / show (useMadeWith setSheet, the same two
//     moments), and sign-out (AccountMenu) drop both slots and leave both marks: nothing read before a write is shown
//     after it, nothing read for one session in another.
// The boot's URLs = the page's: scripts/character-early-golden.mts runs the boot and compares them with the builders.
// No dependencies but charactersEarly.ts (none either): the root layout (a server component) imports this file.

import { CHARACTERS_EARLY_KEYS, CHARACTERS_EARLY_START, STATS_EARLY_KEYS } from "@/lib/early/charactersEarly";

/** a character's id as a path segment: a uuid, its hex in any case (the page lower-cases it) */
export const CHARACTER_ID_SOURCE = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
/** one character's page: /characters/<uuid>, nothing before or after (the route's path is case-sensitive) */
export const CHARACTER_PAGE_RE = new RegExp(`^/characters/(${CHARACTER_ID_SOURCE})$`);
/** the character whose page this path is (lower-cased, as CharacterPage's `cid`), or null. Pure. */
export function characterPageIdOf(pathname: string): string | null {
  const m = typeof pathname === "string" ? CHARACTER_PAGE_RE.exec(pathname) : null;
  return m ? m[1].toLowerCase() : null;
}

/** Made with's read (src/app/api/characters/made-with/route.ts) */
export const MADE_WITH_PATH = "/api/characters/made-with";
/** a Made with read: the first page, the page older than a cursor, or the rows by id — the one builder of the page's
 *  reads (useCharacterData readMadeWith) and the boot's (the first page). Pure. */
export function madeWithUrl(id: string, more: { at?: string; atId?: string | null; ids?: readonly string[] } = {}): string {
  const q = new URLSearchParams({ id });
  if (more.ids) q.set("ids", more.ids.join(","));
  if (more.at) q.set("at", more.at);
  if (more.atId) q.set("atId", more.atId);
  return `${MADE_WITH_PATH}?${q}`;
}
/** where the boot / a press keeps the promise, its start time (Date.now()), its key (the URL) and the take's mark */
export const MADE_WITH_EARLY_KEYS = {
  answer: "__rsMadeWithEarly",
  at: "__rsMadeWithEarlyAt",
  key: "__rsMadeWithEarlyKey",
  taken: "__rsMadeWithEarlyTaken",
} as const;
/** an early read older than this is dropped (the Library's, History's, Saved's and the Studio's 10 s) */
export const MADE_WITH_EARLY_MAX_MS = 10_000;

const K = MADE_WITH_EARLY_KEYS;
const j = JSON.stringify;
// the Made with read first (the longer one: ~410 ms on the server), then the list (charactersEarly's statement, `w`)
export const CHARACTER_EARLY_BOOT = `(function(){try{var w=window;if(typeof fetch!=="function")return;var m=${CHARACTER_PAGE_RE.toString()}.exec(location.pathname);if(!m)return;if(!w[${j(K.taken)}]){var u=${j(`${MADE_WITH_PATH}?`)}+new URLSearchParams({id:m[1].toLowerCase()}).toString();w[${j(K.at)}]=Date.now();w[${j(K.key)}]=u;w[${j(K.answer)}]=fetch(u,{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}${CHARACTERS_EARLY_START}}catch(e){}})()`;

type Host = Record<string, unknown>;
const windowHost = (): Host | undefined => (typeof window === "undefined" ? undefined : (window as unknown as Host));
const young = (at: unknown, now: number) => typeof at === "number" && now - at >= 0 && now - at <= MADE_WITH_EARLY_MAX_MS;
const isPromise = (p: unknown): p is Promise<unknown> => !!p && typeof (p as Promise<unknown>).then === "function";

/** the early Made with read, once: its promise (the answer or null), or null when there is none, it was taken, its key is
 *  not `url`, or it started more than MADE_WITH_EARLY_MAX_MS ago. The taken mark is set first and the keys are cleared,
 *  whatever was there. */
export function takeMadeWithEarly(url: string, host: Host | undefined = windowHost(), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[K.taken] = true;
  const p = host[K.answer];
  const at = host[K.at];
  const key = host[K.key];
  host[K.answer] = undefined;
  host[K.at] = undefined;
  host[K.key] = undefined;
  if (!isPromise(p) || key !== url || !young(at, now)) return null;
  return p;
}

const getJson = (u: string): Promise<unknown> =>
  fetch(u, { cache: "no-store", credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
/** never rejects: a failure is null (the page's take then makes its own read) */
const settledOf = (read: (u: string) => Promise<unknown>, u: string): Promise<unknown> => {
  try {
    return Promise.resolve(read(u)).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
};

/** C2: a press on a link to `path` starts her Made with page into the boot's slot — nothing unless `path` is one
 *  character's page (characterPageIdOf). The slot is written fresh (the press's start time and key, the taken mark
 *  cleared, whatever was there dropped) unless a young read of the same key is already waiting there. Never throws.
 *  → whether it started a read. */
export function warmMadeWithEarly(
  path: string,
  host: Host | undefined = windowHost(),
  now = Date.now(),
  read: (u: string) => Promise<unknown> = getJson,
): boolean {
  try {
    if (!host || (read === getJson && typeof fetch !== "function")) return false;
    const id = characterPageIdOf(path);
    if (!id) return false;
    const u = madeWithUrl(id);
    if (isPromise(host[K.answer]) && host[K.key] === u && young(host[K.at], now)) return false;
    host[K.answer] = undefined;
    host[K.at] = now;
    host[K.key] = u;
    host[K.taken] = false;
    host[K.answer] = settledOf(read, u);
    return true;
  } catch {
    return false;
  }
}

/** a character write, or sign-out: the early reads (her Made with page, the character list, and CH4's cards' numbers)
 *  are dropped and their marks left, so no later boot of this document reads again */
export function dropCharacterEarly(host: Host | undefined = windowHost()): void {
  if (!host) return;
  host[K.taken] = true;
  host[CHARACTERS_EARLY_KEYS.taken] = true;
  host[STATS_EARLY_KEYS.taken] = true;
  for (const k of [K.answer, K.at, K.key, CHARACTERS_EARLY_KEYS.answer, CHARACTERS_EARLY_KEYS.at, STATS_EARLY_KEYS.answer, STATS_EARLY_KEYS.at]) host[k] = undefined;
}

/** Made with's clean answer (a page): `rows` a list (its `runs`, `runsAsked`, `sheetHidden` are read as the page's own) */
export const isMadeWithAnswer = (v: unknown): v is { rows: unknown[] } =>
  !!v && typeof v === "object" && !Array.isArray(v) && Array.isArray((v as { rows?: unknown }).rows);
