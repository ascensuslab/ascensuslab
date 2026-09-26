"use client";

// History · Batches (Stone redesign 2026-09): day-grouped rows (--surface-2, radius 16):
// result thumbs · name + character/template · counts + composition bar · cost · when · state.
// Click → the batch monitor; Reuse → seeds Bulk staging via the localStorage hand-off (we're
// not on the bulk page). The data helpers are the drawer's (bulk/BatchDrawer).
// Wan 3.0 clips batches: the row's cost is Atlas's (the user's own key); reuse
// re-stages the clips in Bulk's clips mode (docs/CHARACTERS_BULK_WAN.md §8.5).

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  AGG_GEN_COLS,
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
import { relTime } from "@/components/bulk/bulkDerive";
import { isVideoBatch } from "@/lib/bulkKind";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { VIDEO_URL_RE } from "@/lib/media";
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

const STATE_WORD: Record<string, string> = {
  done: "done",
  running: "running",
  preparing: "preparing",
  cancelled: "cancelled",
};

/** One batch as a Stone row. Money: a Wan batch's videos are billed to the user's own Atlas
 *  key (Σ atlasUsd of what was sent) — never app spend; its app part is Gemini's analysis. */
function BatchRowStone({
  b,
  unit,
  onOpen,
  onReuse,
}: {
  b: BatchAgg;
  unit: number;
  onOpen: () => void;
  onReuse: () => void;
}) {
  const isVideo = isVideoBatch(b.params);
  const wan = wanBatchView(b.params);
  const settledN = b.done + b.running;
  const projectedN =
    b.status === "cancelled" || b.status === "done" ? settledN : Math.max(0, b.total - b.failed);
  const effUnit = isVideo ? (b.params?.costPerItem ?? unit) : unit;
  const cost = wan
    ? `${fmtUsdFlat(b.atlasUsd ?? 0)} on your Atlas key`
    : BILLING_MODE === "usd"
      ? `≈ ${fmtUsd(projectedN * (isVideo ? estVideoUsd() : estImageUsd()))}`
      : `${(projectedN * effUnit).toLocaleString()} cr`;
  const costNote = wan && (b.analysisUsd ?? 0) > 0 ? `+ ${fmtUsd(b.analysisUsd ?? 0)} prompt enhance (app)` : null;
  const pct = (n: number) => `${(n / Math.max(1, b.total)) * 100}%`;
  const who = wan
    ? [wan.characterName || "character", `${wan.resolution} · ${wan.duration === "auto" ? "auto length" : `${wan.duration} s`}`]
    : [b.params?.templateName, (b.params?.repeats ?? 1) > 1 ? `×${b.params?.repeats}` : null];
  const noun = wan || isVideo ? (b.total === 1 ? "clip" : "clips") : b.total === 1 ? "image" : "images";
  return (
    <div
      className="st-brow"
      role="button"
      tabIndex={0}
      title="open monitor"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter") onOpen();
      }}
    >
      <span className="thumbs">
        {Array.from({ length: 5 }).map((_, i) => {
          const u = b.thumbs[i];
          if (!u) return <span key={i} className="ph" />;
          return VIDEO_URL_RE.test(u) ? (
            <video key={u} src={`${u}#t=0.5`} muted playsInline preload="metadata" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={thumbUrl(u, 64)} onError={thumbFallback} alt="" loading="lazy" />
          );
        })}
      </span>
      <span className="nm">
        <b>{b.name || `batch ${b.id.slice(0, 4)}`}</b>
        <span>{who.filter(Boolean).join(" · ") || (wan ? "wan3" : "bulk")}</span>
      </span>
      <span className="prog">
        <span className="bar">
          <i style={{ width: pct(b.done), background: "var(--ok)" }} />
          <i style={{ width: pct(b.running), background: "var(--text)" }} />
          <i style={{ width: pct(b.failed), background: "var(--bad)" }} />
        </span>
        <span className="num">
          {b.done} of {b.total} {noun}
          {b.failed > 0 ? ` · ${b.failed} failed` : ""}
        </span>
      </span>
      <span className="cost">
        <b className="num">{cost}</b>
        {costNote && <span className="num">{costNote}</span>}
      </span>
      <span className="when num">{relTime(b.created_at)}</span>
      <span className={`state ${b.status}`}>{STATE_WORD[b.status] ?? b.status}</span>
      <span className="acts" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="st-link" title="load this batch’s clips and inputs into Bulk" onClick={onReuse}>
          Reuse
        </button>
      </span>
    </div>
  );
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
        detail: "video pairs can't be re-staged — SKY was removed; videos now run on Wan 3.0 in the Studio or in Bulk · Clips",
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
    return <div className="st-hempty"><b>Loading…</b></div>;
  }
  const visible = search
    ? rows.filter((b) =>
        `${b.name ?? ""} ${b.params?.templateName ?? ""} ${wanBatchView(b.params)?.characterName ?? ""} ${b.id.slice(0, 8)}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
    : rows;
  if (visible.length === 0) {
    return (
      <div className="st-hempty">
        <b>{rows.length === 0 ? "No batches yet — run one from Bulk." : "Nothing matches."}</b>
        <span>⌘⏎ in Bulk queues one</span>
      </div>
    );
  }
  const groups = groupByDay(visible, (b) => b.created_at);
  return (
    <>
      {groups.map((g) => (
        <section key={g.key} className="st-day">
          <div className="st-dayh">
            <b>{dayLabel(g.key)}</b>
            <span>
              {g.rows.length} batch{g.rows.length === 1 ? "" : "es"}
            </span>
          </div>
          <div className="st-brows">
            {g.rows.map((b) => (
              <BatchRowStone
                key={b.id}
                b={b}
                unit={unit}
                onOpen={() => router.push(`/bulk/${b.id}`)}
                onReuse={() => reuse(b)}
              />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
