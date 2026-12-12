// OP10 follow-up (2026-12-08): the Library's list read starts with the page instead of after its code.
// Measured live (wave3/op10.md "Follow-up"): on a cold load the read only started once the scripts were in (1.07–1.46 s)
// and took 0.66–0.70 s; the tiles follow the data by 40 ms. So:
//   - LIBRARY_EARLY_BOOT — an inline script in the root layout (beside THEME_BOOT): on a document load of /library it starts
//     the same GET the page makes and keeps the promise on window. It never throws and never rejects (any failure → null).
//   - takeLibraryEarly() — the page's first read takes that promise ONCE (later reads, a write's re-read, a return visit:
//     none left → the normal read). fetchLibrary uses it only when it answered a clean list; anything else (401, offline,
//     bad JSON, an error answer) → the normal read, which says the error as before.
// The address is ONE constant (LIBRARY_READ_URL), read by the boot script and by fetchLibrary.
// SP-W5 7 (2026-12-12, the audit's read): the boot is an async inline MODULE in the root layout, beside the Studio's,
// History's and Trending's (a plain inline script waits for every stylesheet ahead of it and holds the parser: on www
// the read left 44-148 ms after the first stylesheet, History's module 1-4 ms). As History's, the take sets a taken mark
// first, so a boot that runs after the take starts no read nobody would take, and sign-out drops it (dropLibraryEarly).
// Its key is the one address: the boot and the page read the same LIBRARY_READ_URL, with no parameters.
// No dependencies: the root layout (a server component) imports this file.

/** the Library's list read — the boot script's and fetchLibrary's one address */
export const LIBRARY_READ_URL = "/api/wardrobe?library=1";
/** the page whose document load starts it */
export const LIBRARY_EARLY_PATH = "/library";
/** where the boot script keeps the promise */
export const LIBRARY_EARLY_KEY = "__rsLibraryEarly";
/** where it keeps the time it started (Date.now()) */
export const LIBRARY_EARLY_AT_KEY = "__rsLibraryEarlyAt";
/** the take's mark (SP-W5 7): set first by takeLibraryEarly; the boot reads nothing once it is there */
export const LIBRARY_EARLY_TAKEN_KEY = "__rsLibraryEarlyTaken";
/** an early read older than this is dropped and the normal read runs (the audit's hold on 281: a page that never asked
 *  must not show an old list as current; the Studio's own early read uses the same 10 s) */
export const LIBRARY_EARLY_MAX_MS = 10_000;

export const LIBRARY_EARLY_BOOT = `(function(){try{if(location.pathname===${JSON.stringify(LIBRARY_EARLY_PATH)}&&typeof fetch==="function"&&!window[${JSON.stringify(LIBRARY_EARLY_TAKEN_KEY)}]){window[${JSON.stringify(LIBRARY_EARLY_AT_KEY)}]=Date.now();window[${JSON.stringify(LIBRARY_EARLY_KEY)}]=fetch(${JSON.stringify(LIBRARY_READ_URL)},{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}}catch(e){}})()`;

type EarlyHost = Record<string, unknown>;

/** the early read, once: its promise (resolving to the answer or null), or null when there is none, it was taken, or it
 *  started more than LIBRARY_EARLY_MAX_MS ago (then it is dropped and cleared too). The taken mark is set first,
 *  whatever is there (SP-W5 7). */
export function takeLibraryEarly(host: EarlyHost | undefined = typeof window === "undefined" ? undefined : (window as unknown as EarlyHost), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[LIBRARY_EARLY_TAKEN_KEY] = true;
  const p = host[LIBRARY_EARLY_KEY];
  const at = host[LIBRARY_EARLY_AT_KEY];
  host[LIBRARY_EARLY_KEY] = undefined;
  host[LIBRARY_EARLY_AT_KEY] = undefined;
  if (!p || typeof (p as Promise<unknown>).then !== "function") return null;
  if (typeof at !== "number" || !(now - at >= 0 && now - at <= LIBRARY_EARLY_MAX_MS)) return null;
  return p as Promise<unknown>;
}

/** sign-out (SP-W5 7, the audit's shape): whatever the boot read is dropped, and no later boot of this document reads */
export function dropLibraryEarly(host: EarlyHost | undefined = typeof window === "undefined" ? undefined : (window as unknown as EarlyHost)): void {
  if (!host) return;
  host[LIBRARY_EARLY_TAKEN_KEY] = true;
  host[LIBRARY_EARLY_KEY] = undefined;
  host[LIBRARY_EARLY_AT_KEY] = undefined;
}

/** a clean list answer: an object whose `items` is an array (its `folders`, when present, an array too) */
export function isLibraryAnswer(v: unknown): v is { items: unknown[]; folders?: unknown[] } {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const o = v as { items?: unknown; folders?: unknown };
  return Array.isArray(o.items) && (o.folders === undefined || Array.isArray(o.folders));
}

/** the early answer when there is a clean one, else `read()` (also when the early promise somehow rejects) */
export async function earlyOr<T>(early: Promise<unknown> | null, read: () => Promise<T>): Promise<T> {
  if (early) {
    const v = await early.catch(() => null);
    if (isLibraryAnswer(v)) return v as T;
  }
  return read();
}
