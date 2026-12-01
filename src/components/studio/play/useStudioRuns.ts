"use client";

// A page's tries: the user's runs the Studio page or the Edit page started (workflow_runs with params.source "studio"
// and params.studio set — the old Studio's runs have no params.studio; the Edit page's stamp says page "edit"), the
// newest first, plus the ones sent on this visit before their row is read. Each try's picture or video comes from useTries (Blueprints' reader: the run's row).
// BK1 (2026-12-01, the owner asked whether he can always come back to an unfinished try; a bulk press fills the first
// page fast): the strip pages further back — `older()` reads the next LIMIT runs before the oldest read (a keyset on
// created_at, the same query), `more` = there may be older ones; a run opened by its id (?open=) is put in the strip
// (`open`) even when it is older than what was read, so its step view and buttons show.
// CB2 (2026-12-01): a Carousel try is one builtin:carousel run (params.studio.model "custom:carousel", no swap part); a
// CB1 run (the same model WITH a swap stamp: one Character swap per slide) reads as the Character swap try it is.

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { originalOfStamp } from "@/lib/edit/edit";
import { readTemplateRef, type StudioTemplateRef } from "@/lib/studio/play";
import { CHARACTER_SWAP, isCarouselEngine, readSwapStamp } from "@/lib/studio/characterSwap";
import { toolId, toolOfStamp, type ToolKey } from "@/lib/studio/tools";

/** `template` = the prompt template the try was written from (its stamp), else null; `original` = the picture an Edit
 *  try started from (its stamp), else null; `takes` = a Character swap press's tries (one run, one try per take — CSW1) */
export type StudioTry = { id: string; at: number; model: string; template: StudioTemplateRef | null; original: string | null; takes?: number; tool?: ToolKey };
export type TriesPage = "studio" | "edit";
const LIMIT = 40;

type Params = { model?: unknown; studio?: { model?: unknown; template?: unknown } } | null;
type Row = { id: string; created_at: string; params: Params };

/** a run as a try of the strip: its stamp's model (a tool's id), template, original, takes. Pure. */
export function tryOfRun(id: string, createdAt: string, params: Params): StudioTry {
  const at = Date.parse(createdAt) || Date.now();
  const m = params?.studio?.model ?? params?.model;
  const swap = readSwapStamp(params?.studio);
  const tool = toolOfStamp(params?.studio);
  if (tool) return { id, at, model: toolId(tool), template: null, original: null, tool };
  // CB2: the swap part decides — a CB1 run ("custom:carousel" + swap) is a Character swap try
  const model = typeof m === "string" ? (swap && isCarouselEngine(m) ? CHARACTER_SWAP : m) : "";
  return { id, at, model, template: readTemplateRef(params?.studio?.template), original: originalOfStamp(params?.studio), ...(swap ? { takes: swap.tries } : {}) };
}

/** a page of tries, newest first; `before` = the created_at the page starts under (null = the newest) */
async function selectTries(page: TriesPage, before: string | null): Promise<{ tries: StudioTry[]; oldest: string | null; full: boolean }> {
  let q = createClient()
    .from("workflow_runs")
    .select("id, created_at, params")
    .eq("params->>source", "studio")
    .not("params->studio", "is", null)
    .is("parent_run_id", null);
  if (before) q = q.lt("created_at", before);
  // CSW3: the tools' runs (this morning's helper stamp, page "helper") are tries of the Studio too
  const { data, error } = await (page === "edit" ? q.eq("params->studio->>page", "edit") : q.or("params->studio->>page.is.null,params->studio->>page.eq.helper"))
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  return { tries: rows.map((r) => tryOfRun(r.id, r.created_at, r.params)), oldest: rows.at(-1)?.created_at ?? null, full: rows.length === LIMIT };
}

export function useStudioRuns(page: TriesPage): {
  tries: StudioTry[];
  loaded: boolean;
  add: (t: StudioTry) => void;
  drop: (id: string) => void;
  /** BK1: older ones may be there (the last page read was full) */
  more: boolean;
  /** BK1: reading the next page now */
  reading: boolean;
  older: () => void;
} {
  const [read, setRead] = useState<StudioTry[]>([]);
  const [local, setLocal] = useState<StudioTry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [cursor, setCursor] = useState<{ oldest: string | null; full: boolean }>({ oldest: null, full: false });
  const [reading, setReading] = useState(false);
  useEffect(() => {
    let live = true;
    selectTries(page, null)
      .then((p) => {
        if (!live) return;
        setRead(p.tries);
        setCursor({ oldest: p.oldest, full: p.full });
      })
      .catch(() => {})
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [page]);
  const older = useCallback(() => {
    if (reading || !cursor.full || !cursor.oldest) return;
    setReading(true);
    selectTries(page, cursor.oldest)
      .then((p) => {
        setRead((r) => [...r, ...p.tries]);
        setCursor({ oldest: p.oldest ?? cursor.oldest, full: p.full });
      })
      .catch(() => {})
      .finally(() => setReading(false));
  }, [page, reading, cursor]);
  const add = useCallback((t: StudioTry) => setLocal((l) => [t, ...l]), []);
  /** a press the server refused made no run: its try goes (it would wait as "generating" forever) */
  const drop = useCallback((id: string) => setLocal((l) => l.filter((t) => t.id !== id)), []);
  const tries = useMemo(() => {
    const seen = new Set<string>();
    return [...local, ...read].filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true))).sort((a, b) => b.at - a.at);
  }, [local, read]);
  return { tries, loaded, add, drop, more: cursor.full, reading, older };
}
