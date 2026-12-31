// KS1 (2026-12-17, Bartolic: "make sure the scroll position is saved wherever it was, so we don't have to scroll again if
// we go back. That should apply to a lot of things"): where a scroller was left, per place, and whether the page being
// shown is one the person came BACK to. The hook that keeps and puts back a scroller's place is lib/ui/useScrollPlace.ts.
//   - A place = { top, at } under a key the page names ("feed", "trending:view=profiles", "studio:image:<session>").
//     Kept in memory and in sessionStorage (this tab only: a document load of the page finds it too), the newest
//     PLACE_KEEP_MAX of them, none older than PLACE_MAX_MS.
//   - A return = the browser's Back / Forward (popstate, noted by the shell: `noteReturns`), or an in-app Back that says
//     so before it navigates (`markReturn`). It counts for the address it went to, for RETURN_MS.
// Pure but for the module memory and the browser's storage / location (each passed in or guarded).

/** a place is put back only if it was kept in the last … (a tab left open overnight starts at the top again) */
export const PLACE_MAX_MS = 12 * 60 * 60_000;
/** how many places the tab keeps (the oldest go first) */
export const PLACE_KEEP_MAX = 60;
/** a Back / Forward counts for the page it shows for this long (its first paint, its kept list, its first read) */
export const RETURN_MS = 10_000;

const STORAGE_KEY = "rs.scrollPlace:v1";
type Place = { top: number; at: number };
type Store = Pick<Storage, "getItem" | "setItem">;

const tabStore = (): Store | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};
const isPlace = (v: unknown): v is Place => !!v && typeof v === "object" && typeof (v as Place).top === "number" && typeof (v as Place).at === "number";

let mem: Map<string, Place> | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;

function places(store: Store | null): Map<string, Place> {
  if (mem) return mem;
  mem = new Map();
  try {
    const raw = store?.getItem(STORAGE_KEY);
    const obj: unknown = raw ? JSON.parse(raw) : null;
    if (obj && typeof obj === "object") for (const [k, v] of Object.entries(obj)) if (isPlace(v)) mem.set(k, v);
  } catch {
    // nothing kept
  }
  return mem;
}

function write(store: Store | null, now: number) {
  if (!mem) return;
  // the newest PLACE_KEEP_MAX, none past the cap
  const kept = [...mem.entries()].filter(([, p]) => now - p.at <= PLACE_MAX_MS).sort((a, b) => b[1].at - a[1].at).slice(0, PLACE_KEEP_MAX);
  mem = new Map(kept);
  try {
    store?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // full storage or a private window: this document only
  }
}

/** keep `top` as `key`'s place (memory at once; the tab's storage a moment after the last scroll) */
export function keepPlace(key: string, top: number, { now = Date.now(), store = tabStore(), soon = true }: { now?: number; store?: Store | null; soon?: boolean } = {}) {
  if (!key) return;
  const m = places(store);
  m.delete(key); // the newest last
  m.set(key, { top: Math.max(0, Math.round(top)), at: now });
  if (!soon) return write(store, now);
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    write(store, Date.now());
  }, 300);
}

/** `key`'s kept place (px from the top), or null: none, or older than the cap */
export function placeOf(key: string, { now = Date.now(), store = tabStore() }: { now?: number; store?: Store | null } = {}): number | null {
  const p = key ? places(store).get(key) : undefined;
  return p && now - p.at >= 0 && now - p.at <= PLACE_MAX_MS ? p.top : null;
}

// ── returns ──
let returned: { href: string; at: number } | null = null;
const hrefOf = (loc: Pick<Location, "pathname" | "search">) => `${loc.pathname}${loc.search}`;

/** an in-app Back (a "← Profiles" button): the page at `href` (path + query, as the address bar will show it) is a
 *  return — call it just before navigating there */
export function markReturn(href: string, now = Date.now()) {
  returned = { href, at: now };
}

// BK1: the address a list was last on (its filters are in it) — an in-app Back to it ("← History" on a run's page) goes
// there, not to the bare list
const lists = new Map<string, string>();
/** the list shown now is on this address */
export function noteListLeft(loc: Pick<Location, "pathname" | "search"> | null = typeof window === "undefined" ? null : window.location) {
  if (loc) lists.set(loc.pathname, hrefOf(loc));
}
/** the address `path` was last on in this tab, else `path` itself */
export const listLeftAt = (path: string): string => lists.get(path) ?? path;

/** whether the page now shown (`loc`, the address bar) was come back to in the last RETURN_MS */
export function cameBack(loc: Pick<Location, "pathname" | "search"> | null = typeof window === "undefined" ? null : window.location, now = Date.now()): boolean {
  return !!returned && !!loc && returned.href === hrefOf(loc) && now - returned.at >= 0 && now - returned.at <= RETURN_MS;
}

/** the shell, once: every Back / Forward marks the page it goes to as a return; a page hidden or left writes the places
 *  kept so far. → stop. The mark is made in the capture phase: before the router's own popstate listener, which may
 *  draw the page it goes back to (and run its effects) inside that event. */
export function noteReturns(): () => void {
  if (typeof window === "undefined") return () => {};
  const onPop = () => markReturn(hrefOf(window.location));
  // where the browser has the Navigation API, a Back / Forward is known before popstate too (a "traverse")
  const nav = (window as unknown as { navigation?: EventTarget }).navigation;
  const onNav = (e: Event) => {
    const n = e as Event & { navigationType?: string; destination?: { url?: string } };
    if (n.navigationType !== "traverse" || !n.destination?.url) return;
    try {
      const u = new URL(n.destination.url);
      if (u.origin === window.location.origin) markReturn(hrefOf(u));
    } catch {
      // not an address: popstate marks it
    }
  };
  const onHide = () => write(tabStore(), Date.now());
  window.addEventListener("popstate", onPop, { capture: true });
  nav?.addEventListener("navigate", onNav);
  window.addEventListener("pagehide", onHide);
  return () => {
    window.removeEventListener("popstate", onPop, { capture: true });
    nav?.removeEventListener("navigate", onNav);
    window.removeEventListener("pagehide", onHide);
  };
}

/** for the goldens: forget everything */
export function resetScrollPlaces() {
  mem = null;
  returned = null;
  lists.clear();
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = null;
}
