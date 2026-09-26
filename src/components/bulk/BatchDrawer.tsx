"use client";

// The batch drawer (Addendum 06): Studio's ledger-drawer vocabulary applied
// to batches — adjacent history, always visible. Collapsed 32px strip is the
// DEFAULT ("Batches · 14 · 1 running · last run 12 min ago"); expanded it's
// one row per batch: thumb strip · name + input chips · composition bar
// (done/running/failed + hatched remainder) · counts · cost · when · status ·
// open/reuse. BatchRow is exported for History's Batches scope later.
// Wan 3.0 clips batches (docs/CHARACTERS_BULK_WAN.md §8.1): their cost cell is
// Atlas's estimate on the user's own key (Σ params.atlasUsd of the batch's
// generations), their reuse re-stages the clips in clips mode. The helpers
// that read a wan batch's params (wanBatchView / wanItemView / wanSeedOf)
// live here too — the monitor and History's Batches scope share them.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { IMAGES_OFF, useBulk, wanBulkSeed, type WanSeed } from "@/components/bulk/useBulkStaging";
import { useDevMode } from "@/lib/useDevMode";
import { Chip } from "@/components/ui/chips";
import StatusPill from "@/components/ui/StatusPill";
import { toast } from "@/components/ui/feedback";
import { relTime } from "@/components/bulk/bulkDerive";
import type { BatchParams } from "@/components/bulk/batchEngineCore";
import type { BulkSeed } from "@/lib/bulk-handoff";
import { isVideoBatch, isWanBatch } from "@/lib/bulkKind";
import { BILLING_MODE, estImageUsd, estVideoUsd, fmtUsd, fmtUsdFlat } from "@/lib/pricing";
import { pageAll } from "@/lib/pageAll";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { VIDEO_URL_RE } from "@/lib/media";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanProp, WanRatio, WanResolution } from "@/lib/wan/types";
import { propLabelOk } from "@/lib/wan/compose";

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
  /** Wan batches: Σ params.atlasUsd of the non-failed generations (the user's Atlas key) */
  atlasUsd?: number;
  /** Wan batches: Σ params.analysisUsd (Gemini, app spend) */
  analysisUsd?: number;
};

// ── Wan 3.0 batches: reading bulk_batches.params / bulk_items.params (§8.1) ──
// Slice I writes them; everything here is defensive (a field may be absent).

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const posNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const lengthOf = (v: unknown): number | "auto" | undefined =>
  v === "auto" ? "auto" : typeof v === "number" && Number.isInteger(v) && v >= 2 && v <= 30 ? v : undefined;
/** a picture slot's display name ({url, name} | url) — null when there is none */
const picName = (v: unknown): string | null => {
  if (typeof v === "string") return v ? (v.split("/").pop() ?? "picture") : null;
  const o = obj(v);
  return typeof o.url === "string" && o.url ? str(o.name) || (o.url.split("/").pop() ?? "picture") : null;
};

/** A Wan batch's frozen inputs, as the UI shows and reuses them. */
export type WanBatchView = {
  characterId: string | null;
  characterName: string;
  gender: string | null;
  /** the wardrobe outfit in the snapshot · null = none · undefined = the batch predates the
   *  wardrobe library (its legacy outfitAssetId is ignored: a reuse takes the default outfit) */
  outfitId: string | null | undefined;
  /** the snapshot's outfit picture name (null = no outfit) */
  outfitName: string | null;
  /** the wardrobe background in the snapshot · null = none (or a batch from before the library) */
  backgroundId: string | null;
  backgroundName: string | null;
  notes: string;
  extra: string;
  describe: boolean;
  analyze: boolean;
  resolution: WanResolution;
  ratio: WanRatio;
  duration: number | "auto";
  clips: number;
  /** the snapshot's face picture (the monitor's avatar), null when absent */
  faceUrl: string | null;
  /** the snapshot's labelled references (batches before 2026-09-25d: []) */
  props: WanProp[];
};
/** a picture slot's url ({url, name} | url), else null */
const picUrlOf = (v: unknown): string | null => {
  if (typeof v === "string") return v || null;
  const o = obj(v);
  return typeof o.url === "string" && o.url ? o.url : null;
};
export function wanBatchView(p: unknown): WanBatchView | null {
  if (!isWanBatch(p)) return null;
  const o = obj(p);
  const ch = obj(o.character);
  const st = obj(o.settings);
  return {
    characterId: str(o.characterId) || null,
    characterName: str(o.characterName) || str(ch.name),
    gender: str(ch.gender) || null,
    outfitId: str(o.outfitId) || (o.outfitId === null ? null : undefined),
    outfitName: picName(ch.outfit),
    backgroundId: str(o.backgroundId) || null,
    backgroundName: picName(o.background),
    notes: str(o.notes),
    extra: str(o.extra),
    describe: o.describe === true,
    analyze: o.analyze !== false,
    resolution: (WAN_RESOLUTIONS as readonly unknown[]).includes(st.resolution) ? (st.resolution as WanResolution) : "480p",
    ratio: (WAN_RATIOS as readonly unknown[]).includes(st.ratio) ? (st.ratio as WanRatio) : "adaptive",
    duration: lengthOf(st.duration) ?? "auto",
    clips: posNum(o.clips),
    faceUrl: picUrlOf(ch.face),
    props: (Array.isArray(o.props) ? o.props : [])
      .map(obj)
      .filter((x) => typeof x.url === "string" && x.url && propLabelOk(x.label))
      .map((x) => ({ url: x.url as string, ...(str(x.name) ? { name: str(x.name) } : {}), label: (x.label as string).trim() })),
  };
}

/** One wan item's params (bulk_items.params): the probe, the per-clip overrides, Gemini's cost. */
export type WanItemView = {
  name?: string;
  seconds?: number;
  notes?: string;
  extra?: string;
  duration?: number | "auto";
  analysisUsd: number;
  analyzed: boolean;
  /** R8: the clip's own outfit / background — absent = the batch's, null = none */
  outfitId?: string | null;
  backgroundId?: string | null;
  outfit?: { url: string; name?: string } | null;
  background?: { url: string; name?: string } | null;
};
/** an item's own picture snapshot ({url, name?} | null), undefined when absent */
const ownPic = (o: Obj, k: string): { url: string; name?: string } | null | undefined => {
  if (!(k in o)) return undefined;
  const v = o[k];
  if (v === null) return null;
  const x = obj(v);
  return typeof x.url === "string" && x.url ? { url: x.url, ...(str(x.name) ? { name: str(x.name) } : {}) } : undefined;
};
export function wanItemView(params: unknown): WanItemView {
  const o = obj(params);
  const seconds = posNum(o.seconds);
  const duration = lengthOf(o.duration);
  return {
    ...(str(o.name) ? { name: str(o.name) } : {}),
    ...(seconds ? { seconds } : {}),
    ...(typeof o.notes === "string" ? { notes: o.notes } : {}),
    ...(typeof o.extra === "string" ? { extra: o.extra } : {}),
    ...(duration !== undefined ? { duration } : {}),
    analysisUsd: posNum(o.analysisUsd),
    analyzed: !!o.analysis,
    ...(o.outfitId === null || (typeof o.outfitId === "string" && o.outfitId) ? { outfitId: o.outfitId as string | null } : {}),
    ...(o.backgroundId === null || (typeof o.backgroundId === "string" && o.backgroundId)
      ? { backgroundId: o.backgroundId as string | null }
      : {}),
    ...(ownPic(o, "outfit") !== undefined ? { outfit: ownPic(o, "outfit") } : {}),
    ...(ownPic(o, "background") !== undefined ? { background: ownPic(o, "background") } : {}),
  };
}

/** "Reuse these inputs in Bulk" for a wan batch: its clips (per item — the same clip twice
 *  stays twice) + its frozen inputs + the per-clip overrides, keyed by clip url (§8.2 — whose
 *  override length is a number: a clip's "auto" override cannot ride along and is dropped). */
export function wanSeedOf(v: WanBatchView, items: readonly { source_url: string; params?: unknown }[]): WanSeed {
  const overrides: NonNullable<WanSeed["overrides"]> = {};
  const clips = items.map((it) => {
    const ip = wanItemView(it.params);
    const n = typeof ip.duration === "number" ? ip.duration : undefined;
    if (ip.notes !== undefined || ip.extra !== undefined || n !== undefined || ip.outfitId !== undefined || ip.backgroundId !== undefined) {
      overrides[it.source_url] = {
        ...(ip.notes !== undefined ? { notes: ip.notes } : {}),
        ...(ip.extra !== undefined ? { extra: ip.extra } : {}),
        ...(n !== undefined ? { duration: n } : {}),
        ...(ip.outfitId !== undefined ? { outfitId: ip.outfitId } : {}),
        ...(ip.backgroundId !== undefined ? { backgroundId: ip.backgroundId } : {}),
      };
    }
    return { url: it.source_url, ...(ip.name ? { name: ip.name } : {}), ...(ip.seconds ? { seconds: ip.seconds } : {}) };
  });
  return {
    clips,
    characterId: v.characterId,
    ...(v.outfitId !== undefined ? { outfitId: v.outfitId } : {}),
    backgroundId: v.backgroundId,
    notes: v.notes,
    extra: v.extra,
    describe: v.describe,
    analyze: v.analyze,
    settings: { resolution: v.resolution, ratio: v.ratio, duration: v.duration },
    ...(Object.keys(overrides).length > 0 ? { overrides } : {}),
    ...(v.props.length > 0 ? { props: v.props.map((p) => ({ ...p })) } : {}),
  };
}

/** A wan batch's items for a reuse — with their params when the column exists
 *  (supabase/phase-ac-bulk-wan.sql), else the clip urls alone. */
export async function fetchWanItems(batchId: string): Promise<{ source_url: string; params?: unknown }[]> {
  const supabase = createClient();
  const q = (cols: string) => supabase.from("bulk_items").select(cols).eq("batch_id", batchId).order("idx");
  const first = await q("source_url, params");
  if (!first.error) return (first.data ?? []) as unknown as { source_url: string; params?: unknown }[];
  const plain = await q("source_url");
  return (plain.data ?? []) as unknown as { source_url: string }[];
}

export type AggGen = {
  batch_id: string;
  status: string;
  image_urls: string[] | null;
  atlasUsd?: unknown;
  analysisUsd?: unknown;
};
/** the generations columns a batch row aggregates (the two Wan costs as JSON paths — the rest
 *  of params stays on the server) */
export const AGG_GEN_COLS = "batch_id, status, image_urls, atlasUsd:params->atlasUsd, analysisUsd:params->analysisUsd";
/** per batch: done / failed / running counts, ≤ 5 thumbs, and the Wan costs */
export function aggregateGens(
  gens: readonly AggGen[],
): Map<string, { done: number; failed: number; running: number; thumbs: string[]; atlasUsd: number; analysisUsd: number }> {
  const agg = new Map<
    string,
    { done: number; failed: number; running: number; thumbs: string[]; atlasUsd: number; analysisUsd: number }
  >();
  for (const g of gens) {
    let a = agg.get(g.batch_id);
    if (!a) {
      a = { done: 0, failed: 0, running: 0, thumbs: [], atlasUsd: 0, analysisUsd: 0 };
      agg.set(g.batch_id, a);
    }
    if (g.status === "completed") {
      a.done++;
      if (a.thumbs.length < 5 && g.image_urls?.[0]) a.thumbs.push(g.image_urls[0]);
    } else if (g.status === "failed") a.failed++;
    else a.running++;
    if (g.status !== "failed") a.atlasUsd += posNum(g.atlasUsd); // failed runs are never billed
    a.analysisUsd += posNum(g.analysisUsd);
  }
  return agg;
}
const EMPTY_AGG = { done: 0, failed: 0, running: 0, thumbs: [] as string[], atlasUsd: 0, analysisUsd: 0 };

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
    setRows(
      list.map((b) => ({
        ...b,
        ...(agg.get(b.id) ?? EMPTY_AGG),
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
  const wan = wanBatchView(p);
  if (wan) return `${wan.resolution} · ${wan.duration === "auto" ? "auto" : `${wan.duration} s`}`;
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
  const isVideo = isVideoBatch(b.params);
  const wan = wanBatchView(b.params);
  const settledN = b.done + b.running; // charged so far, refunds netted
  const projectedN =
    b.status === "cancelled" || b.status === "done"
      ? settledN
      : Math.max(0, b.total - b.failed);
  const effUnit = isVideo ? (b.params?.costPerItem ?? unit) : unit;
  // a Wan batch costs no credits: its videos are billed by Atlas to the user's own key
  // (what was sent so far), the app's part is Gemini's analysis
  const costCell = wan
    ? `≈ ${fmtUsdFlat(b.atlasUsd ?? 0)} Atlas`
    : BILLING_MODE === "usd"
      ? `≈ ${fmtUsd(projectedN * (isVideo ? estVideoUsd() : estImageUsd()))}`
      : (projectedN * effUnit).toLocaleString();
  const costTitle = wan
    ? `≈ ${fmtUsdFlat(b.atlasUsd ?? 0)} on your Atlas key (videos sent so far) · ${fmtUsd(b.analysisUsd ?? 0)} prompt enhance (app)`
    : undefined;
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
          {wan && <span>{wan.characterName || "character"}</span>}
          {wan && <span>wan3</span>}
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
      <span className="rs-bnum r" title={costTitle}>
        {costCell}
      </span>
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
  const { images } = useDevMode();
  const [open, setOpen] = useState(false); // collapsed is Bulk's default
  const [scope, setScope] = useState<"week" | "all">("week");
  const { rows } = useBatchList(scope, open || s.activeBatchId != null);

  const runningCount = (rows ?? []).filter(
    (b) => b.status === "running" || b.status === "preparing",
  ).length;
  const last = rows?.[0];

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
    // A Wan batch re-stages its clips in clips mode with its frozen inputs.
    const wan = wanBatchView(b.params);
    if (wan) {
      s.applySeed(wanBulkSeed(wanSeedOf(wan, await fetchWanItems(b.id))));
      return;
    }
    // Image batches re-stage into the images mode — dev mode only.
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
    const applied = s.applySeed({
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
    if (!applied) return;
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
