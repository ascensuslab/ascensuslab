// What the batch surfaces read (2026-09-26): the batch list with its aggregates
// (fetchBatchAggs — History › Batches) and the helpers that read a Wan 3.0 clips batch's params
// (wanBatchView / wanItemView / wanSeedOf / fetchWanItems — the monitor and History share them;
// docs/CHARACTERS_BULK_WAN.md §8.1), and the same for a Bulk › Photos (swap) batch (swapBatchView /
// swapSeedOf / fetchSwapItems, docs/BULK_SWAP.md), and a Bulk › Upscale batch (upscaleBatchView /
// upscaleSeedOf / fetchUpscaleItems, docs/BULK_UPSCALE.md), and a Bulk › Carousels batch
// (carouselBatchView / carouselSeedOf / fetchCarouselItems, docs/BULK_CAROUSELS.md). They lived in Bulk's batch drawer (BatchDrawer.tsx) until the
// drawer went with Bulk's image modes and the image pipeline on 2026-09-26; the drawer's own UI
// is in the tag image-pipeline-final.

import { createClient } from "@/lib/supabase/client";
import type { BatchParams } from "@/components/bulk/batchEngineCore";
import type { BulkUpscaleSeed, BulkWanSeed as WanSeed } from "@/lib/bulk-handoff";
import { isCarouselBatch, isSwapBatch, isUpscaleBatch, isWanBatch } from "@/lib/bulkKind";
import type { BulkCarouselSeed } from "@/lib/bulkCarousel";
import { DEFAULT_PLAN, copyPlan, readPlan, slideCount, type CarouselPlan } from "@/lib/carousel/types";
import { swapItemOverrides, type BulkSwapSeed, type SwapBatchRefAssets, type SwapBatchRefs, type SwapSeedOverrides } from "@/lib/bulkSwap";
import { UPSCALE_USD_PER_SECOND, gpuUsd, type UpscaleResolution } from "@/lib/pricing";
import { pageAll } from "@/lib/pageAll";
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
  /** Wan and upscale batches: Σ params.atlasUsd of the non-failed generations (the user's Atlas key)
   *  — an upscale batch's "$x on the Atlas key" (sent clips only; no estimate for what is not sent) */
  atlasUsd?: number;
  /** Wan batches: Σ params.analysisUsd (Gemini, app spend) */
  analysisUsd?: number;
  /** Photos (swap) batches: the graded images of the completed generations (a photo gives 1–3; 4 on a batch from before the cap, 2026-09-29) */
  images?: number;
  /** Photos (swap) batches, app spend so far: Σ gpuSeconds × $0.00044 of the completed
   *  generations + Σ promptMeta.usd of every generation (Gemini) — no estimate for what still runs */
  swapUsd?: number;
  /** Carousels batches: the done slides (completed slide rows of each photo's newest carousel) */
  slides?: number;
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
  /** Sound: false only when the snapshot says so (batches before 2026-09-26 = on) */
  audio: boolean;
  clips: number;
  /** the snapshot's face picture (the monitor's avatar), null when absent */
  faceUrl: string | null;
  /** the snapshot's labelled references (batches before 2026-09-25d: []) */
  props: WanProp[];
  /** refpick (2026-09-30): the snapshot's face / body / expressions URLs — a Reuse in Bulk matches
   *  them to the character's versions (useBulkStaging seedRefUrls); a batch picked nothing = its ★s */
  refUrls: { face?: string; body?: string; expressions?: string };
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
    audio: st.audio !== false,
    clips: posNum(o.clips),
    faceUrl: picUrlOf(ch.face),
    refUrls: Object.fromEntries(
      (["face", "body", "expressions"] as const).flatMap((r) => {
        const u = picUrlOf(ch[r]);
        return u ? [[r, u]] : [];
      }),
    ),
    props: propsOf(o.props) ?? [],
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
  /** per-clip Misc (2026-09-30): the clip's own references — absent = the batch's, a list (possibly
   *  empty) = its own instead (items from before: absent) */
  props?: WanProp[];
};
/** a list of labelled references as stored (a batch's `props`, an item's own) — the malformed
 *  entries dropped; not a list → undefined */
const propsOf = (v: unknown): WanProp[] | undefined =>
  Array.isArray(v)
    ? v
        .map(obj)
        .filter((x) => typeof x.url === "string" && x.url && propLabelOk(x.label))
        .map((x) => ({ url: x.url as string, ...(str(x.name) ? { name: str(x.name) } : {}), label: (x.label as string).trim() }))
    : undefined;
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
    ...(propsOf(o.props) !== undefined ? { props: propsOf(o.props) } : {}),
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
    if (
      ip.notes !== undefined ||
      ip.extra !== undefined ||
      n !== undefined ||
      ip.outfitId !== undefined ||
      ip.backgroundId !== undefined ||
      ip.props !== undefined
    ) {
      overrides[it.source_url] = {
        ...(ip.notes !== undefined ? { notes: ip.notes } : {}),
        ...(ip.extra !== undefined ? { extra: ip.extra } : {}),
        ...(n !== undefined ? { duration: n } : {}),
        ...(ip.outfitId !== undefined ? { outfitId: ip.outfitId } : {}),
        ...(ip.backgroundId !== undefined ? { backgroundId: ip.backgroundId } : {}),
        ...(ip.props !== undefined ? { props: ip.props.map((p) => ({ ...p })) } : {}),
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
    settings: { resolution: v.resolution, ratio: v.ratio, duration: v.duration, audio: v.audio },
    ...(Object.keys(overrides).length > 0 ? { overrides } : {}),
    ...(v.props.length > 0 ? { props: v.props.map((p) => ({ ...p })) } : {}),
    ...(Object.keys(v.refUrls).length > 0 ? { refUrls: { ...v.refUrls } } : {}),
  };
}

// ── Bulk › Photos (swap) batches: reading bulk_batches.params (docs/BULK_SWAP.md) ──

/** A photos batch's frozen inputs, as the UI shows and reuses them. */
export type SwapBatchView = {
  characterId: string | null;
  characterName: string;
  /** the Notes Gemini wrote each prompt from ("" = none) */
  task: string;
  steps: number;
  /** images per photo */
  batch: number;
  /** one seed for every photo; null = a random one per photo */
  seed: number | null;
  photos: number;
  /** the snapshot's pictures by URL (head = the monitor's avatar) */
  refs: SwapBatchRefs;
  /** the asset ids they came from (a role may be absent on a malformed row) */
  refAssets: Partial<SwapBatchRefAssets>;
  /** the wardrobe outfit whose picture is refs.clothing; null = none */
  outfitId: string | null;
  lutStrength: number;
  megapixels: number;
};
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
export function swapBatchView(p: unknown): SwapBatchView | null {
  if (!isSwapBatch(p)) return null;
  const o = obj(p);
  const r = obj(o.refs);
  const ra = obj(o.refAssets);
  const extras = strList(r.extras);
  const refAssets: Partial<SwapBatchRefAssets> = {};
  for (const k of ["face", "body", "expressions"] as const) if (str(ra[k])) refAssets[k] = str(ra[k]);
  const whole = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
  return {
    characterId: str(o.characterId) || null,
    characterName: str(o.characterName),
    task: str(o.task),
    steps: whole(o.steps) || 80,
    batch: whole(o.batch) || 1,
    seed: whole(o.seed),
    photos: posNum(o.photos),
    refs: {
      head: str(r.head),
      body: str(r.body),
      expressions: str(r.expressions),
      ...(str(r.clothing) ? { clothing: str(r.clothing) } : {}),
      ...(extras.length ? { extras } : {}),
    },
    refAssets,
    outfitId: str(o.outfitId) || null,
    lutStrength: typeof o.lutStrength === "number" && Number.isFinite(o.lutStrength) ? o.lutStrength : 0.3,
    megapixels: posNum(o.megapixels) || 1.4,
  };
}

/** "Reuse these inputs in Bulk" for a photos batch: its photos (per item, in order — the same photo
 *  twice stays twice) + its frozen inputs, as the staging's seed `{ swap }` (BulkSwapSeed — the
 *  staging slice adds `swap` to bulk-handoff's BulkSeed). The photo's size: the item's columns,
 *  else its params. A photo's own clothing / notes (params.overrides, bulk-l) ride along as
 *  `overrides` { outfitId (null = none), outfitUrl (the picture it ran), task } — only the keys it
 *  had. */
export function swapSeedOf(
  v: SwapBatchView,
  items: readonly { source_url: string; width?: number | null; height?: number | null; params?: unknown }[],
): { swap: BulkSwapSeed } {
  const photos = items.map((it) => {
    const ip = obj(it.params);
    const name = str(ip.name);
    const width = posNum(it.width) || posNum(ip.width);
    const height = posNum(it.height) || posNum(ip.height);
    const o = swapItemOverrides(ip);
    const overrides: SwapSeedOverrides | null = o
      ? {
          ...(o.outfitId !== undefined ? { outfitId: o.outfitId } : {}),
          ...(o.outfitId && o.clothingUrl ? { outfitUrl: o.clothingUrl } : {}),
          ...(o.task !== undefined ? { task: o.task } : {}),
        }
      : null;
    return {
      url: it.source_url,
      ...(name ? { name } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      ...(overrides ? { overrides } : {}),
    };
  });
  return {
    swap: {
      characterId: v.characterId,
      photos,
      task: v.task,
      steps: v.steps,
      batch: v.batch,
      seed: v.seed,
      outfitId: v.outfitId,
      outfitUrl: v.refs.clothing ?? null,
      extraUrls: [...(v.refs.extras ?? [])],
      refAssets: { ...v.refAssets },
    },
  };
}

// ── Bulk › Upscale batches: reading bulk_batches.params (docs/BULK_UPSCALE.md) ──

/** An upscale batch's frozen inputs, as the UI shows and reuses them. */
export type UpscaleBatchView = {
  /** the output's short side ("720p" when the row says anything else) */
  resolution: UpscaleResolution;
  fps: number;
  /** "byteplus" — engineName() (useUpscale.ts) says "BytePlus" */
  engine: string;
  toolVersion: string;
  bitrate: string;
  scene: string;
  /** Atlas's price per output second at create */
  usdPerSecond: number;
  clips: number;
};
export function upscaleBatchView(p: unknown): UpscaleBatchView | null {
  if (!isUpscaleBatch(p)) return null;
  const o = obj(p);
  return {
    resolution: o.resolution === "1080p" ? "1080p" : "720p",
    fps: posNum(o.fps) || 60,
    engine: str(o.engine) || "byteplus",
    toolVersion: str(o.toolVersion) || "standard",
    bitrate: str(o.bitrate) || "high",
    scene: str(o.scene) || "common",
    usdPerSecond: posNum(o.usdPerSecond) || UPSCALE_USD_PER_SECOND,
    clips: posNum(o.clips),
  };
}

/** "Reuse these inputs in Bulk" for an upscale batch: its clips (per item, in order) + its resolution,
 *  as the staging's seed `{ upscale }` (bulk-handoff's BulkUpscaleSeed). A clip's length / size: the
 *  item's params (the server's measure once it was sent, else the client's), its size columns first. */
export function upscaleSeedOf(
  v: UpscaleBatchView,
  items: readonly { source_url: string; width?: number | null; height?: number | null; params?: unknown }[],
): { upscale: BulkUpscaleSeed } {
  const clips = items.map((it) => {
    const ip = obj(it.params);
    const name = str(ip.name);
    const seconds = posNum(ip.seconds);
    const width = posNum(it.width) || posNum(ip.width);
    const height = posNum(it.height) || posNum(ip.height);
    return {
      url: it.source_url,
      ...(name ? { name } : {}),
      ...(seconds ? { seconds } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
    };
  });
  return { upscale: { clips, resolution: v.resolution } };
}

// ── Bulk › Carousels batches: reading bulk_batches.params (docs/BULK_CAROUSELS.md) ──

/** A carousels batch's frozen inputs, as the UI shows and reuses them. */
export type CarouselBatchView = {
  characterId: string | null;
  characterName: string;
  /** the face version every carousel sent (when the face showed); null = absent on the row */
  faceAssetId: string | null;
  /** its picture at create (the monitor's avatar, the rail's face) */
  faceUrl: string | null;
  plan: CarouselPlan;
  /** slides per photo (slideCount of the plan) */
  slides: number;
  photos: number;
};
export function carouselBatchView(p: unknown): CarouselBatchView | null {
  if (!isCarouselBatch(p)) return null;
  const o = obj(p);
  const plan = readPlan(o.plan) ?? { ...DEFAULT_PLAN, styles: [...DEFAULT_PLAN.styles] };
  return {
    characterId: str(o.characterId) || null,
    characterName: str(o.characterName),
    faceAssetId: str(o.faceAssetId) || null,
    faceUrl: str(o.faceUrl) || null,
    plan,
    slides: slideCount(plan),
    photos: posNum(o.photos),
  };
}

/** "Reuse these inputs in Bulk" for a carousels batch: its photos (per item, in order) + the character,
 *  the face version and the plan, as the staging's seed `{ carousel }` (bulk-handoff's BulkCarouselSeed).
 *  A photo's size: the item's columns, else its params. */
export function carouselSeedOf(
  v: CarouselBatchView,
  items: readonly { source_url: string; width?: number | null; height?: number | null; params?: unknown }[],
): { carousel: BulkCarouselSeed } {
  const photos = items.map((it) => {
    const ip = obj(it.params);
    const name = str(ip.name);
    const width = posNum(it.width) || posNum(ip.width);
    const height = posNum(it.height) || posNum(ip.height);
    return { url: it.source_url, ...(name ? { name } : {}), ...(width ? { width } : {}), ...(height ? { height } : {}) };
  });
  return {
    carousel: {
      characterId: v.characterId,
      faceAssetId: v.faceAssetId,
      plan: copyPlan(v.plan),
      photos,
    },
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

/** A photos batch's items for a reuse (History's Reuse — swapSeedOf): the photo, its size columns and
 *  its params (name, the client's measure). Every swap batch has bulk_items.params (phase-ac). */
export async function fetchSwapItems(
  batchId: string,
): Promise<{ source_url: string; width: number | null; height: number | null; params?: unknown }[]> {
  const { data } = await createClient()
    .from("bulk_items")
    .select("source_url, width, height, params")
    .eq("batch_id", batchId)
    .order("idx");
  return (data ?? []) as unknown as { source_url: string; width: number | null; height: number | null; params?: unknown }[];
}

/** An upscale batch's items for a reuse (History's Reuse — upscaleSeedOf): the same read as a photos
 *  batch's (the clip, its size columns, its params: name, seconds). */
export const fetchUpscaleItems = (batchId: string) => fetchSwapItems(batchId);

/** A carousels batch's items for a reuse (History's Reuse — carouselSeedOf): the same read as a photos
 *  batch's (the photo, its size columns, its params: name, sizes). */
export const fetchCarouselItems = (batchId: string) => fetchSwapItems(batchId);

export type AggGen = {
  batch_id: string;
  status: string;
  image_urls: string[] | null;
  atlasUsd?: unknown;
  analysisUsd?: unknown;
  /** swap rows (Bulk › Photos): images per photo, the worker's outputs, RunPod seconds, Gemini's cost */
  swapBatch?: unknown;
  swapOutputs?: unknown;
  gpuSeconds?: unknown;
  promptUsd?: unknown;
  /** carousel slide rows (Bulk › Carousels): the carousel's id and the photo (bulk item) it belongs to */
  carouselId?: unknown;
  itemId?: unknown;
};
/** the generations columns a batch row aggregates (the Wan costs and the swap figures as JSON
 *  paths — the rest of params stays on the server) */
const AGG_GEN_COLS =
  "batch_id, status, image_urls, atlasUsd:params->atlasUsd, analysisUsd:params->analysisUsd, " +
  "swapBatch:params->swap->batch, swapOutputs:params->swapOutputs, gpuSeconds:params->gpuSeconds, promptUsd:params->promptMeta->usd, " +
  "carouselId:params->carousel->>id, itemId:params->bulk->>itemId";
export type Agg = {
  done: number;
  failed: number;
  running: number;
  thumbs: string[];
  atlasUsd: number;
  analysisUsd: number;
  images: number;
  swapUsd: number;
  slides: number;
};
/** A completed swap row's graded images: the worker's "output" outputs, else params.swap.batch,
 *  else half its image_urls (graded first, then raw) — swapGradedUrls' rule, on the JSON paths. */
function gradedCount(g: AggGen): number {
  const outs = Array.isArray(g.swapOutputs)
    ? g.swapOutputs.filter((o) => obj(o).prefix === "output" && typeof obj(o).url === "string").length
    : 0;
  if (outs) return outs;
  const n = Number(g.swapBatch);
  if (Number.isInteger(n) && n > 0) return Math.min(n, g.image_urls?.length ?? n);
  return Math.ceil((g.image_urls?.length ?? 0) / 2);
}
/** per batch: done / failed / running counts, ≤ 5 thumbs, the Wan costs, and the swap figures
 *  (exported for scripts/swap-bulk-golden.mts). A carousels batch (its rows carry a carousel id): the
 *  counts are PHOTOS — per photo its newest carousel (the rows come in created_at order): running while
 *  any slide runs, failed when every slide failed, else done — and `slides` = the done slides of those
 *  carousels; its atlasUsd / analysisUsd are the slide rows' sums as for any Atlas row. */
export function aggregateGens(gens: readonly AggGen[]): Map<string, Agg> {
  const agg = new Map<string, Agg>();
  // carousels: batch → item → its newest carousel id, and carousel → its slide statuses
  const newest = new Map<string, Map<string, string>>();
  const slideStatus = new Map<string, string[]>();
  for (const g of gens) {
    let a = agg.get(g.batch_id);
    if (!a) {
      a = { ...EMPTY_AGG, thumbs: [] };
      agg.set(g.batch_id, a);
    }
    // a swap row: params.swap.batch is a number (the JSON path is null on every other row)
    const swap = g.swapBatch !== null && g.swapBatch !== undefined;
    if (typeof g.carouselId === "string" && g.carouselId) {
      const it = typeof g.itemId === "string" && g.itemId ? g.itemId : `carousel:${g.carouselId}`;
      const m = newest.get(g.batch_id) ?? new Map<string, string>();
      m.set(it, g.carouselId);
      newest.set(g.batch_id, m);
      const st = slideStatus.get(g.carouselId) ?? [];
      st.push(g.status);
      slideStatus.set(g.carouselId, st);
    }
    if (g.status === "completed") {
      a.done++;
      // a swap row's image_urls[0] is its first GRADED image (the worker orders them graded first)
      if (a.thumbs.length < 5 && g.image_urls?.[0]) a.thumbs.push(g.image_urls[0]);
      if (swap) {
        a.images += gradedCount(g);
        a.swapUsd += gpuUsd(posNum(g.gpuSeconds));
      }
    } else if (g.status === "failed") a.failed++;
    else a.running++;
    if (g.status !== "failed") a.atlasUsd += posNum(g.atlasUsd); // failed runs are never billed
    a.analysisUsd += posNum(g.analysisUsd);
    if (swap) a.swapUsd += posNum(g.promptUsd); // Gemini wrote (and billed) every attempt's prompt
  }
  // a carousels batch counts photos, not rows
  for (const [batchId, items] of newest) {
    const a = agg.get(batchId);
    if (!a) continue;
    a.done = 0;
    a.failed = 0;
    a.running = 0;
    a.slides = 0;
    for (const cid of items.values()) {
      const st = slideStatus.get(cid) ?? [];
      a.slides += st.filter((x) => x === "completed").length;
      if (st.some((x) => x === "pending" || x === "processing")) a.running++;
      else if (st.length && st.every((x) => x === "failed")) a.failed++;
      else a.done++;
    }
  }
  return agg;
}
const EMPTY_AGG: Agg = { done: 0, failed: 0, running: 0, thumbs: [], atlasUsd: 0, analysisUsd: 0, images: 0, swapUsd: 0, slides: 0 };

/** The newest `limit` batches (optionally only those since `sinceIso`) with their aggregates —
 *  History's Batches scope reads through here. */
export async function fetchBatchAggs(limit: number, sinceIso?: string): Promise<BatchAgg[]> {
  const supabase = createClient();
  // Archived batches stay off the list (phase-ag, 2026-09-26); the monitor still opens one by
  // direct link, and the generations aggregate below is per listed batch, so it needs no filter.
  let q = supabase
    .from("bulk_batches")
    .select("id, name, total, status, params, created_at")
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (sinceIso) q = q.gte("created_at", sinceIso);
  const { data: batches } = await q;
  const list = (batches ?? []) as Omit<BatchAgg, "done" | "failed" | "running" | "thumbs">[];
  if (list.length === 0) return [];
  // paged past the PostgREST 1,000-row clamp — 30 batches can own more (History reads 100);
  // the clamp is what once blanked History's newest rows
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
  return list.map((b) => ({
    ...b,
    ...(agg.get(b.id) ?? EMPTY_AGG),
  }));
}
