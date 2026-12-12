// OP9 first load (2026-12-08; audit-1207/wave3/op9.md "First load"): on a document load of /studio the open read starts
// with the document instead of after the page's code (on www, cache off, it left 0.65–1.05 s after the first script).
//   - The hint: the Studio writes { who, kept } (the keeper, and the session it keeps open or null when none is kept yet:
//     a browser that never picked a session tab gains too) to STUDIO_HINT_KEY whenever it reads or changes the kept
//     session; it is removed on sign-out and when there is no keeper. Nothing else is in it.
//   - STUDIO_EARLY_BOOT, an async inline module, first in the root layout's body (12-12: a plain inline script waited for
//     the page's 17 stylesheets, and so would any script after one): on /studio, with a hint, it writes
//     the start time FIRST, then starts the same GET useSessions makes (openUrlOf — one builder for both), and keeps the
//     promise on window. The promise never rejects: any failure, a non-2xx answer or bad JSON → null.
//   - takeStudioEarly(): the Studio's first read takes it ONCE, only for the same keeper and the same kept id (null
//     matches only null) and under 10 s; every key is cleared on take, whatever the answer. Anything else → the normal
//     read. It also leaves `taken` on window: a boot script that runs after the Studio's first read (a browser that ran
//     the module late) returns at once instead of asking a read nobody takes.
// Every /studio query asks the same first read (useSessions reads `studio=all&kept=<kept>` whatever the URL says; ?open=
// switches session after it, OP9 A1), so the script does not look at the query.
// No dependencies: the root layout (a server component) imports this file.

/** the Studio's open read */
export const STUDIO_OPEN_PATH = "/api/studio/open";
/** the open read's URL — the one useSessions asks and the boot script builds (from a template of this function). Pure. */
export const openUrlOf = (studio: "all" | "image" | "video", kept: string | null): string => `${STUDIO_OPEN_PATH}?studio=${studio}${kept ? `&kept=${kept}` : ""}`;
/** the page whose document load starts it */
export const STUDIO_EARLY_PATH = "/studio";
/** the hint's localStorage key: { who, kept } */
export const STUDIO_HINT_KEY = "studio-open-hint:v1";
/** where the boot script keeps the promise, the time it STARTED (Date.now()), and the keeper and kept id it asked for;
 *  `taken`: set by the Studio's first read (takeStudioEarly) — a boot script that runs after it (a browser that runs the
 *  module late) then asks nothing, since nobody would take its answer */
export const STUDIO_EARLY_KEYS = { answer: "__rsStudioEarly", at: "__rsStudioEarlyAt", who: "__rsStudioEarlyWho", kept: "__rsStudioEarlyKept", taken: "__rsStudioEarlyTaken" } as const;
/** an early read older than this is dropped (the same 10 s as the press's and the Library's) */
export const STUDIO_EARLY_MAX_MS = 10_000;
/** a session id (lib/studio/session.ts isSessionId's pattern; the golden keeps them in step) */
export const STUDIO_KEPT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MARK = "__KEPT__";
const K = STUDIO_EARLY_KEYS;
const j = JSON.stringify;
export const STUDIO_EARLY_BOOT = `(function(){try{var w=window;if(w[${j(K.taken)}]||location.pathname!==${j(STUDIO_EARLY_PATH)}||typeof fetch!=="function")return;var h=JSON.parse(localStorage.getItem(${j(STUDIO_HINT_KEY)})||"null");if(!h||typeof h.who!=="string"||!h.who)return;var k=h.kept===null?null:h.kept;if(k!==null&&(typeof k!=="string"||!${STUDIO_KEPT_RE.toString()}.test(k)))return;w[${j(K.at)}]=Date.now();w[${j(K.who)}]=h.who;w[${j(K.kept)}]=k;w[${j(K.answer)}]=fetch(k===null?${j(openUrlOf("all", null))}:${j(openUrlOf("all", MARK))}.replace(${j(MARK)},k),{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}catch(e){}})()`;

type Hint = { who: string; kept: string | null };
type Host = Record<string, unknown>;
const store = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** keep the hint for the next document load: this keeper and its kept session (null when none is kept: the read then
 *  asks without one, as useSessions does); no keeper → no hint */
export function writeStudioHint(who: string, kept: string | null, s: Pick<Storage, "setItem" | "removeItem"> | null = store()): void {
  try {
    if (!s) return;
    if (who) s.setItem(STUDIO_HINT_KEY, JSON.stringify({ who, kept: kept && STUDIO_KEPT_RE.test(kept) ? kept : null } satisfies Hint));
    else s.removeItem(STUDIO_HINT_KEY);
  } catch {
    // a private window or full storage: no early read next time
  }
}
/** sign-out: no hint left behind */
export function clearStudioHint(s: Pick<Storage, "removeItem"> | null = store()): void {
  try {
    s?.removeItem(STUDIO_HINT_KEY);
  } catch {
    // nothing kept
  }
}

/** the boot script's read, once: its promise (the answer, or null on any failure) when it was started for this keeper and
 *  this kept session less than STUDIO_EARLY_MAX_MS ago; else null. Every key is cleared either way, and `taken` is set, so
 *  a boot script that runs after this (late) asks nothing. */
export function takeStudioEarly(who: string, kept: string | null, host: Host | undefined = typeof window === "undefined" ? undefined : (window as unknown as Host), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[K.taken] = true;
  const p = host[K.answer];
  const at = host[K.at];
  const w = host[K.who];
  const k = host[K.kept];
  host[K.answer] = undefined;
  host[K.at] = undefined;
  host[K.who] = undefined;
  host[K.kept] = undefined;
  if (!p || typeof (p as Promise<unknown>).then !== "function") return null;
  if (typeof at !== "number" || !(now - at >= 0 && now - at <= STUDIO_EARLY_MAX_MS)) return null;
  if (w !== who || k !== (kept ?? null)) return null; // the boot script keeps null or a checked id; null matches only null
  return p as Promise<unknown>;
}
