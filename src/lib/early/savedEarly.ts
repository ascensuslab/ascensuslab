// SP-W5 16 (2026-12-13): on a document load of /saved the Saved page's first list read and its folder tree start with
// the document instead of after the page's code. Measured on www (b-results/sv-before-*.out, 8 cold loads each, medians
// after the document's end): both left 50-60 ms after the last JS file (+523-547 ms), the list waited 421-492 ms on
// the server and ended at +1206-1282, and the first tile followed it by ~100 ms. The Library's early boot
// (lib/early/libraryEarly.ts, SP-W5 7) is the shape copied here:
//   - SAVED_EARLY_BOOT, an async inline MODULE in the root layout beside the others (a plain inline script waits for every
//     stylesheet ahead of it and holds the parser): on /saved with no `folder` in the query (the strip's tab; a folder,
//     Trash included, is the page's own read) it writes the start time, then starts the SAME two GETs the page's first
//     pass makes — the first page of the whole list (savedListUrl, the page's one builder: SAVED_EARLY_LIST_URL) and the
//     folder tree (SAVED_FOLDERS_URL) — and keeps each promise on window, the list's with its key (its URL). Each read
//     has its own taken mark: a boot that runs after its take starts nothing for it. It never throws and never rejects:
//     a non-2xx answer, bad JSON or any failure → null.
//   - takeSavedListEarly(url) / takeSavedTreeEarly(): the page's first list read (SavedPage → readSavedFirst) and the
//     tree store's first read (useSaved readTree) each take theirs ONCE (the taken mark is set first, the keys cleared,
//     whatever was there); the list is used only when its key is the URL the page asks, each only when it started under
//     SAVED_EARLY_MAX_MS ago and its answer has the right shape (isSavedListAnswer / isSavedTreeAnswer) — anything else
//     (a 401, the 503 "being set up", offline) → the page's own read, which says the error as before.
//   - Any write through the Saved routes (useSaved `call` with a method other than GET) and sign-out (AccountMenu) drop
//     both (dropSavedEarly): nothing read before a write is shown after it, nothing read for one session in another.
//   - W1 (2026-12-13, the audit's GO on b-results/saved-click-plan.md): a PRESS on a link to /saved with no `folder`
//     (the shell's warmers, components/shell/warmers.ts — the Library's and the Studio's mechanism and trigger; never the
//     page already on screen, never Trash or a folder) starts the same two reads into the same slots (warmSavedEarly),
//     so a click no longer waits for the RSC answer, the route's code and the mount (~0.42-0.62 s on www) before the
//     list read starts. A slot is written fresh at the press — anything there before it is dropped, its start time and
//     key are the press's, its taken mark is cleared — unless a young read of the same key is already waiting there
//     (pointerdown + click, a double press: one pair of GETs). The page's first pass takes them exactly as a document
//     load's (the same key, 10 s, the shape check, once); a press that never arrives leaves reads nobody takes, which
//     age out. Writes (at their start AND when they answer) and sign-out drop them as before.
// F2b (2026-12-13, the audit's GO after F2's A/B, b-results/feed-boot-after.md): the tree's start is one statement,
// SAVED_TREE_EARLY_START (with its helper SAVED_EARLY_GET), which this boot runs as before (its text is byte for byte
// the same: scripts/feed-early-golden.mts pins it) and All generations' boot runs too (lib/early/feedEarly.ts, /feed
// with an empty query): a Saved tag is its folder's PATH (useSavedMarks savedInOf through the tree), and the Feed's
// first tree read (useSavedTree → refreshSavedTree / freshSavedTree → readTree) takes this same slot, under the same
// rules (once, 10 s, the shape; every write through the Saved routes and sign-out drop it).
// The page's first URL on the same inputs = the boot's: scripts/saved-early-golden.mts runs the boot and compares.
//   - SV3 (2026-12-14): an address with one of the Trending Hub's sorts starts THAT view's read instead (savedEarlyListUrl:
//     the order and its first page), or none when a Type, a Character or a search narrows it.
// No dependencies: the root layout (a server component) imports this file. SAVED_EARLY_LIMIT = model.ts LIST_PAGE (pinned).

/** the Saved list read */
export const SAVED_ITEMS_PATH = "/api/saved/items";
/** the folder tree's read (useSaved readTree) */
export const SAVED_FOLDERS_URL = "/api/saved/folders";
/** the first page's size — lib/saved/model.ts LIST_PAGE (this file imports nothing; saved-early-golden pins them equal) */
export const SAVED_EARLY_LIMIT = 60;
/** a page of a folder's list (absent `offset` = 0, absent `limit` = the route's own page) — the one builder of the page's
 *  reads (useSaved readSavedList) and the boot's. Pure. */
export const savedListUrl = (folder: string | null, recursive: boolean, page: { offset?: number; limit?: number } = {}): string =>
  `${SAVED_ITEMS_PATH}?${new URLSearchParams({
    ...(folder ? { folder } : {}),
    ...(recursive ? { recursive: "1" } : {}),
    ...(page.offset ? { offset: String(page.offset) } : {}),
    ...(page.limit ? { limit: String(page.limit) } : {}),
  }).toString()}`;
/** the page's first read on /saved with no folder: the whole list, not recursive, the first page */
export const SAVED_EARLY_LIST_URL = savedListUrl(null, false, { limit: SAVED_EARLY_LIMIT });
/** SV3: a ranked view's first read (the Trending Hub's sorts; useSaved readSavedRank): the list's URL, then the sort and
 *  `order=1` (the whole order beside the page), then what narrows it. `now` = a re-read's clock. Pure. */
export const savedRankUrl = (o: { folder: string | null; recursive: boolean; sort: string; type?: string | null; character?: string | null; q?: string; limit: number; now?: number }): string =>
  `${savedListUrl(o.folder, o.recursive, { limit: o.limit })}&${new URLSearchParams({
    sort: o.sort,
    order: "1",
    ...(o.type ? { type: o.type } : {}),
    ...(o.character ? { character: o.character } : {}),
    ...(o.q ? { q: o.q } : {}),
    ...(o.now ? { now: String(o.now) } : {}),
  }).toString()}`;
/** the Trending Hub's sorts (model.ts isRankSort; this file imports nothing: saved-early-golden pins them equal) */
export const SAVED_EARLY_RANKS = ["trending_now", "trending", "views", "likes"] as const;
/** the first list read of a /saved address with no folder: the plain list, or (SV3) the ranked view's own. null = none
 *  worth starting (a ranked view narrowed by a Type, a Character or a search: the page asks for exactly that). Pure. */
export const savedEarlyListUrl = (search: string): string | null => {
  const sp = new URLSearchParams(search);
  const sort = SAVED_EARLY_RANKS.find((s) => s === sp.get("sort"));
  if (!sort) return SAVED_EARLY_LIST_URL;
  return sp.has("type") || sp.has("character") || sp.has("q") ? null : savedRankUrl({ folder: null, recursive: false, sort, limit: SAVED_EARLY_LIMIT });
};
/** the page whose document load starts them (no `folder` in its query) */
export const SAVED_EARLY_PATH = "/saved";
/** where the boot keeps each promise, its start time (Date.now()), the list's key, and each take's mark */
export const SAVED_EARLY_KEYS = {
  list: "__rsSavedEarly",
  listAt: "__rsSavedEarlyAt",
  listKey: "__rsSavedEarlyKey",
  listTaken: "__rsSavedEarlyTaken",
  tree: "__rsSavedTreeEarly",
  treeAt: "__rsSavedTreeEarlyAt",
  treeTaken: "__rsSavedTreeEarlyTaken",
} as const;
/** an early read older than this is dropped (the Library's, History's, Trending's and the Studio's 10 s) */
export const SAVED_EARLY_MAX_MS = 10_000;

const K = SAVED_EARLY_KEYS;
const j = JSON.stringify;
/** the boots' GET helper (`get(u)`: no-store, same-origin; a non-2xx answer, bad JSON or any failure → null) — a
 *  statement for a boot's try block, before SAVED_TREE_EARLY_START */
export const SAVED_EARLY_GET = `var get=function(u){return fetch(u,{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})};`;
/** F2b: the folder tree's early read — a statement for a boot's try block (`w` = window, `get` = SAVED_EARLY_GET):
 *  unless the tree's taken mark is set, its start time, then the GET into the tree's slot */
export const SAVED_TREE_EARLY_START = `if(!w[${j(K.treeTaken)}]){w[${j(K.treeAt)}]=Date.now();w[${j(K.tree)}]=get(${j(SAVED_FOLDERS_URL)})}`;
export const SAVED_EARLY_BOOT = `(function(){try{var w=window;if(location.pathname!==${j(SAVED_EARLY_PATH)}||typeof fetch!=="function"||new URLSearchParams(location.search).has("folder"))return;var s=new URLSearchParams(location.search),r=${j(SAVED_EARLY_RANKS)}.indexOf(s.get("sort"))>=0,u=r?(s.has("type")||s.has("character")||s.has("q")?null:${j(SAVED_EARLY_LIST_URL)}+"&sort="+s.get("sort")+"&order=1"):${j(SAVED_EARLY_LIST_URL)};${SAVED_EARLY_GET}if(u&&!w[${j(K.listTaken)}]){w[${j(K.listAt)}]=Date.now();w[${j(K.listKey)}]=u;w[${j(K.list)}]=get(u)}${SAVED_TREE_EARLY_START}}catch(e){}})()`;

type Host = Record<string, unknown>;
const windowHost = (): Host | undefined => (typeof window === "undefined" ? undefined : (window as unknown as Host));
const young = (at: unknown, now: number) => typeof at === "number" && now - at >= 0 && now - at <= SAVED_EARLY_MAX_MS;
const isPromise = (p: unknown): p is Promise<unknown> => !!p && typeof (p as Promise<unknown>).then === "function";

/** the early list read, once: its promise (the answer or null), or null when there is none, it was taken, its key is not
 *  `url`, or it started more than SAVED_EARLY_MAX_MS ago. The taken mark is set first and the keys are cleared, whatever
 *  was there. */
export function takeSavedListEarly(url: string, host: Host | undefined = windowHost(), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[K.listTaken] = true;
  const p = host[K.list];
  const at = host[K.listAt];
  const key = host[K.listKey];
  host[K.list] = undefined;
  host[K.listAt] = undefined;
  host[K.listKey] = undefined;
  if (!isPromise(p) || key !== url || !young(at, now)) return null;
  return p;
}

/** the early folder tree, once (as takeSavedListEarly; the tree read has no parameters) */
export function takeSavedTreeEarly(host: Host | undefined = windowHost(), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  host[K.treeTaken] = true;
  const p = host[K.tree];
  const at = host[K.treeAt];
  host[K.tree] = undefined;
  host[K.treeAt] = undefined;
  if (!isPromise(p) || !young(at, now)) return null;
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

/** W1: a press on a link to /saved (`search` = the link's query) starts the boot's two reads into the boot's slots —
 *  none for a link with a `folder` (Trash included). Each slot is written fresh (the press's start time and key, the
 *  taken mark cleared, whatever was there dropped) unless a young read of the same key is already waiting there.
 *  Never throws. → which reads it started. */
export function warmSavedEarly(
  search: string,
  host: Host | undefined = windowHost(),
  now = Date.now(),
  read: (u: string) => Promise<unknown> = getJson,
): { list: boolean; tree: boolean } {
  const none = { list: false, tree: false };
  try {
    if (!host || (read === getJson && typeof fetch !== "function")) return none;
    if (new URLSearchParams(search).has("folder")) return none;
    const url = savedEarlyListUrl(search);
    const list = !!url && !(isPromise(host[K.list]) && host[K.listKey] === url && young(host[K.listAt], now));
    if (list) {
      host[K.list] = undefined;
      host[K.listAt] = now;
      host[K.listKey] = url;
      host[K.listTaken] = false;
      host[K.list] = settledOf(read, url);
    }
    const tree = !(isPromise(host[K.tree]) && young(host[K.treeAt], now));
    if (tree) {
      host[K.tree] = undefined;
      host[K.treeAt] = now;
      host[K.treeTaken] = false;
      host[K.tree] = settledOf(read, SAVED_FOLDERS_URL);
    }
    return { list, tree };
  } catch {
    return none;
  }
}

/** a write, or sign-out: whatever the boot read is dropped, and no later boot of this document reads */
export function dropSavedEarly(host: Host | undefined = windowHost()): void {
  if (!host) return;
  host[K.listTaken] = true;
  host[K.treeTaken] = true;
  for (const k of [K.list, K.listAt, K.listKey, K.tree, K.treeAt]) host[k] = undefined;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** a clean list page (model.ts SavedPageAnswer): `entries` a list, `offset` / `limit` numbers, `outputs` a list when there */
export const isSavedListAnswer = (v: unknown): boolean =>
  isObj(v) && Array.isArray(v.entries) && typeof v.offset === "number" && typeof v.limit === "number" && (v.outputs === undefined || Array.isArray(v.outputs));
/** a clean tree (the folders route): `folders` a list, `reels` and `folder_count` numbers */
export const isSavedTreeAnswer = (v: unknown): boolean => isObj(v) && Array.isArray(v.folders) && typeof v.reels === "number" && typeof v.folder_count === "number";

/** the early answer when it is a clean one (`ok`), else `read()` (also when the early promise somehow rejects) */
export async function savedEarlyOr<T>(early: Promise<unknown> | null, ok: (v: unknown) => boolean, read: () => Promise<T>): Promise<T> {
  if (early) {
    const v = await early.catch(() => null);
    if (ok(v)) return v as T;
  }
  return read();
}
