# DP1 · Every bulk download shows its progress in the running-jobs tray (2026-12-14)

**Ask (Bartolic, 12-14 15:12Z):** "When I'm downloading multiple pictures, it should show progress of the download, when
it's zipping and all." Nothing showed what a Download of several files was doing (the set bars only read "Zipping…").

**Where it shows (my pick, said in the PR).** The running-jobs tray, bottom right (NT1): the app's one place for "what is
running", on every page, already sharing its corner with the toasts and folding on the phone. A download is a row there
from the press to the end, above the runs. The button that started it keeps its "Zipping…".

**What a row says.** Title = the page and what the files are ("All generations · 20 pictures", "Trending · 8 posts" until
the copy knows its files, "Carousel try 3 · 7 pictures"). Line + the kit's live bar (PG1, 2 px ink; the sweep while
getting ready):
- getting ready: "Getting the files ready" (the server's list) · "Copying 8 of 20 to our storage" (Trending) · "Copying 3
  of 12 from the agency" (a highlight);
- the browser's zip: "Fetching 7 of 20 · 34 MB" (4 files at a time, each file's bytes as they arrive), then "Zipping 45%"
  (JSZip's own percent);
- the server's zip: "Zipping 7 of 20 · 34 of 98 MB" (the plan's sizes), "Zip 2 of 3 · 57 of 120 · …" when the set is cut
  into several zips, "Finishing the zip";
- the end: "Downloaded · 20 files · 98 MB", or "Downloaded 19 of 20 · 94 MB" with a red line "Not in the zip: 07_aria.png
  …" (the hover lists every failed file and why), a muted line "2 not finished, left out", or "Failed · <why>". × and
  Clear finished take ended rows away; a download lives in its tab (gone on reload).

**How.**
- `src/lib/downloads/model.ts` (pure: the job, its words, its bar, the server's NDJSON lines) and `store.ts` (the tab's
  downloads, no React; `startDownload` → a handle). The tray reads it with `components/runTray/useDownloads.ts`;
  `DownloadRow.tsx` draws a row; `RunTray.tsx` puts them on top ("1 downloading" leads the head; folded, the head shows the
  download's own line and bar).
- The browser zip (`lib/zip.ts zipFiles`) reports to a row itself; callers give `from` (or pass the row they started for a
  copy step). It now fetches 4 at a time (the order in the zip unchanged) and returns the failed files by name.
- The server zip: `POST /api/export/zip` with `progress: true` answers NDJSON (`zipServer.ts zipProgressStream` — a line
  per file written, its bytes at most every 250 ms, a skip, "fin", then the URL or the error). Without the flag the
  answer is the same JSON as before (an open tab of the previous build keeps working). `useDownloadSet` reads the lines.
- The toasts these replaced are gone (skipped counts, "Not downloaded", "Downloading 120 files in 3 zips"): the row says
  it, and names the files. Before, the server zip's unread files were dropped without a word.
- Phone: the tray stays hidden in Select mode except while a download runs — then it sits above the Select bar (folded:
  its line and bar). Under a layer (lightbox, sheet, dialog) it is still never drawn (that rule is now `!important`).

**Also fixed on the way.** The Studio's picked tries zip was named "<session>.zip-<date>.zip".

**Not asked, so not built:** a Cancel for a download under way (× shows once it has ended).

**Checks.** run-tray golden 39/39 (D: the words, the bar, the names, the NDJSON reader, the kept rows), export golden
20/20 (the writer's steps, `zipProgressStream`), repins: feed-ui (x) the flow + `useDownloadSet("saved", "Saved")`, saved
golden `useDownloadSet("rows", "Saved")`, character-swap CB the carousel zip. A harness of the real tray + zip code ran a
real 21-picture zip (20 of today's 2K Seedream PNGs, 115 MB, plus one missing file) through both paths: browser 5.9 s,
server stand-in 4.1 s; both zips 20 files, `unzip -t` clean, the missing one named on the row. Not walked logged in on
www (cloud thread).
