"use client";

// A page's tries: the user's runs the Studio page or the Edit page started (workflow_runs with params.source "studio"
// and params.studio set — the old Studio's runs have no params.studio; the Edit page's stamp says page "edit"), the
// newest first, plus the ones sent on this visit before their row is read. Each try's picture or video comes from useTries (Blueprints' reader: the run's row).

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { originalOfStamp } from "@/lib/edit/edit";
import { readTemplateRef, type StudioTemplateRef } from "@/lib/studio/play";
import { readSwapStamp } from "@/lib/studio/characterSwap";
import { toolId, toolOfStamp, type ToolKey } from "@/lib/studio/tools";

/** `template` = the prompt template the try was written from (its stamp), else null; `original` = the picture an Edit
 *  try started from (its stamp), else null; `takes` = a Character swap press's tries (one run, one try per take — CSW1) */
export type StudioTry = { id: string; at: number; model: string; template: StudioTemplateRef | null; original: string | null; takes?: number; tool?: ToolKey };
export type TriesPage = "studio" | "edit";
const LIMIT = 40;

type Row = { id: string; created_at: string; params: { model?: unknown; studio?: { model?: unknown; template?: unknown } } | null };

async function selectTries(page: TriesPage): Promise<StudioTry[]> {
  const q = createClient()
    .from("workflow_runs")
    .select("id, created_at, params")
    .eq("params->>source", "studio")
    .not("params->studio", "is", null)
    .is("parent_run_id", null);
  // CSW3: the tools' runs (this morning's helper stamp, page "helper") are tries of the Studio too
  const { data, error } = await (page === "edit" ? q.eq("params->studio->>page", "edit") : q.or("params->studio->>page.is.null,params->studio->>page.eq.helper"))
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map((r) => {
    const m = r.params?.studio?.model ?? r.params?.model;
    const swap = readSwapStamp(r.params?.studio);
    const tool = toolOfStamp(r.params?.studio);
    if (tool) return { id: r.id, at: Date.parse(r.created_at) || Date.now(), model: toolId(tool), template: null, original: null, tool };
    return { id: r.id, at: Date.parse(r.created_at) || Date.now(), model: typeof m === "string" ? m : "", template: readTemplateRef(r.params?.studio?.template), original: originalOfStamp(r.params?.studio), ...(swap ? { takes: swap.tries } : {}) };
  });
}

export function useStudioRuns(page: TriesPage): { tries: StudioTry[]; loaded: boolean; add: (t: StudioTry) => void; drop: (id: string) => void } {
  const [read, setRead] = useState<StudioTry[]>([]);
  const [local, setLocal] = useState<StudioTry[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    selectTries(page)
      .then((t) => live && setRead(t))
      .catch(() => {})
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [page]);
  const add = useCallback((t: StudioTry) => setLocal((l) => [t, ...l]), []);
  /** a press the server refused made no run: its try goes (it would wait as "generating" forever) */
  const drop = useCallback((id: string) => setLocal((l) => l.filter((t) => t.id !== id)), []);
  const tries = useMemo(() => {
    const seen = new Set<string>();
    return [...local, ...read].filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true))).sort((a, b) => b.at - a.at);
  }, [local, read]);
  return { tries, loaded, add, drop };
}
