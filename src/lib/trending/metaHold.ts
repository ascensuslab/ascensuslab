// Trending · the filter lists (the agency's GET /api/v1/trending/meta) held on this server (MH1, 2026-12-14). Walk 8
// found that read the last one on the Trending Hub: 0.97-1.97 s cold, read afresh (no-store) on every load, for lists
// that are the same for every account (the agency's key is the app's, not the user's). Now:
//   - one hold per source kind, META_HOLD_MS (10 min), per server instance;
//   - calls that arrive while a read is in flight share it: one upstream read per instance at a time;
//   - only a success of `read` is held. A failure is never held (each caller gets it, and the next call reads again).
//     The agency source is the only caller (agency.ts meta), so the store's table fallback after an agency failure
//     (stored.ts meta) is never held either: the next load tries the agency again;
//   - every answer is a copy, so a caller that changes it never changes the held lists.
// The visible effect: a new tag, country, network, model or "added by" can show in the chips up to 10 minutes late.
// Readers: GET /api/trending/meta, agencyNames (Aria's agency names; its own names hold stays), search's ⌘K tags.
// Server-Timing for GET /api/trending/meta (MH1): auth, held (1 = answered from the hold, 0 = not), agency (the wait
// for the agency's answer, shared or not; absent when held), json. Measure only.
// No dependencies but lib/serverTiming and the types: agency.ts and the route both import it. SERVER ONLY.

import { timingOf, type Timings } from "@/lib/serverTiming";
import type { TrendingMeta } from "@/lib/trending/types";

/** how long one answer of the lists is held */
export const META_HOLD_MS = 10 * 60 * 1000;

/** what the hold measures (the route adds auth and json) */
export type MetaHoldTimings = Timings<"held" | "agency">;

export const META_TIMING_PARTS = ["auth", "held", "agency", "json"] as const;
export type MetaTimingPart = (typeof META_TIMING_PARTS)[number];
export type MetaTimings = Timings<MetaTimingPart>;
/** the Server-Timing header's value, in META_TIMING_PARTS' order (a part not measured is left out). Pure. */
export const metaTimingOf = (t: MetaTimings): string => timingOf(META_TIMING_PARTS, t);

type Held = { at: number; value: TrendingMeta };
const G = globalThis as typeof globalThis & {
  __rsTrendingMetaHeld?: Map<string, Held>;
  __rsTrendingMetaFlight?: Map<string, Promise<TrendingMeta>>;
};
const held = (G.__rsTrendingMetaHeld ??= new Map<string, Held>());
const flight = (G.__rsTrendingMetaFlight ??= new Map<string, Promise<TrendingMeta>>());

/** The lists for `kind`: the held answer while it is at most META_HOLD_MS old, else the read in flight, else a new
 *  `read()` (held when it succeeds). `now` = the hold's clock (Date.now), `clock` = the timing's (performance.now) — the
 *  golden passes its own. */
export async function heldMeta(
  kind: string,
  read: () => Promise<TrendingMeta>,
  t?: MetaHoldTimings,
  now: () => number = Date.now,
  clock: () => number = () => performance.now(),
): Promise<TrendingMeta> {
  const h = held.get(kind);
  if (h && now() - h.at <= META_HOLD_MS) {
    if (t) t.held = 1;
    return structuredClone(h.value);
  }
  if (t) t.held = 0;
  const c0 = clock();
  let p = flight.get(kind);
  if (!p) {
    const started: Promise<TrendingMeta> = read().then((value) => {
      // forgotten meanwhile (forgetHeldMeta) → answered to its callers, never held
      if (flight.get(kind) === started) held.set(kind, { at: now(), value });
      return value;
    });
    p = started;
    flight.set(kind, started);
    const done = () => {
      if (flight.get(kind) === started) flight.delete(kind);
    };
    started.then(done, done);
  }
  try {
    return structuredClone(await p);
  } finally {
    if (t) t.agency = clock() - c0;
  }
}

/** Forget the held lists and any read in flight (the golden). */
export function forgetHeldMeta(): void {
  held.clear();
  flight.clear();
}
