# 2026-12-01 — CSW2 · The right side shows Output or a source; drag or + into the bar (slice 2)

**Ask.** The Character swap handoff (`/mnt/project-files/character-swap-handoff/`, README 2 and the bits of 4 that hang on
it; screen 01, `design/CS-Feed.dc.html`), in the Image Studio and the Video Studio: the switch **Output · Trending ·
Saved · Her photos · Templates** and **Upload** in the title row; the sources as a feed in Output's place; a tile into
the bar by a drag or by **+**; Generate brings Output back; the left column's "Add pictures" tabs go.

**Decisions.**
- **One contract for every place in the bar** (`lib/studio/source.ts`, pure): an item is a picture / a reel / a carousel
  (`shapeOf`); a place (`BarPlace`: `id`, `order`, `accepts(shape)` → as it is · as the picture its tile shows · a
  one-sentence refusal, `put(pic)`, `maxSeconds`) is registered by the block that draws it with
  `useBarPlace(place)` (`components/studio/play/source/useBar.tsx`), which answers whether a drag it takes is on (the
  block draws `<DropHere on>`). A drop anywhere on the bar, + on a tile, Upload and desktop files all land through
  `land(item)`: the first place (by `order`) that takes the shape, else the first refusal in the toast. Ready-made
  accepts: `pictureAccepts()` (Character swap · picture, Cut-out, Depth map), `reelAccepts(SWAP_VIDEO_REFUSAL)` (the
  video swap: "Character swap makes a video from a reel"; Keyframe), `modelAccepts(...)` (a plain model, as today). The
  tools and the video swap plug in by calling `useBarPlace` in their block — nothing else to wire.
- **Bringing over** (`source/land.ts`, free): a Trending / Saved reel or slide is copied to our storage by the rolled-back
  patch's `lib/trending/bringOver.ts` (`/api/studio/clip`, `/api/video/trim` past the model's 15 s, `/api/trending/copy`);
  a reel where a picture goes = its cover frame from `/api/blueprints/frame` at 0 s, tagged **"Frame 0:00.00"**; a
  carousel = its first slide, **"Slide 1 of 7"** (a slide saved alone keeps its number). A video try dropped where a
  picture goes gives its frame the same way.
- **The drag is the page's own** (pointer events, not HTML drag and drop): the lifted copy is drawn as the board draws it
  (2 px ink ring, −4°, `--m-float-sh`, the tile left at 30 %) and every place that takes it lights at once, not only
  under the pointer. Escape cancels. No drag on the phone (a tap on the tile or on + puts it in). Desktop files still
  use the browser's drop (`useMediaDrop`, now on the whole bar).
- **The feeds** (`source/SourcePane.tsx`): **Trending** reads the Trending Hub's own hook (`useTrending`, `useKindTotal`):
  Reels | Carousels with counts, then flush 9:16 tiles, 6 across, 2 px apart, the length top right (a carousel: "7
  slides"), more pages as you scroll. **The sort menu**: the Hub has one order (newest first), so the menu holds its
  status — **Newest** (all) · To do · Done. It opens on Carousels in the Image Studio and Reels in the Video Studio, then
  the last choice per Studio. **Saved**: the Add sheet's reader (`readSavedList`, every folder or one), reels, carousels
  and single slides. **Her photos / Templates**: what the left column's tabs held (`characterPictureGroups`); no
  character → "Pick her" opens the Character menu. Each feed mounts on its first showing and stays; its scroll place is
  kept for when you return. Your tries' finished tiles drag into the bar too ("Use as a picture" stays).
- **From README 4**: a click on Character swap's empty place shows the last source used (Trending the first time, kept
  per Studio); a click on one of her three opens Her photos with "Pick her face for this bar" — the pick replaces it for
  this bar only (`useSwapPress`'s `herSwap`; a small ↶ puts hers back; another character drops it). The character itself
  does not change.
- **Generate brings Output back** (both engines, only when the press goes); the source keeps its place.
- **Gone**: the bar's "Add pictures" tabs (Her photos · Templates · Trending · Upload) and the Trending row; the pictures'
  + now shows the last source. `PickSheet` stays (the Edit page uses it).
- **Phone (< 700 px)**: the switch is a full-width row of tabs under the title, Upload and Carousel share the next row; the
  feed comes first (3 across, at most 70 % of the screen), + always shown.

**Not in this slice.** A click on the Frame / Slide tag to pick another frame or slide (it opens the Keyframe tool — the
tools' slice); the video swap's place (its slice registers `reelAccepts(SWAP_VIDEO_REFUSAL)`); Saved's own outputs.

**Files.** New: `lib/studio/source.ts`, `components/studio/play/source/{useBar.tsx,land.ts,SourceSwitch.tsx,SourcePane.tsx,
source.css}`, `lib/trending/bringOver.ts` (from the rolled-back patch), `scripts/studio-source-golden.mts`
(`npm run studio:source-golden`). Wiring: `StudioPlay.tsx` (the provider around the page, the switch and Upload, the two
places, the pane, Your tries' drag, the old tabs out), `swap/SwapBar.tsx` (`ready`, her three as buttons), `swap/useSwapPress.ts`
(`herSwap`).

**Gates.** tsc 0 · lint 0 errors (old warnings) · wan golden 7/7 · studio-source 38/38 (new) · character-swap 80/80 ·
studio-play 91/91 · shell 147/147 · edit 25/25 · blueprints 34/34 · studio-ui SR1 (older) · `npm run build` clean. Walk:
the dev server against a fake Supabase, Trending / Saved answered with the Nov 30 reels' frames, the bring-over routes
with stand-ins; 1440 light + dark and 390, 0 console errors, Generate never pressed —
`/mnt/project-files/character-swap-build/slice2/`.

**Migration?** None.
