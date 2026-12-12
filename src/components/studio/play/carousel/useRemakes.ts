"use client";

// CB5a (2026-12-02): a Carousel try's remakes — a slide or a grid made again from its changed prompt. Each is a small run
// of its own (run-definition, ONE paid call: a slide's Nano Banana 2 edit at 1K, or a grid's 4K call + the free cut),
// stamped params.studio { page: "carousel-step", carousel: { of: <the try's run>, slide | grid } }
// (lib/studio/carouselSteps.ts remakeBody). Read back: the person's runs with that stamp (RLS select-own), each one's
// view (GET /api/workflows/runs/<id>, read again every 4 s while it runs — useSwapViews). The take picked per place is
// kept per try in this browser.
// CM1 (2026-12-12): a remake goes with the models picked in the bar now (`m`: carouselSteps RemakeModel; null = today's
// exact Nano Banana 2 call).

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/components/ui/feedback";
import { remakeBody, remakeOf, slotOf, type RemakeModel, type RemakeRow, type RemakeTarget } from "@/lib/studio/carouselSteps";
import { useSwapViews } from "../swap/useSwapViews";
import { startCall } from "../calls";

type Row = { id: string; createdAt: string; studio: unknown };
const PICKS_KEY = (runId: string) => `studio-carousel-takes:v1:${runId.toLowerCase()}`;
const readPicks = (runId: string): Record<string, string> => {
  try {
    const v = JSON.parse(localStorage.getItem(PICKS_KEY(runId)) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === "string")) as Record<string, string> : {};
  } catch {
    return {};
  }
};

export function useRemakes(runId: string | null) {
  const [rows, setRows] = useState<Row[]>([]);
  const [sending, setSending] = useState<string | null>(null);
  const [picks, setPicks] = useState<{ run: string | null; v: Record<string, string> }>({ run: null, v: {} });
  // the picks of this try, read once it is known (React's "adjust state when a prop changes")
  if (runId && picks.run !== runId && typeof window !== "undefined") setPicks({ run: runId, v: readPicks(runId) });

  useEffect(() => {
    if (!runId) return;
    let live = true;
    void (async () => {
      const { data, error } = await createClient()
        .from("workflow_runs")
        .select("id, created_at, params")
        .eq("params->studio->carousel->>of", runId)
        .order("created_at", { ascending: true })
        .limit(100);
      if (!live || error) return;
      const got = ((data ?? []) as { id: string; created_at: string; params: { studio?: unknown } | null }[])
        .filter((r) => remakeOf(r.params?.studio)?.of.toLowerCase() === runId.toLowerCase())
        .map((r) => ({ id: r.id, createdAt: r.created_at, studio: r.params?.studio ?? null }));
      setRows((prev) => [...got, ...prev.filter((p) => !got.some((g) => g.id === p.id))]);
    })();
    return () => {
      live = false;
    };
  }, [runId]);

  const views = useSwapViews(useMemo(() => rows.map((r) => r.id), [rows]));
  const remakes: RemakeRow[] = useMemo(() => rows.map((r) => ({ ...r, view: (views.byId[r.id] as unknown as Record<string, unknown> | undefined) ?? null })), [rows, views.byId]);

  /** the one paid call; true = on its way */
  const make = useCallback(
    async (t: RemakeTarget, call: { prompt: string; images: readonly string[] }, characterId: string | null, m: RemakeModel | null = null): Promise<boolean> => {
      if (sending) return false;
      const id = crypto.randomUUID();
      const body = remakeBody(t, call, characterId, id, m);
      setSending(slotOf(t));
      const why = await startCall(body, "atlas");
      setSending(null);
      if (why) {
        toast({ kind: "err", title: "Not sent", detail: why });
        return false;
      }
      setRows((r) => [...r, { id, createdAt: new Date().toISOString(), studio: body.studio }]);
      return true;
    },
    [sending],
  );

  const pick = useCallback(
    (slot: string, take: string) => {
      if (!runId) return;
      setPicks((p) => {
        const v = { ...p.v, [slot]: take };
        try {
          localStorage.setItem(PICKS_KEY(runId), JSON.stringify(v));
        } catch {}
        return { run: runId, v };
      });
    },
    [runId],
  );

  return { remakes, make, sending, picks: picks.run === runId ? picks.v : {}, pick };
}
