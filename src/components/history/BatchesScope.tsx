"use client";

// History · Batches: the drawer's BatchRow, unbounded and day-grouped (one
// row component, two mounts — Addendum 06/07). Open → monitor; reuse → seeds
// Bulk staging via the localStorage hand-off (we're not on the bulk page).
// Wan 3.0 clips batches: the row's cost is Atlas's (the user's own key); reuse
// re-stages the clips in Bulk's clips mode (docs/CHARACTERS_BULK_WAN.md §8.5).

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  AGG_GEN_COLS,
  BatchRow,
  aggregateGens,
  fetchWanItems,
  wanBatchView,
  wanSeedOf,
  type AggGen,
  type BatchAgg,
} from "@/components/bulk/BatchDrawer";
import { IMAGES_OFF, wanBulkSeed } from "@/components/bulk/useBulkStaging";
import { useDevMode } from "@/lib/useDevMode";
import { toast } from "@/components/ui/feedback";
import { sendBulkSeed, type BulkSeed } from "@/lib/bulk-handoff";
import { pageAll } from "@/lib/pageAll";
import {
  dayLabel,
  groupByDay,
} from "@/components/history/useHistoryData";

const BATCH_LIMIT = 100;

export function useBatchHistory(active: boolean) {
  const [rows, setRows] = useState<BatchAgg[] | null>(null);
  const anyLiveRef = useRef(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: batches } = await supabase
      .from("bulk_batches")
      .select("id, name, total, status, params, created_at")
      .order("created_at", { ascending: false })
      .limit(BATCH_LIMIT);
    const list = (batches ?? []) as Omit<BatchAgg, "done" | "failed" | "running" | "thumbs">[];
    if (list.length === 0) {
      setRows([]);
      return;
    }
    // paged: 100 batches easily own >1,000 generations, and PostgREST clamps
    // un-ranged reads there — the clamp is what blanked the newest rows
    const gens = await pageAll<AggGen>((from, to) =>
      supabase
        .from("generations")
        .select(AGG_GEN_COLS)
        .in("batch_id", list.map((b) => b.id))
        .order("created_at")
        .range(from, to)
        .returns<AggGen[]>(),
    );
    const agg = aggregateGens(gens);
    const next = list.map((b) => ({
      ...b,
      ...(agg.get(b.id) ?? { done: 0, failed: 0, running: 0, thumbs: [], atlasUsd: 0, analysisUsd: 0 }),
    }));
    // the 15s refresh only earns its keep while something is actually moving
    anyLiveRef.current = next.some((b) => b.status === "running" || b.running > 0);
    setRows(next);
  }, []);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  // load when the scope first becomes visible, then keep fresh-ish while shown
  const loadedOnce = useRef(false);
  useEffect(() => {
    if (!active) return;
    if (!loadedOnce.current) {
      loadedOnce.current = true;
      queueMicrotask(() => loadRef.current());
    }
    // idle batches don't change — skip the periodic drain (it re-reads every
    // generation row in 100 batches) unless something was running last load
    const t = setInterval(() => {
      if (anyLiveRef.current) loadRef.current();
    }, 15_000);
    return () => clearInterval(t);
  }, [active]);

  return rows;
}

export function BatchList({
  rows,
  unit,
  search,
}: {
  rows: BatchAgg[] | null;
  unit: number;
  search: string;
}) {
  const router = useRouter();
  const { images } = useDevMode();

  async function reuse(b: BatchAgg) {
    // Old SKY video batches can't be re-staged — the generator is gone
    // (2026-09-24); the rows stay viewable in the monitor.
    if (b.params?.kind === "video") {
      toast({
        title: "SKY was removed",
        detail: "video pairs can't be re-staged — SKY was removed; videos now run on Wan 3.0 in the Studio Video tab",
      });
      return;
    }
    // A Wan batch: its clips + frozen inputs → Bulk's clips mode.
    const wan = wanBatchView(b.params);
    if (wan) {
      sendBulkSeed(wanBulkSeed(wanSeedOf(wan, await fetchWanItems(b.id))));
      router.push("/bulk");
      return;
    }
    // Image batches re-stage into Bulk's images mode — dev mode only.
    if (!images) {
      toast({ title: IMAGES_OFF });
      return;
    }
    const { data: items } = await createClient()
      .from("bulk_items")
      .select("source_url, width, height")
      .eq("batch_id", b.id)
      .order("idx");
    const seen = new Set<string>();
    const sources: BulkSeed["sources"] = [];
    for (const it of (items ?? []) as { source_url: string; width: number | null; height: number | null }[]) {
      if (seen.has(it.source_url)) continue;
      seen.add(it.source_url);
      sources.push({ url: it.source_url, width: it.width ?? undefined, height: it.height ?? undefined });
    }
    const p = b.params ?? {};
    sendBulkSeed({
      templateId: p.templateId,
      aspect: p.aspect,
      mp: p.mp,
      width: p.width,
      height: p.height,
      denoise: p.denoise,
      repeats: p.repeats,
      features: p.features,
      steps: p.steps,
      cfg: p.cfg,
      sampler: p.sampler,
      scheduler: p.scheduler,
      turboLoraStrength: p.turboLoraStrength,
      sources,
      frameOrigins: p.frameOrigins,
    });
    toast({ kind: "ok", title: "Batch inputs loaded", detail: "opening Bulk staging" });
    router.push("/bulk");
  }

  if (rows === null) {
    return (
      <div className="rs-hempty">
        <div className="t">Loading…</div>
      </div>
    );
  }
  const visible = search
    ? rows.filter((b) =>
        `${b.name ?? ""} ${b.params?.templateName ?? ""} ${b.id.slice(0, 8)}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
    : rows;
  if (visible.length === 0) {
    return (
      <div className="rs-hempty">
        <div className="t">
          {rows.length === 0 ? "No batches yet — run one from Bulk." : "Nothing matches."}
        </div>
        <div className="d">⌘⏎ from Bulk staging starts one</div>
      </div>
    );
  }
  const groups = groupByDay(visible, (b) => b.created_at);
  return (
    <div className="rs-hrows">
      <div className="rs-brh" style={{ position: "static" }}>
        <span>results</span>
        <span>batch · inputs</span>
        <span>progress</span>
        <span className="r">size</span>
        <span className="r">cost</span>
        <span className="r">when</span>
        <span>status</span>
        <span className="r">actions</span>
      </div>
      {groups.map((g) => (
        <div key={g.key}>
          <div className="rs-dayh">
            <h4>{dayLabel(g.key)}</h4>
            <span className="n">
              {g.rows.length} batch{g.rows.length === 1 ? "" : "es"}
            </span>
          </div>
          {g.rows.map((b) => (
            <BatchRow
              key={b.id}
              b={b}
              unit={unit}
              onOpen={() => router.push(`/bulk/${b.id}`)}
              onReuse={() => reuse(b)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
