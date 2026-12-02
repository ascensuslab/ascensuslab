# SK1 · Video swap: a hand-picked keyframe calls no Neon (2026-12-02)

**Asked** (Bartolic, 12-02 05:03Z): "i picked manually the keyframe but then it said neon skipped it 'three women
dancing' … i manually fucking pick there should never be another neon call there."

**Built**
- The recipe: with `keyframeAt` (a hand pick) the `scene` step is skipped, so Neon is not called on the reel at all.
  `sceneCheck` only takes the time (it never refused a hand pick). There's no caption box without Neon's read, so the
  clip isn't blurred for captions on a hand pick. A `sceneAnswer` given back (from a try whose Neon pick was refused) is
  still read for its captions, and that call isn't paid again.
- The view: a try with a hand-picked keyframe never shows "Neon skipped it". A failure at that step shows as a failure.
- Prices: Generate without "Neon picks the keyframe" no longer counts the scene call. Use this frame and Try again on a
  hand pick don't count it either.
- Why the skip showed: Neon's verdict is thrown only when no `keyframeAt` reaches the worker. The code paths all send
  it, and the run itself couldn't be read from here (no production DB from cloud), so the exact cause isn't confirmed.
  The skipped call and the view guard close it either way.

Golden: character-swap-video 222/222 (the hand-pick sequence repinned: skip:scene), character-swap 292/292, wan 7/7.
