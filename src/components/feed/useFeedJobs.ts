"use client";

// The Feed's data (Hairline U8, 2026-10-13 — HAIRLINE_PLAN D10): the live jobs feed (useJobsFeed: the snapshot,
// Realtime, the swap poll, the backfills) and the user's characters (the tiles' names and faces). Until U8 the Feed
// mounted the Studio's whole store for these two (useStudioState, with every bar's form); the Studio is retired, so
// the Feed reads them itself. Nothing here generates.

import { useEffect, useState } from "react";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import type { Job } from "@/lib/jobs";
import { useJobsFeed } from "@/components/feed/useJobsFeed";

export function useFeedJobs(): { jobs: Job[]; characters: CharacterWithAssets[] } {
  const { jobs, hydrateFilter } = useJobsFeed();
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
  return { jobs, characters };
}
