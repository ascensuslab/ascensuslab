"use client";

// The batch drawer (Addendum 06): Studio's ledger-drawer vocabulary applied
// to batches — adjacent history, always visible. Collapsed 32px strip is the
// DEFAULT ("Batches · 14 · 1 running · last run 12 min ago"); expanded it's
// one row per batch: thumb strip · name + input chips · composition bar
// (done/running/failed + hatched remainder) · counts · cost · when · status ·
// open/reuse. BatchRow is exported for History's Batches scope later.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { useBulk } from "@/components/bulk/useBulkStaging";
import { Chip } from "@/components/ui/chips";
import StatusPill from "@/components/ui/StatusPill";
import { toast } from "@/components/ui/feedback";
import { relTime } from "@/components/bulk/bulkDerive";
import type { BatchParams } from "@/components/bulk/batchEngineCore";
import type { BulkSeed } from "@/lib/bulk-handoff";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd } from "@/lib/pricing";
import { pageAll } from "@/lib/pageAll";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { VIDEO_URL_RE } from "@/lib/media";

export type BatchAgg = {
  id: string;
  name: string | null;
  total: number;
  status: string;
  params: BatchParams | null;
  created_at: string;
  done: number;
  failed: number;
  running: number; // gen-backed, non-terminal
  thumbs: string[];
};

function useBatchList(scope: "week" | "all", active: boolean) {
  const [rows, setRows] = useState<BatchAgg[] | null>(null);
  const load = useCallback(async () => {
    const supabase = createClient();
    let q = supabase
      .from("bulk_batches")
      .select("id, name, total, status, params, created_at")
      .order("created_at", { ascending: false })
      .limit(30);
    if (scope === "week") {
      q = q.gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString());
    }
    const { data: batches } = await q;
    const list = (batches ?? []) as Omit<BatchAgg, "done" | "failed" | "running" | "thumbs">[];
    if (list.length === 0) {
      setRows([]);
      return;
    }
    // paged past the PostgREST 1,000-row clamp — 30 batches can own more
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
    setRows(
      list.map((b) => ({
        ...b,
        ...(agg.get(b.id) ?? { done: 0, failed: 0, running: 0, thumbs: [] }),
      })),
    );
  }, [scope]);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    // async load — setState lands after the awaits, off the effect body
    queueMicrotask(() => loadRef.current());
  }, [load]);

  // keep live-ish while the screen is up; cheap 15s cadence, only when the
  // drawer is open or something is still moving
  useEffect(() => {
    const t = setInterval(() => {
      if (active) loadRef.current();
    }, 15_000);
    return () => clearInterval(t);
  }, [active]);

  return { rows, reload: load };
}

function sizeChip(p: BatchParams | null): string {
  if (!p) return "—";
  if (p.kind === "video") return "per-pair"; // Z6: dims live on the items
  if (p.aspect === "source") return `source ~${p.mp ?? 2.2}MP`;
  return p.width && p.height ? `${p.width}×${p.height}` : "1288×1712";
}

export function BatchRow({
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
  const isVideo = b.params?.kind === "video";
  const settledN = b.done + b.running; // charged so far, refunds netted
  const projectedN =
    b.status === "cancelled" || b.status === "done"
      ? settledN
      : Math.max(0, b.total - b.failed);
  const effUnit = isVideo ? (b.params?.costPerItem ?? unit) : unit;
  const costCell =
    BILLING_MODE === "usd"
      ? `≈ ${fmtUsd(projectedN * (isVideo ? estVideoUsd() : estImageUsd()))}`
      : (projectedN * effUnit).toLocaleString();
  const pct = (n: number) => `${(n / Math.max(1, b.total)) * 100}%`;
  const label =
    `${b.done} of ${b.total}` + (b.failed > 0 ? ` · ${b.failed} failed` : "");
  return (
    <div className="rs-brow" onClick={onOpen} title="open the batch monitor">
      <span className="rs-bstrip">
        {b.thumbs.map((u) =>
          VIDEO_URL_RE.test(u) ? (
            <video key={u} src={u} muted playsInline preload="metadata" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={u} src={thumbUrl(u, 64)} onError={thumbFallback} alt="" loading="lazy" />
          ),
        )}
        {Array.from({ length: Math.max(0, 5 - b.thumbs.length) }).map((_, i) => (
          <span key={i} className="ph">
            —
          </span>
        ))}
        <span className="more">
          {b.total > 5 ? (b.thumbs.length ? `+${b.total - Math.min(5, b.thumbs.length)}` : b.total) : ""}
        </span>
      </span>
      <span className="rs-bnm">
        <span className="t">
          {b.name || (
            <>
              <span className="mt">batch</span> {b.id.slice(0, 4)}
            </>
          )}
        </span>
        <span className="s">
          {b.params?.templateName && <span>{b.params.templateName}</span>}
          <span>{sizeChip(b.params)}</span>
          {(b.params?.repeats ?? 1) > 1 && <span>×{b.params?.repeats}</span>}
        </span>
      </span>
      <span className="rs-comp">
        <span className="tk">
          <i style={{ width: pct(b.done), background: "var(--rs-ok)" }} />
          <i style={{ width: pct(b.running), background: "var(--rs-select)" }} />
          <i style={{ width: pct(b.failed), background: "var(--rs-err)" }} />
          <i className="rs-hatch" style={{ flex: 1 }} />
        </span>
        <span className="lb">{label}</span>
      </span>
      <span className="rs-bnum r">
        {b.total} <em>{isVideo ? "vids" : "imgs"}</em>
      </span>
      <span className="rs-bnum r">{costCell}</span>
      <span className="rs-bnum r mt">{relTime(b.created_at)}</span>
      <span>
        {b.status === "done" && <StatusPill state="done" />}
        {b.status === "running" && <StatusPill state="running">running</StatusPill>}
        {b.status === "preparing" && <StatusPill state="queued">preparing</StatusPill>}
        {b.status === "cancelled" && <StatusPill state="queued">cancelled</StatusPill>}
      </span>
      <span className="rs-bacts" onClick={(e) => e.stopPropagation()}>
        <Chip outline onClick={onOpen}>
          open
        </Chip>
        <Chip outline title="load this batch's inputs + sources into staging" onClick={onReuse}>
          reuse
        </Chip>
      </span>
    </div>
  );
}

export default function BatchDrawer() {
  const router = useRouter();
  const s = useBulk();
  const { cost } = useCredits();
  const [open, setOpen] = useState(false); // collapsed is Bulk's default
  const [scope, setScope] = useState<"week" | "all">("week");
  const { rows } = useBatchList(scope, open || s.activeBatchId != null);

  const runningCount = (rows ?? []).filter(
    (b) => b.status === "running" || b.status === "preparing",
  ).length;
  const last = rows?.[0];

  async function reuse(b: BatchAgg) {
    // Video (pairs) batches re-stage as pairs with their per-pair settings.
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
      s.applySeed({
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
    s.applySeed({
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
    toast({
      kind: "ok",
      title: "Batch inputs loaded",
      detail: `${sources.length} source${sources.length === 1 ? "" : "s"} + params restored`,
    });
  }

  return (
    <div className={`rs-bdrawer ${open ? "open" : ""}`}>
      <div className="rs-bdrawer-h" onClick={() => setOpen((o) => !o)}>
        <h3 className="rs-sectionhead" style={{ margin: 0 }}>
          Batches
        </h3>
        <span className="n">
          {rows == null
            ? "…"
            : `${rows.length}${runningCount > 0 ? ` · ${runningCount} running` : ""}${
                last ? ` · last run ${relTime(last.created_at)}` : ""
              }`}
        </span>
        <span className="r" onClick={(e) => e.stopPropagation()}>
          {open && (
            <>
              <Chip outline on={scope === "week"} onClick={() => setScope("week")}>
                This week
              </Chip>
              <Chip outline on={scope === "all"} onClick={() => setScope("all")}>
                All
              </Chip>
            </>
          )}
          <button type="button" className="cl" onClick={() => setOpen((o) => !o)}>
            {open ? "collapse ▾" : "expand ▸"}
          </button>
        </span>
      </div>
      {open && (
        <div className="rs-bdrawer-b">
          <div className="rs-brh">
            <span>results</span>
            <span>batch · inputs</span>
            <span>progress</span>
            <span className="r">size</span>
            <span className="r">cost</span>
            <span className="r">when</span>
            <span>status</span>
            <span className="r">actions</span>
          </div>
          {(rows ?? []).map((b) => (
            <BatchRow
              key={b.id}
              b={b}
              unit={cost}
              onOpen={() => router.push(`/bulk/${b.id}`)}
              onReuse={() => reuse(b)}
            />
          ))}
          {rows?.length === 0 && (
            <div style={{ padding: "16px", fontFamily: "var(--rs-font-mono)", fontSize: "var(--rs-t-meta)", color: "var(--rs-text-faint)" }}>
              No batches yet · run one from Bulk · ⌘⏎
            </div>
          )}
        </div>
      )}
    </div>
  );
}
