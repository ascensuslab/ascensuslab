// What the three batch surfaces share (2026-09-26, optimisation slice 6): Bulk's drawer row
// (BatchDrawer, rs-* vocabulary), History › Batches' Stone row (BatchesScope, st-*) and the image
// monitor's rail (MonitorRail). The two rows keep their own JSX on purpose — they differ in every
// cell (DOM, classes, copy, click targets), so one component would only be both templates behind a
// switch. What was copied between them is the logic, and it lives here: a row's cost math and
// "reuse these inputs" (the guards, the image sources, the image seed). Pure except for the toasts
// and the one read; imports no component, so the three can depend on it without a cycle.

import { createClient } from "@/lib/supabase/client";
import { toast } from "@/components/ui/feedback";
import { IMAGES_OFF } from "@/components/bulk/useBulkStaging";
import type { BatchAgg } from "@/components/bulk/BatchDrawer";
import type { BatchParams } from "@/components/bulk/batchEngineCore";
import type { BulkSeed } from "@/lib/bulk-handoff";
import { isVideoBatch, isWanBatch } from "@/lib/bulkKind";
import { estImageUsd, estVideoUsd } from "@/lib/pricing";

/** What both rows take: the batch, the credit unit, and the two actions (open the monitor ·
 *  reuse its inputs). */
export type BatchRowProps = { b: BatchAgg; unit: number; onOpen: () => void; onReuse: () => void };

/** A batch row's numbers. Projected = what the batch will cost: while it runs, every item that
 *  hasn't failed; once done or cancelled, what was charged (refunds netted). The two rows format
 *  them differently (the drawer: bare credits; History: "… cr"). */
export function batchRowMath(b: BatchAgg, unit: number) {
  const isVideo = isVideoBatch(b.params);
  const settledN = b.done + b.running; // charged so far, refunds netted
  const projectedN =
    b.status === "cancelled" || b.status === "done" ? settledN : Math.max(0, b.total - b.failed);
  const effUnit = isVideo ? (b.params?.costPerItem ?? unit) : unit;
  return {
    isVideo,
    /** the projection at the GPU list price (BILLING_MODE "usd") */
    usd: projectedN * (isVideo ? estVideoUsd() : estImageUsd()),
    /** the projection in credits */
    credits: projectedN * effUnit,
    /** a composition-bar segment's width */
    pct: (n: number) => `${(n / Math.max(1, b.total)) * 100}%`,
  };
}

/** The guards every "reuse" runs first — true = blocked (it has toasted). Old SKY video batches
 *  can't be re-staged: the generator is gone (2026-09-24), the rows stay viewable in the monitor.
 *  Image batches re-stage only with dev mode; a Wan batch always can. */
export function reuseBlocked(p: BatchParams | null | undefined, images: boolean): boolean {
  if (p?.kind === "video") {
    toast({
      title: "SKY was removed",
      detail: "video pairs can't be re-staged — SKY was removed; videos now run on Wan 3.0 in the Studio or in Bulk · Clips",
    });
    return true;
  }
  if (!isWanBatch(p) && !images) {
    toast({ title: IMAGES_OFF });
    return true;
  }
  return false;
}

/** An image batch's sources, once each (a repeats batch holds every source several times). */
export function imageSourcesOf(
  items: readonly { source_url: string; width: number | null; height: number | null }[],
): BulkSeed["sources"] {
  const seen = new Set<string>();
  const sources: BulkSeed["sources"] = [];
  for (const it of items) {
    if (seen.has(it.source_url)) continue;
    seen.add(it.source_url);
    sources.push({ url: it.source_url, width: it.width ?? undefined, height: it.height ?? undefined });
  }
  return sources;
}

/** An image batch's sources, read from bulk_items (the drawer and History hold no items). */
export async function fetchImageSources(batchId: string): Promise<BulkSeed["sources"]> {
  const { data: items } = await createClient()
    .from("bulk_items")
    .select("source_url, width, height")
    .eq("batch_id", batchId)
    .order("idx");
  return imageSourcesOf((items ?? []) as { source_url: string; width: number | null; height: number | null }[]);
}

/** An image batch's frozen params + its sources, as Bulk's images mode re-stages them. */
export function imageSeedOf(p: BatchParams, sources: BulkSeed["sources"]): BulkSeed {
  return {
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
  };
}
