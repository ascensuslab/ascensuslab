// The client's read cache (2026-10-06, docs/INSTANT.md §1 rule 5 + §3 "Client cache") — CLIENT-SAFE, no
// React, nothing touched at import. Why: measured on prod that day, one Studio load called /api/characters ×4
// (0.9–1.6 s each) and /auth/v1/user ×7, and Studio → Characters → Studio read every list again, because each
// hook and page fetched its own copy. Here one module-level cache serves them all: it lives as long as the page
// (client-side navigation keeps it, a full reload starts empty).
//
//   cachedFetch(key, fetcher, { ttlMs = 15 s, focusFresh })
//     · one read per key at a time — concurrent callers share the promise in flight;
//     · a value younger than ttlMs answers at once; an older one answers at once AND is read again in the
//       background (subscribe() hears it land, the next call gets it);
//     · focusFresh: once the window lost focus after a value landed, the next call waits for a fresh read —
//       the focus re-reads keep seeing what another tab or the agent changed, as they did before the cache;
//       navigating inside the tab stays instant.
//   invalidate(key | prefix) drops values AND reads in flight (a read that lands after it is not kept): the
//   writers call it before they resolve, so the read a page does right after a write is fresh.
//   peek(key) — the last value, if any · subscribe(key | prefix, cb) — cb(key) after a value lands.
// A failed read keeps nothing: its waiters get the error, an older value stays. Without a window (the server,
// a script) every call goes straight to its fetcher — a module-level cache must never be shared by requests.

type Entry = {
  /** a value landed: `value` holds it, `at` = when (Date.now()) */
  has: boolean;
  value?: unknown;
  at: number;
  /** the focus epoch the value landed in (focusFresh: another epoch = the window lost focus since) */
  epoch: number;
  focusFresh: boolean;
  /** the read in flight, if any */
  pending?: Promise<unknown>;
};

export type CacheOptions = {
  /** how long a value answers without a background re-read (default 15 s) */
  ttlMs?: number;
  /** after the window lost focus, wait for a fresh read instead of answering the old value */
  focusFresh?: boolean;
};

export const DEFAULT_TTL_MS = 15_000;

const entries = new Map<string, Entry>();
const listeners = new Set<{ prefix: string; cb: (key: string) => void }>();
/** +1 on every window blur (watched from the first focusFresh call on) */
let epoch = 0;
let watchingBlur = false;

const inBrowser = () => typeof window !== "undefined";

function watchBlur(): void {
  if (watchingBlur) return;
  watchingBlur = true;
  window.addEventListener("blur", () => {
    epoch++;
  });
}

function notify(key: string): void {
  for (const l of [...listeners]) {
    if (!key.startsWith(l.prefix)) continue;
    try {
      l.cb(key);
    } catch (err) {
      // a listener's bug must not fail the read its value came from: reported like any handler's error
      queueMicrotask(() => {
        throw err;
      });
    }
  }
}

/** Start a read of `key` into `e`; it is kept only while `e` is still the key's entry and this read its
 *  latest (invalidate() deletes the entry, so a read it dropped lands nowhere). */
function read<T>(key: string, e: Entry, fetcher: () => Promise<T>): Promise<T> {
  const p: Promise<T> = new Promise<T>((resolve) => resolve(fetcher())).then(
    (value) => {
      if (entries.get(key) === e && e.pending === p) {
        e.pending = undefined;
        e.has = true;
        e.value = value;
        e.at = Date.now();
        e.epoch = epoch;
        notify(key);
      }
      return value;
    },
    (err: unknown) => {
      if (e.pending === p) e.pending = undefined;
      throw err;
    },
  );
  e.pending = p;
  return p;
}

/** `fetcher`'s answer for `key`, through the cache (see the header). */
export function cachedFetch<T>(key: string, fetcher: () => Promise<T>, opts: CacheOptions = {}): Promise<T> {
  if (!inBrowser()) return fetcher();
  let e = entries.get(key);
  if (!e) {
    e = { has: false, at: 0, epoch: 0, focusFresh: false };
    entries.set(key, e);
  }
  if (opts.focusFresh) {
    e.focusFresh = true;
    watchBlur();
  }
  if (e.has && !(e.focusFresh && e.epoch !== epoch)) {
    // stale: answer it now, read it again behind (a failure there keeps the value)
    if (Date.now() - e.at >= (opts.ttlMs ?? DEFAULT_TTL_MS) && !e.pending) read(key, e, fetcher).catch(() => {});
    return Promise.resolve(e.value as T);
  }
  return (e.pending as Promise<T> | undefined) ?? read(key, e, fetcher);
}

/** Drop the value and the read in flight of `keyOrPrefix` — one key, or every key starting with it
 *  ("wardrobe:" = every kind; "" = everything). */
export function invalidate(keyOrPrefix: string): void {
  for (const key of [...entries.keys()]) if (key.startsWith(keyOrPrefix)) entries.delete(key);
}

/** The last value of `key` (however old), or undefined when none landed (or it was invalidated). */
export function peek<T>(key: string): T | undefined {
  const e = entries.get(key);
  return e?.has ? (e.value as T) : undefined;
}

/** cb(key) after a value of `keyOrPrefix` lands (a first read, a re-read, a background re-read). → unsubscribe */
export function subscribe(keyOrPrefix: string, cb: (key: string) => void): () => void {
  const l = { prefix: keyOrPrefix, cb };
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
