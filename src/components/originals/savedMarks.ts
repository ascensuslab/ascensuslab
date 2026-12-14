"use client";

// AM2 (2026-12-14): which outputs of "Made from this" are SAVED — in a folder of her tree (lib/madeOutputs.ts savedForHer:
// a free folder, "Fails", or another model's does not count). Read beside the outputs, never before them: which folders
// hold each row (the Feed's own marks read, ≤ 100 rows a read) and the folders' tree, three small columns. A failed read
// marks nothing. A save from the Lightbox over the page is heard (onOutputsChanged) and read again.

import { useEffect, useMemo, useState } from "react";
import { rowIdOf, type FeedItem } from "@/components/feed/feedItems";
import { onOutputsChanged } from "@/components/saved/useSaved";
import { allRowsOf, savedForHer, type FolderLite } from "@/lib/madeOutputs";
import { readSavedMarks, type MarksReadClient } from "@/lib/saved/marksRead";
import { rowCharacterOf } from "@/lib/saved/model";
import { createClient } from "@/lib/supabase/client";

const NONE: ReadonlySet<string> = new Set();

/** the rows of these outputs that are saved for their model */
export function useSavedOutputs(outs: readonly FeedItem[] | null): ReadonlySet<string> {
  const gens = useMemo(
    () => [...new Map((outs ?? []).map((it) => [rowIdOf(it), { id: rowIdOf(it), character: rowCharacterOf({ character_id: it.job.characterId ?? null, params: it.job.params ?? null }) }])).values()],
    [outs],
  );
  const [saved, setSaved] = useState<ReadonlySet<string>>(NONE);
  const [tick, setTick] = useState(0);
  useEffect(() => onOutputsChanged((rows) => gens.some((g) => rows.includes(g.id)) && setTick((n) => n + 1)), [gens]);
  useEffect(() => {
    if (!gens.length) return;
    let live = true;
    const sb = createClient();
    Promise.all([
      readSavedMarks(sb as unknown as MarksReadClient, gens.map((g) => g.id)),
      allRowsOf<FolderLite>((from, to) => sb.from("saved_folders").select("id, parent_id, character_id").order("id").range(from, to)),
    ])
      .then(([marks, folders]) => live && setSaved(savedForHer(gens, marks, folders)))
      .catch((e: unknown) => console.warn("made from this: the saved marks could not be read", e instanceof Error ? e.message : e));
    return () => {
      live = false;
    };
  }, [gens, tick]);
  return saved;
}
