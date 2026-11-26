"use client";

// The Studio's tries: the user's runs the Studio page started (workflow_runs with params.source "studio" and
// params.studio set — the old Studio's runs have no params.studio), the newest first, plus the ones sent on this visit
// before their row is read. Each try's picture or video comes from useTries (Blueprints' reader: the run's row).

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { readTemplateRef, type StudioTemplateRef } from "@/lib/studio/play";

/** ST2: `template` = the prompt template the try was written from (its stamp), else null */
export type StudioTry = { id: string; at: number; model: string; template: StudioTemplateRef | null };
const LIMIT = 40;

type Row = { id: string; created_at: string; params: { model?: unknown; studio?: { model?: unknown; template?: unknown } } | null };

async function selectTries(): Promise<StudioTry[]> {
  const { data, error } = await createClient()
    .from("workflow_runs")
    .select("id, created_at, params")
    .eq("params->>source", "studio")
    .not("params->studio", "is", null)
    .is("parent_run_id", null)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map((r) => {
    const m = r.params?.studio?.model ?? r.params?.model;
    return { id: r.id, at: Date.parse(r.created_at) || Date.now(), model: typeof m === "string" ? m : "", template: readTemplateRef(r.params?.studio?.template) };
  });
}

export function useStudioRuns(): { tries: StudioTry[]; loaded: boolean; add: (t: StudioTry) => void } {
  const [read, setRead] = useState<StudioTry[]>([]);
  const [local, setLocal] = useState<StudioTry[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    selectTries()
      .then((t) => live && setRead(t))
      .catch(() => {})
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, []);
  const add = useCallback((t: StudioTry) => setLocal((l) => [t, ...l]), []);
  const tries = useMemo(() => {
    const seen = new Set<string>();
    return [...local, ...read].filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true))).sort((a, b) => b.at - a.at);
  }, [local, read]);
  return { tries, loaded, add };
}
