# 2026-12-08 · OP12 follow-up · A store video shows the store's own still

From the live walk after PR 275 and the helper's bucket listing (`/mnt/project-files/audit-1207/wave3/walks/missing-stills.md`).

**The problem.** The store (`trends/…`, written by the agency feed, not by this app) names a video's still `<name>.jpg`
beside `<name>.mp4` and its preview `<name>_p.mp4`. Only 15 of its 323,874 videos have our `<key>.mp4.poster.jpg`.
Wherever the app had only a store video's address (for example a generation's input that is a Trending reel, in the
Lightbox rail), it used our rule (`posterUrlOf`). That cost two failed requests (the resized still, then the bare one),
both hidden by Chrome's ORB, and then a probe of the mp4.

**The fix.**
- `src/lib/poster.ts` gains `storeStillOf` and `displayStillOf`. `displayStillOf` gives the store's `<name>.jpg` for a
  store file (`_p` previews map to the same `.jpg`, fragment and query dropped) and `posterUrlOf` for anything else.
- `displayStillOf` is used wherever a still is only displayed: VideoStill's `stillSteps`; the Lightbox stage and its
  neighbour preload; PhoneLightbox, ComparePair, CompareGrid and LightboxEditors; KeyframePlayer; TrendingMaking's
  thumb; the Studio's input tiles (`shared.tsx`, `composer/stills.ts`, `dragMedia.tsx`); and the app layout's ambient.
- A carried poster (a row's `poster_url`) still wins.
- `posterUrlOf` is unchanged for everything that writes or checks our own stills: posterServer, the ensure route,
  `trending/copy.ts`, faststart, `isPosterUrl` and `videoOfPoster`. `trending/…` copies keep `.mp4.poster.jpg`, which
  is how they are made.
- In VideoStill, a store file with no carried poster gets one more step before the probe: our own `.mp4.poster.jpg`
  (resized). That covers the 15 store videos that have only ours (main reached them in 1 request).
- Known limit: a reel whose own name ends in `_p` (about 1 shortcode in 4,096, so about 40 of 164,760) is asked as
  `<name>` without the `_p` and falls to the probe, as it does today.
- The 166 store videos that have no still at all still fall through to the probe, as before. None of them is shown by
  a store row.

**Checked.** The real reel's `DadS6f5x3wz.jpg` and its width=64 variant both answer 200 image/jpeg. A Trending row's
carried poster already asks for the same 64 and 200 variants, so the only new variants are for store videos shown
without a row.

**Files**: `src/lib/poster.ts`, `src/components/ui/VideoStill.tsx` and the display places above.
**Goldens**: `feed-light` 31/31 (+7); `media-ui` 84/86 (1 repin: a store reel's steps; the 2 inventory fails are
main's); `raw-done` 161/161 (pin wording); `poster` 113/113. **Migration?** None. **Cost?** None.
