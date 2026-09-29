// What a bulk batch is (docs/CHARACTERS_BULK_WAN.md §8.1), from bulk_batches.params.kind:
// absent = an image batch · "video" = an old SKY pairs batch (retired 2026-09-24, view-only) ·
// "wan" = a Wan 3.0 clips batch (clips × one character) · "swap" = a Bulk › Photos batch (photos ×
// one character, each photo one Qwen 2.1 BFS swap — docs/BULK_SWAP.md). Pure; takes any params value.
//   isVideoBatch — the video-ness: one monitor row per item, video players, per-item dims/cost
//                  (false for a swap batch: its results are images);
//   isWanBatch   — the Wan-specific copy and behaviour;
//   isSwapBatch  — the swap-specific copy and behaviour.
// The SKY-only copy ("SKY was removed…", the resume freeze) stays keyed on kind === "video".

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

/** A Bulk › Photos batch: every photo one Qwen 2.1 BFS swap of ONE character (docs/BULK_SWAP.md). */
export function isSwapBatch(p: unknown): boolean {
  return kindOf(p) === "swap";
}
