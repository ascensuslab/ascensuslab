"use client";

// History · Batches: the drawer's BatchRow, unbounded and day-grouped (one
// row component, two mounts — Addendum 06/07). Open → monitor; reuse → seeds
// Bulk staging via the localStorage hand-off (we're not on the bulk page).

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BatchRow, type BatchAgg } from "@/components/bulk/BatchDrawer";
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
    const gens = await pageAll<{ batch_id: string; status: string; image_urls: string[] | null }>(
      (from, to) =>
        supabase
          .from("generations")
          .select("batch_id, status, image_urls")
          .in("batch_id", list.map((b) => b.id))
          .order("created_at")
          .range(from, to),
    );
    const agg = new Map<string, { done: number; failed: number; running: number; thumbs: string[] }>();
    for (const g of gens) {
      let a = agg.get(g.batch_id);
      if (!a) {
        a = { done: 0, failed: 0, running: 0, thumbs: [] };
        agg.set(g.batch_id, a);
      }
      if (g.status === "completed") {
        a.done++;
        if (a.thumbs.length < 5 && g.image_urls?.[0]) a.thumbs.push(g.image_urls[0]);
      } else if (g.status === "failed") a.failed++;
      else a.running++;
    }
    const next = list.map((b) => ({
      ...b,
      ...(agg.get(b.id) ?? { done: 0, failed: 0, running: 0, thumbs: [] }),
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

  async function reuse(b: BatchAgg) {
    // Video (pairs) batches re-stage as pairs with their per-pair settings —
    // mirrors BatchDrawer's reuse; without this branch the driving-video urls
    // would be staged as image sources.
    if (b.params?.kind === "video") {
      const { data: vItems } = await createClient()
        .from("bulk_items")
        .select("source_url, pair_url, width, height, fps, max_seconds, prompt")
        .eq("batch_id", b.id)
        .order("idx");
      const pairs = ((vItems ?? []) as {
        source_url: string;
        pair_url: string | null;
        width: number | null;
        height: number | null;
        fps: number | null;
        max_seconds: number | null;
        prompt: string | null;
      }[])
        .filter((it) => it.pair_url)
        .map((it) => ({
          videoUrl: it.source_url,
          imageUrl: it.pair_url as string,
          width: it.width ?? 704,
          height: it.height ?? 1280,
          fps: it.fps ?? 30,
          ...(it.max_seconds != null ? { maxSeconds: it.max_seconds } : {}),
          ...(it.prompt ? { prompt: it.prompt } : {}),
        }));
      sendBulkSeed({
        sources: [],
        pairs,
        ...(b.params.wanLoraUrl || b.params.poseStrength != null || b.params.poseEnd != null
          ? {
              videoParams: {
                ...(b.params.wanLoraUrl
                  ? {
                      wanLoraUrl: b.params.wanLoraUrl,
                      wanLoraStrength: b.params.wanLoraStrength,
                    }
                  : {}),
                ...(b.params.poseStrength != null ? { poseStrength: b.params.poseStrength } : {}),
                ...(b.params.poseEnd != null ? { poseEnd: b.params.poseEnd } : {}),
              },
            }
          : {}),
      });
      toast({
        kind: "ok",
        title: "Batch inputs loaded",
        detail: `${pairs.length} video pair${pairs.length === 1 ? "" : "s"} + settings restored`,
      });
      router.push("/bulk");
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
