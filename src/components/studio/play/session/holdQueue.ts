// OP9 (vi) (2026-12-13, the audit's owed pin): the changes to the sessions asked while a KEPT open answer shows
// (openKept.ts) are held, then made — in the order asked — once the fresh answer is in. Pure (useSessions keeps one).

export type Hold = {
  /** a kept answer is shown: hold from now on */
  start(): void;
  /** run now, or — while holding — once released */
  at(run: () => void): void;
  /** the fresh answer is in: every held change is made, in order, and nothing is held any more */
  release(): void;
  /** the visit's read went away (another keeper): the held changes are dropped, nothing is held */
  drop(): void;
  holding(): boolean;
};

export function newHold(): Hold {
  let queue: (() => void)[] | null = null;
  return {
    start() {
      queue = [];
    },
    at(run) {
      if (queue) queue.push(run);
      else run();
    },
    release() {
      const q = queue ?? [];
      queue = null;
      for (const run of q) run();
    },
    drop() {
      queue = null;
    },
    holding: () => queue !== null,
  };
}
