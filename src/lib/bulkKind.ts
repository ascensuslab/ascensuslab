// What a bulk batch is (docs/CHARACTERS_BULK_WAN.md §8.1), from bulk_batches.params.kind:
// absent = an image batch · "video" = an old SKY pairs batch (retired 2026-09-24, view-only) ·
// "wan" = a Wan 3.0 clips batch (clips × one character). Pure; takes any params value.
//   isVideoBatch — the video-ness: one monitor row per item, video players, per-item dims/cost;
//   isWanBatch   — the Wan-specific copy and behaviour.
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
