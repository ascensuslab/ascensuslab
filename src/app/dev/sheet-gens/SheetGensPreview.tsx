"use client";

// SH1: the dev preview's client half (page.tsx) — her real Generations grid (MadeWith) over rows read by the page, the dry
// run's hidden ids held in memory; Hide / Show in the lightbox changes only this page's memory.
import { useEffect, useMemo, useState } from "react";
import MadeWith from "@/components/characters/MadeWith";
import { noteRuns } from "@/components/feed/useFeedRuns";
import type { CharacterWithAssets } from "@/lib/characters";
import type { FeedRunRow } from "@/lib/feedRunRows";
import { rowToJob, type GenRow } from "@/lib/jobs";
import type { FeedShape } from "@/components/feed/feedItems";

export default function SheetGensPreview({ c, rows, runs, hidden, show, shape, size, theme }: {
  c: CharacterWithAssets;
  rows: GenRow[];
  runs: { runs: FeedRunRow[]; asked: string[] } | null;
  hidden: string[];
  show: boolean;
  shape: FeedShape;
  size: number;
  theme: "light" | "dark";
}) {
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  // the runs as the made-with route lays them (before the first render reads them)
  useState(() => {
    if (runs) noteRuns(runs.runs, runs.asked);
    return null;
  });
  const jobs = useMemo(() => rows.map(rowToJob), [rows]);
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set(hidden));
  const sheet = useMemo(
    () => ({
      hidden: ids,
      set: async (g: string, hide: boolean) => {
        setIds((cur) => {
          const next = new Set(cur);
          if (hide) next.add(g);
          else next.delete(g);
          return next;
        });
        return true;
      },
    }),
    [ids],
  );
  return (
    <div className="ch-scroll ch-one" data-flush="1" style={{ padding: "24px 32px", height: "100vh", overflow: "auto", boxSizing: "border-box" }}>
      <MadeWith c={c} characters={[c]} jobs={jobs} shape={shape} size={size} sheet={sheet} showSheet={show} />
    </div>
  );
}
