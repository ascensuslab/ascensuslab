"use client";

// The Feed's data (Hairline U8, 2026-10-13 — HAIRLINE_PLAN D10): the live jobs feed (useJobsFeed: the snapshot,
// Realtime, the swap poll, the backfills) and the user's characters (the tiles' names and faces). Until U8 the Feed
// mounted the Studio's whole store for these two (useStudioState, with every bar's form); the Studio is retired, so
// the Feed reads them itself. Nothing here generates.
// FQ1 (2026-10-25): + the open runs (useQueuedRuns — the queued cards: a run with no row yet). A run that ends (done)
// or made its row (`linked`) while no row of it is among the rows → the rows read again (useJobsFeed refresh, ≤ once per
// FALLBACK_MS): a missed Realtime INSERT never leaves a gap where its card was. `onRunEnded` gets every run the page knew
// while open, with whether a row of it is here (the Feed's failed toast reads both).
// MP1 (2026-10-27): + useJobsFeed's older pages (loadOlder / olderOf — the Feed's sentinel reads them).

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { FALLBACK_MS, type Job } from "@/lib/jobs";
import { useJobsFeed } from "@/components/feed/useJobsFeed";
import { useQueuedRuns } from "@/components/feed/useQueuedRuns";
import { feedRunOf } from "@/components/feed/jobsView";
import { isOpenRun, type EndedRun, type QueuedState } from "@/components/feed/queuedRuns";
import type { OlderKind, OlderState, OlderTarget } from "@/components/feed/olderRows";

const hasRowOf = (jobs: readonly Job[], runId: string): boolean => jobs.some((j) => feedRunOf(j)?.runId === runId);

/** `trashReady` (AR5): phase-bk is applied — the reads leave the rows in Trash out (the page asks the server) */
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
} {
  const { jobs, hydrateFilter, dropRows, refresh, loadOlder, olderOf } = useJobsFeed(trashReady);
  // every kind the Feed shows (the Studio asked for the same four): videos, swap images, upscales, carousel slides
  useEffect(() => {
    hydrateFilter("video");
    hydrateFilter("swap");
    hydrateFilter("upscale");
    hydrateFilter("carousel");
  }, [hydrateFilter]);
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

  // FQ1: the open runs (see the header)
  const jobsRef = useRef(jobs);
  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);
  const lastRefresh = useRef(0);
  const refreshSoon = useCallback(() => {
    const now = Date.now();
    if (now - lastRefresh.current < FALLBACK_MS) return;
    lastRefresh.current = now;
    refresh();
  }, [refresh]);
  const endedRef = useRef(onRunEnded);
  useEffect(() => {
    endedRef.current = onRunEnded;
  });
  const queued = useQueuedRuns((e) => {
    const hasRow = hasRowOf(jobsRef.current, e.run.id);
    if (e.run.status === "done" && !hasRow) refreshSoon();
    endedRef.current?.(e, hasRow);
  });
  const missing = Object.values(queued.runs).some((r) => isOpenRun(r.status) && r.linked && !hasRowOf(jobs, r.id));
  useEffect(() => {
    if (missing) refreshSoon();
  }, [missing, refreshSoon]);

  // AR5: rows moved to Trash leave the Feed at once (useJobsFeed dropRows)
  return { jobs, characters, dropRows, queued, loadOlder, olderOf };
}
