# OP8 · D5 — links go straight to /studio, the old Studio is deleted, the media pages stop loading the Studio's view model (ST-14, PF-13; 2026-12-07, overnight)

**Links (ST-14).** Every hand-off address is built by `lib/studio/studioHref.ts`: `/studio?<params>&kind=image|video`,
the same query `/studio/images` and `/studio/videos` redirect to (their pages and the next.config redirects stay for old
links). Callers: `fromRow.ts` (Open in Studio from the Feed, History, the Lightbox: `?open=`, `?from=`),
`TemplatesPage.tsx` (Use), `fromGeneration.ts` (`legacyStudioTarget`), `swapHref.ts` + `carouselEngine.ts` (Character
swap's / the Carousel's hand-offs), `characterSwap/video.ts` (`swapHandoffHref`), and the `/edit`, `/tutorials`,
`/blueprints` redirects. `STUDIO_PATH` is gone. Walk: Feed → Lightbox → Open in the Studio = one RSC request to
`/studio?from=…&kind=image` (was a 307 from `/studio/images` first), "Opened" toast, 0 errors.

**The old Studio (PF-13).** Deleted, nothing reached them from a page, route, middleware or the worker (an import
walk from every entry): `StudioPage.tsx`, `ImageMode.tsx`, `VideoMode.tsx`, `useStudio.ts`, `useImage.ts`,
`studio.css`, `PromptEditor.tsx`, `ClipPicker.tsx`, `PhotoPicker.tsx`, `OpenedStatus.tsx`, `photoResolve.ts`,
`photoShare.ts`, `bulk/BulkMode.tsx`, `bulk/bulkReads.ts`, `door/StudioDoor.tsx`, `door/door.css`,
`inputs/BackgroundPropsRows.tsx`, `inputs/HerPictures.tsx`, `inputs/OutfitRow.tsx` (19 files), and `door/doorView.ts`
once the set panel took its names from `door/modeNames.ts` (20). Still used and kept: `studioView.ts`, `imageView.ts`,
`prepareView.ts`, `carouselView.ts` (fromRow's types, the Studio page's legacy redirects). The door's pictures
(`public/studio/door/*.webp`) are left in place. Also unused, left for their owners: `trending/panel/StudioPanel.tsx`,
`lib/bulkCarousel*.ts`, `lib/bulkKind.ts`, `lib/useWardrobe.ts`.

**Page weight.** The media pages loaded `studioView.ts` (≈ 2,100 lines) and `carouselEngine.ts` through three small
imports: Do manually's words + address, the set panel's destination names + addresses, and the Lightbox's Open in
Carousel / fromRow's `carouselEngineHref`. Those now come from `studio/manualCopy.ts`, `studio/door/modeNames.ts`
(`STUDIO_COPY.doManually/dmHint` and doorView's `MODE_NAMES` take them from there — one source), `swapHandoffHref` /
`swapCarouselHref` and `swapHref.ts`'s `carouselEngineHref` (the same functions studioView's wrappers called).
fromRow's dead `studioFromHref` is removed. Local production build, admin, cold load, script on the wire:
All generations 475 → 460 kB · Saved 474 → 459 · Trending 447 → 432 · History 408 → 394 · Studio 640 → 635 ·
Characters 278 → 278.

**Goldens.** `studio-ui-golden.mts` removed (its subject is the deleted Studio: the store, the panes, Bulk; it already
crashed on main reading `design/`); its ten pure checks on code that stays move to the new `scripts/studio-legacy-golden.mts`
(`npm run studio:legacy-golden`, offline, 10/10; drafted by the audit thread): A — the legacy link readers in
studioView.ts (readStudioParams, legacyStudioHref, STUDIO_PATHS, isStudioPath, modeOfPath, modeHref, the hrefs repinned
to `/studio?…&kind=`), AR2 — EDIT_MODELS held to the catalog's schemas, Q — the Studio routes' six tracing keys; `progress-golden`: 3 checks removed (the old Image card, useImage's tick, the
Video card's bar); `media-ui-golden`: VideoMode's entry in the video inventory removed. Repinned to the new address:
blueprints, character-swap, character-swap-video, draw, feed-ui, history-ui (markup `&amp;kind=`), trending-copy,
trending-ui, studio-play (SP1). Every other golden: the same failing lines as main (models-run / workflows-parity
differ only by a random port; carousel by the checkout path).

**Docs.** `docs/CODE_MAP.md`'s Studio, Edit, old modes, Blueprints and Tutorials rows and the giant-files line point at
today's files and addresses; `docs/STUDIO.md` says rounds 10–12 describe the Studio deleted here.

**Left (PF-13's second half, not in this PR):** without a caller now — fromRow's `imageFromRow` / `editFromRow` /
`videoFromRow` / `openedLineOf` / `openedSig*` / `pickFromRow`, studioView's `studioVideoHref` / `studioReelsHref` /
`studioCarouselHref`, and the prepare route's browser side.
