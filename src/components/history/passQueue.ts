// History's read queue (OP11, 2026-12-08, the audit's condition 7): one read pass at a time; a call made while a pass runs
// waits for ITS OWN pass — the next one to begin — and any number of calls during a pass make ONE more pass. Waiters are
// taken when a pass begins and answered when it ends, so a Show older press stops "Reading…" when the first pass that began
// after the press has ended, however many live re-reads queue behind it. A pass that throws answers its waiters `false`
// (never a rejection), reports the error, and the pass queued behind it still runs. `alive` false: no new pass begins and
// the waiters left are answered `false`.

export type PassQueue = {
  /** ask for a pass: resolves true when the pass that serves it ended well, false when it threw (or the page left) */
  ask: () => Promise<boolean>;
  /** a pass is running now */
  busy: () => boolean;
};

export function passQueue(run: () => Promise<void>, onError: (e: unknown) => void, alive: () => boolean = () => true): PassQueue {
  let running = false;
  let waiting: ((ok: boolean) => void)[] = [];
  const loop = async () => {
    running = true;
    try {
      while (waiting.length && alive()) {
        const mine = waiting;
        waiting = [];
        let ok = true;
        try {
          await run();
        } catch (e) {
          ok = false;
          try {
            onError(e);
          } catch {
            // the report itself failed: the queue goes on
          }
        }
        for (const w of mine) w(ok);
      }
    } finally {
      running = false;
      const left = waiting;
      waiting = [];
      for (const w of left) w(false);
    }
  };
  return {
    ask() {
      const p = new Promise<boolean>((resolve) => waiting.push(resolve));
      if (!running) void loop();
      return p;
    },
    busy: () => running,
  };
}
