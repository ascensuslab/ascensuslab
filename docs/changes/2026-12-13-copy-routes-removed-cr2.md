# CR2 — the Copy sheet's server routes go too (2026-12-13)

**Why:** CR1 (#372, Bartolic's card pick 12-12 17:14Z "Remove it from the Lightbox") took "Copy this reel", its `c` key and
the Copy sheet out of the Lightbox. The Queue and price routes behind them were left with no caller and flagged as a
follow-up; the coordinator called their removal 12-13 ("no patchwork, clean code").

## Checked first: nothing else calls them
`POST /api/trending/copy-run` (the Queue), its `GET ?id=` twin and `POST /api/trending/copy-run/price` had no caller left
anywhere in the repository (the Lightbox reads `GET /api/trending/copy-run/context?id=` only, CR1; the MCP server and
the worker never called them; in `scripts/` only the goldens that pinned them). Saved's and Trending's set bars hand reels to the
Studio (`swapHandoffHref`), never to the Queue.

## Removed
- `src/app/api/trending/copy-run/route.ts` (the Queue POST + the GET alias), `…/price/route.ts`, `…/_lib/post.ts`.
- `src/lib/trending/copyRun.ts` (the body reader, the dry-run price, the batch run, the `trending_copies` insert). Its one
  other reader was Prepare's clip cap: `capOf` moved to `src/components/studio/prepareView.ts` beside `prepareStopOf`,
  with `isTrimmed` (from `copyModel.ts`), so `src/lib/studio/prepare.ts` no longer imports anything of the Copy sheet.
- `copyModel.ts`: the price maths (`priceOf`, `queueLabel`, `overOf`, `phoneLine`, `priceWaitOf`, `money`, …), the run
  items (`runItemOf`, `copyInputsOf`), the footer / outfit-block words and the sheet's words in `CS_COPY`. It keeps the
  making part (For, Done, Retire, Details' rows), `outfitNowOf` (the Studio's default outfit), Recreate's Collapse words and
  the copies' status / settle helpers.
- `next.config.ts`: the Queue route's ffmpeg + sharp tracing; `accountEvents.NOT_LOGGED`: the price route.

## Kept on purpose
- `GET /api/trending/copy-run/context?id=` + `_lib/making.ts` (the Lightbox's making part; same URL).
- `trending_copies` (rows queued before), its settle on a run's end (`copies.ts settleTrendingCopy`, guarded by the note
  "Copied from Trending") and the `copies` field: old copies still show `copied · run a41c` in Details.
- `activityWords`' "Started a copy" for the events already written.

## Goldens repinned
trending-copy (sections B/C/D/E/G/S SD1/R10/P5's price wait and the sheet's words removed; new A/F checks that the
routes, `copyRun.ts` and the maths are gone and the context read stays; the clip cap from `prepareView.capOf` 14 s) ·
warm-routes (D: one config-free context route, the Queue/price routes gone, NOT_LOGGED clean) · team (I: the copy-run
POST's `queued_by` stamp gone with it) · brand (A/B: Recreate's stand-in photo only).
