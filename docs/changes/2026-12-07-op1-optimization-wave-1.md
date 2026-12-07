# OP1 · Optimization wave 1: six small fixes from the 12-07 audit (2026-12-07)

Daniel, 2026-12-07: "the website is very laggy right now … the goal right now is optimizing." The audit of the 129
commits since 12-04 (report: https://claude.ai/artifact/TC5ZmmfLjd9ULuJPDTFWWe; findings per area in the project
files, `audit-1207/`) ends in four waves. This is wave 1: the fixes that change no design and no data. His word for
it, the same day: "Merge each as it passes."

## What changed

1. **Library: the folder tree counts in one pass** (`libraryModel.ts` `libraryTree`, finding LIB-1). Each folder row's
   count was `characterPictures(items, c, at).length`: a filter AND a collator sort of the whole Library, once per row.
   Now one walk per character tallies her pictures per link path and a row adds the paths its view holds
   (`isInLinkView`, the rule `inCharacterFolder` reads). Same numbers (710 rows of random libraries compared with the
   old rule), 550 pictures / 30 models: 83 ms → 6 ms a tree; 2 000 pictures: 494 ms → 11 ms. The tree is rebuilt after
   every link write, every re-read and every photo a Clean batch settles, on the page, in the Studio's Library source
   and in each Save to Library popover.
2. **Trending › All content never reads the whole feed by itself** (`TrendingPage.tsx`, `trendingModel.ts`
   `feedReadOf`, finding TR-1). A second effect read on "while the filters show fewer than 48" with no bound: Status ›
   Done on a list mostly to do walked the CRM feed to its end (133 k Reels on 12-06, a request a page, each with its CRM
   call and store reads), and, both effects firing in one commit, asked each page twice. Now ONE decision
   (`feedReadOf`, pure): the first read to 300 as before; a thin grid reads 500 rows further, then says « Looked
   through 848 of 133,214 · Search further » and each press reads 500 more; while it reads: « Looking through … so
   far… » (never « Nothing here » over a list still being read). A thin grid's end is always in sight, so the scroll
   and the Studio's end-seen reader stand down on it. The automatic read fires through an effect event, once a page.
   Not changed: the Trending tab's and a library's own first read to 1 000 (finding TR-2, wave 2, Daniel's decision).
3. **Trending tiles off screen are not rendered** (`trending.css`, finding TR-4): `content-visibility:auto` on the
   TILE (`.tr-cell .tr-tile`), not on the cell as the finding proposed. Measured in headless Chromium, 1 000 tiles:
   on the cell an unseen row falls back to a guessed height (page 24 000 px short, All content's kept scroll 31 rows
   off on the way back from a library); on the tile every box is identical (its size is its width and aspect-ratio;
   600 + 300 + 675 + 300 tiles compared in four grid kinds) and a column change costs 169 → 35 ms, Select on / off
   27 → 3.5 ms, a page appended 38 → 17 ms.
4. **The top strip's in-flight poll makes one request, not two** (`useRunData.ts` `useRunsInFlight`, finding PF-4):
   the newest run's id it also asked for had no reader (`Strip` reads `inFlight` only). It runs on every page of
   every open tab.
5. **Clean outfits: a failed progress read no longer freezes the page** (`CleanPanel.tsx`, `cleanBatchModel.ts`
   `cleanPollWait`, finding LIB-3). `/clean-batch/active` answering once with an error (or the network dropping) ended
   the poll for good: tiles stayed on « Cleaning… » and the finished outfits never arrived until a reload, while the
   batch itself went on. A failed read now says nothing either way: while the last answer had something on its way it
   asks again after 8 s, then every 15 s; an answer with nothing on its way still stops it.
6. **The Lightbox loads ahead exactly what its stage shows** (`lightboxModel.ts` `stagePictureOf` / `stageRequestOf`,
   `Lightbox.tsx`, findings VE-2 / NE-10). The neighbours' preload asked for the ORIGINAL of both neighbours even when
   the stage draws a 1200 px display variant (Extracted outfits): two full-size downloads a step that nothing used. The
   stage and the preload now read one rule; the preload is keyed by its URLs (a page that rebuilds its list no longer
   cancels and restarts it) and stands down when the browser asks to save data. Nothing shown changes.
7. **`supabase/perf-indexes-2026-12-06.sql`: its status written down.** It reached main without the review header
   or an APPLIED line; a read-only look at production found all ten indexes present and valid. Nothing to run.

## Not in this slice (and why)

- **An edited video saved as H.264** (finding VE-6, listed in the report's wave 1): NOT done. The editor's HEVC in a
  CapCut-iPhone QuickTime file is deliberate (`v2/export.ts` header: the exact grammar of a CapCut iPhone export, a
  wanted fingerprint). Whether the Lab should also keep an H.264 MP4 for its own players and provider inputs is
  Daniel's and Adam's decision, not a fix.
- The database: with access opened on 12-07, the checks show no statement slow when the cache is warm; the cost is
  memory (834 MB of data, 256 MB of shared buffers) and the per-character count read. That is wave 2's SQL, on "apply".

## Files

`src/components/library/{libraryModel.ts, CleanPanel.tsx, cleanBatchModel.ts}` ·
`src/components/trending/{TrendingPage.tsx, trendingModel.ts, trending.css}` · `src/components/runs/useRunData.ts` ·
`src/components/lightbox/{Lightbox.tsx, lightboxModel.ts}` · `supabase/perf-indexes-2026-12-06.sql` (comment only) ·
`scripts/raw-done-golden.mts` (P 9 REPIN: the poll's stop rule is `cleanPollWait`; + 2 checks: the stage's file = what
is loaded ahead) · `scripts/trending-ui-golden.mts` (+ 5 checks: `feedReadOf`, the page's one reading effect).

## Gates

tsc 0 · lint 0 errors (48 warnings, none in these files) · `wan:golden` 7/7 · build clean (no Turbopack warnings) ·
all 92 `scripts/*golden*.mts` run on main (39e1e06, after OC1 and TW1 were merged in) and on this slice: the same 63
pass and the same 29 fail, with identical last lines everywhere but the two this slice adds checks to;
`raw-done:golden` 161/161 (159 on main), `trending:ui-golden` 342/345 (337/340 on main: the same three). Two headless checks, kept in the project files (`audit-1207/wave1/`): the
tile geometry before / after, and the old count rule against the new one.

No migration. Not walked on screen: this slice was made where the site could not be reached; the deploy check and a
logged-in walk follow from a thread that can.
