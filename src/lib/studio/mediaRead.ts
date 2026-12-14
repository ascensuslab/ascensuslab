// VE8b: reading a file's size and length in the browser without ever hanging (pure: the document, the clock and the
// element are given). Chrome puts off a video's loading in a tab that was never shown, and may never answer for it: a
// read waits for the tab to be visible, counts visible seconds only, and opens the file again when nothing comes.
// Used by components/studio/play/useMediaSize.ts; `npm run voice-engine:golden`.

export const READ_WAIT_MS = 10_000;
export const READ_ATTEMPTS = 3;
/** files opened at the same time */
export const READ_SLOTS = 6;
/** a file that could not be read is not asked again before this */
export const READ_AGAIN_MS = 30_000;

export type ReadEnv = {
  visible: () => boolean;
  /** called at each change of the tab's visibility; returns the unsubscribe */
  onVisibility: (f: () => void) => () => void;
  now: () => number;
  /** one timer; returns its cancel */
  later: (f: () => void, ms: number) => () => void;
};
/** opens the file, answers once (null = it failed); returns what lets the element go */
export type OpenFile<T> = (answer: (v: T | null) => void) => () => void;

const SILENT = Symbol("silent");

/** one opening: started once the tab is visible; SILENT = nothing came in `waitMs` of visible time */
function openOnce<T>(open: OpenFile<T>, env: ReadEnv, waitMs: number): Promise<T | null | typeof SILENT> {
  return new Promise((done) => {
    let over = false;
    let opened = false;
    let release: (() => void) | null = null;
    let left = waitMs;
    let since = 0;
    let cancel: (() => void) | null = null;
    const end = (v: T | null | typeof SILENT) => {
      if (over) return;
      over = true;
      cancel?.();
      off();
      release?.();
      done(v);
    };
    const tick = () => {
      if (over) return;
      if (!env.visible()) {
        if (cancel) {
          cancel();
          cancel = null;
          left -= env.now() - since;
        }
        return;
      }
      if (!cancel) {
        since = env.now();
        cancel = env.later(() => end(SILENT), Math.max(0, left));
      }
      if (opened) return;
      opened = true;
      try {
        release = open(end);
      } catch {
        end(null);
      }
      // answered while opening: there was nothing to let go yet
      if (over) release?.();
    };
    const off = env.onVisibility(tick);
    tick();
  });
}

/** the file's answer, opened again when nothing comes, `attempts` times at most, then null. A failure is an answer. */
export async function readPatiently<T>(open: OpenFile<T>, env: ReadEnv, { waitMs = READ_WAIT_MS, attempts = READ_ATTEMPTS, slot = (job) => job() }: { waitMs?: number; attempts?: number; slot?: Slot } = {}): Promise<T | null> {
  for (let i = 0; i < attempts; i++) {
    // a slot per opening: a silent file goes back behind the ones still waiting for their first
    const v = await slot(() => openOnce(open, env, waitMs));
    if (v !== SILENT) return v;
  }
  return null;
}

export type Slot = <R>(job: () => Promise<R>) => Promise<R>;
/** `max` jobs at once, the others in order */
export function slots(max: number): Slot {
  let busy = 0;
  const queue: (() => void)[] = [];
  return async (job) => {
    if (busy >= max) await new Promise<void>((go) => queue.push(go));
    else busy++;
    try {
      return await job();
    } finally {
      // the place goes straight to the next one
      const next = queue.shift();
      if (next) next();
      else busy--;
    }
  };
}

export type KeptReads<T, K> = {
  /** url → its answer (null = could not be read; missing = still reading) */
  seen: ReadonlyMap<string, T | null>;
  /** the answer, read once; a null one is read again when asked later (`again`), and stays null until that read works */
  read: (url: string, kind: K) => Promise<T | null>;
  /** told at every answer kept */
  onRead: (f: () => void) => () => void;
  /** how many answers were kept: moves when a null becomes a size too, `seen.size` does not */
  count: () => number;
};
export function keptReads<T, K>({ ask, again, now, againMs = READ_AGAIN_MS }: { ask: (url: string, kind: K) => Promise<T | null>; again: (kind: K) => boolean; now: () => number; againMs?: number }): KeptReads<T, K> {
  const seen = new Map<string, T | null>();
  const reading = new Map<string, Promise<T | null>>();
  const failedAt = new Map<string, number>();
  const told = new Set<() => void>();
  let count = 0;
  return {
    seen,
    read(url, kind) {
      const going = reading.get(url);
      if (going) return going;
      const kept = seen.get(url);
      if (kept) return Promise.resolve(kept);
      if (kept === null && (!again(kind) || now() - (failedAt.get(url) ?? 0) < againMs)) return Promise.resolve(null);
      const p = ask(url, kind)
        .catch(() => null)
        .then((v) => {
          reading.delete(url);
          seen.set(url, v);
          if (v === null) failedAt.set(url, now());
          count++;
          for (const f of [...told]) f();
          return v;
        });
      reading.set(url, p);
      return p;
    },
    onRead(f) {
      told.add(f);
      return () => void told.delete(f);
    },
    count: () => count,
  };
}
