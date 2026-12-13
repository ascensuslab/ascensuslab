// HK1 (2026-12-13; his yes 05:56Z on "Show History and Trending at once when you go back, like the Studio?"): a page's
// list as it stood when it was LEFT, kept in this tab, so that coming back paints it at once while the page's own fresh
// read (always made, always the one that counts) is on its way. The Studio's kept open answer (OP9 (vi),
// components/studio/play/openKept.ts) is the shape copied here, one store per page:
//   - What is kept: the page's own answer as its state held it on leaving (Realtime patches, live re-reads and writes
//     included — so no read is made to keep it), for ONE keeper (the account and the person, lib/studio/keep.ts
//     keeperOf; never "me" or "") and ONE query key (the page's read: its URL or query).
//   - Where: in memory and in sessionStorage (this tab only; a document load of the page finds it too).
//   - Taken ONCE: the page's first read takes it and clears it (memory and storage) whatever it holds; it is given only
//     for the same keeper and the same key, under KEPT_LIST_MAX_MS (10 min), with the page's shape check.
//   - Sign-out clears it (AccountMenu): every store's epoch moves, and a page left after that (the sign-out's own
//     navigation) keeps nothing (`keep(…, epochAtMount)`).
//   - It only paints: the page shows it, then the fresh answer replaces it — never a merge; a fresh read that fails or
//     is not in within KEPT_FRESH_WAIT_MS leaves nothing kept standing (each page's hook).
// Pure but for the module memory: the storage is passed in (the golden passes its own).

/** a kept list older than this is never painted (the Studio's 10 minutes) */
export const KEPT_LIST_MAX_MS = 10 * 60_000;
/** a kept paint whose fresh answer is not in after this is taken down (the Studio's FRESH_WAIT_MS) */
export const KEPT_FRESH_WAIT_MS = 10_000;

export type KeptStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Entry = { who: string; key: string; at: number; answer: unknown };

/** a keeper this can be kept for: a real account id (never the "me" of outside the app's shell, never empty) */
export const keeperOk = (who: unknown): who is string => typeof who === "string" && who.trim() !== "" && who !== "me";
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export const tabStore = (): KeptStore | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

export type KeptList<T> = {
  /** the sessionStorage key: { who, key, at, answer } */
  readonly storageKey: string;
  /** moves at every clear (sign-out); a page passes the value it saw at mount to `keep` */
  epoch(): number;
  /** keep `answer` for the next visit of this keeper and key (replaces what was kept). With `since`, nothing is kept
   *  when a clear came after it. → whether it was kept */
  keep(who: string, key: string, answer: T, opts?: { since?: number; at?: number; store?: KeptStore | null }): boolean;
  /** the kept answer for this keeper and key, ONCE: it is cleared whatever it holds. null = none, another keeper or key,
   *  older than the cap (or from the future), or not of the page's shape. A keeper of "me" / "" takes and drops nothing. */
  take(who: string, key: string, opts?: { now?: number; store?: KeptStore | null }): T | null;
  /** sign-out: nothing left behind, and a page left after it keeps nothing */
  clear(store?: KeptStore | null): void;
  /** for the goldens: forget everything */
  reset(): void;
};

export function keptList<T>(storageKey: string, isShape: (v: unknown) => v is T, maxMs = KEPT_LIST_MAX_MS): KeptList<T> {
  let mem: Entry | null = null;
  let cleared = 0;
  const drop = (s: KeptStore | null) => {
    mem = null;
    try {
      s?.removeItem(storageKey);
    } catch {
      // nothing kept
    }
  };
  return {
    storageKey,
    epoch: () => cleared,
    keep(who, key, answer, { since, at = Date.now(), store = tabStore() } = {}) {
      if (!keeperOk(who) || typeof key !== "string" || !key || (since !== undefined && since !== cleared) || !isShape(answer)) return false;
      mem = { who, key, at, answer };
      try {
        store?.setItem(storageKey, JSON.stringify(mem));
      } catch {
        // full storage or a private window: this document only
      }
      return true;
    },
    take(who, key, { now = Date.now(), store = tabStore() } = {}) {
      if (!keeperOk(who)) return null;
      let k: unknown = mem;
      if (!k) {
        try {
          const raw = store?.getItem(storageKey);
          k = raw ? JSON.parse(raw) : null;
        } catch {
          k = null;
        }
      }
      drop(store);
      if (!isObj(k) || k.who !== who || k.key !== key) return null;
      if (typeof k.at !== "number" || !(now - k.at >= 0 && now - k.at <= maxMs)) return null;
      return isShape(k.answer) ? k.answer : null;
    },
    clear(store = tabStore()) {
      cleared++;
      drop(store);
    },
    reset() {
      mem = null;
      cleared = 0;
    },
  };
}
