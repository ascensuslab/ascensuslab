// What a batch is, from bulk_batches.params.kind (docs/CHARACTERS_BULK_WAN.md): absent = an image batch · "video" = an
// old SKY pairs batch (view-only) · "wan" = a Wan 3.0 clips batch (clips × one character) · "swap" = a photos batch
// (photos × one character, each photo one Qwen 2.1 BFS swap — docs/BULK_SWAP.md) · "upscale" = an upscale batch (clips,
// each one BytePlus upscale on the user's Atlas key — docs/BULK_UPSCALE.md) · "carousel" = a carousels batch (photos ×
// one character, each photo one carousel of Nano Banana slides on the user's Atlas key — docs/BULK_CAROUSELS.md). Pure;
// takes any params value.
//   isVideoBatch   — the video-ness: one monitor row per item, video players, per-item dims/cost (false for a swap,
//                    upscale or carousel batch — each has its own monitor, cost and copy);
//   isWanBatch / isSwapBatch / isUpscaleBatch / isCarouselBatch — the kind-specific copy and behaviour.
// The SKY-only copy stays keyed on kind === "video".

const kindOf = (p: unknown): unknown =>
  p && typeof p === "object" && !Array.isArray(p) ? (p as { kind?: unknown }).kind : undefined;

/** A video batch of either kind: an old SKY pairs batch or a Wan 3.0 clips batch. */
export function isVideoBatch(p: unknown): boolean {
  const kind = kindOf(p);
  return kind === "video" || kind === "wan";
}

/** A Wan 3.0 clips batch. */
export function isWanBatch(p: unknown): boolean {
  return kindOf(p) === "wan";
}

/** A photos batch: every photo one Qwen 2.1 BFS swap of ONE character (docs/BULK_SWAP.md). */
export function isSwapBatch(p: unknown): boolean {
  return kindOf(p) === "swap";
}

/** An upscale batch: every clip one BytePlus upscale on the user's own Atlas key (docs/BULK_UPSCALE.md). */
export function isUpscaleBatch(p: unknown): boolean {
  return kindOf(p) === "upscale";
}

/** A carousels batch: every photo one carousel (Nano Banana slides) of ONE character on the user's own Atlas key
 *  (docs/BULK_CAROUSELS.md). */
export function isCarouselBatch(p: unknown): boolean {
  return kindOf(p) === "carousel";
}
