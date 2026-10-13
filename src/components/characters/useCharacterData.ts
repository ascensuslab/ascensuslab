"use client";

// The characters' numbers and their outputs (Hairline U5, 2026-10-12 — README §6: "196 videos", "Last used today",
// "3 characters · 227 videos"; "Made with {name}"). Reads only, the user's own rows (RLS).
//   - characterRowsFilter(id): THE match of "made with X" (the character page's as built, R15 / RB1): X as ANY
//     subject — Subject 1's column, params.characterIds containing X, or a model run's params.run.characterId — a
//     sound left out, archived / cleared rows left out. The cards' counts and the page's grid use the same match, so
//     "196 videos" on the card is the grid's 196.
//   - useCharacterStats(ids): per character one head count + its newest row's time (4 at a time).
//   - useMadeWith(id): the newest 200 rows → the Feed's Job model (rowToJob), read again every 15 s while one runs.

import { useCallback, useEffect, useState } from "react";
import { ROW_COLUMNS, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { parallel } from "@/lib/parallel";
import { createClient } from "@/lib/supabase/client";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MADE_WITH_LIMIT = 200;

/** The or() filter for "X as any subject" (see the header). */
export const characterRowsFilter = (id: string): string =>
  UUID_RE.test(id) ? `character_id.eq.${id},params->characterIds.cs.["${id}"],params->run->>characterId.eq.${id}` : `character_id.eq.${id}`;
const NOT_AUDIO = "params->run->>kind.is.null,params->run->>kind.neq.audio";

export type CharacterStats = { videos: number; last: string | null };

export function useCharacterStats(ids: readonly string[]): Record<string, CharacterStats> {
  const [stats, setStats] = useState<Record<string, CharacterStats>>({});
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    let on = true;
    const list = key.split(",");
    queueMicrotask(async () => {
      const supabase = createClient();
      const out: Record<string, CharacterStats> = {};
      await parallel(list, 4, async (id) => {
        const { data, count, error } = await supabase
          .from("generations")
          .select("created_at", { count: "exact" })
          .or(characterRowsFilter(id))
          .or(NOT_AUDIO)
          .is("archived_at", null)
          .is("dismissed_at", null)
          .order("created_at", { ascending: false })
          .limit(1);
        if (error || count == null) return;
        out[id] = { videos: count, last: (data?.[0] as { created_at?: string } | undefined)?.created_at ?? null };
      });
      if (on) setStats(out);
    });
    return () => {
      on = false;
    };
  }, [key]);
  return stats;
}

export function useMadeWith(id: string | null): { jobs: Job[] | null; error: string | null } {
  const [rows, setRows] = useState<GenRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!id) return;
    const { data, error: e } = await createClient()
      .from("generations")
      .select(ROW_COLUMNS)
      .or(characterRowsFilter(id))
      .or(NOT_AUDIO)
      .is("archived_at", null)
      .is("dismissed_at", null)
      .order("created_at", { ascending: false })
      .limit(MADE_WITH_LIMIT);
    if (e) {
      setError(e.message);
      setRows((r) => r ?? []);
      return;
    }
    setError(null);
    setRows((data ?? []) as GenRow[]);
  }, [id]);
  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);
  const live = (rows ?? []).some((r) => r.status !== "completed" && r.status !== "failed");
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void load(), 15_000);
    return () => clearInterval(t);
  }, [live, load]);
  return { jobs: rows ? rows.map(rowToJob) : null, error };
}
