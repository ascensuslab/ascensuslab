// F2 (2026-12-13): the Feed's first mount pass with the document's early first screen (lib/early/feedEarly.ts — GET
// /api/feed/first started with the document). useJobsFeed's afterSubscribe runs it; pure orchestration (no client, no
// React), so scripts/feed-early-golden.mts runs it under the real hook and alone.
//   - `first` = takeFeedFirst's promise for the FIRST pass (a later pass, and every pass on a page that has none: null).
//     null, or an answer that is not usable (null) → the pass reads as before: the hydrate.
//   - An answer → laid into the page (`lay`: the rows merged as the hydrate's, the runs into useFeedRuns' store, the
//     marks as the saved tags' first paint), then, right after the subscribe, side by side:
//       newer       the rows created after the answer's newest (useJobsFeed reread({ newer: true }), the focus read):
//                   a row made between the document's read and the channel's join shows now
//       stillShown  which of the answer's rows the Feed still shows (feedList feedStillShownSelect, ids only, through
//                   feedRead's Trash fallback): a row moved to Trash, archived or cleared in that gap leaves now
//     This is stricter than before F2: the hydrate's own gap (its read, then the channel's join, ~0.1-0.5 s) had no such
//     check — a Trash or archive in it waited for the next reload. A row still in flight is not read again here: it
//     stays on the active poll by id (useJobsFeed, every FALLBACK_MS = 12 s while a card is active; POST /api/reconcile
//     rides it every RECONCILE_MS = 60 s), as a row the hydrate read in flight does.
//   - The sweep (POST /api/reconcile, its second hydrate when it moved something) stays as it is, in useJobsFeed.

import type { FeedFirstAnswer } from "@/lib/feedFirst";

export type FirstPassIo = {
  /** the document's early first screen for this pass, or null (none: the pass reads itself) */
  first: Promise<FeedFirstAnswer | null> | null;
  /** this mount's effect was cleaned up */
  cancelled: () => boolean;
  /** the mount's own read (the newest 100, merged) */
  hydrate: () => Promise<void>;
  /** the answer's rows, runs and marks, into the page */
  lay: (answer: FeedFirstAnswer) => void;
  /** the rows created after the read mark, merged */
  newer: () => Promise<void>;
  /** which of `ids` the Feed still shows; the rest leave */
  stillShown: (ids: string[]) => Promise<void>;
};

/** → "first" (the early answer was laid, then the newer read and the gap check ran), "own" (the hydrate ran), or
 *  "cancelled" (the mount went away while the early answer was awaited: nothing laid, nothing read) */
export async function feedFirstPass(io: FirstPassIo): Promise<"first" | "own" | "cancelled"> {
  const answer = io.first ? await io.first.catch(() => null) : null;
  if (io.cancelled()) return "cancelled";
  if (!answer) {
    await io.hydrate();
    return "own";
  }
  io.lay(answer);
  await Promise.all([io.newer().catch(() => {}), io.stillShown(answer.rows.map((r) => r.id)).catch(() => {})]);
  return "first";
}

/** the first pass's take, held for the mount (useJobsFeed keeps one in state, as its read mark): `take()` takes the
 *  document's early answer the first time (`takeFirst` = lib/early/feedEarly.ts takeFeedFirst) and hands the SAME promise
 *  to a re-run of that pass (StrictMode's double effect) until `done()`; after `done()` → null (a later pass reads itself) */
export function createFirstTake(takeFirst: (trashReady: boolean) => Promise<FeedFirstAnswer | null> | null): {
  take: (trashReady: boolean) => Promise<FeedFirstAnswer | null> | null;
  done: () => void;
} {
  let p: Promise<FeedFirstAnswer | null> | null | undefined;
  return {
    take(trashReady) {
      if (p === undefined) p = takeFirst(trashReady);
      return p;
    },
    done() {
      p = null;
    },
  };
}

/** the gap check's answer → the ids that leave: those it did not return; none when the read failed or answered no
 *  list (unknown: kept, as without the check) */
export function goneOf(ids: readonly string[], res: { data: unknown[] | null; error: unknown }): Set<string> {
  if (res.error || !Array.isArray(res.data)) return new Set();
  const kept = new Set(res.data.map((r) => (r && typeof r === "object" ? (r as { id?: unknown }).id : null)).filter((id): id is string => typeof id === "string"));
  return new Set(ids.filter((id) => !kept.has(id)));
}
