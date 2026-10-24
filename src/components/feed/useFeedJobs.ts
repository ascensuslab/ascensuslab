"use client";

// The Feed's data (Hairline U8, 2026-10-13 — HAIRLINE_PLAN D10): the live jobs feed (useJobsFeed: the snapshot,
// Realtime, the swap poll, the backfills) and the user's characters (the tiles' names and faces). Until U8 the Feed
// mounted the Studio's whole store for these two (useStudioState, with every bar's form); the Studio is retired, so
// the Feed reads them itself. Nothing here generates.

import { useEffect, useState } from "react";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import type { Job } from "@/lib/jobs";
import { useJobsFeed } from "@/components/feed/useJobsFeed";

/** `trashReady` (AR5): phase-bk is applied — the reads leave the rows in Trash out (the page asks the server) */
export function useFeedJobs(trashReady = false): { jobs: Job[]; characters: CharacterWithAssets[]; dropRows: (ids: readonly string[]) => void } {
  const { jobs, hydrateFilter, dropRows } = useJobsFeed(trashReady);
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
  // AR5: rows moved to Trash leave the Feed at once (useJobsFeed dropRows)
  return { jobs, characters, dropRows };
}
