// SKY video resolution ladder — the ONE copy (deduped from StudioWorkspace +
// Pinboard, Phase R2 of the redesign).
// All dims MUST be /32 — WanSCAILToVideo works in 32px patches; a non-/32
// width wraps the last patch column to the right edge (the edge-band bug,
// root-caused 2026-08-02). Ladder chosen by Daniel 2026-08-02. Never add a
// non-/32 entry.

export const VIDEO_PRESETS = [
  { label: "576p · fast", w: 576, h: 1024 },
  { label: "704p", w: 704, h: 1280 },
  { label: "864p · 9:16", w: 864, h: 1536 },
  { label: "960p · max", w: 960, h: 1696 },
] as const;

export type VideoPreset = (typeof VIDEO_PRESETS)[number];

/** Generation fps → output fps is ×2 after VFI (20→40, 30→60). */
export const VIDEO_FPS = [20, 30] as const;
