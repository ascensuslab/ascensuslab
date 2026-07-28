// The turbo RunPod endpoint was removed for now (cost); grid runs on the turbo image, so
// it freezes with it. Flip to false once the endpoint is recreated and
// RUNPOD_TURBO_ENDPOINT points at it — every turbo/grid code path is intact behind this.
export const TURBO_FROZEN = true;

export const TURBO_FROZEN_MESSAGE =
  "Turbo (and Grid) are temporarily unavailable — the Raw model has you covered meanwhile.";
