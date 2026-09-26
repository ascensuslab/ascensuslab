// What a batch row computes (2026-09-26, optimisation slice 6): its cost math. Shared by History ›
// Batches' Stone row (BatchesScope) — Bulk's drawer row shared it too until the drawer went with
// the image pipeline (2026-09-26). The "reuse these inputs" guards, image sources and image seed
// that lived here went with it: only a Wan batch can be reused (BatchesScope, WanMonitor). Pure;
// imports no component.

import type { BatchAgg } from "@/components/bulk/batchData";
import { isVideoBatch } from "@/lib/bulkKind";
import { estImageUsd, estVideoUsd } from "@/lib/pricing";

/** What a row takes: the batch, the credit unit, and the two actions (open the monitor ·
 *  reuse its inputs — null when the batch can't be reused, with `reuseTitle` saying why). */
export type BatchRowProps = {
  b: BatchAgg;
  unit: number;
  onOpen: () => void;
  onReuse: (() => void) | null;
  reuseTitle: string;
};

/** A batch row's numbers. Projected = what the batch will cost: while it runs, every item that
 *  hasn't failed; once done or cancelled, what was charged (refunds netted). */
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
