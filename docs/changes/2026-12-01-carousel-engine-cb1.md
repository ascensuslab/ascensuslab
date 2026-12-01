# 2026-12-01 · The Carousel engine in the Image Studio (CB1); the Carousels page removed

**Ask.** The owner: "i think we should move the carousel to a engine inside image studio" → "yeah lets just do that".
Then, on the one-photo carousel maker (CR1): removed (the owner chose Drop it, 12-01 15:15Z).

**What changed.**
- **An engine, `custom:carousel`** (`CAROUSEL_ENGINE`, `isCarouselEngine` next to `CHARACTER_SWAP` in
  `lib/studio/characterSwap.ts`; `isCharacterSwap` is true for both). Image Studio only. In the Engine menu's Custom
  section, right after Character swap: "Carousel" · "Her, in a whole carousel" · "≈ $0.11 a slide"; its detail pane is
  Character swap's ("Each slide runs" + the steps), with the line "One press: one swap per slide, kept as one carousel".
- **The same recipe and route per slide.** A slide's run is a Character swap run (`POST /api/studio/swap`, the same
  workflow, the same inputs to the byte). No new paid step, no prompt wording changed, no migration.
- **The bar** holds the slides in order (at most `SWAP_BULK_MAX` = 20), each tagged "Slide i/n" by its place; the group
  reads "Slides" · "n slides in order, one run each". The Carousel keeps its own settings under its own engine id
  (Match, size, Tries).
- **One press** = one run per slide, every run stamped `params.studio.carousel = { set, slide, of }` (one new `set` uuid
  per press, `slide` 1-based) and `params.studio.model = "custom:carousel"`; the note reads "Studio · Carousel · slide i
  of n". The price is per slide × slides × tries (BK1's bulk price).
- **The strip**: each slide's tile is tagged "S i/n"; a tap only shows it (the bar keeps the slides).
- **The try's side column**, when the try on show is a slide: a Carousel section (`swap/CarouselSet.tsx`) — "Carousel · n
  slides", the slides' pictures in slide order (a tap shows that slide; a slide shows the take on show if it is its own,
  else its newest made run, else its newest); **Download carousel** (one zip of the made slides, `slide-01.jpg`… with each
  file's own extension, the originals via `lib/zip`); **Again with these slides** (the set's source slides back in the
  bar, in order, on the Carousel engine, her and its settings; nothing is spent); "k of n loaded · read more" while the
  set's other runs are not read yet (reads the older tries).
- **Trending's "make it with her"** for a carousel post (Do it manually, the panel's Open) opens
  `/studio/images?engine=carousel&carousel=<id>&for=<her>`: the whole post is copied over (`/api/trending/copy`
  `media: "all"`, free, the originals) and its pictures replace the bar's, in the post's order (videos left out, at most
  20).
- **`/studio/carousel`** is a 307 to `/studio/images?engine=carousel` (`photo=trending:<id>[#n]` comes along as
  `carousel=<id>`, and `for`).
- **The Carousels tab is gone**: the top bar reads Trending Hub · Studio · Media · Playground (`dest.ts`, the tab bar's
  four columns in `hairline.css`); the Image Studio's header link to Carousel is gone; `/studio/carousel` lights Studio.
- **CR1 removed (the owner chose Drop it, 12-01 15:15Z)**: `CarouselMode.tsx`, `useCarousel.ts`, `carousel.css` deleted;
  `carouselView.ts` trimmed to what the old modes still use (`CAROUSEL_COPY`, `StudioPhoto`, `photoLinesOf`,
  `carouselSourceLineOf`, `splitPick`, `handleOfCopyName`); `resolvePhoto` moved to `studio/photoResolve.ts` (useImage
  reads it); PhotoPicker loses its carousel target. `lib/carousel/**` stays (the MCP's `generate_carousel`, History);
  `builtin:carousel` runs stay readable in History / All generations, with no "Open in Studio" (`fromRow.ts`:
  `studioTargetOf` / `studioTargetOfRun` answer null for them).

**Files.** `lib/studio/carouselEngine.ts` (new, pure: the stamp reader, the tags, `carouselPressBodies`, the set in
slide order `carouselSetOf` / `slideRunOf`, `carouselZipFiles`, the hand-off `carouselHandoffHref` / `handedCarousel` /
`carouselRedirectOf`, `slidesOfCopy`) · `swap/CarouselSet.tsx` (new) · `studio/photoResolve.ts` (new) ·
`characterSwap.ts`, `useSwapPress.ts`, `SwapPics.tsx`, `SwapTry.tsx`, `swap.css`, `engineCustom.tsx`, `EnginePicker.tsx`,
`StudioPlay.tsx`, `useStudioRuns.ts`, `DoManually.tsx`, `panelModel.ts`, `dest.ts`, `hairline.css`,
`app/(app)/studio/carousel/page.tsx` (the redirect only), `carouselView.ts`, `fromRow.ts`, `PhotoPicker.tsx`, `useImage.ts`.

**Goldens.** New CB section in `character-swap-golden` (22 checks: the engine and its menu row, a press's order and
stamps, the stamp read back, the tags, the set in slide order, the zip names, the hand-off and the redirect, the top bar,
no Open in Studio for a builtin:carousel row). Repins: `shell-ui-golden` (ten tabs, four top tabs, no Carousels mark, the
tab bar's four columns), `models-page-golden` (the strip's ten labels), `trending-ui-golden` (the Carousel Open →
the engine), `trending-copy-golden` (the DM href and hint), `character-swap-golden` (SwapPics's onTag), 
`character-swap-video-golden` (the `?engine=` read, the bulk-bar tap). CR1's checks removed with its code:
`quote-golden` (CV, the carousel price), `workflows-routes-golden` (CA), `studio-ui-golden` (R and the carousel part of
OS, now: no Open in Studio for a builtin:carousel row).

**Walk** (Playwright, fake Supabase, every swap POST and the post's copy answered by the walk; nothing paid): 1440 light +
dark and 390, 0 console errors. Screenshots in `/mnt/project-files/character-swap-build/carousel/`.
