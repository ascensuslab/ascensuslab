# EV2b · Photo Editor: editable zone masks, close-up head & flyaway hair fixes, live 60 FPS performance (2026-12-20)

## The ask
Daniel tested Photo Edit V2 on real Elena carousel sets and asked for three fixes shipped to Ascensus Lab:
1. Make auto-detected Body zone masks directly editable on the photo (especially Head on close-ups where the auto box was too large).
2. Eliminate the vertical top-border hair smear on top-cropped close-ups and the thin flyaway-hair halo left above shrunken heads.
3. Fix live editing lag on high-resolution photos.

## Decisions
- **Editable Body zone masks:** Added explicit clamped `boxLeft` / `boxRight` / `boxTop` / `neckEnd` bounds to `BodyAnalysis["head"]`, a **`Mask`** toggle button next to every Body slider (`Edit all masks` / `Reset masks` at bottom of Body tab), and interactive SVG drag handles (corners, edges, neck taper bar, gold chin pivot, breast lobes, waist/hips/thighs/shoulders/arms/legs/neck handles). Pan-by-drag when zoomed yields automatically while editing a mask.
- **Close-up Head sizing & top-border pin:** `detectSubject.ts` trusts `earSpan` when both ears are visible (so wide close-up shoulders no longer inflate the Head box past `y = 0`). `warpEngine.ts` obeys the editable Head box directly and smoothly anchors `v -> 0` when shrinking a head cropped at the top border; `glCompositor.ts` fades `fg.a` out-of-bounds so backward warps outside `[0, 1]` never smear edge pixels.
- **Flyaway hair halo:** Widened clean-plate dilation (`rad = 6` at 768px in `aiInpaint.ts`, `rad = 4` at 512px in `cleanPlate.ts`) and switched `glCompositor.ts` to a resolution-scaled 2-ring `origANear` check (~0.68% of long side) strictly inside warped regions so stray flyaway strands around the crown are cleanly replaced by `uBgClean`.
- **Performance:**
  - `aiInpaint.ts`: serialized `buildAiCleanPlate` through a single-flight mutex (`runExclusive`) so concurrent WebGPU `session.run()` calls never collide; `usePhotoRetouch.tsx` defers lazy MI-GAN while actively dragging.
  - `detectSubject.ts` & `cleanPlate.ts`: 512px working matte + 4 fine harmonic passes + 3 4-neighbor bleed passes (~3.5× faster CPU open).
  - `glCompositor.ts` & `warpEngine.ts`: `preserveDrawingBuffer: false`, single-tap bilateral skin smoothing (~20× fewer taps when `Smooth skin > 0`), `uFastPreview` 1-tap shader + 80px warp grid + 1× DPR during live drags, snapping to full 16-tap Catmull-Rom on release and 180px field on full-res export; `hoverPos` only updates in Mesh → Push brush mode.

## Files
- `src/components/lightbox/retouch/v2/types.ts`
- `src/components/lightbox/retouch/v2/detectSubject.ts`
- `src/components/lightbox/retouch/v2/cleanPlate.ts`
- `src/components/lightbox/retouch/v2/aiInpaint.ts`
- `src/components/lightbox/retouch/v2/warpEngine.ts`
- `src/components/lightbox/retouch/v2/glCompositor.ts`
- `src/components/lightbox/retouch/usePhotoRetouch.tsx`
- `src/components/lightbox/lightbox.css`
- `docs/changes/2026-12-20-edit-v2-masks-perf.md`, `docs/CHANGELOG.md`

## Migration?
None.
