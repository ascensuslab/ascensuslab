# 2026-12-02 · SAM 3 is the default cut-out everywhere

The owner (12-02 ~02:52Z): "make sam3 default".

Where it was not SAM 3 before this change:
- **Studio Cut-out tool**: SAM 3 was listed first, but a draft kept from before (Bria remembered) still opened on
  Bria. Drafts now carry `sam: 1`; one kept without it opens on SAM 3 once, then the person's pick is kept.
- **Redoing a cut-out on an older try** (video swap: Cut out again, Swap again, a new keyframe, Try again, Carry on,
  Pick another frame): it reused the try's own model, so a Bria try redid with Bria. Now a cut-out made again is
  SAM 3's unless another model is picked in "Cut out with" (which shows SAM 3; the step's line still says what the
  try used). Picking the try's own model again is no change.
- **The reel pipeline** (src/lib/reels/definition.ts + recipes/reel.ts, scripts/reels-run.mts): Bria + clean → SAM 3's
  mask + maskcut (`REEL_SAM`). A run whose outline still has Bria carries on with Bria + clean.

Already SAM 3: the video swap's first press (single and bulk) since PR 126; the picture swap's Body match mask.

Goldens: character-swap-video 189/189 (repins: Bria-fixture prices now with SAM 3 — $0.11, $0.059, $1.07, $0.0055;
new C checks), reels 93/93 (O: the cut-out model is SAM 3), character-swap 259, parity 549, worker 82, wan 7/7.
