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
//   - SP-W5 14 (2026-12-13) the first screen's pictures: measured on www, the answer lands near the last JS file, then
//     the page's code still hydrates, renders the 60 tiles and lays them out before the first lazy <img> asks for its
//     file (~0.15-0.25 s later). The answer names the first tiles' first files (`stills`, lib/tileStill.ts — the
//     tile's own function); when it lands the boot starts the first screenful of them with `new Image()` — the same
//     URL, no crossorigin, the default referrer policy and priority, so the tile's own request is the same one (the
//     memory cache, else the HTTP cache: the variants are immutable for a year) and no file loads twice. The
//     screenful = the page's columns (the phone's 2, else the kept zoom of TRENDING_COLS) × the rows that start inside
//     the window (TRENDING_FIRST_SCREEN: the grid's top and the line under each tile, measured at 1440 and 390),
//     at most TRENDING_WARM_MAX — so a phone warms about 4, a laptop 12. Each URL once; the Image objects are kept on
//     window (TRENDING_EARLY_KEYS.warm) for the document's life; a missing or malformed `stills` (not an array, not an
//     https: address) starts nothing; nothing here throws or changes the answer the page takes.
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
/** the page's kept zoom (an index into TRENDING_COLS) and shape ("square" = 1:1 tiles) */
export const TRENDING_COLS_KEY = "rs.trending.cols";
export const TRENDING_SHAPE_KEY = "rs.trending.shape";
/** the desktop's column counts by zoom and the default zoom (= trendingModel's TR_COLS / TR_COLS_DEFAULT: a golden pins it) */
export const TRENDING_COLS = [9, 8, 7, 6, 5, 4] as const;
export const TRENDING_COLS_DEFAULT = 3;
/** the phone layout's query (= lib/useIsPhone PHONE_QUERY: a golden pins it) — 2 columns there, rows shape */
export const TRENDING_PHONE_QUERY = "(max-width: 700px)";
/** the first screen's geometry (px, measured on www 12-13: the grid's top in the window, the line under a tile's media,
 *  the grid's gap and its side padding) — only to count the tiles that start inside the window */
export const TRENDING_FIRST_SCREEN = { top: 155, under: 51, phoneTop: 136, phoneUnder: 61, phoneCols: 2, gap: 2, pad: 4 } as const;
/** at most this many pictures warmed (= lib/tileStill TILE_STILLS_MAX, the answer's length: a golden pins it) */
export const TRENDING_WARM_MAX = 12;
/** where the boot script keeps the promise, the time it started (Date.now()), the key it read, the take's mark, and the
 *  first screen's warmed Image objects */
export const TRENDING_EARLY_KEYS = { answer: "__rsTrendingEarly", at: "__rsTrendingEarlyAt", key: "__rsTrendingEarlyKey", taken: "__rsTrendingEarlyTaken", warm: "__rsTrendingWarm" } as const;
/** an early read older than this is dropped (History's, the Library's and the Studio's 10 s) */
export const TRENDING_EARLY_MAX_MS = 10_000;

const j = JSON.stringify;
const K = TRENDING_EARLY_KEYS;
const F = TRENDING_FIRST_SCREEN;
// the first screen's warm (SP-W5 14, the header): the page's columns and shape as the page reads them (TrendingHub's
// prefs: a stored zoom that is not a whole index → the default; storage refused → the defaults; the phone: 2, rows),
// the rows that start inside the window, at most TRENDING_WARM_MAX; each https: address once
const WARM = `function(v){try{var s=v&&v.stills;if(!Array.isArray(s)||typeof Image!=="function")return;var W=w.innerWidth,H=w.innerHeight;if(!(W>0&&H>0))return;var ph=false;try{ph=!!(typeof w.matchMedia==="function"&&w.matchMedia(${j(TRENDING_PHONE_QUERY)}).matches)}catch(e){}var C=${j(TRENDING_COLS)},z=${TRENDING_COLS_DEFAULT},sq=false;if(!ph)try{var g=localStorage.getItem(${j(TRENDING_COLS_KEY)}),n0=Number(g===null?NaN:g);if(n0===Math.floor(n0)&&n0>=0&&n0<C.length)z=n0;sq=localStorage.getItem(${j(TRENDING_SHAPE_KEY)})==="square"}catch(e){z=${TRENDING_COLS_DEFAULT};sq=false}var cols=ph?${F.phoneCols}:C[z],cw=(W-${F.pad}-(cols-1)*${F.gap})/cols;if(!(cw>0))return;var pitch=(sq?cw:cw*16/9)+(ph?${F.phoneUnder}:${F.under})+${F.gap},rows=Math.max(1,Math.ceil((H-(ph?${F.phoneTop}:${F.top}))/pitch)),n=Math.min(s.length,${TRENDING_WARM_MAX},cols*rows),seen={},keep=[];w[${j(K.warm)}]=keep;for(var i=0;i<n;i++){var u=s[i];if(typeof u!=="string"||u.length>2048||u.indexOf("https://")!==0||seen[u])continue;seen[u]=1;var im=new Image();im.src=u;keep.push(im)}}catch(e){}}`;
export const TRENDING_EARLY_BOOT = `(function(){try{var w=window;if(location.pathname!==${j(TRENDING_EARLY_PATH)}||location.search!==""||typeof fetch!=="function"||w[${j(K.taken)}])return;var c=null;try{c=localStorage.getItem(${j(TRENDING_CHAR_KEY)})}catch(e){}var q=new URLSearchParams({character:c&&c!=="all"?c:"all"}).toString(),warm=${WARM};w[${j(K.at)}]=Date.now();w[${j(K.key)}]=q;w[${j(K.answer)}]=fetch(${j(TRENDING_VIEW_PATH)}+"?"+q,{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).then(function(v){warm(v);return v}).catch(function(){return null})}catch(e){}})()`;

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
  host[K.warm] = undefined;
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
