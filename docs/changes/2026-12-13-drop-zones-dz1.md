# DZ1 · Every Studio drop zone: the drop mark on the zone, "Bringing it over…" in the zone (2026-12-13)

**Why.** Bartolic (screen recording, 12-13): the drop icon "looks out of place", and bringing it in "should be shown on
the drop zone not outside of this, this should apply to every drop zone in studio". Two causes:
- `DropHere` drew one fixed layout everywhere: a 56 px boxed icon, then the words, then a 34 % spacer. The empty pictures
  panel is 56 px tall, so the icon and words spilled above and below the zone, over the engine row.
- "Bringing it over…" was one pill in the middle of the whole bar (`.src-busy`) for every place that drew no waiting
  tiles, and for every desktop file being uploaded. The plain model's pictures (the recording) drew none.

**What.**
- **One overlay, fitted to its zone** (`source/useBar.tsx DropHere`, `source.css .src-here`). The overlay is a size
  container, clipped to the zone, with the zone's corners:
  - a tall zone (a tool's place, a panel of pictures) shows the picture mark over the words, as before;
  - a zone under 180 px tall (the empty pictures panel, one row of pictures) shows one line: a small mark and the words;
  - a zone under 160 px wide (a tile) shows the words alone.
  The per-tile overrides in composer.css are gone. `bringing` shows "Bringing it over…" on the same glass, breathing,
  without the ink ring. `label` names the drop ("Drop to replace" on a try's input).
- **What is on its way in is shown in its zone.** `incoming` is counted under the spot it lands in: an aimed tile's own
  name ("sc-pics#face", "inputs:<try>:2"), else the place's id.
  - Desktop files dropped on the bar are counted too, while they upload, in the place they will land in. Sounds count
    under `SOUNDS_SPOT`. This uses the new `useMediaDrop` `onUpload` hook; its function runs once the batch is handed over.
  - The plain model's panel (`PicsPanel incoming`) and the Prompt tool draw a waiting tile each, the engines' look,
    before the dashed place. The model place is now `showsIncoming`.
  - A place's own tiles (`SlotsPanel`) show their spot through `useBringing` (her face / bust / body, Seedance creative's
    and Motion control's spots, the clothing slots). A group that is a place (Describe's references) gets waiting tiles
    before its add tile. A block's own place is shown through `PicSlot.bringing`: the Carousel's picture, Seedance
    creative's "any other picture" (on the clicked place, else a product), Motion control's (her add place).
  - Tools (Keyframe, Cut-out, Depth map) and Draw show `<DropHere bringing>` on their place.
  - A Trending carousel handed to Character swap (`?carousel=`) waits as a tile in its place.
  - The `.src-busy` pill and `useBar().busy` are removed.
- **A try's inputs and the Add sheet** use the same overlay. InputsRow's "Drop to replace" pill, its `DropHint` and the
  sheet's `DropHint` are replaced. `DropHint`, `.bp-droptag` and `.bp-dropzone.over` had no other users and are removed.

**Checked.** A dev-only harness (not committed) used the real components in a `BarProvider`:
- every zone shape, light and dark;
- a real file drop on a live bar, with the upload mocked: the panel shows "Drop it here" on one line, then two waiting
  tiles, then the pictures;
- files dropped on a try's input tile.
The app logged 0 console errors. Gates: tsc 0, lint 0 errors, `wan:golden` 7/7, and these goldens green:
studio:source 69/69, character-swap 297/297, studio:sounds, studio:play 140/140, seedance-creative 26, happywan 36/36,
describe 76/76, carousel:templates 77/77, carousel:grid 49/49. `next build` passed with no Turbopack warnings block.
`carousel:golden` cannot run here: it reads the untracked `design/` samples.
