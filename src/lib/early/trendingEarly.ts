// SP-W5 6 cold open (2026-12-12): on a document load of /trending the Trending tab's view read (GET /api/trending/view)
// starts with the document instead of after the page's code. Measured on www (2 cold loads): the HTML ended at
// 0.79-1.39 s and the view left only at 1.05-2.25 s, after the scripts; its own server time is 0.21-0.33 s (Server-Timing,
// SP-W5 4). History's early boot (lib/early/historyEarly.ts, OP11) is the shape copied here:
//   - TRENDING_EARLY_BOOT, an async inline MODULE in the root layout beside the Studio's and History's (a plain inline
//     script waits for every stylesheet ahead of it and holds the parser): on /trending with NO query (the strip's tab,
//     the app's home, a sign-in's landing) it builds the page's own key — the Trending tab's trSearch for an empty URL,
//     which names only the character: the last one this browser kept (TRENDING_CHAR_KEY, the page's localStorage key,
//     read the way the page reads it: a value other than "all" is the character), else "all" — writes the start time and
//     the key, then starts the SAME GET the page makes (trendingViewUrl) and keeps the promise on window. It never throws
//     and never rejects: a non-2xx answer, bad JSON or any failure → null. A URL with a query (filters, a view, a
//     profile, the tile flag): no read — that key is the page's to build (readTrUrl + trSearch).
//   - takeTrendingEarly(key): the view hook's reload takes it ONCE (the taken mark is set first, the keys are cleared,
//     whatever was there); it is used only when its key is the key the page asks and it started under 10 s ago, and
//     only when its answer has the view's shape (earlyViewOr) — anything else → the page's own read, as before.
//     The page asks its first key only once its kept choices are read (TrendingPage prefsRead), so a kept character
//     never sends a first read for "all".
//   - Sign-out drops it (AccountMenu, beside the Studio's hint): nothing read for one session is taken in another.
// The page's key on the same inputs = the boot's key: scripts/trending-view-golden.mts (h) runs the boot and compares.
// No dependencies: the root layout (a server component) imports this file.

/** the Trending tab's view read */
export const TRENDING_VIEW_PATH = "/api/trending/view";
/** its URL for the page's query `qs` (+ `extra`: since, limit) — the one builder of the hook's reads and the boot's. Pure. */
export const trendingViewUrl = (qs: string, extra: Record<string, string> = {}): string => {
  const q = [qs, new URLSearchParams(extra).toString()].filter(Boolean).join("&");
  return q ? `${TRENDING_VIEW_PATH}?${q}` : TRENDING_VIEW_PATH;
};
/** the page whose document load starts it (the Trending tab; its query must be empty) */
export const TRENDING_EARLY_PATH = "/trending";
/** where the Trending page keeps the last character picked in its Character filter ("all" = none) */
export const TRENDING_CHAR_KEY = "rs.trending.character";
/** where the boot script keeps the promise, the time it started (Date.now()), the key it read, and the take's mark */
export const TRENDING_EARLY_KEYS = { answer: "__rsTrendingEarly", at: "__rsTrendingEarlyAt", key: "__rsTrendingEarlyKey", taken: "__rsTrendingEarlyTaken" } as const;
/** an early read older than this is dropped (History's, the Library's and the Studio's 10 s) */
export const TRENDING_EARLY_MAX_MS = 10_000;

const j = JSON.stringify;
const K = TRENDING_EARLY_KEYS;
export const TRENDING_EARLY_BOOT = `(function(){try{var w=window;if(location.pathname!==${j(TRENDING_EARLY_PATH)}||location.search!==""||typeof fetch!=="function"||w[${j(K.taken)}])return;var c=null;try{c=localStorage.getItem(${j(TRENDING_CHAR_KEY)})}catch(e){}var q=new URLSearchParams({character:c&&c!=="all"?c:"all"}).toString();w[${j(K.at)}]=Date.now();w[${j(K.key)}]=q;w[${j(K.answer)}]=fetch(${j(TRENDING_VIEW_PATH)}+"?"+q,{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})}catch(e){}})()`;

type Host = Record<string, unknown>;
const windowHost = (): Host | undefined => (typeof window === "undefined" ? undefined : (window as unknown as Host));

/** the early read for the page's key `key`, once: its promise (the answer or null) when it was read for that key and
 *  started under TRENDING_EARLY_MAX_MS ago; else null. The taken mark is set first and every key is cleared, whatever was
 *  there, so a boot that runs later starts nothing and an answer read for another key is never kept. */
export function takeTrendingEarly(key: string, host: Host | undefined = windowHost(), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[K.taken] = true;
  const p = host[K.answer];
  const at = host[K.at];
  const k = host[K.key];
  host[K.answer] = undefined;
  host[K.at] = undefined;
  host[K.key] = undefined;
  if (!p || typeof (p as Promise<unknown>).then !== "function") return null;
  if (k !== key) return null;
  if (typeof at !== "number" || !(now - at >= 0 && now - at <= TRENDING_EARLY_MAX_MS)) return null;
  return p as Promise<unknown>;
}

/** sign-out: whatever the boot read is dropped (and no later boot of this document reads) */
export function dropTrendingEarly(host: Host | undefined = windowHost()): void {
  if (!host) return;
  host[K.taken] = true;
  host[K.answer] = undefined;
  host[K.at] = undefined;
  host[K.key] = undefined;
}

/** the route's clean answer: { ids: [...], items: [...], summary: {...} } */
export const isViewAnswer = (v: unknown): boolean => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const o = v as { ids?: unknown; items?: unknown; summary?: unknown };
  return Array.isArray(o.ids) && Array.isArray(o.items) && !!o.summary && typeof o.summary === "object" && !Array.isArray(o.summary);
};

/** the early answer when it is a clean view, else `read()` (also when the early promise somehow rejects) */
export async function earlyViewOr<T>(early: Promise<unknown> | null, read: () => Promise<T>): Promise<T> {
  if (early) {
    const v = await early.catch(() => null);
    if (isViewAnswer(v)) return v as T;
  }
  return read();
}
