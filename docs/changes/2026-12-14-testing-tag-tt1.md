# TT1 · "Testing" tag on four custom engines, listed after the finished ones (2026-12-14)

**Ask (Bartolic, 12-14 17:04Z):** "can we add testing tag on carousel and krea2, and on video add it to dubbing and
seedance creative, whats testing should be lower so whats not testing is shows higher on custom engines"

**What changed** (`components/studio/play/engineCustom.tsx` only):
- `TESTING_ENGINES` = Carousel, Krea 2, Dubbing + Lip-sync (the Voice engine), Seedance creative. `customRows` marks
  those rows `testing` and lists them after the others; each group keeps its order.
- `ExtraRowView` shows the pickers' existing `.nt` tag "Testing" beside the name (the same tag as Motion control's
  Control choices and LatentSync's "Temporary").
- The Engine menu's Custom section now reads: Image Studio = Pose control · Describe & generate · Qwen 2.1 · Carousel
  (Testing) · Krea 2 (Testing); Video Studio = Motion control · Dubbing + Lip-sync (Testing) · Seedance creative (Testing).

**Not changed.** Favourites, Tools, the detail pane, the engine button once one is picked (no tag there), search.
An engine leaves `TESTING_ENGINES` when it is finished.

**Gates.** `character-swap:golden` repinned (TT1 REPIN: the image order, the testing flags, the video order with and
without the RealVoice gate, the tag in the row).
