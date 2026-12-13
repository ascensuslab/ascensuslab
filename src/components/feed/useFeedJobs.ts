"use client";

// The Feed's data: the live jobs feed (useJobsFeed: the snapshot, Realtime, the swap poll, the older
// pages — loadOlder / olderOf) and the user's characters (the tiles' names and faces). Nothing here generates.
// The open runs (useQueuedRuns — the queued cards: a run with no row yet): a run that ends (done) or made its row
// (`linked`) while no row of it is among the rows → the rows read again (useJobsFeed refresh, ≤ once per FALLBACK_MS),
// so a missed Realtime INSERT never leaves a gap where its card was. `onRunEnded` gets every run the page knew while
// open, with whether a row of it is here (the Feed's failed toast reads both).

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { FALLBACK_MS, type Job } from "@/lib/jobs";
import { useJobsFeed } from "@/components/feed/useJobsFeed";
import { useQueuedRuns } from "@/components/feed/useQueuedRuns";
import { feedRunOf } from "@/components/feed/jobsView";
import { isOpenRun, type EndedRun, type QueuedState } from "@/components/feed/queuedRuns";
import { createDeferredRefresh } from "@/components/feed/feedReads";
import type { OlderCursor, OlderKind, OlderState, OlderTarget } from "@/components/feed/olderRows";

const hasRowOf = (jobs: readonly Job[], runId: string): boolean => jobs.some((j) => feedRunOf(j)?.runId === runId);

/** `trashReady`: the reads leave the rows in Trash out (the page asks the server) */
export function useFeedJobs(
  trashReady = false,
  onRunEnded?: (e: EndedRun, hasRow: boolean) => void,
): {
  jobs: Job[];
  characters: CharacterWithAssets[];
  dropRows: (ids: readonly string[]) => void;
  queued: QueuedState;
  loadOlder: (t?: OlderTarget) => Promise<boolean>;
  olderOf: (kind?: OlderKind, characterId?: string) => OlderState;
  floorOf: (kind?: OlderKind, characterId?: string) => OlderCursor | null;
  /** OP8 (D1): read these rows whole (the lists read them lite) */
  whole: (ids: readonly string[]) => Promise<void>;
  /** F2: the Saved marks the document's early first screen read (the saved tags' first paint; useSavedMarks `first`) */
  firstMarks: ReadonlyMap<string, readonly string[]> | null;
} {
  const { jobs, dropRows, refresh, loadOlder, olderOf, floorOf, whole, firstMarks } = useJobsFeed(trashReady);
  const [characters, setCharacters] = useState<CharacterWithAssets[]>([]);
  // the characters: on mount and whenever the window gets focus (fetchCharacters' cache answers a fresh read on focus)
  useEffect(() => {
    let on = true;
    const load = () => {
      fetchCharacters()
        .then((list) => on && setCharacters(list))
        .catch(() => {
          // no list: the tiles fall back to the names the rows were made with
        });
    };
    load();
    window.addEventListener("focus", load);
    return () => {
      on = false;
      window.removeEventListener("focus", load);
    };
  }, []);

  // the open runs (see the header)
  const jobsRef = useRef(jobs);
  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);
  // ≤ one newest-100 read per FALLBACK_MS (feedReads.createDeferredRefresh). The mount's reads count as the last (OP2,
  // PF-11: on open the runs list often answers before the rows); a call inside the window is deferred to its end and
  // reads only if the row is still not here — the healer for a row inserted between the hydrate and the channel's join.
  const [deferredRefresh] = useState(() => createDeferredRefresh(FALLBACK_MS));
  useEffect(() => {
    deferredRefresh.mounted();
    return deferredRefresh.stop;
  }, [deferredRefresh]);
  const refreshSoon = useCallback((still: () => boolean) => deferredRefresh.soon(still, refresh), [deferredRefresh, refresh]);
  const endedRef = useRef(onRunEnded);
  useEffect(() => {
    endedRef.current = onRunEnded;
  });
  const queued = useQueuedRuns((e) => {
    const hasRow = hasRowOf(jobsRef.current, e.run.id);
    if (e.run.status === "done" && !hasRow) refreshSoon(() => !hasRowOf(jobsRef.current, e.run.id));
    endedRef.current?.(e, hasRow);
  });
  const missing = Object.values(queued.runs).some((r) => isOpenRun(r.status) && r.linked && !hasRowOf(jobs, r.id));
  const missingRef = useRef(missing);
  useEffect(() => {
    missingRef.current = missing;
    if (missing) refreshSoon(() => missingRef.current);
  }, [missing, refreshSoon]);

  // rows moved to Trash leave the Feed at once (useJobsFeed dropRows)
  return { jobs, characters, dropRows, queued, loadOlder, olderOf, floorOf, whole, firstMarks };
}
