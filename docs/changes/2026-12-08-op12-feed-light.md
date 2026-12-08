# 2026-12-08 · OP12 D1 · The Feed Lightbox shows a lighter picture first

**Ask (Bartolic, 12-08 02:08Z, "yeah go" on the audit's proposal).** Opening or stepping through Feed pictures drew the
original straight away (1.5–5.4 MB a step, the one thing all three walks found unimproved). Wanted: something sharp at
once, then the full-size original, with no flash, no size jump and no reset of zoom or pan.

**Money first.** Cloudflare bills unique image transformations per month. The zone `ascensuslab.com` is on the Free plan;
this month's transformation count could not be read from this session (the account token is not authorised for the
Images analytics). So the free design ships: the light picture is the **tile's own 400 px preview** (`thumbUrl(url, 400)`,
what FeedGrid already draws) — in the browser's cache and already made at Cloudflare, no new transformation. A 1200 px
WebP variant per opened picture (what the Library uses) would be one new transformation per opened Feed picture: left as
an option for Bartolic, not built.

**Decisions**
- `LbItem.light` (new): the preview the page's tile already shows. `feedItems.tilePreviewOf(url)` is the ONE rule, read by
  FeedGrid's tile and by `lightboxItemOf` (pictures only; a video has none). Every page that uses `lightboxItemOf` gets it
  (Feed, Saved's outputs, Trash, Made with, Originals). All but one draw FeedGrid tiles; `useOriginalBox`
  (OriginalBox.tsx) draws none for its outputs, so there the preview may be a new transformation — the same class as the
  strip's 200 px thumbs, once per picture opened there.
- `stagePictureOf` → `{ url, display, light }`: `display` wins (the Library's), else `light`, else the original. Never a
  light with the raw on show (`lbShownOf(…, true)` drops it: it is the graded picture's preview), for a reference, or when
  it equals the url (a non-storage file). `stageRequestOf` (the neighbours ahead) = display ?? light ?? url: a neighbour's
  original is never preloaded any more.
- `StagePicture` (desktop stage, inside `ZoomBox` keyed per item): the light picture at once; after
  `ORIGINAL_REST_MS` = 250 ms the original loads invisibly on top and shows (0.12 s fade) only once loaded AND decoded;
  the light one is hidden after the fade (a cut-out's transparency never shows it through). Same box, same
  `object-fit: contain` → no size jump; zoom / pan live on ZoomBox → kept. A step before the rest asks for nothing; a
  step while the original loads removes its `src` (download cancelled).
- An original already loaded on this page (`loadedOriginals.ts`: a step back, the l / Raw toggle, the one loaded ahead)
  is drawn at once: no rest, no fade, no decode wait (audit: a second look pulsed soft for 230–340 ms where production
  was sharp at 2–15 ms), over its preview until its load event (transparent until drawn), in case the browser has freed
  it since (a far jump, a reopen minutes later).
- The browser keeps those originals only while something holds them (audit clock: a step to a loaded picture sometimes
  drew a blank stage for 26–103 ms). So the one loaded ahead stays referenced after its load until the next replaces it
  or the Lightbox closes, and the neighbour preload asks for a neighbour's ORIGINAL when this page already loaded it (a
  cache hit, no download: the picture just left stays held, as production's preload held both), else its light
  picture (`preloadRequestOf`).
- ONE original ahead (audit: a rested step was soft for 1–2 s on the phone at 20 Mbit/s, sharp at once on production,
  which preloaded both neighbours' originals): once the original on show has loaded, the Lightbox loads the next item's
  original in the direction of the last step (forward at first; `nextOriginalOf`, only an item whose stage would draw a
  light picture, not one already loaded), written to `loadedOriginals` on load so the step to it starts sharp. A step TO
  the picture in flight keeps its request and the stage takes it over (`aheadActionOf`: keep / cancel / start; StagePicture
  asks for its original at once when its url turns loaded, and if its rest ends first it asks for the same url while
  that request runs); a step elsewhere or a close cancels it; never when the browser saves data. With a video on show
  nothing loads ahead, so a step from a video to a picture is preview first. Fast stepping asks for nothing extra (the one on show never
  finishes); a rested step is sharp at once at half of main's preload bytes.
- The phone stage (PhoneLightbox `Stage`) draws the same light-first `StagePicture`, stacked in `.plb-lit` (audit HOLD 1:
  the neighbours ahead now preload previews, so a phone stage still drawing the original would have started each swipe
  from nothing).
- Unchanged, still the original (`url`): Download, Open original, drag, use as input, Compare / Side by side, Retouch,
  Edit.

**Measured** (lab: headless Chromium, 30 real Feed pictures from production, the stage logic as shipped vs. as before
— the "before" lab even cancels abandoned originals, which the old stage did not; throttled link, 40 ms latency;
ten steps; tiles in the browser cache as after a Feed visit; "first" = step → first fully decoded picture on the stage):

| link · pace | before: first (median) · steps shown in time · bytes | after: first · original · bytes |
| --- | --- | --- |
| 20 Mbit/s · 0.7 s a step | 679 ms · 3 of 10 · 13.6 MB | 9 ms · 920 ms · 1.5 MB |
| 50 Mbit/s · 0.7 s a step | 17 ms (neighbour originals preloaded) · 10 of 10 · 24.4 MB | 8 ms · 594 ms · 12.0 MB |
| 20 Mbit/s · 0.15 s a step (holding →) | 3,665 ms · 1 of 10 · 9.0 MB | 8 ms · 2,611 ms (the one rested on) · 5.0 MB |
| 20 Mbit/s · 0.7 s · tiles NOT cached | 863 ms · 1 of 10 · 12.0 MB | 9 ms · 916 ms · 1.6 MB |

**Files**: `src/components/lightbox/StagePicture.tsx` (new), `Lightbox.tsx`, `lightboxModel.ts`, `lightbox.css`;
`src/components/feed/feedItems.ts`, `FeedGrid.tsx`; goldens `feed-light-golden` (new, 13), `feed-ui-golden` (2 repins:
the stage's first paint is `lb-light`, the original comes in the browser), `raw-done-golden` (1 repin: `light: null`).

**Migration?** None. **Cost?** None (no new transformation; fewer original bytes).
