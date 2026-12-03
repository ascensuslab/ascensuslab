# CP2 · Compare is the Lightbox itself (2026-12-03)

**Asked (Bartolic, 09:37Z, on CP1's screenshots):** "the compare should be a native lightbox ofc" · "these images look bad".

**Changed**
- Compare no longer draws its own overlay. `CompareLightbox.tsx` now opens THE Lightbox (`Lightbox.tsx`, new prop
  `compare: LbCompare`) over the selected items: the same top bar (Compare · n items, then Fit · + slider − · per row ·
  play all · from the start · the Compare toggle · Details · Download · ×), Details panel (closed by default) and strip.
- The stage on the grid is `CompareGrid.tsx`: equal cells, each picture / video at its OWN shape, rounded, with the
  Lightbox's shadow (no black bars); the current item (Details / Download / the strip) is ringed.
- A click on a tile shows it alone in the same Lightbox (Side by side, ← → among the compared ones); g, the Compare
  button or esc go back to the grid; esc / × on the grid close. ← → on the grid move the current one.
- Phone: the grid uses the same chrome (slider, keys, Details and restart hidden); one item alone is the phone Lightbox.
Checked in a harness at 1440 light / dark and 390 (videos playing, open one and back, close); no logged-in walk.
