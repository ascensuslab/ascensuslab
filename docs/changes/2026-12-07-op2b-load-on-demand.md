# OP2b · The Lightbox's editors and the Library window load when used, not with the page (2026-12-07)

Wave 2 of the 12-07 audit, slice OP2, second half (findings PF-1, VE-1), plus the review follow-ups on OP2a (PR 220).
Daniel's word on the wave-2 card, 12-07 13:25Z: "Start, merge each as it passes".

## What changed

1. **The retouch engines load on Edit** (VE-1). `LightboxEditors.tsx` imported both session hooks (the photo engine,
   and the video agent's `useVideoRetouch` with the v2 player, ops, fx bridge, segmentation and render behind it), so
   every page with a Lightbox shipped them. They now live in `lightbox/RetouchSessionHost.tsx`, loaded with
   `next/dynamic` (`ssr:false`) once a retouch starts; it runs the kind's hook and hands the session up
   (`onSession`, memo so the session it hands up never re-renders it). The frame (strip, panel, stage shells, Edit
   glyph, the target rule) stays static. While the code loads the strip says "Preparing" as before. Its CSS was
   already imported by every page that has the Lightbox (`videoEditor/retouch.css`).
2. **The Library window loads on its first open** (PF-1). `openLibrary` renders `import("./Library")` (its CSS was
   already loaded that way); `components/library/index.ts` exports only the opener and the props type. Every opener
   (the Lightbox's Copy sheet on all media pages, the Studio's rows) stops carrying the window.
3. **Feed follow-ups from the review of PR 220** (`feed/feedReads.ts`): the "open run has no row here yet" refresh
   is deferred to the end of its 12 s window instead of dropped, and reads then only if the row is still missing
   (`createDeferredRefresh`; the mount still counts as the last read, so a normal open makes one read); the focus's
   newer-only read starts 5 s under the read mark (`readFromMark`: a row that committed late in a burst is read again;
   repeats merge away).

Not done here: the Trending copy sheet and the Studio view model still ride with the Lightbox (TrendingMaking,
DoManually and `studio/fromRow` are thread B's files; about 200 kB raw in two chunks). The Feed's one newest-100 read is
still 764 kB on the admin account: the narrower column list (no `params` for cards) is thread C's area.

## Measured

Bundle (`bundle.cjs`, main 10946aa vs this branch, client JS listed up front per page):

| page | JS raw kB before → after | JS gzip kB before → after |
| --- | --- | --- |
| /feed | 1259 → 1009 | 413 → 326 |
| /saved | 1248 → 998 | 410 → 323 |
| /trending | 1181 → 931 | 385 → 298 |
| /library | 1138 → 959 | 370 → 307 |
| /history | 1082 → 833 | 350 → 263 |
| /characters/[id] | 1320 → 1141 | 435 → 371 |
| /trash | 1050 → 871 | 340 → 277 |
| /studio | 1804 → 1627 | 584 → 521 |
| /studio/templates | 1128 → 881 | 368 → 282 |
| /credits | 641 → 640 | 201 → 201 |

Edit, logged in, headless Chromium: a photo's tools ready 300–500 ms after the press, a video's 1.1–1.4 s (4 chunks
load on the first Edit); the Library from Trending › Copy this reel › Outfit › Pick… opens styled at 1440 and 390.

## Gates
tsc 0 · lint 0 errors (48 warnings, as main) · wan 7/7 · build clean · goldens = main's except `cache-golden`
(108/110: 4 new checks, the same 2 failures as main) and `clean-batch` (its live part H runs only with a `.env.local`) ·
walk: 9 pages × 1440 light, 1440 dark, 390 with the same responses as main (403 `/api/ct-export/models`, 404
`/api/trending/voices`, both gates of the admin account), 0 page errors; Edit photo + video and Cancel at 1440 and 390,
Library open at 1440 and 390: 0 console errors. Nothing saved, nothing generated.
