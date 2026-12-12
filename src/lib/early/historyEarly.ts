// OP11 cold open (2026-12-12): on a document load of /history the page's full read (GET /api/history/read) starts with
// the document instead of after the page's code. Measured on www (cache off): the read left at 1.0 s — after the scripts
// (0.68) and the Realtime channel's /auth/v1/user (0.75–0.99) — and the first rows came at 1.70–1.84 s.
//   - HISTORY_EARLY_BOOT, an async inline MODULE in the root layout, ahead of the theme script (a plain inline script waits
//     for every stylesheet ahead of it and holds the parser; the Studio's boot, OP9, the same): on /history it
//     writes the start time, then starts the SAME GET the hook's first pass makes (historyReadUrl(1, true): page scale 1,
//     the Trash ids) and keeps the promise on window. It never throws and never rejects: a non-2xx answer, bad JSON or
//     any failure → null. No hint is needed: the route answers for the session's account, and the query is fixed.
//   - takeHistoryEarly(): the hook's first pass (nothing held yet, scale 1) takes it ONCE, under 10 s; both keys are
//     cleared on take and a taken mark is left: a boot that runs after the take finds it and starts nothing. The hook uses it only when it is a clean answer of the right shape (isHistoryAnswer); anything
//     else → the normal route read, then the browser's own read, as before (historyRoute.ts readHistoryFirst).
// The snapshot is older than the Realtime channel (it joins after the page's code): a run it shows running that finishes
// before the join sends no event — the hook's 10 s poll while anything runs reads it again (pinned: history-ui EB6).
// When one is waiting (hasHistoryEarly) the hook's first pass runs at mount, not after the channel's user check
// (/auth/v1/user): the channel's own pass is then a live re-read (EB7).
// The same boot starts the character list too (lib/early/charactersEarly.ts): History's first rows wait for it.
// No dependencies but charactersEarly.ts (none either): the root layout (a server component) imports this file.

import { CHARACTERS_EARLY_START } from "@/lib/early/charactersEarly";

/** History's full read */
export const HISTORY_READ_PATH = "/api/history/read";
/** its URL at page scale k (+ the Trash ids) — the one builder of the hook's route read and the boot script. Pure. */
export const historyReadUrl = (k: number, trash: boolean): string => `${HISTORY_READ_PATH}?k=${k}${trash ? "&trash=1" : ""}`;
/** the page whose document load starts it (History's list; a run's own page /history/<id> reads otherwise) */
export const HISTORY_EARLY_PATH = "/history";
/** where the boot script keeps the promise and the time it started (Date.now()) */
export const HISTORY_EARLY_KEYS = { answer: "__rsHistoryEarly", at: "__rsHistoryEarlyAt", taken: "__rsHistoryEarlyTaken" } as const;
/** an early read older than this is dropped (the Library's and the Studio's 10 s) */
export const HISTORY_EARLY_MAX_MS = 10_000;

const j = JSON.stringify;
// each read is started unless its own taken mark is there (History's first pass and fetchCharacters' first read each
// leave theirs): a boot that runs after both starts nothing
export const HISTORY_EARLY_BOOT = `(function(){try{var w=window;if(location.pathname!==${j(HISTORY_EARLY_PATH)}||typeof fetch!=="function")return;if(!w[${j(HISTORY_EARLY_KEYS.taken)}]){w[${j(HISTORY_EARLY_KEYS.at)}]=Date.now();w[${j(HISTORY_EARLY_KEYS.answer)}]=fetch(${j(historyReadUrl(1, true))},{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}${CHARACTERS_EARLY_START}}catch(e){}})()`;

type Host = Record<string, unknown>;

/** an early read is waiting to be taken (there is one, started under HISTORY_EARLY_MAX_MS ago, not taken yet) — a look,
 *  nothing is cleared: the hook then asks its first pass at mount instead of after the Realtime channel's user check */
export function hasHistoryEarly(host: Host | undefined = typeof window === "undefined" ? undefined : (window as unknown as Host), now = Date.now()): boolean {
  if (!host || host[HISTORY_EARLY_KEYS.taken]) return false;
  const p = host[HISTORY_EARLY_KEYS.answer];
  const at = host[HISTORY_EARLY_KEYS.at];
  return !!p && typeof (p as Promise<unknown>).then === "function" && typeof at === "number" && now - at >= 0 && now - at <= HISTORY_EARLY_MAX_MS;
}

/** the early read, once: its promise (the answer or null), or null when there is none, it was taken, or it started more
 *  than HISTORY_EARLY_MAX_MS ago (then it is dropped); both keys are cleared whatever it was, and the taken mark is left
 *  so a boot that runs after the take (late) starts no read nobody would take */
export function takeHistoryEarly(host: Host | undefined = typeof window === "undefined" ? undefined : (window as unknown as Host), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[HISTORY_EARLY_KEYS.taken] = true;
  const p = host[HISTORY_EARLY_KEYS.answer];
  const at = host[HISTORY_EARLY_KEYS.at];
  host[HISTORY_EARLY_KEYS.answer] = undefined;
  host[HISTORY_EARLY_KEYS.at] = undefined;
  if (!p || typeof (p as Promise<unknown>).then !== "function") return null;
  if (typeof at !== "number" || !(now - at >= 0 && now - at <= HISTORY_EARLY_MAX_MS)) return null;
  return p as Promise<unknown>;
}
