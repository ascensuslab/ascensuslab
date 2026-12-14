// Saved · where the list read's server time goes (SP-W5 15, 2026-12-13): GET /api/saved/items answers a
// Server-Timing header — measure only (the same reads, the same answer). Measured on www 12-13: the page's
// /api/saved/items?limit=60 is its last read and waits 450-600 ms on the server for 34 kB; this says which part.
//   gate     the session + the account's lock check (requireActiveUser)
//   folders  · shown · saves · rank (SV3: a Hub sort's light rows) · items · viral · own · names   the store's own reads (SavedDb), each part = the time its calls
//            took, summed when a part is called twice (they overlap: several go out together)
//   people   the team's names (a team account only)
//   list     listSaved as a whole (its reads + the shaping between them)
//   json     the answer's JSON; bytes = its size (in the dur field); n = the entries + outputs answered
// No timings object = the store as it is.

import type { SavedDb } from "@/lib/saved/store";
import type { Timings } from "@/lib/serverTiming";

export const SAVED_LIST_TIMING_PARTS = ["gate", "folders", "shown", "saves", "rank", "items", "viral", "own", "names", "people", "list", "json", "bytes", "n"] as const;
export type SavedListPart = (typeof SAVED_LIST_TIMING_PARTS)[number];

/** the store's reads the list makes, each timed under its part */
const TIMED = new Map<PropertyKey, SavedListPart>([
  ["folders", "folders"],
  ["shownTargets", "shown"],
  ["saves", "saves"],
  ["rankRows", "rank"],
  ["items", "items"],
  ["viral", "viral"],
  ["ownRows", "own"],
  ["characterNames", "names"],
]);

/** `db` with its list reads timed into `t` (a part called again adds its time); every other method, and a method `db`
 *  does not have (shownTargets on a db without it), as it is — an object or a class's instance, each method called on
 *  `db` itself. A read that throws keeps no time and throws as before. */
export function timedSavedDb(db: SavedDb, t: Timings<SavedListPart>, now: () => number = () => performance.now()): SavedDb {
  return new Proxy(db, {
    get(target, prop) {
      const v = Reflect.get(target, prop, target) as unknown;
      if (typeof v !== "function") return v;
      const f = v as (...a: unknown[]) => unknown;
      const k = TIMED.get(prop);
      if (!k) return f.bind(target);
      return async (...args: unknown[]) => {
        const t0 = now();
        const out = await f.apply(target, args);
        t[k] = (t[k] ?? 0) + (now() - t0);
        return out;
      };
    },
  });
}
