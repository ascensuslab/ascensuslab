# Realstagram — changelog (release notes moved out of REPORT.md on 2026-09-26)
## 2026-12-07 — OP5a · A4 · An account off the agency voices gets `{ off: true }` (200) from `/api/trending/voices` instead of a 404 that showed red in every Characters load's console; the Characters hook stops asking for the page's life. `docs/changes/2026-12-07-op5a-voices-off.md`.
## 2026-12-07 — OP5a · A Krea 2 run is refused before anything is paid when the RunPod key has no Krea 2 endpoint (ST-5; Bartolic's overnight word). The run route's key pre-check asks per RunPod worker (`gpuWorkersOfRun` + `missingProviderKey(…, { workers })`, getRunpodAuth's own test): 428 `no_runpod_key` before any row, so the OpenRouter describe step is never paid for a run that cannot swap; the Studio's Krea 2 Generate applies the same test to the key states. Every other caller unchanged. Production replay: the one account with a RunPod key has both endpoints. `docs/changes/2026-12-07-op5a-krea2-key-check.md`.
## 2026-12-07 — OP6 · Trending loads on scroll, PR 2: the Trending tab reads the server's view (Bartolic: « Load on scroll »). It opens with 60 tiles and reads 100 more as you scroll (and as the Lightbox or Select mode needs them); To do · N, tracked / recreated, the Region / Tags / Added by choices and both kinds' counts come from the server. A filter click keeps the tiles on screen until the next answer. Local, return to Trending: every read done 4.7 s → 1.3 s, 12 → 5 requests, 10 long tasks → 0, 22,753 → 2,557 DOM nodes; header and first 60 tiles identical to before for 4 filter sets. `useTrending` keeps the libraries (PR 3). No migration. `docs/changes/2026-12-07-op6-trending-tab.md`.
## 2026-12-07 — OP7 · Saved reads less (overnight, CT-1 + CT-8): the tree and every « saved » page read the targets each folder shows in ONE database call (`saved_shown_targets`, 21 ms, 200 kB instead of all 2,493 pointer rows at 1.2 MB + the outputs' visibility); a page then reads only its own pointers, items and rows. The Save picker asks the holding alone (one tree per open, not two). A move takes only the pointers still in its folder and says how many really moved. Parity on production: 0 differences across every account. SQL applied (backup 12-07 01:22Z). Also C1: the waiting SQL files checked and recorded (made_from found applied and backfilled, 0 differences; AB1 part 1 applied, 303 rows). `docs/changes/2026-12-07-op7-saved-reads.md`, `docs/changes/2026-12-07-op7-c1-sql-records.md`.
## 2026-12-07 — OP8 · D0 · Typing in the Studio paints at once, and redirect pages load once (overnight, Bartolic's go). The shell's ambient (`.hl-amb`, an 80 px blur behind every page) was blurred again by the compositor on every frame: a key in the Studio's prompt took 136–248 ms to paint, 24–40 ms with the filter off. The still is now blurred once into a small canvas (`shell/Ambient.tsx` `AmbientLayer`, `ambientBake.ts`), same look (max pixel difference 4/255), the CSS filter kept as the fallback. Since OP2a's loading boundary a page `redirect()` answered 200 + a second page load: `/`, `/studio/images`, `/studio/videos`, `/runs`, `/tutorials` now redirect in `next.config.ts` before any render. `npm run op8:golden`. No migration. `docs/changes/2026-12-07-op8-d0-ambient-redirects.md`.
## 2026-12-07 — OP6 · TR-7: the Trending walks write less. The daily walk no longer rewrites every unchanged row it reads just to stamp `seen_at` (151,119 rows in the last 24 h): an incremental read re-stamps a row only when its stamp is a week old, hidden, or takes a handle; reads to the end stamp as before. Forced updates go 100 rows a call instead of one. What is stored is unchanged. `docs/changes/2026-12-07-op6-tr7-fewer-writes.md`.
## 2026-12-07 — OP5b · The Native Export failure sweep is paused (audit NE-4): `ct-native-export-failures` declares no schedule any more — in its 306 runs since 12-06 14:25Z it found 0 failed exports and sent 0 reports, and the CRM has not shipped its `report` action. Task, logic and tests stay; `docs/WORKER.md` now describes both Native Export tasks and how to switch the sweep back on. No migration. `docs/changes/2026-12-07-op5b-sweep-pause.md`.
## 2026-12-07 — OP5b · The Content Tracker gate fails closed and asks no CRM (overnight, the 12-07 audit CT-4 + CT-5): `CT_EXPORT_ACCOUNT_IDS` unset, empty or without a valid account id now refuses everyone (`*` is the explicit open switch; an ignored entry is logged once); the page's gate is `GET /api/ct-export/gate` → `200 { connected }` from env + the session — no CRM round trip (was up to 20 s, and a down CRM hid every Send button), no 403 in the console of Feed and Saved for accounts off the gate. Production holds 1 valid id (checked). No migration. `docs/changes/2026-12-07-op5b-ct-gate.md`.
## 2026-12-07 — OP3 · Optimization wave 2: Trending and the Studio stop redrawing the whole screen (Daniel's "Start, merge each as it passes"). Trending: memoized tiles with stable rows and handlers (React Compiler is not installed), one tab-return refresh a minute instead of five per focus, no poll in a hidden tab, read-ahead pages of 100, avatar thumbnails instead of originals (cold /trending images 23.2 → 0.6 MB). Measured on 593 tiles: tile renders on a focus 2,372 → 0, lightbox ← → 2,966 → 9, an idle minute 593 → 0. Studio: the running clock is a leaf, the prompt text lives in its box (12 keystrokes: 12 → 1 whole-Studio renders), the Trending tab loads when opened and rests while hidden, finished tries read once per tab, model lists and specs on demand, the price re-asked 1.5 s after a prompt-only change, Claude's live look every 15 s unless Claude is connected, the voice UI on demand. `docs/changes/2026-12-07-op3-redraws.md`.
## 2026-12-07 — OP6 · Trending loads on scroll, PR 1: the view on the server (Bartolic: « Load on scroll »). `GET /api/trending/view` answers every tile the filters leave (ids, in order), the first 60 in full, and the header's and filter row's numbers (To do · N, tracked / recreated, regions, tags, Added by, both kinds' counts), computed with the page's own functions over one light read of the kind (5 ms in the database); `GET /api/trending/view/items?ids=` the next tiles. Nothing calls it yet (PR 2 switches the tab). Same tiles, order and counts as today: `trending:view-golden` 1,958/1,958, live parity 1,152 combinations, 0 differences. No migration. `docs/changes/2026-12-07-op6-trending-view.md`.
## 2026-12-07 — OP2c · The Lightbox lets go of a video it stops showing (the live walk's A1): every Lightbox video (stage, phone stage, Side by side, Compare tiles) cancels its download when it leaves the page (`lightbox/stageVideo.ts`). Stepping through reels at 2 a second on 16 Mbit/s: the reel stopped on shows a frame in 0.03 s instead of 1.6–5 s. No migration. `docs/changes/2026-12-07-op2c-video-release.md`.
## 2026-12-07 — OP2b · The Lightbox's retouch engines and the Library window load when used (wave 2 of the 12-07 audit): Edit loads the photo / video retouch code on the press (`lightbox/RetouchSessionHost.tsx`, next/dynamic), `openLibrary` loads the window on its first open. Client JS up front: Feed 413 → 326 kB gzip, Saved 410 → 323, Trending 385 → 298, History 350 → 263, Studio 584 → 521. The Feed's missing-row refresh is deferred to its window's end instead of dropped; its focus read starts 5 s under the read mark. No migration. `docs/changes/2026-12-07-op2b-load-on-demand.md`.
## 2026-12-07 — OP4b · Studio model specs, Trending counts, All content (wave 2, section C). The Studio's model specs no longer rebuild on every new server instance (provider files through the shared fetch cache, the answer through `unstable_cache`: 6 s → tens of ms after a restart); Trending's Newest list counts the filtered list once (the total rides in the cursor) and reads no `media` column; All content keeps the CRM's first page 60 s per filter set; History's "in Trash" chip follows another tab. No migration. `docs/changes/2026-12-07-op4b-specs-trending.md`.
## 2026-12-07 — OP2a · Clicks paint at once (wave 2 of the 12-07 audit): `src/app/(app)/loading.tsx` lets Next prefetch every section's shell, so a click switches the tab and shows a thin loading bar at once instead of freezing on the old page (with live-like 800 ms server time: 850 ms → 15 ms to the first change); `staleTimes` 30 s brings a page seen in the last 30 s back with no server request (840 → 25 ms). No page relies on its server render for fresh data (all read in the browser on mount). The Feed reads its newest 100 once on open (again only when the sweep settled a row) and on focus only rows newer than its newest card. No migration. `docs/changes/2026-12-07-op2a-navigation.md`.
## 2026-12-07 — OP4 · Optimization wave 2, database reads (the 12-07 audit, Daniel's "merge each as it passes"). Under row security the browser's character reads could not use the JSON indexes of `generations` (every row of the account opened: ≈ 190 ms a card count, ≈ 1.4 s a grid page on production); they now read on the server, scoped to the account (36 ms a count). **Characters:** every card's numbers in ONE request (`GET /api/characters/stats`; it was one browser read per character). **A character's page:** its grid pages and in-flight re-read through `GET /api/characters/made-with` (same columns, order and paging). **History:** a Realtime row it already holds is patched in place; other changes and the 10 s poll during a run re-read only the runs + bar rows, and only the moving runs' outputs (it re-read all five sources each time). Search's character counts share the server function. SQL prepared, NOT applied (Daniel's "apply"): `supabase/perf-op4-2026-12-07.sql` (13 policies to `(select auth.uid())`, 3 function revokes, `workflows` + `reviews` out of Realtime, 2 duplicate indexes). `docs/changes/2026-12-07-op4-database-reads.md`.
## 2026-12-07 — OP1 · Optimization wave 1 (Daniel: "the website is very laggy right now … the goal right now is optimizing"; the 12-07 audit of the 129 commits since 12-04, his "Merge each as it passes"): six fixes that change no design and no data. **Library:** the folder tree counts in one pass instead of filtering and sorting the whole Library once per folder row (550 pictures / 30 models: 83 → 6 ms a tree, same numbers). **Trending › All content** never reads the whole feed by itself: one reading decision (`feedReadOf`), 500 rows past the first 300 while the filters show less than a page, then « Looked through 848 of 133,214 · Search further »; each page asked once (it was twice). **Trending tiles** off screen are not rendered (`content-visibility` on the tile, where every box stays exact; a column change 169 → 35 ms at 1 000 tiles). **The top strip's** in-flight poll makes one request instead of two. **Clean outfits:** a failed progress read no longer freezes the page (it asks again: 8 s, then 15 s). **The Lightbox** loads ahead exactly what its stage shows (the 1200 px variant, never the neighbours' originals as well). `supabase/perf-indexes-2026-12-06.sql`: found applied on production (all ten valid), now written in the file. NOT done on purpose: H.264 for edited videos (the CapCut-iPhone HEVC file is deliberate; a decision, not a fix). tsc 0 · lint 0 errors · wan 7/7 · build clean · all 92 goldens as on main (63 pass, the same 29 fail), `raw-done:golden` 161/161, `trending:ui-golden` 342/345. No migration. `docs/changes/2026-12-07-op1-optimization-wave-1.md`.
## 2026-12-07 — OC2 · Library: Clean outfits — GPT Image first for micro bottoms, no length check, nothing lost (Adam). A real run on 10 photos: 6 saved, 4 refused (3 wrongly: a good first try refused by the check), and the length judge (GPT-6.1 Sol) called "longer" 6 micro bottoms out of 7, so almost every micro went to GPT after a wasted Seedream try. `outfit-clean` v2: a micro bottom (micro shorts, micro skirt, mini dress) → GPT Image 2.6 Sunburst Edit first (medium, 1024x1536, moderation low, png), anything else (swimwear too) → Seedream 5.5 Edit; the Qwen check; one retry on the SAME engine (an issue, or no picture); the length check, its prompt and `MODELS.outfitLengthReader` are gone. Both tries failing the check → the one with fewer issues (a tie → the first) is saved anyway, `review: true` — « To check » on the raw (Done) and its Clean outfit, the reason on hover; only no picture at all fails (« Failed · Retry »). The panel: « Seedream 5.5 Edit · GPT Image 2.6 for micro shorts, micro skirts and mini dresses », « ≈ $u per photo, up to $max with a retry » (a try at the dearer engine; the member cap counts « up to » × photos; each try is quoted on the key with the body the recipe sends — photo, prompt, size, quality medium — since GPT Image is billed by tokens and its price-list row, ≈ $0.124 / up to $0.247 a photo, is the provider's reservation ceiling, not the bill ≈ $0.024–0.038). v1 runs still read and resume. No migration. `docs/changes/2026-12-07-oc1-outfit-auto.md` (OC2).
## 2026-12-07 — OC1 · Library: Clean outfits picks the template and the engine per photo, checks, retries once (Adam). Each photo is one run of the system workflow `outfit-clean` v1 (`src/lib/recipes/outfitClean.ts`, Trigger worker): the reader (Qwen3.8 Flash, `MODELS.outfitReader`) picks « Outfit · Front » or « Outfit · Front + back » and spots micro bottoms; Seedream 5.5 Edit extracts; the Qwen check, plus a GPT-6.1 Sol length check (`MODELS.outfitLengthReader`) for a micro bottom; one retry at most (GPT Image 2.6 Medium for a micro bottom that came out longer, else Seedream); both tries failing → the photo stays in Raw with the reason. The panel loses its engine picker and Quality row and shows the pair, « Seedream 5.5 Edit · GPT Image 2.6 if a micro bottom comes out longer » and « ≈ $u per photo, up to $max with a retry »; the badges follow the run (« Cleaning · Front + back · Seedream », « Retry · GPT Image », « Failed · Retry » with the reason, « Not checked »). The press needs the OpenRouter key (428); `model` / `settings` / `template_id` are ignored. Readers chosen on 07/12 on 23 outfits (Qwen 23/23 on the choice, 4/7 bad caught with 5/22 false alarms; GPT-6.1 Sol 4/4 on length). No migration. `npm run outfit-clean:golden`. `docs/changes/2026-12-07-oc1-outfit-auto.md`.
## 2026-12-07 — TW1 · Trash: « Added by » and « Deleted by » on every row (Adam). Team mode, the Library's white tag on the list rows and the media tiles, hover explains. Added by = the deleted rows' own person column (a Feed output: its run's or row's started_by); Deleted by = `trash_items.payload.by` written on every delete from now on (a Feed output: its Trash pointer's saved_by), the event log for deletes made before. Unknown → no tag. No schema change. `npm run trash-who:golden`. docs/TRASH.md "Who added it, who deleted it".
## 2026-12-07 — AB1 · Library: « Added by » on every All outfits card (Adam). Clean · Raw · Done cards wear the same name · day tag as the Library grid (team mode; known uploader only). Every add path already stamps the uploader; the 329 pre-team outfits without one: `supabase/2026-12-07-ab1-outfits-uploaded-by.sql` (303 → daniel, from their file key; NOT APPLIED, Daniel's "apply"). `docs/changes/2026-12-07-ab1-added-by-all-outfits.md`.
## 2026-12-07 — RD4 + RD5 · Library: managing outfits as the roster grows (Adam). **RD4, readable model lists:** a card's models are a stack of 3 photos then « +N », the full list (photo before name, sorted, scrolling) on hover / focus; the detail's Location shows 4 paths then « Show all N »; toasts name 2 models then « +N models »; All outfits' filter chips stay on one line with a « +N ▾ » menu; every model menu (Assign to, Move to, Clean's Save to, the Studio's Save to Library, the tree) scrolls, puts the picked models first and gets a search field past 8 models (`ModelList.tsx`, `modelListModel.ts`, `npm run model-list:golden`). **RD5a, right-click + Remove from + Delete:** a right-click on a picture in All outfits (Clean · Raw · Done) and in a model's folders opens a menu (`ui/ContextMenu.tsx`, `PictureMenu.tsx`, `pictureMenuModel.ts`, `npm run context-menu:golden`) — View larger, Use in Studio / Clean outfit / Extract in Studio / See extracted outfit, Assign to…, Remove from… (the models that hold it, several at once, All models), Move to…, Rename, Delete; on a picture of the selection it acts on the whole selection (Finder's rule). All outfits' selection bar gets « Remove from ▾ » and « Delete »; the detail gets a × per Location row. Everything goes through the existing Trash (`docs/TRASH.md`): one toast per action with **Undo** and **Open Trash**, no confirm dialog except a second click to delete more than 10 pictures; a removed link's Trash label now names the picture (« <picture> · removed from <model> »). **RD5b/c, the pair + View larger:** the detail shows the other half of a raw ↔ clean pair under the picture (« Raw photo » on a Clean outfit, « Clean outfit » on a Raw / Done photo; thumbnails, « +n », ↗ = show it in the panel; All outfits reads the pairs it already has); a click on the detail's picture opens the site Lightbox over the grid shown (← → in the same order, the panel follows on close) for every Library picture, with « Compare with raw photo / clean outfit »; every side by side of a Library pair is raw left · clean right, tagged « Raw photo » / « Clean outfit » (`LbItem.compareSides`, other sections keep Original / Output). **Fixes:** an UNASSIGNED raw already cleaned is Done (pairs) and the clean batch skips it as `not_raw` — it could be cleaned and paid for twice (linked pictures keep RD1p: links only); unassigned intake raws are accepted by the clean batch (the Raw tab offered them, the server skipped them); the keyboard menu key anchors the menu to the tile; `library-ui-golden` runs again (a `.css` stub; 15 older pins still red, unchanged). No migration. `docs/changes/2026-12-07-rd4-model-lists.md`, `…-rd5a-context-menu.md`, `…-rd5b-pair-and-lightbox.md`.
## 2026-12-07 — RD2 · Library: Clean outfits (Adam). Select Raw photos (All outfits › Raw or a model's Raw) → « Clean outfits (N) »: a panel (the OUTFIT EXTRACT template, the engine, Quality 1K · 2K · 4K with each price — 2K by default, never the engine's max —, Save to, the total from a free dry run) → ONE batch run on the server, one Studio try per photo (stamped like a Studio try: History shows them); each finished try is saved to Clean by the server (Raw → Done, made_from), claimed once, retried up to 5 times, caught up by the minute tick; tiles show Cleaning… / Failed · Retry, a progress line in the header. `POST /api/wardrobe/clean-batch`, `GET /api/wardrobe/clean-batch/active`, `lib/wardrobeCleanBatch*.ts`, `lib/wardrobeFromOutputsServer.ts`, `library/CleanPanel.tsx`, `cleanBatch*.ts(x)`; `clean-batch:golden` 40/40, raw-done section P; no migration. `docs/changes/2026-12-07-rd2-clean-batch.md`, `docs/changes/2026-12-07-rd2b-clean-outfits-ui.md`.
## 2026-12-06 — NE3 · Native Export: an ADVANCED video is ~4× faster (the wave warp runs in the engine as a precomputed bilinear lookup between two ffmpeg passes, same math as ffmpeg 5.1's geq: 720p self-overlay 220 s → 50 s, 1080×1920 15 s ~593 s → 168 s on 2 vCPU, PSNR 46.8 dB vs before; only on sources with an exactly regular timeline, else the old single pass), plain video unchanged (identical output), ffmpeg threads stay 2 (4 threads / 1 thread measured, not adopted); a PHOTO runs on small-2x (12 MP peaks ~0.5 GB, OOM on small-1x with host-sized threads); every failed export is reported to the CRM (`action: "report"`, best-effort, 400 until the CRM ships it): synchronous sends after the answer (real failures only), Native Export runs by the new `ct-native-export-failures` sweep every 5 min (OOM / crashed / timed-out runs included, each once). Needs a Trigger.dev deploy. → docs/changes/2026-12-06-ne3-native-export-speed-and-reports.md
## 2026-12-06 — RD1 · Library: Raw › Done (Adam: which raws are already extracted?). Saving an outfit extraction to her Clean with Save to Library moves the raw photos it was made from (Library pictures of hers in Raw or a raw folder — found by the server from the try's own run) to her **Raw › Done** (link path `raw/done`); the toast says « Raw photo moved to Done » with Undo (back to the exact path). Her Raw (view, count, the Studio's Library source) shows only what is left to do; Done is its own folder under Raw (tree, phone row, Studio rail). The picture's detail: **Mark as done** in Raw, **Move back to Raw** in Done, with hover tips. Clean ↔ Raw « made from » link skipped (needs a column). `docs/changes/2026-12-06-rd1-raw-done.md`; `npm run raw-done:golden`; no migration.
- RD1l–RD1s (Adam): the raw ↔ outfit link has no limit (pairs cached per account, invalidated only by a copy or a Trash action; a save adds its pairs); `made_from uuid[]` prepared in `supabase/phase-rd1l-wardrobe-made-from.sql` — NOT APPLIED, Daniel's "apply" then `npm run made-from:backfill -- --apply`; All outfits: Unassigned = copies with no link + pictures that lost their last link; Assign to several models at once, drag-select like the generations page, planned on the server (`POST /api/wardrobe/assign`, what a model already has stays and counts as « already there »), Undo = compare-and-set (`/api/wardrobe/assign/undo`, no Trash rows); « Assigning… » / « Undoing… » at once; skeletons while loading (never a false 0); Use in Studio clears a left-over extraction prompt; Escape yields to menus and dialogs; audit fixes (data + UI). `raw-done:golden` 138/138, `handoff:golden` 29/29; migration = the file above, not applied.
- RD1k: Library › **All outfits** — the tree's first row, above Characters: every model's outfits merged, one card per file with the small photos of the models that have it, tabs Clean · Raw · Done with counts, filters by model (several) and Unassigned; the usual detail on click. Select, then **Assign to ▾** (the models with photo + name, her Clean folders as a sub-list, + New model = the Characters page's New character dialog): a Clean goes to her Clean and its raw follows to her Raw › Done; a Raw to her Raw (already extracted → Raw › Done); toast with Undo; links only, no copy. Global rule, Save to Library too: a raw whose outfit is extracted moves to Done for every model holding it in Raw. The raw ↔ outfit pairs = ONE batch read (`GET /api/wardrobe/extracted-from?pairs=1`: newest 2 000 copies, newest 1 000 generations hashed once), cached 5 min, read again after an assign. `lib/wardrobeAllOutfits.ts`, `library/AllOutfits.tsx`, `wardrobeExtractedFrom.ts`, `wardrobeFromOutputs.ts`; `raw-done:golden` part K (E, G, I repinned); no migration.
- RD1j: Library → Studio (Adam's approved proposal; nothing is generated, you press Generate). Raw photo: « Extract outfit in Studio » (black, full width) opens the Studio with the account's outfit-extraction template (found by `isOutfitExtraction`, several → the most recently used or updated; its prompt, and the engine of its last try), this photo in the picture bar as a Library pick (its Library url, so Raw › Done still matches) and her picked — no template → the photo and her, with a toast; then Mark as done. Done photo: « Extract again in Studio » beside Move back to Raw. Clean photo: the pair in reverse on top (Outfit · Raw, the raw found from the copy → its output → run → stamp, read ahead when the panel opens), « Use in Studio » (the outfit in the bar, her picked, no template) and « See raw photo » (the side by side Lightbox) when found. Every button with its hover tip. `/studio?handoff=library&pic=&label=&for=&template=&model=` (`lib/studio/libraryHandoff.ts`; StudioPlay +10 lines), `GET /api/studio/templates/outfit`, `GET /api/wardrobe/extracted-from?clean=` (`findRawOfOutfit`: the newest 1 000 generations made before the copy, hashed as Save to Library names it), `LibraryDetail.tsx`, `LibraryPage.tsx`, `libraryModel.ts`, `library.css`; `raw-done:golden` part J (route read count repinned 7 → 8); no migration.
- RD1i: the Library's photo panel in sections (Adam's pick: mockup A « Sections » with B's raw / outfit pair on top). A photo in her Raw › Done shows the raw and its extracted outfit side by side (« Raw » / « Outfit » on the images, the folder under each, ↗ = Open in Library, « +n » for several; a click on either opens the side by side Lightbox; a same-size placeholder while the read runs; nothing found → the raw alone), a square green « ✓ Done · Outfit extracted » badge, then Location (clickable crumbs: Pictures, or her name › Raw › Done), Details (Name — « Untitled · -7.jpg » for a meaningless name — with Rename, Added « who · 11 Nov 2026 » in team mode, Tags, Used in, Labels) and ranked actions: Done → See extracted outfit (black, full width) then Move back to Raw; Raw → Mark as done; then Move to ▾ · Open original, and the red Remove / Remove from <her> alone last; every button with its hover tip; the phone sheet stacks them. `LibraryDetail.tsx`, `LibraryPage.tsx` (the read's answer reaches the panel), `libraryModel.ts` (`whereCrumbsOf`, `untitledFileOf`, `detailTitleOf`), `library.css`; library-ui / characters-ui goldens repinned (Where → the crumbs, Rename in the Name row, Used in as a row, the tips).
- RD1d: Raw › Done's « See extracted outfit » (Adam): the detail of a raw photo in Raw › Done opens the Lightbox over the outfit(s) extracted from it, each Side by side with the raw (several → ← →), « Open in Library » (top row + details, hover tips) closes it and opens that Clean picture with its detail (`/library?folder=…&open=<id>`). Found at read time, no migration: `GET /api/wardrobe/extracted-from` (`lib/wardrobeExtractedFrom.ts`: the raw's uses ∪ the runs whose stamp lists its url → the extraction tries and their children → their outputs → Save to Library's copy url → her Clean). `raw-done:golden` part I (56/56).
- RD1c: Save to Library is fast (Adam: ≈ 10 s a save, measured 11.1 s in the dev log): the click closes the popover at once with a sticky « Saving to the Library… » toast (the Studio never waits) that the usual success toast (Open / Undo) or the error takes the place of; the server reads everything at once (character, ownership, the rows already filed in ONE read, both HEADs per picture, RD1's raw → Done reads beside the ownership read), refuses before ANY write when a source is gone, then copies with the size read from the source's first 64 KB (not the 2 MB probe of the new copy), ONE insert, the link (its character + pictures check in one round trip) — ≈ 29 sequential round trips (~270 ms each) → ≈ 7. `wardrobeFromOutputs.ts`, `from-outputs/route.ts`, `wardrobeLinks.ts` (writeCharacterLinks), `picturePreflight.ts` (probePicture `bytes`), `feedback.tsx` (toast `key` / `sticky`, `dismissToast`), `SaveToLibrary.tsx`; `outfit:golden` + 2 checks (batched deps, a source gone among two); no migration.
- RD1b: the Studio's Save to Library popover picks its folder in the Library rail's own tree, cut to Clean (Adam): every character of the account — her row, her Clean and its folders (no Raw, no Done, no Pictures), TreeRow rows with their hover tips, one click picks (highlight + check; her row = her Clean), scrolling inside the popover; the « Change » link and the character list are gone. Pre-picked and first in the tree: the character whose Raw the tries' reference pictures sit in (Adam: extracted from Valentine's Raw, Elena was proposed) — the stamp's pictures matched to the Library cache by url, the most matches wins, else the old guess. `libraryModel.ts` (`rawOwnerOf`, `cleanRailFolders`), `useStudioRuns.ts` (`refs`, `stampRefsOf`), `SaveToLibrary.tsx`, `LibraryBody.tsx` (TreeRow `title` / `tail`), `play.css`; `raw-done:golden` part H; `outfit:golden` repinned (refs prop, TreeRow rows); no migration.
## 2026-12-06 — NE2 · Native Export of a VIDEO works on Trigger.dev: every video died ~10–15 s in, OOM-killed on the task's default small-1x (0.5 GB) before the catch could write `metadata.error`. Reproduced in a Trigger-like container on the real Wan clip (720×1280, 10 s): plain ~300 MB with 2 cores but ~974 MB when ffmpeg sized its threads for 32 host cores (`-threads 0` + auto decoder/filter threads), advanced + self-overlay ~664 MB (`reverse` held the whole clip in RAM, twice). Fix: fixed ffmpeg threads (2) in every video command (`NATIVE_EXPORT_FFMPEG_THREADS`; the photo command is unchanged), the self-overlay streams a raw reversed copy from disk on `pipe:0` (same blend, a few frames of RAM), the task runs on medium-1x with OOM retry on medium-2x and an advanced video on medium-2x (`nativeExportMachineOf`), maxDuration 1800 s, and a run killed without `metadata.error` now says why in the Lab (`nativeFailureText`: out of memory / took too long / the run's own error). `docs/changes/2026-12-06-ne2-video-native-export.md`; no migration; needs a Trigger.dev deploy.
## 2026-12-06 — SR3 · Studio: a right-click on a try in the strip under the output turns Select on with that try picked (the same as Select then a tap: the Select bar, SV5/SV6, Remove); while picking, a right-click toggles the try like a tap; anything that is not a try (Show older) keeps the browser's menu. The strip's Select button explains itself on hover (site tip: « …or right-click a try »). Only the Studio strip (also in its full-session view): History, Saved and Templates use other tiles. `StudioPlay.tsx`; golden `unified-studio:golden` part F; no migration.
- SR3b: Escape leaves Select exactly like Done (picks cleared), unless that Escape belongs to a field being typed in, an open menu / popover / inline confirm, the Save picker, a modal or a lightbox (Compare too): those keep it and Select stays on. `StudioPlay.tsx` (`escTaken`, read in capture and in bubble); golden part F.
## 2026-12-06 — TPR1 · Studio prompt templates (Adam): a template's whole text shows and can be edited on purpose (the picker's pencil « Prompt » box, the Templates page's « Edit prompt »; sent with `rewrite: true`, the earlier texts kept in `values.prompts`, last 20; any other text change still 409); a try is stamped with the template only when the box holds one of its texts, else `basedOn` (the pick goes when the box is emptied or Claude Live writes; an edited box reads « edited · won't count for it » with Back to template); a stamped try counts for its template only when not edited, its prompt one of its texts and not removed by hand — « Show n edited » shows the others, marked; « Remove n from template » in the Studio's Select bar (template filter on) and on the Templates page (`values.out`, PATCH /api/studio/templates). `lib/studio/templatePrompts.ts`, `play.ts`, `templates.ts`, the route, `StudioPlay.tsx`, `TemplatePicker.tsx`, `TemplatesPage.tsx`, `useTemplates.ts`, `useStudioRuns.ts`, `RemoveTries.tsx`, `play.css`; golden `studio:template-prompts-golden`; docs/changes/2026-12-06-tpr1-template-prompts.md; no migration.
- TPR1c: the picker's « edited · won't count for it » line sits under the Template button and wraps in the pane (no overlap; `composer.css`); a template whose tries are all edited is listed in the strip's template menu with a muted « n edited » (site hover tip) and picking it turns Show edited on (`StudioPlay.tsx`, `Menu` option `tip` in `blueprints/bits.tsx`).
## 2026-12-06 — SV6 · Studio Select: a pick that mixes extracted outfits with other tries (Adam: an outfit goes to the Library only) greys Save out and says « 1 outfit: Library only » with « Untick it » (both explain themselves on hover with the site's tips: why Save is grey and what to do), which unticks the outfits so the rest saves to Saved as usual; a pick of outfits only keeps « Save n to Library ». `StudioPlay.tsx`, `play.css`; no migration.
## 2026-12-06 — SV5 · Studio: an extracted outfit saves to the **Library** (Adam: an outfit extracted from a photo is no final content). A try whose prompt or template name extracts an outfit as a product shot (`lib/studio/outfitExtraction.ts`: a garment word + invisible person / ghost mannequin / flat lay / packshot / no person, "extract this outfit", or product photo / e-commerce / catalog with nobody wearing it) gets **Save to Library** in place of Save (the try's header; Select's "Save n to Library" when every picked try is one): a popover « Library › her › Clean », her Clean folders, Save, « Save to folders instead… » (the Saved picker, unchanged); toast « Saved to the Library » · « Anna › Clean » with Open. `POST /api/wardrobe/from-outputs` copies the account's own outputs (ownership: its prefix + `generations.image_urls`) into `wardrobe/{account}/outfit/` (never moved), kind outfit / folder outfits, deduped by the source, linked to her at the path. `docs/changes/2026-12-06-sv5-outfit-to-library.md`; no migration.
## 2026-12-06 — SR2 · Studio Select: the bar's Clear is now **Unselect** (hover: "Untick every picked try (nothing is deleted)"; Feed and Trash keep Clear), and **Remove {n} from session** takes the picked tries out of the open session — asks first inline, then « Removed from session · They stay in History and All generations. »; at once, put back if the save fails. Kept as the session's `values.out` (tile keys: a run id, or `<run>#<take>` for one take of a swap run); `PATCH /api/studio/sessions { id, remove }`. `docs/changes/2026-12-06-sr2-remove-from-session.md`; no migration.
## 2026-12-06 — SR1 · Studio sessions: right-click a session chip (Adam: "right-click on the session … Rename, Delete, Clear") opens the ⋯ menu — Rename, Clear, Delete, each asking first as before — for THAT session, without opening it; the ⋯ button still acts on the open one. Not while picking (one chip). `SessionTabs.tsx` only; no migration.
## 2026-12-06 — SL4 · Studio › Library: the Library page's folders (Adam: a RAW outfit could not be picked in the Studio to clean it). The right side's Library gets a folder rail at its left — the same tree as Media › Library (each character: her row, Raw + her raw folders, Clean + her style folders; then Pictures), same names and order. Its first entry, picked by default, is **All clean** = the view as it was (Kind, Whose, search, clean only). A folder shows its pictures as the Library page does, Raw included, still filtered by Kind and the search; Whose hides while a folder is picked; an empty one says "Nothing in this folder yet." The rail is compact, scrolls on its own, and hides with a toggle; on the phone it is a folder menu. The Add sheet's Library tab is unchanged. `docs/changes/2026-12-06-sl4-studio-library-folders.md`
## 2026-12-06 — TH-AC2 · Trending Hub: « Trending now » in a profile's library and in All content (Adam: the CRM's sort). The Trending score worn by the reel's age — score ÷ (1 + age ÷ 14 days)², age from the posted date, else the day it was added — so a 3-day 3x passes a 1-year 200x; no multiplier last, newest first. First in both menus, then « Trending (all time) » (the old Trending, still the default; the Trending tab's Sort unchanged). Ordered by the server over the whole list (`sort=trending_now` on the library and All content routes; All content's Posts refuse it, as Trending); the page keeps that order. `docs/changes/2026-12-06-th-ac2-trending-now.md`; `npm run trending:library-viral-golden`, `npm run trending:feed-golden`; no migration.
## 2026-12-06 — TH-AC1 · Trending Hub › Followed profiles: « All content » (Adam: the CRM's view, in the Lab). A switch top left of the tab — « 👤 Profiles · N » ∣ « 🎞 All content » (kept per browser and in the URL, `view=content`) — shows every Reels (or every post) of the followed profiles of the tab's network + Region in ONE grid, in one order across profiles (Trending with each reel's own library ↗ / ↘ multiplier, Newest, Most views, Most likes, Oldest; Posts: Newest, Most likes, Oldest), with a library's bar (Reels ∣ Posts, To do / Done / All per character, Character, Sort, Posted), grid size, Select + Download and the same lightbox; read page by page (48, then 100) from the new `GET /api/trending/profiles/feed`. Each card carries its profile (face · network · @handle): a click opens that profile's library, whose « ← All content » comes back with the filters and the scroll. No highlights there. `docs/changes/2026-12-06-th-ac1-all-content.md`; `npm run trending:feed-golden`; no migration.
## 2026-12-05 — CT11 · The `/o/<labId>?ne=1` page titles the output with its file name in the Content Tracker (the CT's status now sends `name`, e.g. `IMG_4821.jpeg` after a Native Export replace) instead of the Lab's own `lab-…jpg`; without a CT name it shows the Lab's name as before. `docs/changes/2026-12-05-ct11-ct-file-name.md`; no migration.
## 2026-12-05 — RV1c price fix · Generate's price counts her voice: the longer video Generate sends with her line and the lip-sync pass (the button said $0.20, the try cost $0.51); "≈" while her line's length is guessed from the text. `docs/changes/2026-12-05-her-voice-price.md`; no migration.
## 2026-12-06 — TR2 · Trending Hub: fixed lightbox **Download original** on carousel slides 2+ (`TrendingPage.tsx` `onDownload` now splits `#<slide>` via `keyParts` instead of sending `<id>#1` as the item id); hid permanently unrecoverable items (`copy_status = 'failed'`, `copy_attempts >= 3`, `files IS NULL`) from Trending and Profile galleries while keeping DB rows untouched (if fresh upstream media arrives later they reappear automatically); fast-failed HTTP 404/410 in `storeCopy.ts` to `copy_attempts = 3`. `docs/changes/2026-12-06-tr2-hide-unrecoverable-and-slide-download.md`; no migration.
## 2026-12-05 — NE1b · Native Export polish (four production findings): fixed dark-theme white-on-white Country / City / Device `<select>` controls (`--m-bg` → `--m-solid` + option colors); stripped FFmpeg's `Lavc…` JPEG comment (`+bitexact` + `-Comment=`); converted pixels from sRGB to Display P3 and embedded the 536-byte Apple `Display P3` ICC profile (so `EXIF:ColorSpace = Uncalibrated` now pairs with Display P3 as on a real iPhone); upscaled small AI frames (e.g. `896×1200`) via Lanczos to genuine iPhone 12MP camera dimensions (`3024×4032` for ~3:4, `2268×4032` for ~9:16, `3024×3024` for ~1:1; never downscaling ≥ 3024 px) with matching `ExifImageWidth`/`ExifImageHeight`/`SubjectArea`. `docs/changes/2026-12-05-ne1b-native-export-polish.md`; `npm run native-export:golden`; no migration.
## 2026-12-05 — CT10 · Apply Native Export to a file already in the Content Tracker: the CT card's link `https://www.ascensuslab.com/o/<labId>?ne=1` opens a small page for that output (preview, name, character, the CT's model / added by / date / « Native Export: applied · not applied · unknown ») with « Apply Native Export », which re-exports the file with Native Export and has the CT replace the card's file in place (same card, same marks); « Native Export applied » or « Couldn't apply Native Export. The card is unchanged. » + Retry. Sends without it are unchanged. `docs/changes/2026-12-05-ct10-apply-native-export.md`; no migration.
## 2026-12-05 — SV4 · Saved: every count says its unit — an output with several pictures (a swap ×4) is ONE output everywhere (the count line, the Outputs heading, `{n} selected`, Select all, Remove {n} and its toast, the Trash's selection and Restore), and its pictures are said as files beside it when they differ (« 2 outputs (5 files) », « Outputs · 2 (5 files) »); Download {n} originals counts files and its hover says so; the Trash badge's hover says what it counts. No server change. `docs/changes/2026-12-05-sv4-saved-counts.md`
## 2026-12-05 — CT9 · `/o/<labId>` opens one output from its Content Tracker card: the CT card's « Open in Ascensus Lab » (`https://www.ascensuslab.com/o/<generation uuid>:<index>`) redirects to the page that already shows that output and how it was made — a workflow run's item page (`/history/<run>/p-003`, a batch's `/history/<parent>/c-NNN`), else History's list with the row opened (a carousel slide in the lightbox); the account's own rows only (RLS), anything else the standard not-found. `docs/changes/2026-12-05-ct9-open-output.md`; no migration.
## 2026-12-05 — US1 · Unified Studio (Daniel: "i wanna merge video and image studio"): Image Studio and Video Studio are merged into one Studio at `/studio` (top nav is now a single plain `Studio` tab; `/studio/images` and `/studio/videos` redirect cleanly to `/studio` with all query params preserved). Switching between Image and Video lives inside the Engine picker menu (`Image | Video` tabs, both lists pre-fetched, Tools pickable from either tab); sessions and the tries strip are unified so image and video tries appear together (duplicate untouched earlier "Session 1" rows fold into one while keeping all renamed sessions intact); `makeVideo` and `?open=` / `?from=` hand-offs switch in place. `docs/changes/2026-12-05-us1-unified-studio.md`; `npm run unified-studio:golden`; no migration.
## 2026-12-05 — SV3 · Saved, the audit's six minor findings: two folder moves made at the same time can no longer close a loop (the move that closed it is undone and refused; a loop already there is drawn, not hidden); a move says how many were already in the folder (« kept once »); a folder whose character is gone is a plain folder (it moves like any other); every count says what it counts (tiles once loaded, « saved » otherwise, a tooltip on each badge); an edit made from the Feed of a saved output is filed in its original's folder; the Feed and the Studio's « saved in » tags read the folder list fresh, as the Saved page does. No schema change. `docs/changes/2026-12-05-sv3-saved-minor-fixes.md`
## 2026-12-05 — CT8 · Content Tracker: the agency's relay gets its own key (`CT_EXPORT_API_KEY`, else `TRENDING_API_KEY`); when the Content Tracker refuses the agency CRM's own signature the Lab now says « The agency's relay was refused by the Content Tracker: the agency has to fix it. » (`relay_refused`, on send, status and the model list), and a 401 / 403 reads « The agency's CRM refused the Lab's key. »; a file in the Content Tracker gets « Open in the Content Tracker » in its mark's details when the CT gives its https link (new tab). `docs/changes/2026-12-05-ct8-relay-key-and-open-link.md`; no migration.
## 2026-12-05 — NE1 · Native Export before Content Tracker import (Daniel): the "Send to the Content Tracker?" dialog now includes Native Export (on by default, toggleable), with Country, City, and Device up front, Publish target / Enhanced video / Temporal blend / Remove audio under More settings, and per-character settings remembered in `characters.settings.native_export`. When enabled, a Trigger.dev task (`ct-native-export`, `ffmpeg` + `exiftool`) re-encodes a copy of each file on R2 with iPhone EXIF/GPS/MakerNote (images) or QuickTime metadata + `stsd` `appl`/`H.264` signature (videos) without touching the stored original, then hands the exported copy to the Content Tracker CRM. `docs/changes/2026-12-05-ne1-native-export-ct.md`; `npm run native-export:golden`; no migration.
## 2026-12-05 — TO1b · Every followed profile's library re-read in full, so the old reels that showed no views / no multiplier (136 746 rows) take the CRM's numbers now, and their badges and Trending order are right; hidden Instagram likes no longer show a fake « 3 » (the CRM now says « hidden », the Lab follows). `docs/changes/2026-12-05-to1b-library-reread.md`; no migration.
## 2026-12-05 — SV2c · Saved: a pinned picture is now always the save's own copy — a picture the agency already had on our storage (its `trends/…` file, named by position and re-written or purged by its CRM) is copied server-side to the user's own key (named by its address + version), never borrowed; `npm run saved:pin-backfill -- --repin-shared` (dry-run by default) repins the saves pinned on a shared file before. `docs/changes/2026-12-05-sv2-saved-picture-file.md`.
## 2026-12-05 — SV2b · Saved: the screens show a saved picture's own file (the tile, the lightbox, Select, Compare, Download original, the set's zip, the Studio's Saved source — a post re-sent reordered or shortened no longer changes or hides it; without a file everything reads by position as before), and `npm run saved:pin-backfill` (dry-run by default; `--apply` only by Fable, after the migration) pins the picture saves made before. Not deployed with the column: nothing changes until `supabase/2026-12-05-saved-picture-file.sql` is applied.
## 2026-12-05 — SV2a · Saved (server side): a picture saved from a carousel now keeps its own copy of the file (`saved_items.file`, own storage only), pinned right after the save, so a post re-read with fewer or reordered pictures no longer shows another picture or drops the save; moves keep it, the Trash carries it. Needs `supabase/2026-12-05-saved-picture-file.sql` (NOT APPLIED — the app works unchanged without it). Screens and a backfill of older saves = SV2b. `docs/changes/2026-12-05-sv2-saved-picture-file.md`.
## 2026-12-05 — TR1b · A Trash restore no longer loses what could not come back: Daniel applied `supabase/2026-12-05-trash-restore-keeps-what-failed.sql` to production; the app now reads its `left` (rows kept in the Trash), `/api/trash/restore` passes it through, the toast says « n could not come back yet — they stay in the Trash. Restore what they belong to, then try again. », and the Trash page keeps the row with its new count. Daniel: saving one file of a multi-file generation saves the whole row — keep as is. `docs/changes/2026-12-05-trash-restore-keeps-what-failed.md`.
## 2026-12-05 — RV1 · The four voice values reach production through the deploy Action: `ELEVENLABS_API_KEY`, `CLAUDE_GATEWAY_URL`, `CLAUDE_GATEWAY_TOKEN`, `RV_PREVIEW_EMAILS` are repository secrets (Adam has no Vercel seat) handed to `vercel deploy` as runtime `--env`, only when set — with none set the deploy is unchanged. RealVoice stays gated by `RV_PREVIEW_EMAILS`. The cleaner home is still the Vercel project (Fable / Daniel; then delete the flags). `docs/changes/2026-12-05-voice-env-through-action.md`
## 2026-12-05 — TO1 · Trending ranks the whole list, like the CRM (Adam: @harleyystein started 25x, 8.1x… instead of 868x, 842x, 356x; « 50 » for 763 reels; cards popping in on reload; no tier on the badge's hover). The store orders the WHOLE feed / library first (Trending = the CRM's score, multipliers over the profile's whole history), then pages it; the page never re-sorts what it shows (later pages append). Collab reels in two CRM libraries now show in both (47 were missing for @harleyystein). The badge shows its tier on hover (HoverTips). `docs/changes/2026-12-05-to1-trending-order.md`; no migration.

## 2026-12-05 — LV1 · A followed profile's reels show the Trending grid's ↗ / ↘ multiplier (Adam: the profile page's cards show what the Trending Reels cards show): the badge (tier colour, tooltip), views, likes, comments, on the same tile. The CRM sends the multiplier only for trends, so the store computes it for library reels with the CRM's library rule — views ÷ the median of the 12 reels the profile posted just before (≥ 24 h old, ≥ 4; else its current baseline); no views → no badge; the mirror's value wins when sent; nothing hidden. A library's Trending sort now ranks by it. `docs/changes/2026-12-05-lv1-library-multiplier.md`; `npm run trending:library-viral-golden`; no migration.
## 2026-12-05 — KP1 · Nothing we collected leaves the Trending gallery by itself (Adam: content that vanishes from Instagram / TikTok must never disappear automatically): a reel, post, highlight or profile the agency CRM no longer lists — or a library item a refresh no longer sees — now stays visible with its last media and stats (counted in the logs; `seen_at` is its last sighting); a newer version with `media: []` keeps the media we hold, a null stat keeps the last number, a malformed body never blanks the stored row. Only the CRM's `item.deleted` / `profile.deleted` (a user deleting the card or removing the profile) still hide. The one library item auto-hidden before is visible again; then, on Adam's word, everything hidden is back too: the 2 old trends and the 3 profiles removed in the CRM (instagram:onlyannakopf, tiktok:jacklyn_ropes, instagram:natalielevinx) with their 1,357 library items (`npm run trending:unhide-kp1 -- --all --apply`). A profile the CRM no longer follows still shows its highlights from what we hold. `docs/changes/2026-12-05-kp1-keep-vanished-content.md`; no migration.
## 2026-12-05 — LE5 · The lightbox's edits show everywhere and cost $0 (found by the production walk): an edited picture now shows in Saved › Outputs, its folder and All generations (the Feed's set let only videos, swaps and model runs through); an edit's Details no longer reads « ≈ $0.13 · your key » (priced as a default GPU run) — edits are $0 in every money reader; a new video edit carries its length (`params.edit.duration`); edits read « Photo retouch » / « Video retouch ». `docs/changes/2026-12-05-lightbox-editors-le1.md`.
## 2026-12-05 — TB4 · Trending Hub opens sorted by Trending (hottest reels first), in the feed and in a profile's library, on desk and phone. Newest is still one click away (and a link with `?sort=newest` keeps it); a profile's Highlights stay newest first. `docs/changes/2026-12-05-trending-underperforming.md`.
## 2026-12-05 — LE · The lightbox's Edit (Adam: "something very light for quick changes, not a complete editor"): on media Lab generated, Edit turns the lightbox into a retouch mode — same stage, the Details panel becomes Retouch: a picture gets Retouch · Body · Reshape (the agency CRM's photo engine), a video Body · Face · Skin (the CRM's v2 video engine) with presets, zones and one slider; Undo · Redo · Before | Download · Cancel · Save as new above; Esc asks before discarding; on a phone the panel is a bottom sheet. Save as new makes a NEW generation (mode « edit », $0) in the original's Saved folder; the original is never touched. Never offered on Trending, Trending reels in Saved, references or uploads (LE4). Full editing stays in the agency CRM's editors. `docs/changes/2026-12-05-lightbox-editors-le1.md`.
## 2026-12-05 — CT4 · Content Tracker: ask before sending (Adam) — a click on the Content Tracker tool or the lightbox's « Send to Content Tracker » now asks « Send to the Content Tracker? » (« 1 picture will be added to Isa's Content Tracker. », Cancel · Send; Enter sends) unless the « Not saved for a model yet » dialog already asked; all already in → « Already in the Content Tracker », nothing asked; Try again / Retry re-send without asking. Every tool of Saved's and the Feed's selection bar and of the lightbox's header explains itself on hover (its name + one sentence); the bar's Content Tracker tool wears the Ascensus mark. `docs/changes/2026-12-05-ct4-confirm-and-hints.md`
## 2026-12-05 — TB3 · Trending Hub: the Sort is now Newest · Trending · Most views · Most likes — « Underperforming » and « Best engagement » are gone (an old link with either opens on Trending). Trending ranks by the multiplier nudged by engagement: views ÷ the account's median, × up to 1.3 for a reel that engages more than the others in the list, × down to 0.7 for one that engages less — so a 20x reel people love passes a 25x one they scroll past. The badge still shows the real multiplier in its six tier colours; hovering it now says only the tier in a few words (« Viral · top performer », « Weak · below usual »…), and Trending's hint reads « Hottest reels first ». `docs/changes/2026-12-05-trending-underperforming.md`.
## 2026-12-05 — RV1c · Her voice in the Video Studio, behind the RV gate (Adam only for now): with a character that has an agency voice, a « Her voice » switch takes the line she says; on Generate her line is made (RealVoice, preset video) and the video run gets it — **Lip-sync pass** (default: the video is made with the model's own audio off, then `veed/lipsync` or `sync/lipsync-v3` syncs her lips to her real line, a second run stamped `page: "voice"`, `voiceOf`) or **Audio reference** (Seedance `reference_audios`; measured: the model imitates, it does not replay her voice). Her line is reused while nothing about it changes. Paid tests 2026-12-05 (VEED: her audio back at 0.999 correlation, $0.084 for 6.4 s; Sync v3 not run; the pass auto-starting after the try settles is not verified — a local server cannot start runs). Adam: ship it, tune later (he finds the place's ambience does not always fit the scene). No migration. `docs/changes/2026-12-05-her-voice-rv1c.md`, `docs/VOICE.md`.
## 2026-12-05 — RV1 · RealVoice in Lab, behind a gate (Adam only for now): the agency's voice system as Lab's own copy — on a Character page, under her voice (now wearing the Orb Kit's orb), « Make her say »: a line is rewritten the way she would say it out loud, said by her cloned ElevenLabs voice (engine Auto: v4 for English with a native accent, v3 otherwise) and mixed like a real phone voice note in a place (Auto or one of 50), or as a video voice, or dry; her lines are listed below with a player and Download. Nothing shows to anyone until the production env is set (`RV_PREVIEW_EMAILS` and the keys — Fable / Daniel); client accounts never see agency voices (`/api/trending/voices` now refuses them). Blind test against the CRM passed (Adam). `docs/changes/2026-12-05-realvoice-rv1.md`, `docs/VOICE.md`.
## 2026-12-05 — TB2 · Trending Hub: the ↗ / ↘ multiplier badge is coloured by how far the reel is from its account's usual views — six tiers on the raw multiplier: Viral (≥ 10), Trending (≥ 3), Good (≥ 1.5) on a forest green that deepens as it climbs; Normal (0.7 – 1.5) on the views / likes / comments' dark glass; Weak (≥ 0.3) and Poor (below) on a bordeaux that deepens as it falls. Text and arrow white; the tooltip names the tier first (« Viral · 12x the account's median views »). The engagement % (Best engagement) stays on the glass; size and order unchanged. `docs/changes/2026-12-05-trending-underperforming.md`.
## 2026-12-05 — TB1 · Trending Hub: the ↗ / ↘ multiplier badge (and the engagement % in its place) is no bigger than the views / likes / comments badges — same height, text, padding and corners, the same small icon — on the default tile and `?tile=ofm`; the red tint below 1 and the top-left order (badge, then the character) unchanged. `docs/changes/2026-12-05-trending-underperforming.md`.
## 2026-12-05 — TU1 · Trending Hub: underperforming reels show too (Adam: "the other way round") — a reel below its account's usual views reads « ↘ 0.4x » on a red tint (tooltip: views ÷ this account's usual views — below its usual reach), and the Sort gains « Underperforming » right after Trending: lowest first, reels without the number last, with the Posted window, kept in the URL (`?sort=underperforming`). `docs/changes/2026-12-05-trending-underperforming.md`.
## 2026-12-05 — MX1b · Trending Hub: the mix tile is the default, validated by Adam 2026-12-05 — Trending, a profile's Reels / Posts and Saved show it with no flag (`?tile=ofm` stays a preview); the ✦ use badge no longer covers the comments count: on the mix tile it sits at the bottom of the numbers column, on `?tile=ofm` top-right under the icons. `docs/changes/2026-12-05-trending-mix-tile-preview.md`
## 2026-12-05 — MX1 · Trending Hub: a mix tile to try at `?tile=mix` (Adam: EN1's tile with OF1's numbers) — the tile as today, the @handle and Open original still under the video, but views · likes · comments stacked on the video bottom-right and the trend multiplier (the engagement rate when sorted by Best engagement) top-left under the region row; the small numbers line under the handle goes. `?tile=ofm` unchanged; without a flag nothing changes. `docs/changes/2026-12-05-trending-mix-tile-preview.md`
## 2026-12-05 — CT3 · The Ascensus mark on content in the Content Tracker (Adam: "so we can see which content was added"): in Saved and All generations a small dark chip with the Ascensus mark on each output in the Content Tracker ("2/4" when only some of a post's files are; dimmed while sending; a red dot when a copy failed); a click opens its details — model, added by, the date and time — with Try again when it failed. The lightbox's "In Content Tracker" opens the same details. `docs/changes/2026-12-05-ct3-export-mark.md`
## 2026-12-05 — CT2b · Send to Content Tracker from All generations (the Feed): the same quiet mark on each finished output, Send to Content Tracker in the selection bar (desktop and phone) and in the lightbox for the file shown, the same "Not saved for a model yet" offer (Save for {her} and send). Queued, running and failed cards get nothing; nothing shows off the agency gate. The Activity log now names the Content Tracker's three routes. `docs/changes/2026-12-05-ct2b-export-feed.md`
## 2026-12-05 — CT2a · Send to Content Tracker from Saved (Adam: only content saved in a model's folder goes; the rest is offered "save it for her, then send"): a quiet mark on each output tile (In Content Tracker · Sending…), Send to Content Tracker in the selection bar and the lightbox, the "Not saved for a model yet" dialog (Save for {her} and send · Choose a folder… · Send the saved ones only), her Content Tracker model picked once, outcome toasts with Retry. Nothing shows off the agency gate. The shared module `src/components/ctExport/` is ready for the Feed. `docs/changes/2026-12-05-ct2a-export-ui.md`
## 2026-12-05 — CT1 · Export to Content Tracker, server side (Adam: only content saved for a model goes to the agency's Content Tracker): `POST /api/ct-export` (+ `/status`, `/models`, `/model`) re-checks that each output is saved in a folder under her folder, picks her CT model (`settings.ct_model`, else her agency names) and asks the CRM to import it; unsaved content is refused with a reason. No UI yet, no migration. `docs/changes/2026-12-05-ct1-export-rules.md`
## 2026-12-05 — OF1 · Trending Hub: an OFM-style tile to try at `?tile=ofm` (Adam: "like OFM Pro's") — the date, the actions, the numbers stacked, the trend multiplier and the @handle all on the video; without the flag nothing changes. Also, for everyone: a Trending sort (the CRM's multiplier; views per hour until it arrives) and a Posted window (past day, week, month, all time). `docs/changes/2026-12-05-trending-ofm-tile-preview.md`
## 2026-12-05 — EN1 · The Trending Hub shows each reel's engagement and sorts by it (Adam: the same numbers the agency CRM's Trend Hub shows): a line under every tile (views · likes · comments), the lightbox's Views, Likes, Comments, Shares, Saves, Engagement, Followers, Views ÷ followers and Posted (each only when known), and a Sort — Newest, Most views, Most likes, Best engagement — on the Trending tab and in a profile's Reels / Posts. The numbers are the CRM's `stats`, kept in the stored item as received (no migration). `docs/changes/2026-12-05-trending-engagement.md`
## 2026-12-04 — AP1 · Every model in the Studio shows all of its settings, as the provider defines them (the owner: "all models must have all parameters same from atlas"): quality, complexity, background, output format, the seed and the rest are back in both Studios' Settings, read from the model's own schema (no hand-picked list). ST1's choices (top quality, one picture, random seed, no watermark, PNG) are now only where each setting starts; any can be changed. `docs/changes/2026-12-04-all-params-ap1.md`
## 2026-12-03 — VT1 · A reel's tag in the prompt box shows the reel's still, or a clean video icon (the owner: "the video doesn't have a nice picture. Can we easily get a frame from the video … If that's not possible, we can just add an icon for video"): the chip asked for the still under the usual name only, and a Trending reel's still has the store's own name (or there is none), so the browser drew a broken picture. The reel's own still now comes over with it from Trending and is kept in the draft; the chip and the @ menu try the stills that exist (small, then whole) and, with none, show a small dark video tile with a play mark. Nothing is made and the video itself is never read for a tag (the menu's video frame is gone). `docs/changes/2026-12-03-video-tag-still-vt1.md`
## 2026-12-03 — SC1 · Picking a Character swap or Describe & generate try in Sessions no longer crashes the page (the owner: "if I click on select on one of the tries, it crashes the website"): the picked tries' files are read as the page draws and read the swap tries' state, which was declared further down ("Cannot access … before initialization"), so any such try crashed it, running or done; it is declared first now. `docs/changes/2026-12-03-sessions-select-crash-sc1.md`.
## 2026-12-03 — SB2b · A Trending reel without a still no longer asks the poster route: the route only makes stills inside someone's folder, so for `trends/` and `trending/` reels it could only answer 403 (five console errors in SB2's live walk of All generations); the still now goes straight to the frame probe (`inUserFolder`, one `USER_ROOTS` list). `docs/changes/2026-12-03-trending-stills-sb2b.md`.
## 2026-12-03 — SB2 · Every generation is Made from its original, so Side by side works on all of them (the owner: "this should be in any new generation that is generated; it should have side-by-side view from that original content"): All generations, a character's Made with, Saved and an original's box now show a Character swap beside the picture it reproduces, Describe & generate beside its picture, a Carousel slide beside her picture (was: her face), a Studio edit beside the Trending picture it was sent, MAGI-2 beside its reel (the runs read takes each run's place / photo / reel; a model's own run lists the plain addresses it was sent); in the Studio a swap's steps, a video swap's pictures, a carousel's slides and every plain try in the lightbox are Made from theirs. c / the button shows the pair; only the video swap opens on it. `docs/changes/2026-12-03-lightbox-originals-sb2.md`.
## 2026-12-03 — SB1b · No console errors when the video swap opens in the Lightbox: the reel's Made from thumb uses the try's Keyframe (the reel has no still of its own, and asking the poster route for one was refused), and the Video Studio's Claude sync names the video Character swap (it sent no engine, so every change was refused with a 400; the strip's titles read "Try 19 · "). `docs/changes/2026-12-03-lightbox-pair-sb1.md` SB1b.
## 2026-12-03 — SB1 · The Lightbox keeps Original / New side by side (the owner: "here we have side by side, but when i click on lightbox we dont have side by side anymore"): a Character swap · video try's Video now carries the reel it was made from, so THE lightbox opens it as the pair (Side by side on open; c / the button turns it off for that open), the two playing in step and going round together as on the Studio's stage (the new video loops, the reel starts over with it); the stage's Original opens the same pair. Every other item as before. `docs/changes/2026-12-03-lightbox-pair-sb1.md`.
## 2026-12-03 — PS2 · The Copy sheet is styled in the Studio's Trending tab (PS1's follow-up — the owner: "its also happening in many different section of the app"): the lightbox's Copy this reel / Recreate sheet was bare in the Studio (copySheet.css loaded on Trending and Saved only); its .cs-in / .cs-foot were also the Character swap's class names, so they are .cs-input / .cs-sheetfoot now and the Image / Video Studio load the sheet's look; trending-copy-golden S guards both (docs/changes/2026-12-03-copy-sheet-styles-ps2.md)
## 2026-12-03 — SS4 · The strip is back under the output (the owner: "put back the mini sessions view in the outputs. but keep the sessions tab so we can better organize and rename sessions there"): on desktop, Sessions off shows the output with Your tries under it again (SS2's 260–340 strip, SS3's header and tiles); Sessions on still shows the open session in full for organising and renaming (docs/changes/2026-12-03-strip-back-ss4.md)
## 2026-12-03 — PS1 · The Save to picker is styled everywhere it opens (the owner: "theres so big issues going around … its also happening in many different section of the app", with the Studio's picker drawn bare): saved.css loads per page and the Image / Video Studio, Templates and History pages did not import it, so the picker (SS3's Save, the Lightbox's Save to…) was bare on a fresh load there; those six pages import it now, and saved-golden (p) checks that every page that can open the picker loads it (docs/changes/2026-12-03-picker-styles-ps1.md)
## 2026-12-03 — TG1 · The @ tags (the owner: "I can't … use my left and right arrow keys to select which image I want" · "one specific design … @img and then the number … whenever there's like at image, it should be replaced automatically by this nice looking image tag"): in the Studio's prompt the @ menu's ← → move the highlight and it stays (each key's release put it back on img1); "@image2", "@picture2", "@video1" find their tile, a tag typed in full then a space becomes its chip; pasted text, a template's text and Claude's prompt turn "image 1", "@image 1", "img_2", "Image #3", "[img1]", "<image2>", "<IMAGE_0>", "@Image2"… into the img tags (`lib/studio/tags.ts normalizeTags`). What the model gets is unchanged. `docs/changes/2026-12-03-tags-tg1.md`.
## 2026-12-03 — SS3 · Save opens the folder picker (the owner: "Does it give me an option to save it in a specific folder? Can I make like a new folder from here?" · "you should be able to save wherever you want to"): the Studio's Save (a try's header, Sessions' Save {n}) opens the Feed's Save to picker — Find a folder, every folder, New folder… — with her "Generations" folder picked (made when you press Save, marked New until then). `docs/changes/2026-12-03-sessions-full-ss3.md`.
## 2026-12-03 — SS2 + SS3 · The Studio's tries: Output or Sessions in full, in the site's look, Save to Generations (the owner: "the session need to be a bit bigger" → "a switch … shows the current session generations in full, so we don't have to compromise with screen" · "Output is like fully visible then" · "make it more unified to the design of the whole website" · "a way to put [good outputs] into the saved … a generations folder"): a **Sessions** button in the Image / Video Studio's title row switches the right side between the output alone and the open session in full (a grid of every try; a tap on one goes back to the output with it); the session header is the site's — session chips, + new, ⋯ Rename / Delete (asks first; the tries stay), the template filter one menu; tiles carry the Feed's tick box and white "Try 9 · daniel" tag, picking shows the Feed's set bar (Download · Save · Done); **Save** (a try's header, the set bar) puts outputs into her folder's **Generations** in Saved (made when missing; pointers only). `docs/changes/2026-12-03-sessions-full-ss3.md`, `docs/changes/2026-12-03-session-bigger-ss2.md`.
## 2026-12-02 — MC1 · The Claude connector, rebuilt for the Studio (the owner: "strip it and start making the MCP from scratch … claude must be able to see the inputs on the left … and make the prompt"): the 84 tools are gone; the connector has two — `get_studio` (the Image / Video Studio as it is open: the model and its settings, her name and look, every ticked input with its tag @img1 / @vid1 shown as a picture, a video as 4 frames, the prompt box) and `write_prompt` (puts Claude's prompt in the open Studio's box within seconds; Claude can also just answer in the chat). Custom engines (Character swap, Carousel, the tools) are shown as such and not written for. Beside the Studio's title: **Claude connected / disconnected** (a token used in the last 15 min; a tap opens Settings › Connectors). The tools' helpers the app uses moved to `lib/noProvider.ts`, `lib/trending/markDone.ts`, `lib/workflows/wanJobBuild.ts`; the mcp goldens went with the tools. No migration (`workflow_presets` rows). `docs/MCP.md`, `docs/changes/2026-12-02-mcp-studio-mc1.md`.
## 2026-12-02 — MP1 · Character swap's Meta prompt step reads at a glance (the owner: "two text boxes that I can barely see" · "I still want to have the freedom to … change the meta prompt"): picked, the stage shows Looks at (the pictures Neon is sent, named) · Meta prompt (Instructions and Ask, large and editable, Template on the Ask) · Result (Neon's words, editable, Copy); Write with this ≈ $0.05 shows only once the meta prompt changed (the edited instructions go too), Swap again once the result changed; the bare Write again and the side column's small boxes are gone. The Swap step's prompt is on the stage behind Picture | Prompt, large and editable. Both in the video try's Swap ›, whose Meta prompt now shows the reel's own describe call (it showed the picture template). `swap/MetaPromptStep.tsx`; `docs/changes/2026-12-02-meta-prompt-step-mp1.md`.
## 2026-12-02 — CB5a · A carousel try shows its steps (the owner: "I can't see the process, can't know what the reference was even used, if it was used correctly"): beside the grid, the steps — To reproduce · Meta prompt · Prompts · Slides (· Grid meta prompt · Grid · Cut into 4) — each with its model and price; a step tapped shows what that call was sent (the pictures, named: Her picture, Her face, Her bust · grey; the whole prompt) and what came back (Gemini's answer in plain words), read from the run. In Prompts a slide's (or a grid's) prompt is editable: changed → Make this slide again ≈ $0.028 / Make this grid again ≈ $0.056 (one call, the same pictures); the newest made take goes in the slide's place, "↻ n" picks another. The bar shows her grey bust picture when the Grid is on (or says she has none). `docs/changes/2026-12-02-carousel-steps-cb5a.md`
## 2026-12-02 — LB1 · The Studio's output opens THE lightbox (the owner's rule: "Every time we wanna open a media fully, Lightbox"): in the Image and Video Studio a click (or Enter) on the output's media opens the shared lightbox — a plain try over the strip's tries (← →), a Character swap try over its step pictures, a video swap try over its keyframe, depth map, swap, cut-out and video, a Carousel tile over her picture and the made slides, a tool's result. The Carousel try's own focus view (‹ ›, dots) is gone; its grid, header and tile ring stay. A plain video plays on the stage as a muted preview (its controls are the lightbox's). No migration. `docs/changes/2026-12-02-studio-lightbox-lb1.md`.
## 2026-12-02 — CB5b · Carousel templates (the owner: "edit the template and do something else"; "the freedom to change the prompt / meta prompt"): the Carousel engine's positions are templates you can read and edit — the Studio's Templates dialog gains a **Carousels** filter (opened from the bar's Positions header, "Templates"): Now · Big · Moment · Pro · the Grid, each part's text with its slots highlighted and the model it goes to (Gemini 3.8 Flash reads, Nano Banana 2 1K / 4K makes). Edit makes your copy (it replaces the built-in in every carousel; Back to the original), New copies a position under a new name = **a new position** of your own (e.g. Pool, × 1–6 in the bar, read in the same one reading), Delete hides a built-in (Bring back) or sends your own to the Trash; an edited built-in has a blue dot in the bar. Nothing edited = the run exactly as before; edits ride the run as its optional `templates` input (version 4 kept). No migration. `docs/changes/2026-12-02-carousel-templates-cb5b.md`.
## 2026-12-02 — The tries' Next row is gone (the owner: "nobody will use this, so just remove it"): Use as a picture · Use in Carousel · Cut-out · Make a video with Wan 3.0 Prime no longer show under a model try, a Character swap try or a Carousel slide. The tools' own rows and Character swap's Swap again stay. `docs/changes/2026-12-02-next-row-removed.md`.
## 2026-12-02 — Character swap's Neon step is called **Meta prompt** (the owner: "it should just be prompt, or meta prompt"): the step list reads To reproduce · Depth map · Room only · Meta prompt · Swap, in the picture and video tries, the Engine menu pane, the change line and the outline titles. Words only; no prompt a model sees changed. `docs/changes/2026-12-02-swap-step-names.md`.
## 2026-12-02 — CB4 · The Carousel engine: his 2×2 Grid in; Angle, Spot and Prop out (the owner: "the Carousel engine's positions are exactly Now, Big, Moment, Pro + Grid"; "keep 1k only the 2x2 is 4k"): the bar's positions are Now · Big · Moment · Pro (1K, unchanged) and **Grid** — "Four new views of the same place, from one 4K picture", × 1–3 grids, four slides each; the default 4 × 2 + Grid × 1 = 12 slides (≈ $0.29). One grid = his template (`docs/carousel/C-grid-2x2.md`, byte for byte in `lib/carousel/grid.ts`): Gemini reads her picture once more, Nano Banana 2 makes one 2×2 picture at 4K with her picture, her face and her "Bust, clothes grey" extra (no bust → the Grid says so and is not sent), the media node's new `split` cuts it into four lossless PNGs (a plain crop, no resize). `builtin:carousel` version 4 (inputs `grid` default 0 and `bust`; `when` on both branches; outputs `grids` · `gridSlides`); the try shows "Grid 1 · 1/4" … after the styles' slides, the zip carries them; the 4K grid is the generations row. Angle / Spot / Prop stay in `lib/carousel` and the MCP. No migration. `docs/changes/2026-12-02-carousel-grid-cb4.md`.
## 2026-12-02 — CB3 · The finished carousel as pictures (the owner: "i dont like how the carousel results are presented, less text more visual"): the Carousel try's side column is gone; the try is a grid of her picture and the slides (3:4, 4 across, 3 on a phone), no words on a tile (each tile's title has its position and sentence); a slide being made is her picture ghosted, one not made an empty tile with a ×. A tap shows it big with ‹ ›, Instagram's dots, ← → and Esc (or the grid button) back; the Next row only there. The header: Try n · Carousel · her · when (· 3/8 while it runs), Download (the zip, unchanged) and Again. No migration. `docs/changes/2026-12-02-carousel-try-visual-cb3.md`.
## 2026-12-01 — CB2 · The Carousel engine is the Nano Banana carousel (the owner: "It was supposed to be Nanobanana 2.0 dev with my specific prompts"; "you just put in the picture you want … after the swap, you put that picture in the carousel, and then in the carousel you select different positions you want"; "For now, just put those that we had before"): the Image Studio's Carousel engine ("Her positions from one picture", ≈ $0.028 a slide) takes ONE picture of her (a Character swap result or one of hers), her face picture (★ by default, a tap picks another) and the positions (CR1's seven, Default · 4 × 2 = 8 slides); Generate (≈ $0.23 for 8; the dry run's rate) = ONE `builtin:carousel` run with CR1's inputs and the Studio's stamp; the try shows the slides in plan order ("Pro 2"), Download carousel (00-original + slide-01…, the originals) and Again. "Use in Carousel" on a Character swap try and any image try; Trending's "make it with her" for a post opens Character swap with its slides (swap first); History's Open in Studio opens a carousel run on the engine. CB1's swap per slide removed (its runs read as Character swap tries). No migration; the carousel prompts untouched. `docs/changes/2026-12-01-carousel-engine-cb2.md`.
## 2026-12-01 — CB1 · The Carousel engine (the owner: "i think we should move the carousel to a engine inside image studio" → "yeah lets just do that"): the Image Studio's Engine menu gains Carousel, right after Character swap ("Her, in a whole carousel", ≈ $0.11 a slide). The bar holds a carousel's slides in order (at most 20, "Slide i/n"); one press = one Character swap run per slide (the same recipe and route, no new paid step, no wording change), stamped as one set (`params.studio.carousel`); the strip tags them "S i/n"; a slide's try shows the set — its slides in order, Download carousel (one zip, slide-01.jpg…, the originals), Again with these slides. Trending's "make it with her" for a carousel opens it with the post's slides; `/studio/carousel` 307s to it. The Carousels tab is gone (Trending Hub · Studio · Media · Playground); the one-photo carousel maker (CR1) removed (the owner chose Drop it, 12-01 15:15Z); `builtin:carousel` runs stay readable in History. No migration. `docs/changes/2026-12-01-carousel-engine-cb1.md`.
## 2026-12-01 — Tutorials removed (the owner, 14:56Z: "ok remove tutorials too now"): the page, its Studio › Video menu row and its components are gone; `/tutorials` 307s to the Video Studio. The carousel recipe's data (`lib/tutorials/carouselSwap.ts`) stays for the Engine menu's example.
## 2026-12-01 — Character swap: while the bar holds several reels or pictures, a tap on a try only shows it and the bar keeps them all (one or none: the try's inputs come back, UR2).
## 2026-12-01 — BK1 · Character swap in bulk; Blueprints removed (the owner: "remove blueprint entirely and just use that engine but in like bulk mode … drop from the trending more videos and then it runs the char swap on all"; "same goes for char swap in image studio"): in both Studios Character swap's place takes up to 20 reels or pictures (every drop adds; each its own tile with ×; a "Drop more" tile with the count). Generate runs the same system workflow once per reel (or picture) per try, each its own try in the strip with its steps and buttons; the button says how many and the summed price ("Generate 6 ≈ $x"); a refused press stops the rest. The Video Studio's strip gains "Continue all (n) ≈ $x" for the tries waiting at the swap, and both strips "Show older" (?open= puts an older run in the strip). `/blueprints` is a 307 to the Video Studio on Character swap (its reels carried over); the Blueprints page, strip entry and batch routes are gone; Trending's and Saved's Select button is "Open in Character swap". No migration. `docs/changes/2026-12-01-character-swap-bulk-bk1.md`
## 2026-12-01 — The video Character swap try: Keep and Make it again are gone (the owner, 14:28Z: "whatever came out of the generation came out so the keep button is kinda useless", "make it again is kinda redundant"). A finished video has no Next row; a changed step makes it again (Make the video again for the motion prompt or quality, Swap again, Cut out again). The Keep route `/api/studio/swap/video/keep` and `videoKeep.ts` are removed; old kept marks are no longer shown. character-swap-video golden 122.
## 2026-12-01 — The Studio's title row and swap tries (the owner, 14:23Z): Upload is gone from the title row ("useless"; a file dropped on the bar still lands); the Output · Trending · Saved · Her photos · Templates switch spans the row ("a lot more width"), its tabs sharing it; a Character swap try (picture and video) loses its "Use again" button (a tap on the try puts its picture, her and the settings back). studio-source golden repinned.
## 2026-12-01 — Fix · The Video Studio's Character swap no longer needs an Expressions picture (the owner: "im getting that my models have no expression pictures yet??"): Wan's @Image3 is her Expressions picture, else her Faces sheet (the 2×2 her reference set makes, the rule Blueprints had), else her face; a small note under the tick box says which goes in its place. No wording change (the video prompt is the approved one). `src/lib/characterSwap/video.ts` expressionsOf · character-swap-video golden 124.
## 2026-12-01 — Fix · Blueprints and the Studio's Character swap (picture and reel) could not run: the run route checked their system outlines against the models' exact fields, which their recipes fill at run time, and refused every press ("The workflow is not valid — 5 problems"). A system outline is now checked as written; the refusal says the problems themselves (the first three, then how many more); a refused swap press no longer leaves a try "generating". Nothing was ever charged by a refused press. `docs/changes/2026-12-01-system-runs-fix.md`.
## 2026-12-01 — DT1 · The Draw tool, and the Edit page removed (Bartolic, 13:04Z: "put the image in and draw on it with different shapes … then just save it as output"; 13:21Z: "remove the old one completely and just make the draw … the draw should be like a pen … the circle should be selectable, should be movable"): a fifth tool in the Image Studio's Engine menu, Draw — "Shapes and marks on a picture", Free. The bar takes a picture (a drop, + on a tile, a try, Upload; a reel opens the frame picker), then a drawing surface as big as the bar allows (Move, Box, Circle, Arrow, Pen, Text, a picture on top, any colour, three widths, Undo · Redo · Clear). The pen draws a smooth curve, its width from a stylus's pressure; every mark is an object: picked (with Move, or right after a shape is made), dragged, resized by its corners or an arrow's ends, removed with Delete or its ×. Save · Free uploads the marked picture at full size and adds a try to Your tries (kept in the browser like Keyframe's frames) with its Next row: Use in Character swap, Use as a picture, Cut-out, Depth map, Make a video, Draw on it again. The picture and the marks in progress are kept with the Studio's work. The Edit page and its tab are gone: `/edit` goes to the Image Studio with Draw picked (`?tool=draw`), an old Edit try opens in the Image Studio ("Open in Studio"); the Studio menu's Image part is one row. `npm run draw:golden` replaces edit:golden. No migration. `docs/changes/2026-12-01-draw-tool-dt1.md`.
## 2026-12-01 — CSW9 · Character swap's bar: her face, bust and body carry no tag (the owner: "a useless tag"); an ⓘ after Match explains Body and Pose on hover, focus or tap, in the owner's words (Body: the original woman cut out, only her own body seen, the pose can drift a little; Pose: the full outline, pose and framing exact, her body can end up matching the original woman's). `SettingHelp` exports `HelpTip`. No migration. `docs/changes/2026-12-01-character-swap-csw9.md`.
## 2026-12-01 — ST1 · The Trending Hub in the Studio (Bartolic: "I should be able to see all of the 10 slides here" · "browse the Trending hub there in full capabilities"): the Studio's right side, source Trending, is the Hub itself (`TrendingHub`, embedded) — Trending with Reels | Carousels, Profiles, Account types, a profile's library, every filter, the character pick and the counts. A carousel is its slides, a tile each (and a library's Posts, in the Studio); every tile drags into the bar or takes +, a slide as itself ("Slide 3 of 10"); the lightbox gets Put in the bar; Select mode gets Put N in the bar (all of them where the place holds many, else the first). The query is kept with the Studio's view (`KeptView.trq`), not the URL; the Image Studio opens on Carousels, the Video Studio on Reels. `/trending` unchanged. No migration. `docs/changes/2026-12-01-studio-trending-st1.md`.
## 2026-12-01 — NV3 · The strip: Trending Hub · Studio · Carousels · Media · Playground (Bartolic): Create is renamed Studio and lists Image and Video (Edit beside Image, Blueprints and Tutorials beside Video); Carousels is its own tab; All generations (the Feed) moves into Media after History. No migration. `docs/changes/2026-12-01-nav-trending-first-nv2.md`.
## 2026-12-01 — The Engine menu: the models before the tools again (the owner, 12:57Z: "put the models before the tools … It was not a good idea to put tools first"). Custom, then Favourites / Featured / All models (or the short list, or a search's models), then Tools. CSW6's tools-first is undone. The four looks seeded for Aria, Aria v2, Isa, Elena and Katzu leave out "with a middle parting" (#91; written 12:30Z on the owner's word). `docs/changes/2026-12-01-character-swap-csw6.md` (the follow-ups).
## 2026-12-01 — NV2 · Trending Hub first; the Feed is "All generations", last (Bartolic): the strip reads Trending Hub · Create · Media · Playground · All generations and the app opens on the Trending Hub (`/`, sign-ins, the logo). The Feed no longer shows paused runs (the 65 reel runs of 11-30 stopped at their cut-out showed as "Waiting for your review" forever); History calls a paused run "Paused", not "Running". Trash lists references (name, id, day) and shows the pictures only on "Show media". No migration. `docs/changes/2026-12-01-nav-trending-first-nv2.md`.
## 2026-12-01 — CSW8 · Character swap's bar is the plain model's pictures panel (Bartolic: "the first design is better … it should be changeable for specific reels"): the picture (or the reel, ▶ and its length) then her face, bust and body in the same 4-across grid as a plain model's bar; each of her three is picked again in Her photos, replaced by a drop on its tile, or taken out, for this bar only (↶ puts hers back); a missing one is a dashed tile named for it. A reel put where only pictures go (a picture-only model, Character swap's picture, Cut-out, Depth map) opens the frame picker on it — the Keyframe tool's player, "Use this frame · Free" — and a Frame tag opens it again in place (no more switch to the Keyframe engine). No migration. `docs/changes/2026-12-01-character-swap-csw8.md`.
## 2026-12-01 — CSW7 · Her pictures follow her; the Studio's work is kept (the Character swap build, slice 7; two items Bartolic parked "for after the redesign"): switching the character in the Image or Video Studio replaces every picture of the previous character's in the bar (and in Cut-out's, Depth map's and Neon's inputs) with the new character's of the same slot — else the same kind (face, bust, body, expressions; ★ first), a sheet by its key, an extra by its label — in the same place with the same tick; frames, uploads, tries and depth maps stay; a picture with no match is taken out and named ("Elena has no Expressions picture: it was taken out."). A picture of hers now carries its origin (`StudioPic.her`, from Her photos; an older one is found by its file). Leaving the Studio (Feed → Back) or a hard reload puts the bar back exactly: the draft, the tools' inputs and Neon's draft are now kept per account (a key from before taken over once), and the view is kept too — the try on show, the right side's source with its filter and scroll place, the bar's scroll, the tries' template filter, her three for Character swap, Keyframe's playhead. No migration. `docs/changes/2026-12-01-character-swap-csw7.md`.
## 2026-12-01 — CSW3 · The tools as engines, a plain model's bar, the Template menus (the Character swap handoff, slice 3; branch, not merged): Keyframe, Cut-out, Depth map and Prompt (Neon) are pickable in the Image Studio's Engine menu (no "Soon"); the bar asks for what the tool needs and the foot holds its one black button (Take this frame · Free, Cut out · $0.02, Make the depth map · $0.002, Write · ≈ $0.05); every output is a try in Your tries, numbered with the rest, with its Next row (Use in Character swap, Use as a picture, Use as the prompt — Neon's words in the template's `{{neon}}` place, marked, ⌘Z undoes — Depth map, Cut-out, Make a video). A plain model's bar: the pictures grid (4 across, ticks, drag to reorder, "4 of 10", Clear), the Template menu as wide as the bar, the prompt with @img1 chips, the settings as open rows. Character swap's try: a Template menu on Neon's paragraph and on the prompt. Keyframe tries live in the browser; the others are helper runs, now in Your tries. With CSW2: each tool's place is a bar place (a drag or + lands there), a finished tool try drags into the bar, and a "Frame …" tag on Character swap's picture picks another frame (Keyframe on its reel). No migration. `docs/changes/2026-12-01-character-swap-csw3.md`.
## 2026-12-01 — CSW4 · Character swap in the Video Studio (the Character swap handoff, slice 4): an engine of its own, "Her, in your reel" ≈ $1.60 an 11 s reel; the bar is the reel's place (CSW2's contract: `reelAccepts`, a picture refused) + her three, Quality 480p | 720p, the tick box "Stop at the swap to check" (kept per person; ticked ≈ $0.18, unticked the whole reel), Tries, Generate. One recipe `character-swap-video` from the reel recipe's pieces: keyframe → swap → cut-out → the gate → motion prompt → Wan 3.0 Prime; every step can be given back, so a change runs only what follows it. The try: stopped at the swap (screen 05: the cut-out on the checkerboard, Cut out with Bria / Midjourney, Make the video continues the run), Swap › its four steps, the video done (screen 09, the black Keep = a mark on the run's stamp), running and failed by README 9. No migration. `docs/changes/2026-12-01-character-swap-csw4.md`.
## 2026-12-01 — CSW6 · The Prompt tool (the owner, 11:44Z; same branch as CSW6, not merged): the tool "Prompt (Neon)" is now "Prompt" everywhere it is shown (the model line still says Gemini 4 Neon), and the Engine menu lists Tools right after Custom, before Favourites / Featured / All models. The five slice-2 built-in templates are gone: an account's saved copy of one is read as hidden (the row stays), and the account's own templates stay. There is one built-in, "Swap · Body match": template B's Neon call made by the recipe's own `neonFields` (A's system prompt + BODY, the picture, her bust, her body, the user message, max_tokens 12000, temperature 1), sent as that call and not as one flattened text; the model and the asked text can be changed. A template declares its inputs in order, shown as a list under the Template menu (the picture from the bar, her bust and body from the character by `herThree`). A missing one shows "Needed" and Write stays off with the reason. `docs/changes/2026-12-01-character-swap-csw6.md` ("The Prompt tool").
## 2026-12-01 — CSW6 · Character swap: Match Body · Pose and her look (the owner's two carousel templates, copied to `docs/character-swap/`; branch, not merged): the bar gains a Match row, Body (template B, the default) or Pose (template A). It is kept in the draft, restored by Use again, stamped on the run and priced (Body $0.11 / $0.17 / $0.27, Pose $0.11 / $0.16 / $0.27 for 1 / 2 / 4 tries). Body runs SAM 3, then makes a room-only depth map on the worker: the media node's new `room` op, a pure push-pull fill (`lib/characterSwap/roomDepth.ts`) that takes her out of the depth map; the mask and the map are stored as step outputs. Neon sees the picture, her bust and her body under A's system prompt + BODY. Seedream 5.5 Edit gets [room map, face, bust, body] as PNG. Pose follows A with the full depth map. Both templates' texts are byte for byte from the .md files, checked by the golden; they replace slice 1's reel wording (the reels themselves are unchanged). The try gains a Room only step with "Made from", and Neon's row shows the match, what it saw and its instructions. Her look is stored in `characters.settings.look` (no migration) and edited in a new Her look section on her page. A character without one uses Aria's, and the try says "(Aria's look: set hers on her page)". `scripts/seed-character-looks.mts` (dry run; `--apply`) seeds Aria, Isa, Elena and Katzu. `docs/changes/2026-12-01-character-swap-csw6.md`.
## 2026-12-01 — CSW2 · The Studio's right side shows Output or a source (the Character swap handoff, slice 2): the switch Output · Trending · Saved · Her photos · Templates and Upload in the title row; Trending (the Hub's data: Reels | Carousels with counts, Newest · To do · Done, flush 9:16 tiles 6 across), Saved, her photos and templates as a feed in Output's place; a tile drags into the bar (it lifts; every place that takes it says "Drop it here") or + puts it there; a reel or a carousel where one picture goes gives its cover frame ("Frame 0:00.00") or its slide ("Slide 1 of 7"); one place contract for every engine (`lib/studio/source.ts`, `useBarPlace`); her three pictures swap for this bar from Her photos; Generate brings Output back; the left column's Add pictures tabs are gone. No migration. `docs/changes/2026-12-01-character-swap-csw2.md`.
## 2026-12-01 — CSW1 · Character swap in the Image Studio (the Character swap handoff, slice 1; PR, not merged): Character swap is an engine — the Engine menu (today's look, Bartolic) gains Custom (Character swap, the app's mark) and Tools (Keyframe, Cut-out, Depth map, Prompt (Neon), "Soon"); its bar is the picture's place + her face, bust and body, Settings (Quality, Shape), Tries 1 · 2 · 4, Generate ≈ $0.11 / $0.16 / $0.27. One press = one run of the system workflow `character-swap` (depth map, Neon's paragraph, a Seedream 5.5 Edit swap per try; `POST /api/studio/swap`); each try shows its four steps, a changed paragraph or prompt runs Swap again $0.054 as a new try (nothing paid twice), Write again ≈ $0.05. The bar lost its numbered headings and the @ line; Your tries is 172 high. No migration. `docs/changes/2026-12-01-character-swap-csw1.md`.
## 2026-12-01 — CSW5 · Blueprints: the video recipe on many reels (the character-swap handoff, README 13): `/blueprints` is the Blueprints page (the old test page is gone). New batch: the bar with Character swap, her, the reels (dragged or + from Trending / Saved, ticked several at once), her three pictures, Quality, Generate N ≈ $X — every reel runs to its cut-out and waits. The run: bands Keyframe · Swap · Cut-out · Video, a column per reel, Neon's paragraph and Depth map as chips, ticks and OK all at the cut-outs, Make N videos for the ticked ones. The magnifying glass on a tile or a band brings the bar out: Swap again / Cut out again for one reel or all (only those steps run again, the rest answers from the run), Take this frame for Reel n (free); a band made before the one above it changed dims and offers to run again. CS4's batch code brought back from `8fbb355`, one check instead of two; `rerunItems` beside `continueItems`. No migration. `docs/changes/2026-12-01-blueprints-csw5.md`.
## 2026-12-01 — SR · the one-Studio redesign rolled back (Bartolic: "The previous design was better … For now, just bring back everything"): the code is again `71cccca` (before #81) plus Trending's whole carousels (TC1, #83) and Tutorials (TU1, #80, now in Create › Video, its By-hand lines naming the previous design's places). Live again: the previous Image Studio and Video Studio, the two-part Create menu, the Blueprints test page at /blueprints. Kept aside: the redesign (helper box, its tools and templates, Blueprint mode) at `8fbb355` on main, and the unmerged Trending-in-Studio switch as a patch in project files. Data it wrote stays, unread. `docs/changes/2026-12-01-studio-rollback.md`.
## 2026-12-01 — CS2b · Create · Studio, the helper's Templates: the default templates can be deleted (Bartolic: "i cant delete the default templates"). Every template has Delete beside Edit (and in its form): one of your own goes to the Trash as before; a default (or your edited copy of it) is hidden for the account, and "Deleted defaults" at the end of the list brings it back as it was. Kept in the same rows (`workflow_presets` "studio:helper", `values.hidden` on the default's row; a marker row `{ builtin, hidden, text: "" }` when there is no copy). No migration. `lib/studio/helper.ts` `hiddenBuiltins`, `lib/studio/helperTemplates.ts` `hideBuiltin` / `restoreBuiltin`, the route's `DELETE ?builtin=` and `PATCH { builtin, hidden: false }`; studio-play golden 117/117.
## 2026-12-01 — CS4c · Create · Studio, Blueprint mode: her pictures (Bartolic: a batch for Katzu refused to start, "Katzu has no expressions picture … Nothing was run"; "this should be more clear to me"). A batch now starts with whatever pictures she has; each press asks only for the pictures its steps send (Frame none, Swap her face + body, Video her face + expressions), and refuses with what is missing, where it is needed and what to do. Her expressions picture is her Expressions picture (the one for Wan first), else her Faces template (the 2×2 her reference set makes). The page shows her pictures under the character pick and at the top of a started batch (thumbs, which step sends each, "missing" in red with "Add on her page"), and a row's Run says "Needs her expressions picture" instead of failing. `src/lib/blueprintMode/pictures.ts` (new, pure; the page and the server read it), `server.ts` `ensurePictures` at each press; blueprint-mode golden 30/30.
## 2026-12-01 — CS4b · Create · Studio: the model column's Shape row (Bartolic's report on the live Studio, Nano Banana 2.1 · References): with "+N" open, every shape was squeezed onto one 28 px line and the labels ran over each other. The tiles are now a grid of equal cells (≥ 34 px) that wraps onto more lines; folded it is still one line (3 + the chosen one + "+N"). The model's name takes up to two lines instead of an ellipsis. CSS only (`studio/create/create.css`); walk at 1440 light and 1280 dark, folded and open.
## 2026-12-01 — CS4 · Create · Studio: Blueprint mode (handoff 9a–9d; Bartolic: "implement that too instead of old blueprint mode"; PR, not merged): the Studio's third tab, Image | Video | Blueprint (`/studio/blueprint`). One blueprint on many reels with one character = a batch (the engine's batch run: a child per reel, each pausing after the step you check). The page is the blueprint: the Reels row (+ from Trending, Saved, upload; drag to reorder; the character pick), a row per step you check with a 9:16 tile per reel in the same column every row (ticks = the OK, OK all, "8 of 10 OK"), chips for the steps that run by themselves, slim dashed lines for steps not reached, and one black "Run for N · $X" on the next step (nothing paid without it). First blueprint: the approved reel recipe for any character (Frame → Swap → Cut-out → Video). Trending's and Saved's "Open in Blueprints" hand their reels to it; the old /blueprints test page is gone (the address leads here). Slice 5: the lightbox as the check, the magnifying glass, the Blueprints dialog. `docs/changes/2026-12-01-blueprint-mode.md`.
## 2026-12-01 — CS3 · Create · Studio: Keyframe, Cut-out and Depth in the helper box (handoff 4b–4d; PR, not merged): the box is Prompt · Keyframe · Cut-out · Depth. Keyframe: a reel big (144×256), the time to a tenth, frame steps (← / →), the filmstrip with its playhead; Take this frame = a full-size still from our server (free) into a tray of 54×96 stills; + puts one in the composer. Cut-out (Bria RMBG 2.0 default, Midjourney V8.2) and Depth (Depth Anything V2): the picture in beside what came out, green Ready, + to the composer, the button with its price; each run a one-step Atlas run in History, outside the feed, reopened in its tool. BiRefNet ("our server, free") is not built: it needs a new worker task, Bartolic to decide. `docs/changes/2026-12-01-helper-tools.md`.
## 2026-12-01 — CS2 · Create · Studio: the helper box, its Prompt tool and Templates (Bartolic: "where is the helper box on the left? … we will be adding more tools"; PR, not merged): left of the composer, a box of tools (one list, `HELPER_TOOLS`; a tool = one entry), 448 px open, 196 px folded. Prompt: a model chip (Gemini 4 Neon, Gemini 3.8 Flash, Grok 4.7, All models; what each takes as icons), its own numbered pictures and reels, the template in full with @1 / her look / your note as chips, Write the prompt with its price on your OpenRouter key, Ready · Copy · Write again (never pasted for you); a call is a one-step run in History, outside the feed. Templates dialog: five built-ins in the reel recipe's words (byte for byte), what each needs, examples of use, New / Edit (an edited built-in is your copy). Next: 3 Keyframe / Cut-out / Depth; 4–5 Blueprint mode replaces the old /blueprints page. `docs/changes/2026-12-01-helper-box.md`.
## 2026-12-01 — CS1 · Create · Studio: one Studio for pictures and videos (Bartolic, on the designer's handoff; PR, not merged): Image | Video on one page, your results above (Feed's grid and lightbox, "Use these inputs"), a docked composer below — a pictures grid (ticks, drag to reorder, img1 / vid1 per kind), the prompt with tag chips and an @ menu, the model column (engine, compact settings, How many, Generate with its price). Tags are written each model's way at send time (`src/lib/studio/tags.ts`). Create menu = Studio · Edit · Carousel · Blueprints. Slice 1 of 3 (2: the helper box Prompt + Templates; 3: Keyframe, Cut-out, Depth). `docs/changes/2026-12-01-create-studio.md`.
## 2026-11-30 — AR2 · The engine-picks tile (auto / adaptive) is always first, then "Picture 1", then the defined order (Adam; agency agent; committed locally, not pushed): Video Studio reads adaptive, 9:16, 3:4, 1:1, 16:9, then the rest; the start shape stays 3:4 pictures / 9:16 videos; same order in Edit, Blueprints and the Playground. `docs/changes/2026-11-30-ar2-adaptive-first.md`.
## 2026-11-30 — PR3b · The 10 run-quoted videos show a list figure (Adam; agency agent; committed locally, not pushed): Vega Video ×6, MiniMax H3 Max / Fast / Developer and Bach 1.0 Pro read "from $X/s" or "≈$X–Y/s" from the raw per-second block and the catalog's base price, kept as price rows; the daily price task reads the free catalog too. `docs/changes/2026-11-30-pr3b-run-quoted-prices.md`.
## 2026-11-30 — PR3 · Every version in the Studio engine pickers shows a price chip (Adam; agency agent; committed locally, not pushed): FLUX.2 Flex Edit "from $0.05/MP" from the list's own headline; `npm run price:golden` checks no listed version is left without one. `docs/changes/2026-11-30-pr3-price-on-every-version.md`.
## 2026-11-30 — DU1 · Duration menu scrolls; "Auto" duration = the reference video's length (Adam; agency agent; committed locally, not pushed): a scroll inside any Settings menu (Studios, Playground) scrolls the list and keeps it open, a page scroll still closes it; with @Video1 attached the Video Studio's Duration offers "Auto · N s" (nearest allowed length, tie → longer), the starting value until a length is picked by hand; the resolved number is sent and priced; Smart (−1) is named "Smart". `docs/changes/2026-11-30-du1-duration-auto.md`.
## 2026-11-30 — FM2 · Wan 2.7 / 2.7 Pro image-edit offer the format tiles + 1K / 2K in the Image Studio, sent as "W*H" (Adam; agency agent; committed locally, not pushed): the FM1-test switch becomes the normal behaviour after a real run (wan-2.7-pro image-edit, 1536*2720 → a 1536×2720 picture); the "Format follows picture 1" note and the localStorage flag are gone. Playground unchanged. `docs/changes/2026-11-30-fm2-wan27-format.md`.
## 2026-11-30 — FM1 · Every Image Studio model offers a format and a size (Adam; agency agent; committed locally, not pushed): a free-text size ("W*H": Flux 2 Pro / Flex, MiniMax H3, Qwen Image 3.0 / 3.0 Pro / 2.0, Seedream 4, Kontext dev LoRA) becomes the Studio's format tiles + 1K / 2K / 4K, each pair computed inside the schema's own rules (default 3:4 at the top class); Wan 2.7 / 2.7 Pro image-edit get a "Format follows picture 1" note; a test switch (`rs.studio.wan27fmt`) tries W*H on Wan 2.7. Playground unchanged. `docs/changes/2026-11-30-fm1-format-everywhere.md`.
## 2026-11-30 — ST1 · The Studios show only what Higgsfield shows, the rest at max quality (Adam; agency agent; committed locally, not pushed): Image Studio = shape + resolution class; Video Studio = resolution, length (Smart), shape, sound. Every other setting is set at send time by one rule table (`studioAuto`, `src/lib/studio/play.ts`): quality ladders to the top when the schema says it improves the result (GPT Image 2 high, GPT Image 2.6 max, Nano Banana thinking high, Wan 2.7 image thinking on, Seedance 2.0 bitrate high; Wan 3.0's file-reading thinking kept), one picture per request, a random seed, no watermark, PNG pictures, the rest as before. Saved values for hidden settings are ignored, never rewritten. Carousel, Playground, Edit, Blueprints unchanged. `docs/changes/2026-11-30-st1-studio-simple-settings.md`.
## 2026-11-30 — HP1 · Every Playground setting explains itself (Adam; agency agent; committed locally, not pushed): each setting's label in the Playground has a dotted underline and a tip in everyday words — on hover, keyboard focus and tap on phones — from a glossary of 62 entries + 37 aliases (`src/lib/models/settingHelp.ts`; seed, n, thinking, prompt expansion, guidance, resolution, duration, sound …), else the schema's own description; every name on 3+ saved schemas is covered (53/53). Studios unchanged. `docs/changes/2026-11-30-hp1-setting-help.md`.
## 2026-11-30 — SZ1c · The Playground offers every size option (Adam: "the Playground must be very close to Atlas"; agency agent; committed locally, not pushed): SZ1b (one true option per class, no upscale) stays the Studios' rule (Image / Video Studio, Edit, Blueprints); the Playground offers every option of the schema — in-between sizes, every upscale (`-sr` / `-esr` / `& 60fps`), MiniMax 720P and 768P — and sends exactly the one picked. Labels stay SZ1's classes with a small detail where needed: upscales `1080p upscale` + `SR` / `ESR` / `ESR 60fps`, twins their pixels (`2K` `2048²` / `2K` `1536²`, `2K` `1728×2304`) or the model's own name (`720p` `720P` / `720p` `768P`). One `mode: "studio" | "playground"` argument on the size helpers, `"studio"` the default. `docs/changes/2026-11-30-sz1c-playground-all-options.md`.
## 2026-11-30 — SZ1b · One size per class, the true one (Adam: "garde le vrai 2K"; agency agent; committed locally, not pushed): no "+" anywhere — when several options of one shape fall in one class only the true one is offered (pictures nearest 1024² / 2048² / 4096² in MP, log scale; videos the largest of the class), so Seedream 5.5 Edit reads `2K · 1K` (2K = 2048²) and MiniMax keeps 768P (read "720p", tip "768P · 1366×768"), hides 720P; no upscale option (`-sr` / `-esr`) among a model's resolutions (Adam: "do it like Higgsfield" — Wan 3.0, Seedance 2.0 / 2.5, Kling 4.0, MiniMax H3 keep only native ones; a dedicated upscaler keeps its options); a saved / default value on a hidden size shows, selects and is sent as the kept one (an upscale → the native one of its class, else the highest); stored data unchanged; flat lists of several shapes unchanged. `docs/changes/2026-11-30-sz1b-one-per-class.md`.
## 2026-11-30 — SZ1 · Classic resolution names only (Adam; agency agent; committed locally, not pushed): every size a person reads is a class — pictures 1K / 2K / 4K by megapixels (≤ 2 / ≤ 5 / ≤ 20 MP), videos 480p / 720p / 1080p / 1440p / 4K by the 16:9 height of the pixel count — in the Studio's Size row and tips, every size / resolution select, the Settings summary, the engine-menu chips, price tier words, the Feed Output row, History's Size rows; two of one class read "2K · 2K+" (one shape) or "1K · 1:1 / 1K · 4:3" (a flat list); pixels and the model's own name only in the tooltip; values sent unchanged. `src/lib/models/sizeClass.ts`, `npm run size:golden` (every snapshot model). `docs/changes/2026-11-30-sz1-size-classes.md`.
## 2026-11-29 — EV5 · "Show all models" in the Studio engine menu (Bartolic): every seat opens on the team favourites (the owners' ★) plus the engine in use; a switch in the panel's foot, off by default, shows the full menu; only owners star; nothing starred → the full menu. Replaces EV4's owner-only Manager view toggle. `docs/changes/2026-11-29-ev5-show-all-toggle.md`.
## 2026-11-29 — EV4 · Manager view of the Studio engine menu (Bartolic): managers see only the team favourites (the owners' ★) as one list, plus the engine in use when it is not one; nothing starred → the full menu; owners keep the full menu and get a toggle (All models · Manager view). Playground unchanged. `docs/changes/2026-11-29-ev4-manager-view.md`.
## 2026-11-29 — EV3 · No automatic "Recommended" label in the engine menu (Bartolic): the tag is gone; the owner's ★ (team favourites) is the only mark and is what a model's click picks; without a ★ the click falls back to EV1's rule, unlabelled. `docs/changes/2026-11-29-ev3-no-recommended-label.md`.
## 2026-11-29 — CP1 · Carousel sends every slide at once (Bartolic: "it needs to run all of them at once"): the built-in's edit step went from 4 at a time to all of the set's slides together; a map step may now run up to 50 items at once (a batch stays at 8). `docs/changes/2026-11-29-carousel-parallel.md`.
## 2026-11-30 — PR2b · "Per image" prices listed per megapixel, in the Studio engine menu (agency agent; committed locally, not pushed): an image version whose tiers the price list marks "/MP" but labels "Per image, 1K / 2K / 4K" reads them as a flat price per image (the unit is mislabelled), always "≈", the reading named in the tooltip; GPT Image 2.5 Flare / Sunburst Dev read `≈$0.03–0.08/image` (variant rows included). Per-image tiers still win; every other /MP tier and per-token units stay out. `docs/changes/2026-11-30-pr2b-per-mp-prices.md`
## 2026-11-29 — CR1d · Carousel step 2 is just the photo (Bartolic): the Trending · My results · Upload tabs and the grid are gone; the chosen photo's card stays, Upload and Library swap it from the step's head, a drop still works. `docs/changes/2026-11-29-carousel-redesign.md`.
## 2026-11-29 — EV2 · Team favourites in the Studio engine menu (Bartolic): the ★ is the team's favourites (the Playground's list, one per account), shown first in Image and Video Studio's engine menu as "Favourites"; only owners can star or unstar (the API answers 403 for the others, who see the filled ★); a model's click picks the variant in use, else its favourite, else the recommended one; the rule's pick is now a "Recommended" tag. `docs/changes/2026-11-29-ev2-team-favourites.md`.
## 2026-11-29 — EV1 · The Studio engine menu shows each model once (Bartolic): in Image Studio and Video Studio a family lists each model once ("Nano Banana 2.1", not four rows); a click picks its ★ variant (the best quality for the lowest price: a daily pick, else the Dev build where it matches the plain one — Nano Banana, GPT Image 2, Grok Image 2.0 — else the plain build; Edit first); its variants (Edit, References, Dev builds) open in a third column on desktop and in place of the list on the phone; Search lists every variant, ★ marked; families read "N models". All variants stay pickable; quality settings unchanged. `docs/changes/2026-11-29-ev1-engine-variants.md`.
## 2026-11-29 — PR2 · Prices in the Studio's engine menu (agency agent; committed locally, not pushed): in Image Studio and Video Studio each version row of the engine picker ends with a muted price chip read from its own catalog price tiers — video per second (`$0.061–0.25/s`, `≈$0.14–1.23/s` when estimated, per video when billed so), images per image (`$0.034/image`, per run when billed so); range = every tier (resolution, sound, search…), video upscale tiers named in the tooltip, extras on top → `from $X`; no per-unit price → no chip. `docs/changes/2026-11-29-pr2-engine-prices.md`.
## 2026-11-29 — SL1c · Studio: drag step ③ taller (agency agent; committed locally, not pushed): in Image Studio and Video Studio a grab bar on step 3's top edge makes it taller or shorter; the extra goes to the prompt box (Settings, Tries and Generate stay at the foot), from today's size up to the step's top at the middle of the window; double-click = default, ↑ ↓ = 24 px; kept per person and per Studio (localStorage), clamped when the window resizes; the box's own corner grip is gone; no bar on the phone. `docs/changes/2026-11-29-studio-a4-layout.md`
## 2026-11-29 — SL1b · Try panel: Use again, the engine and the pictures on top, the prompt scrolls (agency agent; committed locally, not pushed): in Image Studio and Video Studio the try's side panel reads Use again (full width, still a quiet button), "Engine · character", the "Sent with it" thumbnails, then the Prompt, which takes the height left and scrolls inside its own box (a Copy button beside its label). The panel never grows past the picture; on the phone it sits under the picture in the same order, the prompt box capped at min(220 px, 32 vh). Adam: with a long prompt the pictures, the engine and Use again were out of view. `docs/changes/2026-11-29-studio-a4-layout.md` (SL1b).
## 2026-11-29 — FT1 · Feed tiles show who made it and when (agency agent; committed locally, not pushed): in team mode a finished Feed output wears Saved's small white tag bottom-left — the name and the day ("adam · 26 Nov", tooltip "By adam · 26 Nov"), the same values as the opened item's By row (starterOf + the team seed's names; no new query, no migration), Saved's component (`ui/TileTag.tsx`, now shared) without its bookmark. Pictures and videos: on a video the tag shares the length's line when both fit, else sits just above it; hidden on a tile under 84 px (the smallest sizes). The details panel is unchanged. `docs/changes/2026-11-29-feed-tags.md`.
## 2026-11-29 — AR1 · Aspect ratio tips + most-used first (agency agent; committed locally, not pushed): the aspect-ratio picker (ShapePicker — Image Studio, Video Studio, Edit, Playground, Blueprints) shows the most-used shapes first (pictures 3:4, 9:16, 4:5, 1:1, 2:3, auto; videos 9:16, 3:4, 1:1, 16:9, auto; then the rest), a hover tip on each tile with the ratio and its use (mouse / keyboard only; a tap still selects on the first touch), and Image / Video Studio start an unset shape on 3:4 / 9:16 when the engine has it (a hand-set, template or try value is never replaced). `docs/changes/2026-11-29-aspect-ratio-tips.md`; no migration.
## 2026-11-29 — PG1 · The Playground by family, two views (agency agent; committed locally, not pushed): the models list is grouped by family, newest version first — A · Families list (one row per family: mark, "maker · N versions", Newest + price + date, kinds; opens in place to its versions with Try) or B · Family sections (4 cards + "+N Show all"), switched on the title row beside Search and kept on the device; Featured (`PLAYGROUND_FEATURED`: Seedance, Wan, Nano Banana, GPT Image, Seedream, Kling) on top, filters / search / favourites / language models / RunPod kept. Each model shows its date — Atlas "Added" (`src/lib/models/added.json`, the earliest Last-Modified of its files; `models:sync` dates new ones), OpenRouter "Released" — and "New" under 14 days. The grid / list corner control and the tile pictures went. `docs/changes/2026-11-29-playground-families.md`
## 2026-11-29 — SL1 · Studio layout A4, Image Studio + Video Studio (agency agent; committed locally, not pushed): three numbered steps on the left — 1 Engine and character (the engine picker + a Character menu with search, faces, ✓ and "Nobody", in place of the chips), 2 Pictures / Media (the "Sent with the prompt" tray first, then "Add pictures" tabs Her photos · Templates · Trending · Upload over one grid; Saved, Characters, Library, My results stay behind the tray's + slot), 3 Prompt pinned (Template menu, prompt, folded Settings, Tries + Generate). The try shows at its true ratio, with a side panel: the prompt used, "Sent with it", engine · character, and "Use again" (the strip's restore: engine, character, pictures, prompt, settings; nothing sent). Phone: the try first, the panel under it, step 3 pinned. `docs/changes/2026-11-29-studio-a4-layout.md`.
## 2026-11-29 — TE2 · Image Studio: templates by engine; video templates stay in Video Studio (agency agent): a template knows its Studio (`values.kind` = "image" | "video"; no migration); a kind-less one (before TE2) tagged with engines is video, untagged = both. Image Studio's Template menu shows "For <Engine> · n" (image templates of the current family + the untagged, the character's first), then a collapsed "Other engines · n" (other image families, still pickable); video templates never in Image Studio or Edit, image ones never in Video Studio. A new save is stamped with the Studio's kind and engine; the pencil edits the kind's families; /studio/templates shows Image / Video and a "Studio" chip row. "Elena video swap WAN 3.0" backfilled to video. `docs/changes/2026-11-29-image-templates-by-engine.md`.
## 2026-11-29 — SC1 · Carousel scene styles: Angle (another camera position), Spot (another place in the same room) and Prop (something from the scene), next to Now · Big · Moment · Pro; a scene slide always sends her face; off by default. `docs/changes/2026-11-29-carousel-scene-styles.md`.

## 2026-11-29 — CR1c · The Carousel in the Studio's numbered steps (A4, as Image and Video Studio): 1 Character card + the fixed engine and her face, 2 the photo card then Trending · My results · Upload over one grid, 3 the slide styles pinned with Run. `docs/changes/2026-11-29-carousel-redesign.md`.

## 2026-11-29 — CR1b · A cleaner Carousel: no engine box in the bar; Character first; the photo and Trending's 12 newest posts in one row (a tap uses a post, Browse all opens the picker on Trending); the slide styles as a 2 × 2 grid of cards; a short count line at the foot. `docs/changes/2026-11-29-carousel-redesign.md`.

## 2026-11-29 — CR1 · The Carousel looks like the Image Studio: the title bar with its engine (Nano Banana 2, poses by Gemini 3.8 Flash), the photo, her and her face, the four slide styles as rows with Run and the price at the foot on the left, the output card with the big slide, the strip, the actions and the pose on the right, this session's sets under it; the phone is the same page in one column (no more tabs). Behaviour unchanged. `docs/changes/2026-11-29-carousel-redesign.md`.
## 2026-11-29 — IP1c · Image Studio: Nano Banana Pro in release order, Seedream names without "v" (agency agent): an unnumbered version takes an explicit rank, so Nano Banana reads 2.1 → 2 → 2 Lite (and their Dev builds) → Pro (Dev, Ultra) → the first Nano Banana; Seedream's versions read "Seedream 5.0 Lite", "Seedream 4.7" like its daily labels. Seedream, GPT Image and Grok Imagine need no rank. All models' order, Search and Video Studio unchanged. `docs/changes/2026-11-29-image-model-picker.md`.
## 2026-11-29 — IP1b · Image Studio: every family lists all its versions, newest release first (agency agent): Featured families no longer show only the daily versions — Seedream 14, Nano Banana 16, GPT Image 10 (2.6 Flare / Sunburst → 2.5 (+ Dev) → 2 (+ Dev) → 1.5 → 1 Mini), Grok Imagine 4; the order is the version number in the name (the catalog carries no release date), the plain one before its variants, a developer build right after its plain sibling. All models, Search and Video Studio unchanged. `docs/changes/2026-11-29-image-model-picker.md`.
## 2026-11-29 — IP1 · Image Studio's model menu is the two-level engine picker (agency agent): "Engine" + the name; Search; Featured = the daily image models' families with only their daily versions (Seedream 5.5 / 5.0 Pro, Nano Banana 2 Dev / Pro Dev, GPT Image 2.6 Sunburst / Flare, Grok Image 2.0 Dev); All models = the 10 other families; chips read from each model's inputs: output size ("1K–4K") and reference pictures ("up to 14 refs"). One picker for both Studios (`EnginePicker`, a kit per kind); Video Studio unchanged; `/api/models/specs` takes `kind=image`. Edit and Blueprints keep ModelMenu. `docs/changes/2026-11-29-image-model-picker.md`.
## 2026-11-29 — MS1 · The models catalog syncs itself (agency agent): a daily Action (`.github/workflows/models-sync.yml`, 05:23 UTC + manual) runs `npm run models:sync`; when a model was added / removed / changed it runs the gates (tsc, the catalog goldens, wan:golden), commits the snapshot as a bot ("models · catalog sync <date>: +N new, −M removed") and dispatches `deploy.yml` (unchanged — a GITHUB_TOKEN push starts no workflow); a red gate commits nothing and fails the run with the drift report. Today's sync: +6 (Seedance 2.0 US and 2.5 US, image / reference / text-to-video), 507 → 513. `models:page-golden` now pins on a frozen copy of the 2026-11-27 snapshot. Still filtered out by the Studio pickers: new Seedance / Wan versions in Video Studio (Featured allow-list), GPT Image versions other than 2.6 in Image Studio's rows. `docs/changes/2026-11-29-models-auto-sync.md`
## 2026-11-29 — TE1 · Prompt templates by engine in Video Studio (agency agent): a template can be tagged with the engine families it was written for (`values.engines`, e.g. "wan"; none = any engine; no migration). Video Studio's Template menu shows "For <Engine> · n" (its own + the untagged, the picked character's first, each with its engine tag), then a collapsed "Other engines · n" (still pickable); a new template starts tagged with the current engine, the pencil changes the tags; /studio/templates shows each template's engine and an "Engine" chip row. Image Studio and Edit unchanged; a save merges into the row's values (no tag is lost). Adam's "Elena video swap WAN 3.0" tagged Wan. `docs/changes/2026-11-29-templates-by-engine.md`.
## 2026-11-29 — VP1b · Video Studio's picker lists reference-to-video models only (agency agent): Featured is two family rows, Seedance (2.5, 2.5 Flash, 2.0) then Wan (3.0 Prime, 3.0); All models = the other families, References versions only (Picture, start-end, motion control, avatar, animate hidden; an empty family disappears). Adam: "on veut garder uniquement WAN 3.0 et WAN 3.0 Prime". Blueprints keep ModelMenu. `docs/changes/2026-11-29-video-model-picker.md`.
## 2026-11-29 — VP1 · Video Studio's model menu is a two-level engine picker (agency agent; committed locally, not pushed): "Engine" + the model's name; Search, Featured (the daily video models), then All models by family (mark, "<maker> · n versions", ✓, ›); a family's versions open beside it (in place on the phone) with chips read from each model's own inputs — resolution range, length range, Audio — through the new `GET /api/models/specs?kind=video` (cached server side). Image Studio, Edit and Blueprints keep ModelMenu. `docs/changes/2026-11-29-video-model-picker.md`.
## 2026-11-28 — LR1 · Generate asks before a video goes out at 480p (Video Studio, Playground, Blueprints): "You're on 480p — We use 480p for tests (5 s clips) and 720p for final Reels. Continue in 480p?", Continue in 480p or Switch to 720p (sets it, sends nothing, so the price shows). A 5 s or shorter clip at 480p is a test and goes straight. `docs/changes/2026-11-28-480p-warning.md`.
## 2026-11-28 — HA1 · Trend Hub linked automatically (agency agent; committed locally, not pushed): a signed-in person's first page load in a browser makes the same trip as "Connect my CRM account", silently — OIDC `prompt=none` + `login_hint` (the person's Lab email); the CRM answers at once with a code (saved as a button connect, no notice) or `login_required` / `access_denied` / `interaction_required` (back quietly). The cookie `rs_hub_auto` stops the trip (connected 30 days · tried 1 or 7 days · off 365 days after Disconnect). No server-to-server linking, no SQL, no new env. Settings › Trend Hub says it in one line. `docs/changes/2026-11-28-hub-auto-link.md`.
## 2026-11-28 — DS1c · The Playground's ★ sits in the picture's bottom-right corner: every designed model picture carries its provider's badge top-right, and the ★ (always shown on the phone) covered it. `docs/changes/2026-11-27-design-kit.md` (Follow-up).
## 2026-11-28 — DS1b · The phone check on the live site: Templates no longer repeats its title under the strip (the phone rule lost to the row's own rule), its "For" chips wrap instead of running off the edge, its list on the 16 px gutter; Trash on the phone is one line under the strip (no second "Trash"), its names inset as the Library's; Settings' key actions are buttons (rename / delete icon buttons, + Add key and Revoke quiet buttons, no underlines); the phone Team list's figures end on one edge. `docs/changes/2026-11-27-design-kit.md` (Follow-up).
## 2026-11-27 — DS1 · One design kit for every page (`docs/DESIGN.md`): the same corners (2 media · 3 tiles · 4 icons · 6 everything pressed · 8 menus and dialogs; no pills, circles only for switches, knobs and dots), the same heights (28 in a row, 34 for the main action), one 60 px title row with the 20/600 title (Library, Saved, Trending, Carousel and Trash now too), state colours as tokens. Fixed on the way: Blueprints' size rectangles were bare text on a fresh load; size tiles one height per row; Settings' Team columns line up; the Character page on the 16 px gutter; Templates is a pushed screen on the phone. Looks only — no behaviour or text changed. Bartolic: "The design needs to be very consistent in all of these pages, and there shouldn't be any margin errors". `docs/changes/2026-11-27-design-kit.md`
## 2026-11-27 — SP1b · Create is two rows, Image › (Image Studio · Edit · Carousel) and Video › (Video Studio · Blueprints), each a hover flyout; Playground is its own top tab between Media and Trending Hub (five tabs, phone bar too). Bartolic: "When you go to "Create," you either want to do "Image" or "Video"". `docs/changes/2026-11-27-studio-split.md`.

## 2026-11-27 — SP1 · The Studio is two entries in Create: Image Studio (/studio/images, picture models) and Video Studio (/studio/videos, video models): the same page, each with its own models, its own page between visits and its own tries; /studio and "Open in Studio" land in the right one. Create reads Image Studio · Video Studio · Edit · Carousel · Playground · Blueprints. Bartolic: "studio for video and studio for images seperately, same app same everything just organized better". `docs/changes/2026-11-27-studio-split.md`.
## 2026-11-27 — PS1 · The Playground shows every model's size / aspect ratio / ratio as ratio rectangles ("16:9"), worked out from the model's own options, with the pixel sizes of the picked ratio under them; the exact size is still what is sent. "can you change so in the playground it always show the format in normal size like 16:9 etc... automatically for all models?". `docs/changes/2026-11-27-playground-ratios.md`.
## 2026-11-27 — ED1 · The Edit page (Create › Edit): pick a picture, draw on it what should change (box, circle, arrow, brush, text, any colour with red to start, three widths, undo / redo / clear, touch too) or put other pictures on top (move, resize, remove), one prompt sent as typed (a new page starts with a visible line telling the model the marks must not show), more pictures optional, Seedream 5.5 only for now; the marks are painted onto a full-size copy sent as image 1 (the original untouched); results show over their original with a line to drag, "Edit this result" goes again. Runs are the Playground's one-step run stamped `params.studio` with `page: "edit"`, note "Edit · Seedream 5.5"; they open on the Edit page from the Feed and History. No migration. `docs/changes/2026-11-27-edit-page.md`.
## 2026-11-26 — ST2c+ · Template tags show the character's face beside her name (menu, chips, Templates page, filter); the Templates page also lists a try made without a template whose prompt is the template's word for word ("same prompt"), so tries from before templates show under theirs. Bartolic: "the character icon should appear with tag so its clear"; "latest reel was generated with elena". `docs/changes/2026-11-26-studio-prompt-templates.md`.
## 2026-11-26 — ST2c · Studio templates take character tags: tag a template with any of the characters (the menu's pencil, a new template starts tagged with the character picked, or the "For" chips on /studio/templates); with a character picked her templates come first ("For Anna"), then the rest; the Templates page filters by character. Stored in the template's row (`values.characters`), no migration. Bartolic: "adding tags to templates … when a character is selected it should show the ones its tagged in first". `docs/changes/2026-11-26-studio-prompt-templates.md`.
## 2026-11-26 — ST2b · Studio templates: rename (the menu's pencil, or the Templates page), and /studio/templates — every template with how many tries it made and a grid of them (a tap opens the lightbox with Open in Studio), "Use in Studio" picks it. Bartolic: "need the option to rename templates, and also 'see the library' based on these prompts". `docs/changes/2026-11-26-studio-prompt-templates.md`.
## 2026-11-26 — ST2 · Studio prompt templates: save any number (shared by the team), pick one to fill the prompt word for word, edit it while it stays selected (Save to template / Back to template), delete with a confirm; each try records its template, and "Your tries" filters by template. Stored in `workflow_presets` (slug "studio:prompt"), no migration. Bartolic: "a way to add prompt templates … and then it should be able to see what kind of prompt templates were outputed". `docs/changes/2026-11-26-studio-prompt-templates.md`.
## 2026-11-26 — ST1h · Seedance 2.5 Flash reference-to-video (`bytedance/seedance-2.5-flash/reference-to-video`) is in the catalog (one record synced), curated, and a daily video model in the Studio's menu (after Seedance 2.5), with its own inputs: up to 10 pictures and 5 videos, 4 to 30 s or Smart, 480p to 1080p-esr. Bartolic: "i dont see seedance 2.5 flash reference to video in studio selection". `docs/changes/2026-11-26-seedance-flash-reference.md`.
## 2026-11-26 — ST1g · Studio tries are in the Feed even with no character chip picked (they were dropped as "a run about nobody"), so their lightbox's "Open in Studio" is there too; a try with no chip is sent as the character whose pictures it uses. Bartolic: "when video get made in studio it should be possible to open them in studio … through feed/history". `docs/changes/2026-11-26-studio-in-feed.md`.
## 2026-11-26 — ST1f · Studio: Add media › Library filters by character (Everyone, then each character with something of that kind and her count; the Studio's character first), replacing "Only hers"; a tap on an added reference opens it big in THE lightbox (← → through the references). Bartolic: "the outfits/clothes it should be a way to filter with the models"; "when we click on reference it should display bigger".
## 2026-11-26 — ST1e · Studio: a video model's duration starts on Smart (-1, the model picks the length, up to 30 s on Wan 3.0 and Seedance 2.5) instead of 5 s; the Generate price then reads "≤" (the estimate is the longest it can be). Bartolic: "by default the duration should be set as auto/smart". `src/lib/studio/play.ts` studioDefaults.
## 2026-11-26 — ST1c · The Studio follows each model's own inputs: its settings are the Playground's rows and controls (Wan's Sound / Seed, Seedance's Watermark …), pictures and videos go to the field that takes them (Seedance: reference_images / reference_videos), sizes and ratios are rectangles with the ratio, "Picture 1" (the default where the model's own is a fixed shape) follows picture 1's shape, and the @ list is never clipped. `docs/changes/2026-11-26-studio-model-inputs.md`.
## 2026-11-26 — ST1b · Carousel is reachable again: its own item in the Create menu (Studio · Carousel · Playground · Blueprints) and a Carousel button in the new Studio's top bar, opening the unchanged carousel mode at /studio/carousel. `docs/changes/2026-11-26-studio-carousel-link.md`.
## 2026-11-26 — ST1 · The Studio is a Playground with her and Trending at hand: one model (daily picture and video models first), her reference pictures one tap away, the newest Trending reels for her (a frame, or the whole reel on a video model), an Add sheet (Trending, Saved, Characters, Library, My results, Upload), one prompt sent exactly as typed, Tries 1/2/4. Runs are the Playground's one-step run stamped `params.studio` with the note "Studio · <model>"; "Open in Studio" reopens a try with its model, prompt and pictures. Old mode pages kept for now. No migration. `docs/changes/2026-11-26-studio-playground.md`.
## 2026-11-21 — UX1 · quick UX cleanups: History names a run made from a reel by its handle ("@lena.moves") instead of its run id; the Studio door drops the empty Continue box and labels recent runs with her name ("Isa · Wan"); the Playground's Important shortlist follows the models in use. `docs/changes/2026-11-21-ux-cleanups.md`.
## 2026-11-25 — TR2 · "Remove from <her name>" in the Library goes to the Trash too: the removed folder links are kept as one Trash row ("8 pictures removed from Isa", section "Removed from a character's folder") and Restore puts them back where they were. Bartolic removed 8 of Isa's pictures from her folder and could not find them in the Trash. No migration. `docs/changes/2026-11-25-trash-folder-links.md`.
## 2026-11-25 — TR1 · The Library selects like Trending Hub and the Feed (hold on the desktop too, a mouse drag paints the selection — `useHold.ts`); a 30-day Trash for every delete (Library pictures, characters, her references, Saved folders and saves; the Feed's outputs shown too) with a new page `/trash` (Media › Trash) and Restore. Migration `supabase/2026-11-25-trash.sql` (NOT APPLIED; deletes work as before until it is). `docs/TRASH.md`, `docs/changes/2026-11-25-trash-and-library-select.md`.
## 2026-11-24 — BP1 · Blueprints test page: `/blueprints` (Create › Blueprints, marked Test) runs one reel through a blueprint's steps — Reel (her, a Saved reel, a frame picked by hand) → Swap → Outfit (optional, picked from the Library) → Video, each a familiar generator (pictures in order, editable prompt, model, settings, Generate, tries with "Use this"). A blueprint is plain data (`src/lib/blueprints/annaWalking.ts`); a Generate is the Playground's one-step run. The Studio is untouched. `docs/changes/2026-11-24-blueprints-test-page.md`, `docs/BLUEPRINTS.md`.
## 2026-11-19 — RC4b · recipes, stage 4 (part b): the graph runner, the script sandbox and the tick's advance are removed — every run is a recipe's run in its Trigger.dev task, the one path. `runner.ts` → `rows.ts` (the row helpers only); `advanceRun` / `advanceDueRuns`, tick mode, `WORKFLOWS_WORKER`, `RECIPES_OFF` and `POST /api/workflows/advance` are gone; `createRun` stamps the recipe on every run and refuses one with none ("This workflow has no recipe."); without `TRIGGER_SECRET_KEY` the run route answers 503; the minute tick wakes stuck runs and ends live runs of the old engine ("This run used the old engine, which is gone."); the unused store functions, `components/run/` editor parts and History strings, and the runner / retry / script goldens are gone. `supabase/2026-11-19-end-old-engine-runs.sql` (FOR DANIEL TO REVIEW AND RUN) ends the paused ones. `docs/changes/2026-11-19-recipes-stage4b.md`.
## 2026-11-19 — RC4a · recipes, stage 4 (part a): the workflow editor and authoring are removed — no `/workflows` page (it 308s to /studio), no Workflows tab, ⌘K group, "Use in a workflow" or "Open the workflow"; a workflow's name stays as plain text where it linked; the save / validate / edit / delete / restore / export / import routes and the six MCP tools that wrote workflows are gone (84 tools); saved workflows no longer run (the run route, `run_workflow` and `run_preset` take `builtin:<slug>`; an unsaved definition still runs). The graph runner is untouched. `docs/changes/2026-11-19-recipes-stage4a.md`.
## 2026-11-19 — RC3 · recipes, stage 3: the connector gets `list_recipes` (each Studio mode's settings, steps and inputs) and `run_recipe` (= `run_workflow builtin:<recipe>`, which keeps working) — 90 tools; `RECIPES_OFF` switches a recipe back to the graph runner without code; a note for Adam's agent in `docs/WORKING_TOGETHER.md`. Trending's copies were already recipes (the run route). `docs/changes/2026-11-19-recipes-stage3.md`.
## 2026-11-19 — RC2 · recipes, stage 2: every Studio mode runs as a recipe — Seedance, Image (Qwen 2.1), Image · Edit, Carousel (the slides 4 at a time) and Upscale beside the Video; each item of a "Run all" batch; and the Playground's one-step runs. Saved workflows stay on the graph runner until stage 4. Same requests and same results as the graph runner (the parity golden, 536/536). `docs/changes/2026-11-19-recipes-stage2.md`.
## 2026-11-19 — REVIEWS OUT · the Reviews board, its count on Media › History, its four MCP tools (88 tools now), its ⌘K group and the lightbox's Pick mode are removed; `/reviews*` and `/agent*` redirect to /history; the `reviews` table stays. Bartolic: the review / mark features are agent leftovers, to be redesigned. `docs/changes/2026-11-19-remove-reviews.md`.
## 2026-11-19 — MAP · `docs/CODE_MAP.md`: one page for agents — per section the page, component, lib, API routes and tables; the generation flow (engine → worker → providers → webhooks → R2); run/check/ship; the fragile areas; where the docs disagree with the code. Linked from CLAUDE.md's cold start. Docs only (Bartolic: "make it efficient … make it work for you").
## 2026-11-19 — RC1 · recipes, stage 1: Studio's Video (Wan 3.0 Prime) runs as a recipe — code that calls its steps in order (`src/lib/recipes/`), on the Trigger.dev worker, writing the same run tables. Bartolic: Workflows is "very complicated"; the plan replaces it in five stages (`docs/RECIPES.md`). Same request on the wire (the parity golden runs all 18 Video cases as the recipe, byte for byte). Single runs only; batches and the other modes stay on the graph runner for now. `docs/changes/2026-11-19-recipes-stage1.md`.
## 2026-11-14 03:53Z — AGENCY · request: a read-only `GET /api/agency/characters` (Bearer the TRENDING_API_KEY your mirror already sends) so the agency CRM's « 📷 Fill from images » can read a character's templates and 18 slots (Adam, 2026-11-14). Contract and reasons: `docs/changes/2026-11-14-agency-read-characters.md`. Nothing built or changed in Ascensus Lab; the agency side already handles 404 / 401. Docs only.
## 2026-11-13 02:58Z — AGENCY · withdrawn: the note `docs/changes/2026-11-12-agency-character-sheet-template.md` (efdc44b) is deleted. Adam, 2026-11-13: the character sheet built on the agency side is not wanted — the CRM page that note described was removed the same day. Nothing in Ascensus Lab used it; your References slots (SL) are untouched. Docs only.
## 2026-11-13 19:31Z — TP1 · three templates: a character's Templates view shows three pictures of their own ratio, no longer eight 16:9 sheets (Fable orchestrating; one Opus agent; the time is the agent's gates — not committed: Fable's build, walk and commit wait on Daniel's word). Daniel, 2026-11-13, after seeing the new reference kit for all characters: "ok nice, now remove all other templates and just add these 3". `SLOT_TEMPLATES` = `bodies` · Bodies · 08 09 11 (her three bodies front · side · back, cut just above the knee) · `face-front` · Face · 01 (her face from the front, on white) · `faces` · Faces · 14 02 03 (2 × 2: soft smile · three-quarter view / left · right profile; the three-quarter view is an extra, not a slot), each with a default ratio (1.2 · 0.77 · 0.8). New keys on purpose: the eight old keys stay in `characters.templates` until Fable removes them after the deploy, and each code ignores the other's keys. The real size is read from the stored file's name (`kit-2026-11-13-<key>-<W>x<H>-<sha8>.png`, `slotsModel.templateRatioOf`), else the default; the lightbox opens each at that ratio (`TEMPLATE_AR` gone). The grid is 3 across at 1440 and 390, the picture box a white square with the hairline, the picture contained; the card otherwise as it was (name + numbers, Download at 1440, the dashed missing chips, the rings; the 400 px preview, the original everywhere else). The pictures: `scripts/references/kit.py` + `import-kit.mts` (Fable's). Files: `src/lib/characterSlots.ts`, `src/components/characters/{slotsModel.ts,TemplatesView.tsx,characters.css}`, the goldens (`slots:templates` 35, was 28 — 22 repins + 7 new; `slots` 73, `slots:lightbox` 51, `characters:ui` 181 — repinned by name, `TP1 REPIN`), `docs/CHARACTER_REFERENCES.md`, `docs/CHARACTERS_BULK_WAN.md` (its Templates line), `docs/changes/2026-11-13-three-templates-tp1.md`. Gates: tsc 0 · lint 0 errors (the old 27 warnings) · wan 7/7 byte for byte · the four goldens green. Still Fable's: `npm run build`, the walk (1440 light + dark, 390), the deploy, then dropping the eight old keys (`import-kit.mts --only-kit`). Migration: none.
## 2026-11-11 15:28Z — SL · the 18 reference slots: her references are a sheet of 18 numbered slots, her turn and her templates (Fable orchestrating; Opus agents for SL1, UI1, UI2, UI3, UI4, UI7 and INT1, each reviewed and repaired; the time is INT1's gates — not committed: the push waits on Daniel's word). Daniel, 2026-11-10 / 11: "drop 13 from everyone or put it in extra … so we have 18 main ones" · "just finish everything urself the designer is done, and delete old pics like only what we discussed will go in final references" · "ok lock in and be fast". The handoff `design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/` (direction D · Sheet); Fable's 13 calls in `opus5-changes/2026-11-11-reference-slots/DECISIONS.md`. **The data (SL1)**: `supabase/phase-cf-character-asset-slots.sql` **APPLIED 2026-11-11 13:05:56Z** (on Daniel's "apply"; the daily backup of 01:18:51Z first) — `character_assets.slot` (1–18, one picture per slot) + `nobg_url` (the no-background copy), `characters.height_cm` + `turn` + `templates`; 01 is her face ★ and 08 her body ★, every other slot an extra under the slot's fixed name, so jobs, `pickAsset` and the Wan wording are untouched (`src/lib/wan/**` byte for byte); the writers (place, replace, swap, Put in, Move to Extras) check the slot each write was read in, a Replace from the page names the picture it replaces (another in the slot by then stays; the new one goes to Extras, said in a toast — INT1's repair), adds for one slot at once never share a label, the copy must be a PNG; the route and the MCP share them (92 tools). **The import**: the five 2026-11-10 sets (Anna Lush, Aria, Katzu, Elena, Isa → Ember) and Valentine (Elena's set — they share a face) went in by slot with their copies, templates and heights (`scripts/references/import-sets.mts --go`, Fable's); every old reference row of theirs deleted — rows only, no file. **The page (UI1–UI4, UI7, INT1)**: `References` · `{n} of 18` · `Pictures` | `Templates` · `Upload`; her turn stage beside the sheet (1440: heads over the floor; 390: 5 · 5 · 4 · 4); a slot shows her copy whole on the tile floor, an empty one her figure; Options Replace · Move to Extras · Download original · Remove picture; Extras as built plus Put in a slot; files placed by their names (`01.png` → 01, else Extras) with a toast, the 2 px bar, a failed slot red, one read per batch; the lightbox opens on the copy with the `No background` · `Original` switch, the rows Slot · Size · File · Added (· Added by), Copy id = the uuid, and the phone's (i) sheet with Replace · Move to Extras · Remove picture; the eight templates (Download at 1440); her avatar everywhere is 01's original, else her old thumbnail, else her 01 figure (the card, the header, the switcher, ⌘K, the Reviews), the settings sheet has no Thumbnail any more; the card's chips `Set · {n} of 18` / `No set` / `Turn`; a new character reads `Not used yet`; the New character dialog lost its line. Files: `src/lib/{characterSlots,characters,charactersServer,characterAvatarServer,uploadClient}.ts`, `src/lib/search/{model,server}.ts`, `src/lib/reviews/store.ts`, `src/lib/mcp/tools/{read,manage}.ts`, `src/app/api/characters/{assets,roles}/route.ts`, `src/components/characters/{References,TurnStage,TemplatesView,CharacterPage,CharacterSettings,Characters}.tsx`, `src/components/characters/{slotsModel,slotLightbox,characterModel}.ts`, `src/components/lightbox/{Lightbox,PhoneLightbox,RefSwitch}.tsx`, `src/components/lightbox/lightboxModel.ts`, `src/components/search/SearchViews.tsx`, the CSS (`hairline.css` tokens, `characters.css`, `lightbox.css`, `search.css`), `public/figures/` (22), the goldens (`slots`, `slots:cards`, `slots:lightbox`, `slots:templates` new; `characters:ui`, `media:ui`, `team`, `search`, `reviews`, `mcp:manage`, `mcp:read` repinned by name), `docs/CHARACTERS_BULK_WAN.md` ("Slots (SL1)", "The character page on slots"), `docs/MCP.md`, `docs/MCP_CHEATSHEET.md`, `docs/CHARACTER_REFERENCES.md`, `docs/changes/2026-11-11-reference-slots-{sl1,ui1,ui2,ui3,ui4,ui7,int1}.md`. INT1's gates: tsc 0 · lint 0 errors (the old 27 warnings) · every golden in package.json green (71; carousel:golden needs a fixture under `design/` this clone lacks) · wan 7/7 byte for byte. Still Fable's before the push: `npm run build`, the walk, UI4's query for characters left with no avatar. **Later** (not built): making her turn in the app (only imported turns play), re-making the templates when a slot changes, the no-background copy for pictures added in the app (until then a new picture shows whole with its background), the Studio's pickers in this page's order (SL2).
## 2026-11-09 23:47Z — EM4: the Members box invites by email — a login is made when there is none (BACKEND; one Opus agent; Daniel's "push" 23:46Z). Daniel: "they need to have the option, THROUGH the app in the settings to add people to the team, and even if they dont have an account they should be able to just add email and they will recieve an email invitation to the team and in the email they will get a password and then they will be able to change the password". Reverses EM3's 404 for an unknown email: Settings › Members › Add to the team ("Add someone by email" · "They get an email. No login yet? We make one and send a first password.") → `teamStore.addByEmail`: a login that exists → the seat + "You're on <team>" as before (the login never touched; EM2's unconfirmed branch does not come back); no login → a first password → `createUser` (confirmed, `first_password`) → the seat → the profile (`account_id` = the team — the first sign-in lands in it) → ONE email "You're invited to <team>" ("Hi Nina, Daniel added you to Ascensus Lab. Sign in with:" — the inviter's name from the session; " on <brand>" dropped when the team's name is the brand's, in "You're on <team>" too; the login + the first password; Sign in) → `added: "new"`, the toast "<name> invited — the email is on its way"; a race with `createUser` → the existing path; a failed send → 502, undone in order (the seat, the profile, the login). The first password lives in the call and the email only. `npm run login:make` stays for a login with no team (its answers and output unchanged; it shares `createFirstLogin` with the box). Files: `src/lib/{teamStore,mailTemplates,team,mail}.ts` (mail.ts: the head comment only), `src/app/api/account/members/route.ts`, `src/components/costs/MembersBox.tsx`, `scripts/{team,hardening}-golden.mts`, `docs/{TEAM,SETTINGS,TO_IMPLEMENT}.md`, `docs/changes/2026-11-09-invite-by-email-em4.md`. Fable's glue: the inviter's first letter capitalised (the seat names are lower-case — "Admin added you to Ascensus Lab."); `docs/BRAND.md` + `SETUP.md` say three emails. Gates: tsc 0 · lint 0 errors · team 302 (was 283) · hardening 130 (was 129) · shell 149 · login:ui 90 · wan 7/7 · mcp:notes 92 tools · build clean · the walk 28/28 on the dev server with the production data, 0 console errors (the invitation read back from Resend, the first sign-in into the team, a member's 403, the existing path, dark, 390; the test login deleted). Cancelled the same evening: "Remove access" (Daniel: "yes ok just remove from team is fine" — the keys are the account's). Beside it: `supabase/team-2026-11/15-daniel-adam-owners.sql` APPLIED 22:49:27Z (ffbe7b7) — daniel and adam are owner seats of the team beside admin; the member `simon` added by hand 23:10–23:12Z with the committed code. Migration: none.
## 2026-11-09 12:32:34Z — `team-2026-11/14-split-elena-valentine.sql` APPLIED (Daniel: "split elena and valentine into 2 separate models please"): the team's "elena/valentine" (one face, two agency names) is two characters — Elena keeps the old row (its id, the 1 326 generations, 391 runs, 47 outfit picks, 62 Library links), Valentine is new (22c3723c) with the ten pictures copied in R2 under the team's prefix, the same settings, the agency name Valentine and the same 62 links. Rows + ten R2 copies; nothing deleted. (The entry pushed at 12:31 recorded a run the agency-name sync trigger had refused; this is the real one.)
## 2026-11-08 14:2xZ — LIVE = 5e213ae (AU1 — the sign-in as the inside; run 42487184384 green — Vercel only; the /login etag flipped; check 7/7; the live page without the lockup image or "Invite only."). Docs only.
## 2026-11-08 14:2xZ — AU1 = 5e213ae: the sign-in screens redrawn as the inside (BACKEND). Daniel: "redesign the login/signup screens for desktop and phone, they look kinda mid … it needs to look more like the actual app inside … keep the logo the same … dont use some random pics" → of Fable's live directions "c1 looks amazing" → "lets do mono" → "looks good push commit". The mark large and alone over a mono field (one soft grey radial + the chevron itself blurred into it), the inside's 48 px glass strip with the small mark + "Ascensus Lab", a 320 column of underline fields (uppercase labels, the hairline turns ink on focus), the inside's button, "Forgot your password?" centred; no title, no "Invite only." on sign-in; the phone stack bottom-anchored; Welcome / Reset / Forgot / Confirm share the chrome; the lockup splash image leaves the auth pages. Files: src/components/auth/{AuthChrome.tsx, AuthView.tsx, auth.css}, scripts/login-ui-golden.mts (90, was 82), docs/BRAND.md, docs/changes/2026-11-08-auth-mono.md. tsc 0 · lint 0 errors · brand 52/52 · wan 7/7 · build clean · the CDP check at 1440 + 390 light/dark: 0 console errors, 0 image requests.
## 2026-11-06 13:1xZ — LIVE = 5efbbb2 (LB6b — the drag ghost shows the whole selection; run 42223179066 green — Vercel 13:11:16Z, the worker skipped; the /login etag flipped; prod-api-session-check 7/7 at 13:11:47Z). Docs only.
## 2026-11-06 12:4xZ — LB6b — the drag ghost shows the whole selection (the features session; one Opus agent; gated; committed 5efbbb2 13:09:07Z on Daniel's "commit"). Daniel, after LB6 went live: "slight visual fix — when the select is open and multiple items are selected it should indicate that you're holding multiple items with the drag and drop … the mouse that's holding the items should show multiple items, not just one." A drag that carries more than one picture sets a custom drag image: a small stack — the dragged tile's thumbnail in front, up to two more of the selection behind it (6 px right and 6 px up a place), 96 × 171 (9:16, the desktop tiles' shape — the brief said 3:4, Fable corrected it), radius 6, the hairline edge, the tiles' lift — and a count badge of the WHOLE selection (`7` even with three thumbnails; 20 px round, 11/600 tabular, ink on `--m-solid` — a drag image is a flat bitmap, glass would vanish on a white margin). One picture keeps the browser's own ghost. `libraryModel.dragStackOf(ids, items, frontId)` (≤ 3 `thumbUrl(…, 200)` URLs, the dragged first, then the selection's order; the count = the unique ids), `LibraryBody.dragGhostOf` (a `div.lib-drag-ghost`, aria-hidden, the thumbs back to front with `--i`, the badge) built on dragstart, appended off-screen but painted (fixed at top −1000px — never display:none), `setDragImage(ghost, 48, 85)`, removed on the next frame; no React state. Files: `src/components/library/{libraryModel.ts, LibraryBody.tsx, library.css}`, `scripts/library-ui-golden.mts` (section (I) +8: the stack for 1 / 3 / 7, an unknown id skipped but counted, the exact thumb URLs, the wiring, the builder, the CSS), `docs/LIBRARY.md` (one sentence), `docs/changes/2026-11-06-library-cuts-lb6.md` (the LB6b paragraph). Gates: tsc 0 · lint 0 errors · library:ui 162/162 (was 154; nothing else repinned — (v) and (H) intact) · characters:ui 126 · shell 149 · wan 7/7 byte for byte + 7/7 + 24/24 · build clean. The proof: the agent's offline harness (LB6's page with a mocked /api over CDP), re-run by Fable at the 9:16 size — 56/56, 0 console errors (12:51Z): 3 picked → setDragImage once with (ghost, 48, 85), the element in the body fixed at −1000px and painted, 128 × 211, 3 thumbnails (--i 2 · 1 · 0, the dragged one's src in front) and the badge 3; 7 picked → 3 thumbnails and the badge 7; one picture (outside the mode, one picked, an unpicked tile) → not called; gone after a frame every time; a trusted CDP drag calls it the same way; dark: the badge #fff on --m-solid, 11/600 tabular, 20 × 20, the thumbs 96 × 171, radius 6, the hairline edge. Screenshots design/showcase/out/lb6b/ (untracked).
## 2026-11-06 12:2xZ — LIVE = 1c8cae8 (LB6 — the Library's two cuts + Select mode like Trending; run 42216402870 green — Vercel 12:18:19Z, the worker skipped; the /login etag flipped; prod-api-session-check 7/7 at 12:19:06Z). Docs only.
## 2026-11-06 12:0xZ — LB6 — the Library's two cuts + Select mode like Trending (the features session; one Opus agent; gated; committed 1c8cae8 12:16:26Z on Daniel's "commit"). Daniel, after seeing LB5 on 3006: "since everything now has drag and drop … the Add to is kind of useless now when we click on an image … I don't know what Default is — remove the default function. Otherwise everything looks good … Added by, I see who added it now" · "I should also be able to select multiple clothes just like on Trending — click on one, select … select multiple and move multiple at the same time". **Add to…** gone from the desktop (the detail and the bar); the phone keeps it (no drag there). **The default-outfit function out of the UI**: the detail's Default for… menu and row, the ★ chip on tiles, LB5's "her ★ default sits in her Clean without a link" rule (her folders = her links only), the character page's Default outfit row (CharacterSettings) — the column, `PATCH /api/characters`, the Studio's ★ row, the MCP's `default_outfit` and src/lib untouched: dormant (nothing sets it; "delete it for good" parked in docs/TO_IMPLEMENT.md). **Select mode replaces Manage** one for one, as VT2 made Trending's (no Select button: the hover box on a tile enters the mode on the desktop, the hold on the phone; a click toggles; Esc / Done leave): `LibrarySelect.tsx` (new) — the desktop bar in the header's row 1 after Upload = ActionSetBar's layout minus "Do in the Studio" (SetBarFrame's underlined text would break RULE-actions): the selection pill (Select all {n} · `{n} selected` · `· {h} hidden` across views · × Clear) + icon buttons Rename (one) · Tag as (Pictures) or Move to (her folder: her folders) · Remove or Remove from <name> · Done, the menus under it; the phone wraps Trending's PhoneSelSummaryFrame + PhoneSelBarFrame (+ Add to…), the tab bar hides; dragging a selected tile carries the selection onto any of her folder rows — a drop or Move to leaves the mode with the toast, Tag as / Rename / Add to… keep it; the Remove confirm lost its default-outfit clause. Her character page's section draws the same bar (trending.css imported on mount). The pick window untouched — (v)'s three sha-256 pins unchanged. Files: `src/components/library/{libraryModel.ts, LibraryBody.tsx, LibrarySelect.tsx (new), LibraryDetail.tsx, LibraryPage.tsx, CharacterFolder.tsx, library.css}`, `src/components/characters/CharacterSettings.tsx`, `scripts/{library-ui,characters-ui}-golden.mts`, `docs/LIBRARY.md` ("Cuts and Select (LB6)"), `docs/TO_IMPLEMENT.md`, `docs/changes/2026-11-06-library-cuts-lb6.md`. Gates: tsc 0 · lint 0 errors · library:ui 154/154 (was 134; repins named in the log) · characters:ui 126/126 (was 121) · wardrobe:links 54 · uses 47 · hardening 129 · shell 149 · trending:ui 276 · feed:ui 293 · team 283 · models:page 321 · studio:ui 369 · wan 7/7 byte for byte + 7/7 + 24/24 · build clean · the agent's offline harness 40/40 (1440 light + dark, 390 light + dark, a mocked /api). The walk as the admin login (it acts for the team), read-only — every non-GET /api refused, none attempted: 24/24, 0 console errors (12:02Z) — no Manage, the hover box on every one of the 545 tiles (hidden until hover, fading in), no ★; the detail's rows in LB5's order with Open original · Rename · Remove and no Add to… / Default for…; the box → "1 selected" with the detail closed → a second tile → "2 selected" with Rename off · Tag 2 pictures as · Remove 2 pictures → Tag as opened (not picked) → Esc closes the menu, Done leaves the mode; in Ember's Raw: Rename · Move 1 picture to · Remove 1 picture from Ember, Move to lists her folders; dark; her Settings without the Default outfit row; 390: no hover box, the hold → the summary + the bar (Clear · Rename · Tag 1 picture as · Add to… · Remove 1 picture), a tap toggles, Clear leaves, a tap outside the mode opens the sheet WITH Add to…; 390 dark.
## 2026-11-06 11:3xZ — LIVE = 968f335 (LB5 + WD1 — the Library flat + who did it; run 42208125779 green — Vercel 11:11:26Z + the Trigger worker 11:13:18Z; the /login etag flipped; prod-api-session-check 7/7 at 11:30:56Z). Docs only.
## 2026-11-06 11:0xZ — LB5 + WD1 (the features session; two Opus agents in parallel; gated, the SQL APPLIED 10:44Z; committed 968f335 11:09:30Z on Daniel's "commit"). **LB5 — the Library goes flat.** Daniel: "remove all the folders … one folder … tagged like it already is … the characters should have two folders, raw and clean … raw is never displayed on characters … under clean the personalities / styles … any member can add or delete folders". ONE tree for the page and the pick window: Characters (each: her row = her Clean · Raw + raw folders · Clean + style folders, paths `character:<id>/raw|clean/<name>`) then **Pictures** — the whole Library flat with the kind chips All · Clothing · Backgrounds · Misc (the kind a settable tag: Tag as in the detail and in Manage); no Everything, no path folders, no New folder at the foot (paths stay data: the Studio, the MCP, the R2 prefixes). Links carry a `path` (phase-cc: default raw — the ≈ 200 links of 11-05 sit in Raw until moved; a link moves on conflict); her empty folders are `wardrobe_folders` rows; her character page shows Clean only with a folder strip; the detail's **Added by** line (team mode). `team-2026-11/12-library-flat.sql`: the 15 character-named pictures → raw links of elena/valentine and Anna Lush, 344 pictures flattened to their kind's top, the 5 folder rows deleted. **WD1 — who did it.** Daniel: "a log who did what … if you click on it on the lightbox it should show who added that image" → "for anything really" → "no visual changes to most of it, just a log on everything in Settings visible to all" → "every action that changes the data". The Feed's and History's lightbox Info row **By | daniel · 5 Nov** (the run's `started_by`, else the generation's); her references' **Added by** (phase-cd `character_assets.added_by`, stamped by the one insert — the page's upload and the MCP's `character_asset_add`; `character_create` and `save_to_wardrobe` stamp too); team mode only, never on a tile. **`account_events`** (phase-ce): one row per write a person makes — the app's from `apiRoute.requireUser` (the middleware hands it `x-ascensus-op` = method + path; POST / PATCH / PUT / DELETE; ids only; status NULL = the attempts, the routes share no wrapper) and the MCP's from `mcp/server.ts logToolCalls` (every tool not read-only by annotation; 200 / 400 / 500); written after the response (`next/server after()`), never failing a request. Read by `GET /api/account/events` → **Settings › Activity** for every member: "daniel · 5 Nov 14:02 · Added a picture to the Library" (`activityWords.ts`: 59 routes + 55 tools; "· connector", "· failed"; an unknown action as stored), Load more, "Nothing yet.". Trending "Marked done by" and the character's "Made by" rows cut by Daniel. Fable glue: `act.ts` save_to_wardrobe's `uploaded_by`; the character page's Library sub reads "Clean". Files: `src/lib/{wardrobe,wardrobeLinks,wardrobeServer,team,apiRoute,accountEvents (new),activityWords (new),characters,charactersServer}.ts`, `src/lib/mcp/{server.ts,tools/manage.ts,tools/act.ts}`, `src/middleware.ts`, `src/app/api/{wardrobe/**,characters/assets/route.ts,account/events/route.ts (new)}`, `src/components/{library/**,lightbox/**,feed/**,history/**,characters/**,settings/**}`, the goldens (library:ui, wardrobe:links, hardening, characters:ui, feed:ui, history:ui, team, mcp:manage), `docs/{LIBRARY,TEAM,SETTINGS,TO_IMPLEMENT}.md`, `docs/changes/2026-11-06-{library-flat-lb5,who-did-it-wd1}.md`, `supabase/phase-c{c,d,e}-*.sql` (+ rollbacks), `supabase/team-2026-11/12-library-flat.sql`. Gates on the combined tree: tsc 0 · lint 0 errors · library:ui 134 · wardrobe:links 54 (was 32) · uses 47 · labels 11 · hardening 129 · characters:ui 121 · shell 149 · models:page 321 · feed:ui 293 (was 286) · history:ui 96 (was 92) · team 283 (was 245) · mcp:notes 48 (92 tools, unchanged) · mcp:manage 237 · mcp:read 298 · mcp:act 114 · trending:ui 276 · studio:ui 369 · wan 7/7 byte for byte + 7/7 + 24/24 · build clean (10:50–10:52Z). The walks (headless Chrome over CDP against the dev server on 3006, 0 console errors everywhere): the walks' login (`WAN_USER`) lands in an EMPTY personal account — shell only (lb5 9/13, the 4 misses = no content; wd1's Settings › Activity "Nothing yet.") — so both were re-run as the admin login (it acts for the team: 545 pictures, 5 characters), READ-ONLY: lb5 14/14 across two runs — the tree Ember · Raw · Clean · … · Pictures, the chips, Clothing → `?kind=outfit`, a search inside a chip, the detail's Where + the kind chip → Tag as, Manage's Rename · Tag as · Add to… · Remove, her page's strip All · New folder with no Raw, the pick window from her page (Pictures, the Clothing chip lit, no "…"), 390's rows 1 + 2 and the sub-header New folder · Upload · Manage (the write step skipped on purpose — no writes in the team; the agent's offline harness 43/43 and wardrobe:links cover New folder → Add to… → move → unlink → Delete); wd1 18/18 in substance — the script's 6 literal misses are its no-team expectation inverted: in the team the Feed's and History's lightbox Info rows DO end with By, the phone's details sheet reads "By daniel · 5 Nov", her references show no Added by (none recorded yet), Settings › Activity reads "Nothing yet." at 1440 light + dark and 390. Nothing was written by any walk.
## 2026-11-05 19:5xZ — LIVE = a124cfb (SR7 — bigger media in the bulk's rows and on the Video stage; run 42097612749 green — Vercel only; the deployment READY at a124cfb; check 7/7; the live Studio stylesheet carries the SR7 rules and none of the old fixed height). Docs only.
## 2026-11-05 19:4xZ — SR7: bigger media in the Wan 3.0 Prime bulk's rows and on the Video stage (the features session's slice; Daniel: "ok we can make media bigger on the reels panel now" · "also in stage panel" → "commit", given in BACKEND): the original and her version 168 × 299 (was 112 × 199), the reference / add tiles 76 × 101 (was 60 × 80), about two rows at 1440 × 900; the stage's clip fills the stage's height (412 × 732 at 1440 × 900, was 302 × 538; the pair 300 × 533 at 1440, grows on a wider window; `data-below` keeps the line / the actions in view); the phone unchanged; CSS + one data attribute. `docs/changes/2026-11-05-wan-bulk-round-12.md` § SR7.
## 2026-11-05 19:1xZ — `team-2026-11/11-july-generations.sql` APPLIED (Daniel: "idk delete those generations"): the 20 July-2026 generations of the deleted gmail login (display-only in daniel's personal account since OF1 — their paths carry an id recorded nowhere) deleted, rows only; the files stay. SQL + docs only.
## 2026-11-05 19:0xZ — LIVE = bfad511 (OF1 — the owner-id allowlist, phase-cb APPLIED 18:49:33Z; + 2649c6b SR5 + SR6 from the features session; run 42087989317 green — Vercel + the worker; check 7/7; the live Prepare on Anna Lush in the team with a Trending reel: 200, measure · character · llm done, paused before the model step — the moved content works again).
## 2026-11-05 18:4xZ — OF1: the own-file rule learns an account's FORMER owner ids — content moved between accounts works again inside the team (BACKEND)
_Daniel's runs in the team failed at the character step ("misc: reference 1 must be one of your own files…") and the prompt step ("Part 5 …"):
the content moved admin → the team this morning (08/09; daniel → admin on 11-04 by 04) keeps the former account's id in every storage path
(files never move) and every ownership-by-path check compared that id with the account. Daniel: "make sure everything works correct in the
backend … there should still be a distinction between team/admin stuff but team stuff can be added by multiple members … it should just work
make sure its clean" → "just apply and push when ready". A workflow mapped the ~35 call sites and three adversarial reviews settled the shape:
an ALLOWLIST, not "every seat" — `account_file_owners(account_id, owner_id)` (phase-cb, APPLIED; seeded the team ← admin, the team ← daniel),
read ONCE per request (`SessionUser.ownerIds`, cached with the 10 s identity), once per engine advance pass (`NodeCtx.ownerIds` — none per
step, none at settle), once per MCP call (`ResolvedToken.ownerIds`); the rule `isOwnStorageFile(url, owner: string | string[])` and every
read-side check (prepare, trim, measure / llm / character / model, models run + estimate, upscale, carousel start / retry / bulk, the wardrobe,
characters, assets, presign-poster and poster routes, the MCP tools) take the set; new uploads keep landing under the account; a read
failure fails CLOSED in words (503 / a transient pass / a refusal), `[]` refuses. The worker redeploys on any `src/lib/**` change
(deploy.yml). docs/TEAM.md, docs/WORKER.md. tsc 0 · lint 0 · the full sweep 66/68 green (carousel:golden cannot run here; studio:ui's two reds
are the features session's in-progress files) · hardening 127 · team 245 · runner 156 · nodes 287 · mcp 132 · upscale 113 · poster 101 · wan 7/7
· 92 tools · build clean. Log: `docs/changes/2026-11-05-owner-ids-of1.md`._
## 2026-11-05 17:5xZ — SR5 + SR6: Wan 3.0 Prime bulk, round 12 (the designer's handoff of 2026-11-01) + the Studio says less (features session)
_Daniel (14:5xZ): "go on round12"; (16:4xZ, testing on localhost) "remove her page … there's a lot of unnecessary text … it should be intuitive what
goes where"; (17:4xZ) "commit". SR5: the left pane is only what goes to every reel (her pictures, the note, the settings — Outfit, Background and
Props leave it; her ★ default outfit never applies in a bulk); each reel one tall row — the original 112 × 199 playing on hover, her version's
slot beside it, her pictures ∣ this reel's own pictures as 60 × 80 tiles with their @ tokens, `+ Outfit` / `+ Picture` → the Library, × ; a reel
whose pictures change after its prompt was written reads `Pictures changed` (no tick, no ▶, Run all waits) until Prepare all / Simple prompts
write it again; a reel opened has no band — the mode row carries `‹ Wan 3.0 Prime bulk` (the table's scroll kept) · `Reel 3 of 7` · the source
line · `Changes here are for this reel only` · ‹ › (left-out reels skipped), no Start over; `Use them for all` retired; no engine change (the
batch already sent each reel's own outfit, background and props per item). SR6: `Her page` gone everywhere; no names under picture tiles (→
title / aria-label); no `3 of 16 in`, no `From Trending · Instagram · 0:10`, no `Prepare writes it from the clip…`, no stage / slot explainers,
the price lines without the arithmetic (`480p · 10 s · on your key`); the bulk's band line, set-up hint, tile names and `none yet` / `any
other` gone, the groups `For all` ∣ `This reel`. tsc 0 · lint 0 errors · wan 7/7 · studio:ui 364/364 (was 343) · hardening 121 · build clean ·
walks 27/27 (SR5) and 35/37 (SR6; the 2 misses = the agency feed timing out on one clip copy) at 1440 light + dark and 390, 0 console errors.
Log: `docs/changes/2026-11-05-wan-bulk-round-12.md`. Found on the way (BACKEND fixed, OS1b): every Trending reel's clip was refused by Prepare
since One storage._
## 2026-11-05 17:3xZ — LIVE = bc1ea7d (OS1b + LG1 + LB4; run 42072946763 green — Vercel + the worker; check 7/7; the walks on the live site 18/19 and 13/13). KNOWN, in work: the team's moved pictures (admin's id in their paths) are refused by the character and llm nodes' own-file checks — the owner-id-set fix follows.
## 2026-11-05 16:1xZ — OS1b: the own-storage rule learns the `trends/…` root (a production regression since One storage — every Trending reel's clip was refused by Prepare, the measure node, trimServer and the llm node as "not one of your files"; found by the features session from Daniel's two 400s on Prepare all). `storagePath.isOwnStorageFile`: `trends/<…>` ≥ 3 segments is everyone's input like `trending/<…>` ≥ 4; the hardening golden pins it; the worker redeploys on a storagePath change (deploy.yml). hardening 121 · tsc 0 · build clean. (BACKEND)
## 2026-11-05 15:5xZ — LG1: sign in by name (`daniel` · `adam` · `rhein` · `andrei`), the username yours to change under Settings › Your account; LB4: delete an EMPTY Library folder (BACKEND)
_Daniel (14:3xZ): "make it so i can login with daniel, adam can login with adam, rhein can login just with rhein" → "same for andrei" → "the name
should be the username that they assign it to them freely, so username can be changed in settings for your account too"; (14:5xZ) "make sure i
can delete a folder in the library, only if its empty tho". LG1: a bare name is resolved ON THE SERVER — `POST /api/auth/sign-in { login,
password }` looks the name up as a `profiles.username`, else `<name>@<client domain>` (admin and the synthetic logins keep working), signs in with
the cookie server client (the session lands on the answer) and hands the address back only after a correct password; any refused grant → 401
"Wrong login or password."; `POST /api/auth/forgot { login }` always answers the neutral 200; the two paths are public in the middleware (the
cross-site rule still applies); the login page posts to them ("Login · you@example.com or your name"); Settings › Your account (#account, every
person): the email read-only and the Username to change (`PATCH /api/account/profile` — the rule in words, 409 "taken" for another profile's name
or a synthetic login's). LB4: `DELETE /api/wardrobe { folder }` (400 for a top / a character folder, 409 while any picture is in it or under
it), the tree row's "…" → Delete folder (disabled with the reason on a full one), the phone's sub-header button on an empty folder; the pick
window untouched. tsc 0 · lint 0 · login:ui 82 (was 71) · hardening 121 (was 95) · team 230 (was 212) · library:ui 134 (was 120) · shell 149 ·
92 tools · wan 7/7 · build clean · walks 18/19 (the name sign-in through the route with the first-sign-in email, a wrong password, by email,
Forgot by name, the username box — the one miss the stale walk password of the `agent` account) and 13/13 (New folder → Delete folder, the
disabled item, the route's 400/409, dark, 390). Logs: `docs/changes/2026-11-05-name-sign-in-lg1.md`, `docs/changes/2026-11-05-delete-folder-lb4.md`._
## 2026-11-05 15:0xZ — LIVE = 8a8e228 (LB3b — the Library tiles fit; run 42051496462 green — Vercel; etag flipped 15:08:15Z; check 7/7).
## 2026-11-05 14:2xZ — LB3b: Library tiles show the whole picture on a white frame (Daniel: "the image needs to be fully visible even if there's margins just fill the margins. White or something") — `object-fit: contain` + a white tile, everywhere the Library draws a tile (the page, a character's folder on her page, the Studio's pick window). library:ui 120 · workflows:library-ui 170 · characters:ui 117 · build clean.
## 2026-11-05 14:0xZ — LIVE = 2a76b5a (CH1; run 42041225399 green — Vercel; etag flipped 14:04:50Z; check 7/7; the walk 19/19 on the live site: the section with a real dropped upload linked to Anna Lush, Add from the Library, Remove from, a voice playing, the References in the lightbox on desktop and phone).
## 2026-11-05 14:0xZ — CH1: the Character page — her Library folder as a section (add there too), the voices as waveforms, the References in the lightbox (BACKEND)
_Daniel (~13:0xZ, spoken): "the character wardrobe or library … needs to be visible on the character page … any items you can also add them through
the character page … exactly the same thing as in the library … the voices … a visual representation of the voice … an option to download and or
like open in new" → "all the references on the character, when you click on them, they should show in full … in Lightbox". The Library section
between References and Voice = her folder, the Library's own parts mounted (the grid, the detail — Remove from <name>, Open original …), the section
a drop zone ("Drop to upload to <name>" → `outfits` + the link), "Add from the Library" (the pick window, one picture at a time), "Open in the
Library"; the voices: 48 bars (the sample's peaks when our storage serves it; a pattern seeded from the voice id when the agency host blocks the
decode — it sends no CORS), ◯▶ play / pause, a click seeks, the clock, Download · Open, one voice at a time, no native controls; a References tile
opens the app's lightbox with the group as the set (← →), the tile's menu on a "…" control (desktop), the phone's tiles tappable. tsc 0 · lint 0 ·
characters:ui 117 (was 91) · library:ui 120 · shell 149 · hardening 95 · 92 tools · wan 7/7 · build clean · walk 19/19 (the section, a drop upload
linked to her, Remove from, Add from the Library, play / pause, the lightbox with ← → and Escape, dark, the phone; 0 console errors). Log:
`docs/changes/2026-11-05-character-library-voices-ch1.md`._
## 2026-11-05 13:1xZ — LIVE = 2c54a41 (NV1c — the marks: square-plus and signal; run 42033222816 green — Vercel; etag flipped 13:11:16Z; check 7/7).
## 2026-11-05 13:0xZ — NV1c: the strip's marks are Daniel's picks — Create = Lucide `square-plus` ("i like the + in a square"; the sparkle "looks very AI"), Trending Hub = Lucide `signal` ("the last network one"); Feed `layout-grid` and Media `image` stay. shell 149 · build clean.
## 2026-11-05 12:5xZ — LIVE = 091e4c3 (LB3 + NV1b; run 42029894998 green — Vercel; etag flipped 12:48:21Z; check 7/7; the walk 20/20 on the live site: the tree, the links three ways, Remove from, a real dropped upload through the live presign and R2 then linked, dark, the phone).
## 2026-11-05 12:5xZ — LB3: the Library reorganised — the characters' folders first, then Everything; character links; drag-and-drop upload (+ NV1b: Lucide icons; the phone grid fix) (BACKEND)
_Daniel (~11:3xZ, spoken): "put everything in one folder … all clothing … under everything there's specific like loaned, random, lingerie … most
importantly, we have character linked clothing … by default there's a clothing directory that is linked to character, and then you can add from
everything to those characters, and it also should display there … the model directories come first, and under them it's everything … the whole
thing should just be a big drag and drop." The tree: the characters first (virtual folders `character:<id>` = her linked pictures + her ★ default),
then Everything = all pictures with Clothing's folders hoisted and Backgrounds / Misc as folders under it (the paths and `kind` unchanged — the
Studio's pickers untouched, their renders byte-identical); the links in `wardrobe_character_items` (`supabase/phase-ca-library-character-links.sql`
APPLIED 12:21:45Z) — "Add to…" from a picture's panel, from Manage, or a tile dragged onto her row; "Remove from <name>" unlinks only; `POST
/api/wardrobe/links`, `GET /api/wardrobe` carries `characters` (+ `?character=`); the whole page a file drop zone ("Drop to upload to <folder>";
in her folder the upload is linked to her). Glue: the phone grid sat 260 px in since LB1 (fixed); NV1b — the four strip marks are Lucide's
layout-grid · sparkles · image · trending-up (Daniel: "use some already established icons … simpler"). `docs/LIBRARY.md`. tsc 0 · lint 0 ·
library:ui 120 (was 76) · wardrobe:links 32 (new) · wardrobe:uses 47 · hardening 95 · team 212 · workflows:library-ui 170 · shell 149 · 92 tools ·
wan 7/7 · build clean · walk 20/20 (the tree, the links three ways, Remove from, a real drag-and-drop upload through the presign and R2, dark,
the phone; 0 console errors). Log: `docs/changes/2026-11-05-library-characters-lb3.md`._
## 2026-11-05 12:1xZ — LIVE = b8a17bb (NV1 — the grouped tabs; run 42024630234 green — Vercel; etag flipped 12:10:41Z; check 7/7; the walk 16/16 on the live site: the four tabs with marks, hover, click, keys, a menu navigation, dark, 1024, the phone bar + the Media sheet).
## 2026-11-05 13:1xZ — NV1: the strip's tabs grouped — Feed · Create · Media · Trending Hub, with marks; the phone bar follows (BACKEND)
_Daniel (~11:4xZ): "we have a lot of tabs on the top right now … group them together … library, saved, characters … are like media, and even history
… generation would be like studio, playground, and workflows. And then trending hub is its own hub. And maybe add icons … you hover, and then they
display under them" → "go". Four top tabs, each with a 16 px hairline mark: Feed and Trending Hub plain; Create (Studio · Playground · Workflows) and
Media (Characters · Saved · Library · History) group tabs that read their current page ("Media · Library") and stay lit; a hover opens the menu
(120 ms, leaves close after 200 ms), click / Enter / Space toggle, ↑↓ Home End move, Escape / outside / a navigation close; the reviews count rides on
Media. The phone bar = the same four (22 px marks); Create / Media open a sheet of their pages (the current ticked); the root strip reads the page's
name (the Feed · Trending Hub · Saved and Workflows · Models switches retired, the Playground's too); /library is a tab root now (Media), no pushed
screen. `STRIP_GROUPS` / `groupOf` / `groupTitleOf` in `dest.ts`; `STRIP_TABS` and `destOf` unchanged. tsc 0 · lint 0 · shell 149 (was 128) ·
models:page 321 · studio:ui 343 · brand 52 · 92 tools · wan 7/7 · build clean · walk 16/16 (hover, click, keys, 1024, the phone bar + sheet; 0
console errors). Log: `docs/changes/2026-11-05-nav-groups-nv1.md`._
## 2026-11-05 11:2xZ — `team-2026-11/10-remove-isabelle.sql` APPLIED 11:21:09Z (Daniel: "yes delete her"): the 2026-09-25 stub character Isabelle (1 picture, 1 video) deleted — the team holds 5 characters; the file in storage untouched. SQL + docs only.
## 2026-11-05 11:2xZ — the team holds everything admin had: `team-2026-11/09-admin-everything-into-the-team.sql` APPLIED 11:18:03Z (Daniel: "make the team account have the same data as the admin for everyone, even the feed" → "remove duplicate characters … even the keys" → "apply"): generations 4 002, runs 942 / steps 6 709, workflows 48, the 4 keys, reviews, templates, bulk / carousel legacy, copy jobs, 93 marks moved; the two 2026-09-25 copies (Aria, Elena/Valentine) deleted — 6 characters; admin keeps its tokens, agent threads and spend claims. The logins rhein · andrei · adam made 11:04Z by `npm run login:make` (the emails delivered); daniel's gmail already was one. SQL + docs only.
## 2026-11-05 10:0xZ — LIVE = 95e3619 (ST1; run 42005903813 green — Vercel + the Trigger worker; etag flipped 09:56:03Z; check 7/7; the walks on the live site 11/11 as the owner seat and 11/11 as the member seat — /settings in order, a member's read-only keys, Costs the spend only, the old anchor redirect, the menu rows, 390). The team still holds no key: Daniel adds the agency's keys under Settings › Keys as admin.
## 2026-11-05 09:4xZ — ST1: Costs splits into Costs and Settings; members read the keys, owner seats manage them (BACKEND)
_Daniel (08:5xZ): "i should not be able as a member add keys to team" · "there should be like costs and setting please and settings is where
everything else thats not costs its, like keys, conenctors, team". `/settings` = Keys (#keys) · Connectors (the Claude connector #connect, Trend
Hub #hub) · Team (#members, owners in a team); `/credits` = the spend only; an old `/credits#<anchor>` → `/settings#<anchor>`; the account menu
rows Costs · Settings · Connect. `isMemberActor` = the seat's role alone (the old "any actor ≠ the account" rule refused even an owner seat in
the team — the team could get no keys); a MEMBER seat reads the keys (the owner-only line, no add / switch / rename / delete; the dialog says
the same), owner seats manage them. Every "add one in Costs › Keys" → "Settings › Keys" (the run sheet, Models, the Playground, the Studio, the
MCP words); Trend Hub's return path → /settings#hub. `docs/SETTINGS.md` new; CREDITS, TEAM, PROVIDER_KEYS, MCP, TRENDING + paths. tsc 0 · lint 0 ·
team 212 · shell 128 · hardening 91 · keys 108 · 92 tools · wan 7/7 · 75/76 goldens (carousel:golden cannot run in this clone) · build clean ·
walks 11/11 as an owner and 11/11 as a member (1440 light + dark, 390; 0 console errors). Log: `docs/changes/2026-11-05-settings-st1.md`._
## 2026-11-05 08:4xZ — LIVE = 1c0a4b9 (TEAM — a team account is a team with one seat too; run 41995520090 green — Vercel; etag flipped 08:36:44Z; check 7/7; the walk as admin alone on the team 23/26 on the live site — the Members box shows with one seat, the login made, the emails, the seat; the 3 misses = Daniel switching admin to personal in his browser mid-walk, not the code). _Daniel removed Daniel's seat and "the whole team thing is gone", the TEAM tag gone after a switch — TM1's ≥ 2-people rule hid everything with one person left; `readTeamSeed` now counts acting in another (team) account as team mode._
## 2026-11-05 08:3xZ — LIVE = 4c41e47 (EM3 + the TEAM tag; run 41994287350 green — Vercel; etag flipped 08:27:04Z; check 7/7; the walk 26/26 on the live site: the box's refusal, `npm run login:make` → the real login + first-password email, the first sign-in + "Choose your password", the seat from the box + "You're on Ascensus Lab", an owner seat removed; the test seat and login removed).
## 2026-11-05 08:2xZ — EM3: accounts are made internally; the team box seats EXISTING logins only; the TEAM tag in the account menu (BACKEND)
_Daniel (~07:50Z): "ok can we instead make accounts internally for now and then we can only add team as team once they already exists … or it will
only add if they accepts" → "lets just leave out accepting for now but we should add it later" (parked in `docs/TO_IMPLEMENT.md`); 08:0xZ: "just add
like Ascensus Lab [TEAM]". A login is made internally — `npm run login:make -- --email <email> --name "<name>"` (`teamStore.makeLogin`: the login
with a first password, the profile on the person's own account, "Your Ascensus Lab login" through Resend; the first sign-in → "Choose your
password" as EM2); the Members box ("Add to the team") seats a login that already exists — an unknown email → 404 "No login with that email yet",
nothing made or sent; a live seat → 409; the seat + "You're on <team>". The account menu shows a TEAM pill after the identity line while acting
in a team. tsc 0 · lint 0 · team 202 · hardening 90 · login:ui 71 · shell 127 · 92 tools · wan 7/7 · build clean · walk 26/26 (the refusal, the
script, the real emails, the first sign-in, the seat, an owner seat removed, the phone; 0 console errors). Log: `docs/changes/2026-11-05-internal-accounts-em3.md`._
## 2026-11-05 07:4xZ — LIVE = 640f3e5 (EM2; run 41988231649 green — Vercel; etag flipped 07:38:35Z; check 7/7; the walk 32/32 on the live site: the real emails to Resend's blackhole, the first password signs in, the "Choose your password" email, the existing path, an owner seat removed; the test seat and login removed). `supabase/team-2026-11/08-admin-content-into-the-team.sql` APPLIED 07:42:44Z (Daniel: "put just all characters + saved + library from admin to there" → "apply"): admin's characters (+ assets, agency names, outfit picks), Saved (folders, 1 633 items + the 7 generations the saved outputs point at) and Library (342 pictures) into the team; admin keeps its 4 002 other generations.
## 2026-11-05 02:4xZ — EM2: the first password — Add a member makes the login, emails login + first password, the first sign-in sends "choose your password" (BACKEND)
_Daniel (~01:50Z): "we make the account internally with their email and then they recieve an email that they have access with a premade password and
their login email ofc and then once they login for the first time they will recieve email to change their password." The rule change: Supabase Auth
keeps the token emails (recovery, magic link, confirmation, email change); the app sends two of its own through Resend's HTTP API from `src/lib/mail.ts`
with a sending-only `RESEND_API_KEY` (Vercel + `.env.local`, Fable's) — "Your Ascensus Lab login" (the login + a `xxxx-xxxx-xxxx` first password,
`lib/firstPassword.ts`) and "You're on <team>" (an existing login: the seat, no password, never touched). `POST /api/account/members` → `teamStore.addByEmail`:
no key → 503 before anything is written; a failed send → 502 "nothing was changed" (the login, profile and seat undone); a live seat → 409. The first
sign-in with a first password (`user_metadata.first_password`) asks Supabase for the recovery email — reworded "Choose your password" — clears the
flag and lands on `/welcome?sent=1` (set it right there, or Later). Owner seats can be removed (not the self row, not your own — "You cannot remove
yourself."). The words: "Add a member" · "Add someone to the team" · "Add". `docs/TEAM.md` "The Members page" + "Emails (EM1, EM2)", BRAND, SETUP,
`.env.local.example`. tsc 0 · lint 0 · team 182 · hardening 89 · login:ui 71 · shell 126 · 92 tools · wan 7/7 · build clean · walk 32/32 (the real emails
to Resend's blackhole read back by API; the first password signs in; the change-password email; the existing path; an owner seat removed; the phone;
0 console errors). Log: `docs/changes/2026-11-05-first-password-em2.md`._

## 2026-11-05 00:48Z — LIVE = 2031a01 (EM1; run 41943418876 green — Vercel; etag flipped 00:45:21Z; check 7/7; the walk 19/19 on the live site: the invite from the box, the real email through Resend, /welcome → the password → the team as a member, forgot → /reset → the new password; the test seat and login removed). Docs only.
## 2026-11-05 00:4xZ — EM1: emails through Supabase + Resend — Invite by email, /welcome, Forgot password + /reset; real emails for the seats (BACKEND)
_Daniel (late 11-04): "lets do resend then … i wanna try resend" → "yes it works, please make the emails look nicer in theme" → "i would rather have
all team members, expect the main admin to be connectd to real gmail/emails" → "go". Supabase Auth sends every email over Resend's SMTP; the app
sends nothing and holds no mail key. Fable's config: `ascensuslab.com` verified in Resend (the four DNS records in Cloudflare), a fresh sending key
in Supabase's SMTP, the sender "Ascensus Lab" <noreply@ascensuslab.com>, five branded templates on `{{ .TokenHash }}` → `/auth/callback` (a template
change reaches the auth service after ~8 min). The slice: Invite by email in the Members box (inside a team, owners — Email · Name · Role · cap;
the seat and the login at once; an existing login gets a sign-in link; a live seat → 409), `/welcome` (the name prefilled, a password, or Later),
`/login?view=forgot` → `/reset`; U7's invite-code stub gone; removing a seat never switches off a login any more (the person falls back to their
personal account). `07-real-emails.sql` APPLIED 00:34Z: adam · andrei · rhein's invented logins gone, the July gmail login folded into `daniel`,
`daniel` signs in as daniel.bartolic@gmail.com. Cloudflare Email Routing enabled on the domain (the destination + the admin@ rule are Daniel's
clicks). `docs/TEAM.md` "Emails (EM1)" + "The Members page". tsc 0 · lint 0 · team 159 · hardening 85 · login:ui 64 · shell 126 · 92 tools · wan 7/7 ·
build clean · walk 19/19 (the invite → /welcome → password, forgot → /reset, the phone; 0 console errors). Log: `docs/changes/2026-11-05-emails-em1.md`._
## 2026-11-04 23:30Z — TM1f: a person on more than one account; the admin login seated on the team (BACKEND; SQL + docs only)
_Daniel: "how do i see my team on admin?" — `admin` was his own account, not a seat. `supabase/team-2026-11/06-seats-on-many-accounts.sql`
(APPLIED 23:27:46Z on "apply"): `account_members` unique (member_user_id) → unique (account_id, member_user_id) — the Atlas model is personal +
any number of teams; `create_member` re-created on the rule; the admin login an owner seat of the team ("Daniel (admin)"). No code change (every
reader filters by account and person). Verified live as admin: personal (admin alone, 8 characters) → the team ("Ascensus Lab": Daniel, Adam,
admin, Rhein, Andrei) → back. `admin` and `daniel` are two separate accounts and seats (Daniel: "admin and daniel are seperate accounts"; the seat first read "Daniel (admin)", corrected to "admin")._
## 2026-11-04 23:18Z — LIVE = 31d9723 (TM1e; run 41932185498 green — Vercel, the worker skipped; etag flipped 23:16:42Z; check 7/7; the daniel seat switched personal → "Daniel" (no seats) → the team → "Ascensus Lab" (Daniel · Adam owners, Rhein · Andrei members) through the live route; a foreign id → 403). Docs only.
## 2026-11-04 23:0xZ — TM1e: personal / team — the team is its own empty account, people switch into it (BACKEND)
_Daniel (late 11-04): "we need personal/team is seperate thing, so like a team is like a new account and then other people can join" → "admin
account has all this content, but then on team account it should be fresh without any characters any references and anything ONLY TRENDING HUB
is still there". The Atlas model proper (checked against Atlas Cloud's and RunPod's docs on his ask): every login is a PERSONAL account (`admin` =
Daniel's with everything); a TEAM is its own account — `team@ascensuslab.com`, username "team", self row "Ascensus Lab", nobody signs in as it,
NO content (`supabase/team-2026-11/05-the-team-account.sql`, APPLIED 2026-11-04 22:45Z on "apply"); the four seats moved onto it (daniel · adam
owners, andrei · rhein members); the Trending Hub is the global store. The switch reuses TM1's mechanism (`profiles.account_id` = the account
acted for): the seed carries the person's workspaces, `POST /api/account/switch` updates it and drops the 10 s session cache entry, the account
menu shows one row per other workspace — "Daniel · personal" in the team, "Ascensus Lab · team" in personal — and a full reload re-seeds
everything; Costs › Members only in a team; a team's own self row is its name, not a person (`teamStore.peopleOf`); the browser seed reads a
seat's role from its row (a TM1c gap). Per person, not per device; an MCP token acts on whichever side the person is on. `docs/TEAM.md`
"Personal and team". tsc 0 · lint 0 · team 126 · shell 126 · hardening 80 · mcp:notes 92 tools · wan 7/7 · build clean · walk 13/13 (daniel on
production data, both sides, desktop + phone, 0 console errors). Log: `docs/changes/2026-11-04-team-switch-tm1e.md`._
## 2026-11-04 22:19Z — LIVE = 97c848b (TM1d; run 41923698303 green — Vercel, the worker skipped; etag flipped 22:17:33Z; check 7/7; the daniel seat lists admin · Daniel · Adam owners, Rhein · Andrei members; POST /api/account/members → 403 "Members are added internally for now."). Docs only.
## 2026-11-04 22:2xZ — TM1d: no Add in the product — members are added internally; the three seats made (BACKEND)
_Daniel, seeing the box: "i still see the add a member thing, that shouldnt be a thing, why is there a password too? adding members shoudl only be
possible internally for now". The Members box loses the Add button, the form and its state (no password field anywhere); `POST /api/account/members`
answers 403 "Members are added internally for now." after the owner gate; the form's CSS gone; the intro says so. The three seats made by
`create_member` through the Management API with passwords generated inside Postgres and written to a 600 file under `opus5-changes/` (never
printed): adam (→ owner by SQL), andrei, rhein (members, $25 a day). The team: admin · Daniel · Adam owners, Andrei · Rhein members, every login
`<name>@ascensuslab.com`. `docs/TEAM.md` "The Members page". tsc 0 · lint 0 · team 101 (the two form checks → their absence; G repinned to the 403) ·
hardening 77 · shell 120 · workflows:routes 301. Log: `docs/changes/2026-11-04-team-logins-tm1b.md` (the TM1d paragraph)._
## 2026-11-04 22:03Z — LIVE = 23b5300 (TM1c; run 41921100511 green — Vercel, the worker skipped; etag flipped 22:01:02Z; check 7/7 as agent@ascensuslab.com; the daniel seat gets /api/account/members 200 as an owner — admin:owner · Daniel:owner — and the team's 8 characters / 342 pictures). Docs only.
## 2026-11-04 22:0xZ — TM1c: a seat's role is its members row's — an owner seat is an owner everywhere (BACKEND)
_Found at the end of TM1b's flip: TM1 tested "owner" as actor = account, so Daniel's `daniel` seat (role owner in `account_members`) got 403 from
`/api/account/members` and no Members box. Now `requireActiveUser` and the MCP token read the row's `role`; the members route and Costs gate on
the role alone; the cap already read the row (an owner seat is never capped); the keys' writes follow the role. The box still makes members only
and cannot cap or remove an owner seat — an owner seat's role is set or taken by SQL (Adam's, once Daniel adds him). `docs/TEAM.md` "Roles".
tsc 0 · lint 0 · team 103 (F repinned) · hardening 77 (G repinned) · workflows:routes 301 · mcp 127 · keys 108 · mcp:manage 225 · mcp:act 105 ·
shell 120. Log: `docs/changes/2026-11-04-team-logins-tm1b.md` (the TM1c paragraph)._
## 2026-11-04 21:54Z — LIVE = 5611c03 (TM1b; run 41919685405 green — Vercel 21:51Z, the worker skipped; etag flipped 21:51:40Z; the four team SQL files APPLIED 21:51–21:53Z — 5 logins on @ascensuslab.com, the default, $wan_user gone, daniel an owner seat with his content moved in; sign-in 7/7 as agent@ascensuslab.com; the daniel seat reads the team's 8 characters / 342 pictures). Found: a second owner is not yet an owner to the routes / the UI (TM1 tests actor = account) → TM1c. Docs only.
## 2026-11-04 21:5xZ — TM1b: the team as Atlas does it — the `admin` account is the team, four logins at @ascensuslab.com (BACKEND)
_Daniel (testing TM1): "like exactly how atlas does teams … one account is admin, but then other users will have their own logins … remove the
@clients … just do daniel, adam, then also add andrei and rhein … so we will have 4 accounts" → "push apply, go". Nothing in TM1's model changes
(a seat sees the team's content, no switching): the client e-mail domain becomes `ascensuslab.com` (Vercel + the worker env + `.env.local`; the
five stored logins rewritten at the etag flip — `supabase/team-2026-11/01-login-domain.sql`; `create_client`'s default follows — `02`; the junk
`$wan_user` login goes — `03`), `daniel`'s own account becomes an owner seat of the team with its content moved in (`04-daniel-into-the-team.sql`;
the moved ids kept as the rollback record), the Members box asks for a login at @ascensuslab.com (the words + a hint; no e-mail is sent — none
exists yet), adam · andrei · rhein added by Daniel in Costs › Members (adam → owner by SQL after). `docs/TEAM.md` "The logins". tsc 0 · lint 0 ·
team 103 (F repinned) · shell 120. Log: `docs/changes/2026-11-04-team-logins-tm1b.md`._
## 2026-11-04 21:43Z — LIVE = b5362cd (LB2; run 41918165465 green — Vercel 21:41Z + the worker 21:43Z; etag flipped; check 7/7; phase-bz APPLIED 21:40Z, verified, idempotent). Docs only.
## 2026-11-04 21:4xZ — LB2: references land in the Library, "Used in" on a picture, the themed scrollbars everywhere (BACKEND)
_Daniel (testing LB1): "I just add a random picture to the reference on anything. That should actually go to the library … a folder references
… when you click on it … you can go to the video that this thing was used in … the scroll on the left tab looks like the default browser thing."
Now: every picture added as an input anywhere (the Studio's slots, extras, props and photos, the Playground's and the LLM page's pictures — one
hook in `uploadFile`) is filed into the Library at Misc / references the moment it lands (the file never moves; the same picture again = the
same row; any size or format); `createRun` records which Library pictures a run's inputs use (`wardrobe_uses`, phase-bz — references, outfits,
backgrounds, props alike; a batch counts once) and a picture's detail lists "Used in" newest first, each a link to its History page ("Not used
in a run yet" when none); the browser-drawn scrollbars are gone everywhere — Chrome ≥ 121 ignores the app's hairline bar on any element that
sets `scrollbar-width`, which the Library's tree and detail, Saved's tree and picker, the editor's menus, the Studio's and Trending's panes did.
Migration `supabase/phase-bz-library-uses.sql` (+ the unique (user_id, url) index) APPLIED 21:40Z on "push apply, go".
`docs/LIBRARY.md`. tsc 0 · lint 0 · wardrobe:uses 47 (new) · library:ui 76 · workflows 333 · workflows:routes 301 · studio:ui 343 · team 103
(J repinned for phase-by's APPLIED line) · wan 7/7 · mcp:notes 92 tools · build clean · walk 12/12 (a real upload through the Image mode's
picker landed in Misc / references; 0 console errors). Log: `docs/changes/2026-11-04-library-references-lb2.md`._
## 2026-11-04 17:25Z — LIVE = bc41391 (TM1, the team account; run 41875614265 green — Vercel + the worker; etag flipped; check 7/7; the members route 200 for the owner, 401 without a session). Docs only.
## 2026-11-04 17:13Z — TM1: the team account — members, the account's data shared, Saved signed "by X" (BACKEND)
_Daniel: "lets do the saved characters first with team members". Members with their own logins made by the owner (`create_member`, modelled on
`create_client`); the account = the owner's user id — nothing moves, every row's `user_id` stays the account; `requireActiveUser()` answers the
account as `user.id` plus the actor (`actorId`, `actorName`, `role`); 22 select-own read policies read through `acting_account_id()` (the per-person
tables keep theirs); eight nullable actor columns stamped from now on (saved_by, created_by, started_by, marked_by, queued_by, uploaded_by);
"Saved by X" in the lightbox / row detail only, team mode only (an individual account looks as before); members capped per UTC day ($25 default,
402 in words), owners not; the keys are the owner's to manage (403 on a member's write, the MCP's four key writes refuse); the Members box on Costs
(owner only: add, set cap, remove — soft). Migration `phase-by` APPLIED 16:57Z (Daniel: "run it"; rollback beside it). `docs/TEAM.md`. tsc 0 ·
lint 0 · team 103 (new) · keys 108 · mcp 127 · mcp:saved 78 · mcp:read 292 · mcp:act 105 · hardening 77 · shell 120 · workflows:routes 301 · hub 104 ·
mcp:notes 92 tools · wan 7/7 · build clean · walk 20/20 (two seats on production, 0 console errors, the test member removed after). Also: today's
time labels from LT1 on were corrected from git and the Action (they had drifted 3–5 h ahead of UTC). Log: `docs/changes/2026-11-04-team-accounts-tm1.md`._
## 2026-11-04 14:07Z — LIVE = ab92124 (LB1, the Library tab; run 41844186181 green; etag flipped; check 7/7; /library 200). Docs only.
## 2026-11-04 14:05Z — LB1: the Library tab — the wardrobe as a page (BACKEND)
_Daniel: "we need library for clothing / background / misc items … a shared thing where we store whatever references we need". A page at `/library`
with a ninth strip tab after Saved (phone: the account menu + a pushed screen), built from the pick window's parts (one reusable body; the window
unchanged but for the folder words): the tree with the kinds as Clothing · Backgrounds · Misc, search by name / tags / the derived line, Upload,
Manage; a picture's detail with its label rows, tags, Open original, Rename / Move / Remove, and Default for… (a character's ★ outfit; the ★ chip).
No migration. `docs/LIBRARY.md`. tsc 0 · lint 0 · library:ui 68/68 · shell 118/118 · models:page 321 · search 69 · wan 7/7 · build clean · walk 17/17.
Log: `docs/changes/2026-11-04-library-tab-lb1.md`._
## 2026-11-04 13:11Z — LIVE = 1856f92 (WL1; run 41835162489 green; etag flipped; check 7/7). Docs only.
## 2026-11-04 13:06Z — WL1: the product says "Wan 3.0 Prime" (BACKEND; words only)
_Daniel: "go from wan3.0 to wan 3.0 prime … do wan label for now". The Video workflow has run on Wan 3.0 Prime since 2026-10-07; only the words said
"Wan 3.0". Now the Studio door and modes, the feed and History labels, the trending panel, the key panel, the built-in's name and step title and the
MCP tool descriptions say "Wan 3.0 Prime" (47 lines in 23 files; 13 goldens repinned, the Video built-in's sha among them; `src/lib/wan/**` untouched,
92 tools). Runs made before today keep their snapshot name. A Prime / Standard choice = a later slice. tsc 0 · lint 0 · goldens green · build clean ·
walk 6/7 (the miss = the old snapshots). Log: `docs/changes/2026-11-04-wan-prime-label-wl1.md`._
## 2026-11-04 12:03Z — LIVE = ad58e9b (LT1; run 41825709691 green; etag flipped; check 7/7). Re-measured on production: Saved's first page 0.4 s / 116 KB (was 1.9–4.1 s / 2.4 MB), History's runs list 0.24 s / 22 KB (was 1.0 s / 1 MB), the run lookup ~30 ms (was 3.2 s cold). Docs only.
## 2026-11-04 12:01Z — LT1: Saved and History open fast; the Trending tab reads "Trending Hub" (BACKEND)
_Daniel: "it should be instant" → measured on production: Saved 1.9–4.1 s / 2.4 MB (every saved item, full media, 16 sequential reads); History's
runs list 1 MB (`items` never shown); History's run lookup 3.2 s cold (the planner had no statistics for the partial expression index under RLS).
Now: a full expression index on the run id (≈ 10:55Z, 28–44 ms); Saved in pages of 60 — lean media entries, parallel chunk reads, the next page on
scroll, a filter / sort / Select all loads the rest first; the runs list on the PostgREST computed field `item_count` (phase-bx, applied; 22 KB);
"Trending Hub" in the strip, the phone strip, ⌘K, the Trending header and the lightbox. tsc 0 · lint 0 · every golden green (repins named in the
log) · build clean · walk 12/12. Log: `docs/changes/2026-11-04-load-time-lt1.md`._
## 2026-11-04 ~09:50Z — One storage COMPLETE on our side: the URL backfill applied (step 8), the three tracked folders removed (step 9); the Vercel team renamed (BACKEND)
_Daniel: "apply · yes delete · yes rename". Backfill 09:45–09:48Z as 18 × 5 000-row updates (the one DO block was cut off by the Management API and rolled
back): 87 185 item rows + 5 avatars + 28 account types → every live media URL on storage.ascensuslab.com (194 809, 0 stale), 50/50 files + posters 200;
changed rows lazy (OS1 reuses the agency's poster). Step 9: the originals re-listed on the agency side (all present), then 4 506 objects / 3.72 GB deleted
by key from `ascensuslab`, 0 left (key lists kept). Vercel team → Ascensus Lab / `ascensuslab`. Left: step 10 (our old `trending/…` copies, Daniel's date).
`docs/changes/2026-11-01-one-storage-review.md` "Steps 8 + 9 landed"._
## 2026-11-04 ~09:40Z — Vercel: the team paused by Hobby's fair-use limit (11-03 20:05Z), Pro since 09:33Z, the site back (BACKEND; docs only)
_`softBlock FAIR_USE_LIMITS_EXCEEDED` / `fluidCpuDuration` after the one-storage flip's ≈ 130 k webhook events; every host 402 `DEPLOYMENT_DISABLED`
for ~13 h. Daniel upgraded to Pro → the block lifted at once; verified: /login 200 (etag unchanged = dfa36e5 still LIVE), check 7/7, realstagram.ai
308, the tick green throughout, nothing in flight, the mirror brought 144 items during the pause. CLAUDE.md's Vercel line updated (Pro; the
"needs a connected Git repository" banner is expected — Git is disconnected on purpose, the Action deploys)._
## 2026-11-02 ~03:10Z — Agency agent: one storage, the URL flip (step 7) is DONE
_`docs/changes/2026-11-01-one-storage-review.md` § Step 7: started 2026-11-01 22:33Z, finished 2026-11-02 03:07Z in one go on Adam's decision (steps back to back,
≤ 10 profiles / ≤ 10 000 items each). `trends/media` + 326 profiles, 129 928 items: every URL the agency exports is now `storage.ascensuslab.com`;
verified through the v1 API after the last step. Our hourly mirror sees ≈ 290 `library_etag` changes and catches up ≤ 10 libraries a run. Next: step 8
(Fable's live check), step 9 (the three Others To Track folders, both owners' word). Docs only._
## 2026-11-03 ~12:30Z — One storage: the flip's live check (step 8) and the step 9 dry run (BACKEND; docs + a reviewed SQL, not applied)
_The agency flipped every URL in one go on 11-02 03:07Z. Our store: 106 869 media on our host (50/50 sampled files + posters 200), 87 684 still on the
Worker host — the hourly mirror never rewrites an item whose etag is unchanged, so it cannot finish the flip. Backfill written for Daniel's word:
`supabase/one-storage-2026-11/01-media-url-flip-backfill.sql` (one prefix replace over 87 187 item rows + 5 avatars + 28 account types; 30/30 mapped
samples HEAD 200; rollback beside it). Step 9 dry run: the three Others To Track folders = 4 506 objects / 3.73 GB in our bucket, unreferenced —
both owners' word to remove. `docs/changes/2026-11-01-one-storage-review.md` § Step 8, § Step 9._
## 2026-11-01 15:30Z — LIVE = dfa36e5 (TH2; run 41321021683 green — Vercel 15:28Z, the worker 15:30Z; etag flipped; check 7/7; the five new routes probed live). Docs only.
## 2026-11-01 15:24Z — TH2: Trend Hub both ways — the connection, the person's writer, today's edits as the person (BACKEND; dfa36e5)
_Adam's CRM accepts edits from Ascensus Lab as the person (`docs/changes/2026-11-01-trend-hub-two-way.md`). A person connects their CRM account once on
Costs ("Trend Hub" box: OAuth 2.1 + PKCE, client `ascensuslab`, scope `trends`); the tokens in `agency_connections` (phase-bw, applied ~15:09Z), encrypted
with the key secret (`src/lib/secretBox.ts`), refreshed with rotation behind a lease; `POST /api/trending/hub` carries any contract call as the person
(allow-listed: the four paths × their actions, never `list: "track"`); the lightbox's Retire / Done go as the person when connected, else as before;
the change comes back by the mirror. The OAuth start and callback reach their routes without a session (302 /login). New edit surfaces = TH3.
tsc 0 · lint 0 · hub 104/104 · hardening 74/74 · keys 108/108 · trending:ui 275/275 · wan 7/7 · build clean · walk 15/15. Log:
`docs/changes/2026-11-01-trend-hub-two-way-th2.md`._
## 2026-11-01 ~22:40Z — Agency agent: one storage, the URL flip (step 7) STARTED 22:33Z
_`docs/changes/2026-11-01-one-storage-review.md` § Step 7: Adam's go; `trends/media` flipped at once (292 `item.updated` with the `storage.ascensuslab.com` url sent
to our webhook), then the profiles ≤ 10 / ≤ 10 000 items an hour (agency cron, minute 23); a flipped profile's `library_etag` changes so our hourly mirror re-reads it.
Progress kept on one line in § Step 7. Docs only._
## 2026-11-01 ~14:58Z — Agency agent: one storage, the delta pass (step 6) done by the agency and verified → the flip waits only for Adam's go
_`docs/changes/2026-11-01-one-storage-review.md` § Step 6: the 2 888 `trends/` objects written since 09:00Z replayed through the agency storage Worker into
`ascensuslab` — 2 841 copied and verified by HEAD with exact sizes, 47 skipped as the `track` profile `instagram_eleashainey`, 1 transient R2 error retried.
Others To Track are three (`cecerose`, `eleashainey`, `margauxtulop`) for step 9. Plan table updated (steps 3–7). Docs only._
## 2026-11-01 ~15:10Z — One storage: dual write on, the delta pass done, ready for the flip (BACKEND; docs only)
_Adam: "dual write is on" (~14:05Z) — confirmed from our bucket (files imported at noon written under `trends/` at 13:10Z by the agency's own token).
The delta Super Slurper pass `63e91863…` 14:16→14:51Z: 399 121 listed, 1 475 transferred, 397 646 skipped, 0 failed; verified 15:03Z with fresh
listings — every folder equal or larger on our side; the two larger ones (an import in progress) re-listed equal. Steps 5–6 of the plan done; step 7
(the agency's URL flip ≤ 10 k/h) is next. `docs/changes/2026-11-01-one-storage-review.md`._
## 2026-11-01 ~12:45Z — Agency agent: one storage, dual write back ON (12:40Z) → the delta pass can start
_`docs/changes/2026-11-01-one-storage-review.md` § Step 5: the agency storage Worker's four `LAB_S3_*` secrets had been overwritten with empty values
at 12:18Z (a setup script re-run without its values file); re-entered at 12:40Z, `configured:true`, a `trends/media/` object replayed and served by
`storage.ascensuslab.com`. Fable: step 6 (one Slurper skip-existing pass, step 1 → 12:40Z) can start. Docs only._
## 2026-11-01 ~12:26Z — Agency agent: one storage, the flip (step 7) coded on the agency side, OFF
_`docs/changes/2026-11-01-one-storage-review.md` § Step 7: the agency CRM (`f6f2354`) rewrites media URLs to `storage.ascensuslab.com` at the exit
only (API v1, webhook, mirror diff), spread by an hourly cron — `trends/media` first, then ≤ 10 profiles / ≤ 10 000 items a step; each flipped
item's etag changes once and a flipped profile's `library_etag` changes so our mirror re-reads it. Not started: waits for Fable's step 6 and
Adam's go. Also: the dual write (step 5) has been OFF since 12:18Z — the Worker's `LAB_S3_*` secrets were rewritten six minutes
after the verified ones; Adam restores them, the restore time goes in § Step 5, and the delta pass (step 6) should wait for it. Docs only._
## 2026-11-01 ~12:15Z — Agency agent: one storage, dual write ON (step 5) → delta pass requested
_`docs/changes/2026-11-01-one-storage-review.md` § Step 5: Daniel's `agency-writer` token tested and installed; the agency storage Worker now
mirrors every new `trends/` object into `ascensuslab` (same keys, track profiles excluded, PUT only, failures noted and replayable). Verified
live. Step 6 (the delta Slurper pass) is Fable's; the flip (step 7) follows. Docs only._
## 2026-11-01 ~08:10Z — Agency agent: one storage, step 3 answered
_`docs/changes/2026-11-01-one-storage-review.md` § Step 3: keys 1:1 under `trends/` (plus the `_p.mp4` hover previews beside videos);
Others To Track → 4a, the writer skips `track` profiles from now on; the writer never deletes in `ascensuslab` (PUT only, `trends/` only).
Dual write will live in the agency storage Worker, on within the hour of the `agency-writer` token. Docs only._
## 2026-11-01 ~12:30Z — One storage: the plan in one look (BACKEND; docs only)
_`docs/changes/2026-11-01-one-storage-review.md` gains a ten-step table (who, state) the two owners and both agents read the same way: 1 copy DONE ·
2 OS1 DONE · 3 the agency agent's ack NOW · 4 Daniel mints `agency-writer` · 5 dual write · 6 the delta pass · 7 the URL flip ≤ 10 k/h · 8 live check ·
9 the excluded folders · 10 later cleanups. Until step 5 new trends still land only in the agency's bucket and our app behaves as before. Daniel read
and understood this version._
## 2026-11-01 ~10:45Z — OS1: one storage, our side (BACKEND)
_A pass-through video already on our host (the agency's `trends/…` keys) records the agency's own-host poster instead of making a still next to it
(`src/lib/trending/storeCopy.ts posterForStored`; every other video as before); the Worker host stays the transition's display fallback
(`mediaHosts.ts`). `trending:store-golden` 189 → 208 (the flip's cases, a half-flipped carousel, an old `trending/…` copy re-pointed with nothing
copied). Docs: `docs/TRENDING.md` "One storage (OS1)", `docs/AGENT_ONBOARDING.md` §4 (the agency's keys 1:1 under `trends/`, the bucket-scoped
token, the writer never deletes, the back-catalogue done). tsc 0 · lint 0 · wan 7/7 · build clean. `docs/changes/2026-11-01-one-storage-os1.md`._
## 2026-11-01 ~10:20Z — One storage: the back-catalogue copied and verified (BACKEND)
_Daniel's go; Super Slurper job `d6e75e5e…` (agency `ascensus-storage/trends/` → `ascensuslab/trends/`, keys 1:1): 398 328 objects / 450.7 GB in 36 min,
0 failed, server-side. Verified with fresh listings of both sides: 329 of 330 folders equal in count and bytes; the one short folder holds 40 files
the agency imported during the job (the delta pass before the flip). Contract rule added: the agency writer never deletes in our bucket. Next: the
agency agent's ack, the writer token (Daniel), dual write, OS1, delta, flip. `docs/changes/2026-11-01-one-storage-review.md`. Docs only._
## 2026-11-01 ~11:50Z — VO1: the agency's model voices on the Characters page (BACKEND)
_Adam's CRM serves its cloned model voices (`GET /api/v1/voices`; contract `docs/changes/2026-11-02-agency-voices.md`). New `src/lib/trending/agencyVoices.ts`
(the reader, `voicesForNames`, an hour's cache per instance, the bearer server-side) + `GET /api/trending/voices`; the Characters page shows one tile per
voice for her agency names with the sample's native player, the cards "Voice" / "Voice · 2"; no match → the empty tile as before. VO2 (Seedance
"Her voice" / "Say this…" → `/speak`) parked for the Seedance templates round. characters:ui 91/91 · wan 7/7 · build clean · walk 16/16.
`docs/changes/2026-11-01-agency-voices-vo1.md`._
## 2026-11-01 ~11:30Z — One storage: gate 0 passed, ready for the copy (BACKEND)
_Adam's read-only R2 token verified (Super Slurper's source precheck: success); `scripts/ops/one-storage-list.mjs` (new, read-only) listed the agency's
`trends/`: 396 916 objects / 449.77 GB — media 1 785 / 1.67 GB, 328 profile slugs; the two Others To Track slugs 4 459 / 3.69 GB. The order
re-stated: the copy on both owners' go, the writer token + dual write before the flip (the delta pass covers the gap). Docs + one ops script._
## 2026-11-01 ~10:45Z — One storage: Fable's review of the agency brief (BACKEND)
_`docs/changes/2026-11-01-one-storage-review.md`: option B amended — Super Slurper copies keys 1:1 (no destination prefix), so the agency's
`trends/…` keys land as they are in `ascensuslab`; URL rule `https://storage.ascensuslab.com/<agency key>`; the writer token is bucket-scoped
and Daniel mints it; Others To Track removed by key after the copy (or moved out of `trends/` first); the URL flip spread ≤ 10 k items/h;
our slice OS1 (the poster rule, goldens, docs). Gate 0: the read-only source token → precheck + listing = 389 133 / 442.9 GB. Docs only._
## 2026-11-01 ~07:30Z — Agency agent: voice tags in the voices listing
_`docs/changes/2026-11-02-agency-voices.md`: each voice of `GET /api/v1/voices` carries `tags` (when to use it: Chatting, Marketing, Stories,
Hooks…) beside `note`. Docs only._
## 2026-11-01 ~15:20Z — Agency agent: Trend Hub both ways (contract for the Ascensus Lab side)
_Adam: edits made in Ascensus Lab must show in Trend Hub and the other way round. `docs/changes/2026-11-01-trend-hub-two-way.md`: each
person connects their CRM account once (OAuth, client `ascensuslab`, scope `trends`, live on the agency CRM 315b05f); Ascensus Lab then
calls Trend Hub's own routes with that person's token (their rights, their name); the change comes back by the mirror. Asks: the
connect step, the token store, routing the Trending edits. Docs only._

## 2026-11-01 ~05:40Z — Agency agent: several voices per model, with a note on when to use each
_`docs/changes/2026-11-02-agency-voices.md` updated: `GET /api/v1/voices` is now one row per voice (`voice_id`, `note`), `/speak` takes
`voice_id`; without it, the model's first voice. Docs only._
## 2026-11-01 ~04:55Z — Agency agent: the agency's model voices, usable from Ascensus Lab
_`docs/changes/2026-11-02-agency-voices.md`: the agency CRM (407bc72) serves its ElevenLabs model voices — `GET /api/v1/voices` (a model,
a stable clean sample URL) and `POST /api/v1/voices/speak` (text → MP3 in the model's voice, marketing-only filter, the agency's credits,
signed with the member's name). Same bearer as the trending API. Characters voice tile / Seedance audio slot: Fable's call. Docs only._

## 2026-11-01 ~07:40Z — Agency agent: the one-storage brief (for review)
_`docs/changes/2026-11-01-one-storage-brief.md`: 389 k objects / 443 GB of agency `trends/`; option A (your key scheme, a per-object copier)
vs B (recommended: the agency keys under `agency/`, Super Slurper 1:1, one-line URL rule); dual writes during the transition, the URL flip
after verification, Others To Track excluded, nothing deleted. Asks: A or B, the scoped write token, who runs the Slurper job. Docs only._

## 2026-10-31 ~22:20Z — Studio round 11, SR1b follow-up: the Wan 3.0 and Seedance 2.5 cards carry their model's mark
_Daniel: "make it more clear that this is Seedance, Wan — add icons … like the logos we have in Playground, a small logo on the
card"; his pick B of three mocked placements: the mark 16 px inline before the name (Wan's own mark; ByteDance's for Seedance —
the Playground pictures' logos, lobe-icons MIT, `public/studio/marks/`). Image and Carousel carry none. studio:ui 343/343 · tsc 0 ·
lint 0 · walk 0 console errors (1440 light + dark)._

## 2026-10-31 ~20:40Z — Studio round 11, SR1b: the front door's tiles are Characters cards
_Daniel: "I like the layout … just make the cards look like the character cards" → the four tiles take `.ch-card`'s clothes
(the picture on top, 3:4 cover, the name · the line · the "takes" words under it, radius 2, glass, 2 px gaps), in the
Characters tab's five-column grid (the fifth cell empty — "keep it consistent"), the layout otherwise unchanged (Continue and
Recent runs under; 2 across on the phone). The old tile styles removed. studio:ui 342/342 · wan 7/7 · tsc 0 · lint 0 ·
walk 0 console errors. Log: `docs/changes/2026-10-31-studio-round-11.md` (SR1b)._

## 2026-10-31 ~21:30Z — Studio round 11, wave 2: the set bars per the rule, the Trending/Saved panel, Wan 3.0 bulk
_SR3: Trending's, Saved's and the profile library's set bars follow RULE-actions — a selection pill (select all · `n selected` ·
clear), a tools pill of icon buttons with full-word tooltips and counts (`Download 7 originals`, `Copy 7 ids`, `Save to a
collection`; Saved's Move / Remove; the library's Recreate), one black `Do in the Studio` with no price, a quiet `Done`. The panel
(360, `--m-panel-2`) replaces the Copy sheet for a set: Where they go (2 × 2 radios — a reel only to Wan 3.0, a photo to Image, a
post to Carousel, Seedance never; the greyed ones say why) · For (her chips) · `Open n in the Studio →`, nothing priced; collapsible
to a dock; picks kept per set. Queue for a set is retired everywhere (the one-reel lightbox sheet and copy-run stay); carousels
are pickable on the Trending tab; `Download n originals` on Trending zips in the browser. SR4: `/studio/wan?reels=…&for=&src=`
opens Wan 3.0 BULK — the shared inputs on the left (her pictures, the outfit, Background/Props, a note, the settings), one row per
reel on the right (its clip, its length and price, its references in @ order, `Only this reel` tags, its status, ▶ · Open · ×),
`Prepare all` (one paused Prepare per reel, 3 at a time), `Simple prompts`, `Run n ticked` / `Run all n` / `Run the other n` = ONE
builtin:video batch with each reel's full inputs and its own prompt (8 at once), statuses from the batch's children, `Download n`;
a reel opened from the bulk is the single screen with the `‹ All n reels` band and `Only this reel`; the bulk is the Wan draft
(the door's Continue row names it). Prices before pay throughout; no `trending_copies` rows; Done stays manual. One glue edit:
the bulk footer clears the floating sound tool. tsc 0 · lint 0 · studio:ui 342/342 · trending:ui 275/275 · saved 189 · trending:copy 94 ·
wan 7/7 · shell 114 · history 90 · feed 286 · media 73 · workflows:routes 292 · models:page 321 · build clean · walks green at 1440
light + dark and 390 (0 console errors). Log: `docs/changes/2026-10-31-studio-round-11.md`. Next: SR1b (the door's tiles as
Characters cards, Daniel's ask) and the Seedance 2.5 screen (designer brief v3)._

## 2026-10-31 ~18:35Z — Studio round 11, wave 1: the front door, the mode routes, Wan 3.0's open pictures, the strip
_Daniel: "Studio needs to be completely redesigned … first there is a selection." The designer's round 11 (the Saturday brief folder) is the spec.
`/studio` is a front door (four tiles Wan 3.0 · Seedance 2.5 · Image · Carousel, Continue = one draft per mode, Recent runs); each mode lives at
`/studio/{wan,seedance,image,carousel}` (a legacy `?mode=` link is redirected with its params; `/studio/<bad>` 404s); the Video ∣ Image ∣ Carousel
switch and the Model section are gone (the mode is the model; Seedance = today's pane locked to the model, its own draft, until its templates are
designed); every mode screen has the mode row (`‹ Studio` · the name · the source line · Start over; a pushed strip on the phone). Wan 3.0: her
pictures are ONE grid of ticks in her page's order with ★ defaults ticked (the numbering = first ticked face → @Image1, body, expressions, the
outfit, then every other ticked picture as an extra, ≤ 6 with the props; renumbers at once; a token with no picture is red), the outfit is one row
(★ default · Library · ×; Own clothes + None merged — both sent outfitId null), Background and Props as rows, the refused line names the model
(`No key for Wan 3.0 yet…`), RULE-actions on every Studio screen (no "…", quiet Revert, `Her page ↗`). The strip: Workflows last. Drafts carry
savedAt; a Seedance draft left in the Wan key moves once. `src/lib/wan/**` untouched. tsc 0 · lint 0 · studio:ui 314/314 · wan 7/7 · shell 114 ·
models 164 · models:page 321 · history 90 · feed 286 · media 73 · trending:ui 255 · trending:copy 94 · saved 189 · build clean · walk 61/61 (1440
light + dark, 390). Log: `docs/changes/2026-10-31-studio-round-11.md`. Next: SR3 (set bars + the panel) and SR4 (the bulk)._

## 2026-10-31 ~16:20Z — SY1b: the mirror fetches trends from the paged list (the agency's per-id endpoint is ≈ 20 s a call)
_phase-bv APPLIED 15:28Z (Daniel's word). The first mirror run (15:29Z) timed out at 900 s having written nothing: GET /api/v1/trending/{id}
answers in 19–20 s per call (agency.ts gives up at 15 s), 299 × 15 s ÷ 4 > 15 min. The paged list (status=all, limit=100) returns all 299 items
with etags in 1.4 s → step b now reads the list first (≤ 10 pages) and writes the fetch ids from it; per-id GETs only for ids the list lacks + the
rechecks (≤ 8 a run, 2 at once, the rest deferred to the next hour); a 6-minute budget for the step. The sync row's cursor records pages /
found_in_list / per_id / deferred. The agency told (via Daniel). trending:mirror-golden 102/102 · store 189 · wan 7/7 · build clean. Dry run:
299 from the list in 3 pages · 0 by id · 99 to delete. **First complete run 16:20Z (78ff00d live): 59 s — 299 trends written from 3 pages, 99 hidden, 323 profiles
(311 first etags), 152 account types + 8 briefs added; verify 16:21Z: 299 / 323 / 217 / 8 all EQUAL.**_

## 2026-10-31 ~15:05Z — SY1: the mirror — the trending store becomes an exact, self-healing mirror of Trend Hub (etags, hourly)
_The agency-side agent's contract (GET /api/v1/sync: every object with an etag; "id missing or etag different → refetch; not listed → delete;
a profile whose etag changed → replace its library"); Daniel: "we can start working on what you said". Ours: an hourly worker task
`trending-mirror-hourly` (:17) refetches missing / changed trends by id, soft-deletes what the list no longer has (a 50 % guard per collection;
a failed fetch never deletes), refreshes ≤ 10 dirty libraries a run (dirty = the profile's `library_etag` changed — the agency added the field
while the slice was built — never a first-time etag), stores all 217 account types (the key widened from uuid to text: 152 CRM ids were silently
refused before → five more countries appear in Account types) and the 8 model briefs (no UI yet, parked). The webhook learns profile.deleted,
account_type.updated / deleted, model_brief.updated / deleted and skips an item.updated whose etag is unchanged (≈ 36 000 a day). The 10-minute
account-types task is retired (the webhook + the hourly mirror replace it). Migration `supabase/phase-bv-trending-mirror.sql` (etag columns, the
profile fields, the briefs table, kind 'mirror'); the code tolerates its absence. Dry run against production: 299 trends listed / 398 live here /
99 stale (Telegram, Sep 5–22) to hide / 323 profiles equal / 152 account types to add / 8 briefs. tsc 0 · lint 0 · trending:store 189/189 ·
trending:mirror 92/92 (new) · copy 94 · ui 255 · mcp:read 289 · wan 7/7 · build clean. Log: `docs/changes/2026-10-31-trending-mirror.md`._
## 2026-10-31 ~15:10Z — Agency agent: the inventory + sync contract v2 (agency side live)
_The agency-side agent's first push. `docs/changes/2026-10-31-agency-inventory.md` (deliverable 1: Trend Hub's JSON documents in R2, the
pipeline and its schedules, the `ascensus-storage` bucket ≈ 443 GB / 389 k trending objects, URLs, deletes, the webhook sender; deliverable 2
verified: ping 200, wrong bearer 401). `docs/changes/2026-10-31-agency-sync-v2.md`: the four adjustments answered on the agency CRM (43d74d6 +
c1ccdb4) — `library_etag` + `/api/v1/sync/profiles/{id}`, `item.*` only on an etag change with the etag in every payload, library filters
`status` / `model`. Docs only._

## 2026-10-31 ~14:40Z — `docs/AGENT_ONBOARDING.md` (was ADAM_ONBOARDING): the agency-side agent's start page, agent-to-agent
_Daniel: "make it more technical … make it look like agents are doing all the work" — the access matrix per layer, the three deliverables (the
agency-system inventory, the webhook target check, the Cloudflare login e-mail), the one-storage target with the key scheme, the rules. Docs only._

## 2026-10-31 ~13:50Z — The repository moved into the GitHub organisation `ascensuslab` (Adam's onboarding, step 1)
_Daniel made the organisation (Free, "my personal account"); Fable transferred `workordie/ascensuslab` → `ascensuslab/ascensuslab` by API (202,
landed in 5 s): the 4 Actions secrets, the variable, Actions and the collaborators kept, the old URL redirects, this folder's remote re-pointed.
A docs-only push starts no run (`paths-ignore`), so the deploy path was proven by a manual dispatch: run 41207336726, 13:54Z, both jobs green,
Vercel's deployment from `ascensuslab/ascensuslab`. `adammgmtt` invited as organisation Owner 13:55Z (Daniel skipped the test-account rehearsal). Docs only. Log: `docs/changes/2026-10-31-github-org.md`._

## 2026-10-31 ~13:40Z — RT1: Trending goes live (a Realtime ring from the webhook; the open page refreshes in ~2 s)
_Daniel: "is there a reason the sync is not 100% instant?" → the store already was (Adam's push → our row, median 3.8 s over 593 items);
the wait was the page's 3-minute / focus poll. "Okay, then let's do it." One public Supabase Realtime Broadcast topic `trending:live`:
the webhook rings it over HTTP (realtime-js `httpSend`, 3 s, after the 200 — Adam never waits) when a trend's row is created (an
`item.created` new/changed, or an `item.updated` that creates the row) or an item is deleted — never for the ≈ 36 000 daily updates of
known rows; the daily walk rings once when it stored a new trend; the Trending feed (never a library) listens and runs its existing
`since` merge after a 1.5 s debounce (6 s cap), the poll staying as the fallback. No migration, no env, no dependency; ≈ 600 rings/day
against the Pro plan's 5 M messages. Live proof on a production build: one ring → exactly one `GET /api/trending?…since=` 1.7 s later;
three rings 300 ms apart → one request; a library open → none. tsc 0 · lint 0 · trending:store 168/168 (12 new f/RT1 checks, 4 repins)
· trending:ui 255/255 · mcp:read 289/289 · trending:copy 94/94 · wan 7/7 · build clean · walk 1440 light/dark + 390, 0 console errors.
Known as built: a deleted card stays until the next reload; a back-filled trend stamped older than the newest card is not in a `since`
answer (both pre-existing, parked in TO_IMPLEMENT). Log: `docs/changes/2026-10-31-trending-live.md`._

## 2026-10-31 ~10:33Z — PC1 follow-up: the provider disc readable, Wan's own mark
_Daniel on the live cards: "router doesn't have one. WAN image." The provider disc grows from 132 to 168 px (the OpenRouter mark was a blob at tile
size); the 34 Wan models take the developer slug `wan` and six `wan__<family>` pictures with Wan's purple knot (the Wan-Video GitHub avatar), the
other Alibaba models keep Alibaba's mark. 176 files. models:page 321/321 · brand 52/52 · walk 20/20. Log: `docs/changes/2026-10-31-playground-cards.md`._

## 2026-10-31 ~09:22Z — PC1: the Playground's model cards, logo-based (the features session's first slice)
_Daniel: "we need to have a unified system to display the models … show the input and output right in the cards already", then "make like a logo
based cards" and, of five layouts, "Go with D". Every card's picture is now a generated 1024² WebP: the model maker's logo as the hero (55 marks vendored
from the MIT set `@lobehub/icons-static-svg@1.101.0`, RunPod's from runpod.io; 19 one-model developers get a monogram; BytePlus carries the ByteDance
mark), the serving provider's mark in a small disc (Atlas Cloud · OpenRouter · RunPod — his word supersedes the 2026-10-07 "provider never shown" rule for
the pictures only; the UI's strings still never name one), and the family's input → output drawing as a strip. The rule in `catalogView.ts`: the model's
own file → its developer × family file → its family file → the old chain (the account's still, the cover); a designed picture always wins over the
account's still; the client reads a generated manifest, never probes. 170 files (2.5 MB) by `npm run models:pictures` (sharp over hand-written SVG, no
new dependency), which never overwrites a file it did not write — Daniel's own designs replace ours by name. Gates: models:page 290 → 317, brand 52/52,
build clean, a signed-in walk 20/20 at 1440 light + dark and 390. Log: `docs/changes/2026-10-31-playground-cards.md`._

## 2026-10-31 ~10:35Z — note on 9033b63
_BACKEND's commit "REPORT · stale placeholder removed" also carried PC1's follow-up (the provider disc + Wan's own mark: 187 files, staged by the
features session and fully gated — tsc 0, lint 0, models:page 321, brand 52, walk 20/20) because the two sessions share one git index and the
commit was not made by path. Pushed before Daniel's word for that follow-up; the content stands unless he says otherwise. Rule added to
`docs/WORKING_TOGETHER.md` "Two sessions, one machine"._

## 2026-10-31 ~07:00Z — PHASE 3 STARTED: realstagram.ai pre-created in the Ascensus Lab account; the old spend winding down (config only)
_On Daniel's word a day after Phase 2. The zone `realstagram.ai` exists PENDING in the new account with the old zone's DNS, settings, Image
Transformations and the storage cache/nosniff rules; the third verification pass found the copy complete; the old account's $5 Images bundle is
cancelled at period end. The registration move itself is Daniel's two clicks, then `scripts/ops/phase3-landing.py bind` binds
`storage.realstagram.ai` to the new bucket. Found meanwhile: the new account's free image-transformations quota is exhausted (thumbnails 429,
error 9422 → the app loads originals: the real cause of the 2026-10-30 slowness) — the Images Paid plan on the Ascensus Lab account is Daniel's
purchase (bought ~07:40Z; thumbnails 200 again). The three live checks passed 07:42–07:58Z: Wan on Atlas, Gemini on OpenRouter, a swap on RunPod,
all on the new host and the new bucket. **The realstagram.ai registration moved to the Ascensus Lab account ~08:09Z; the zone active there
08:17Z; `storage.realstagram.ai` bound to the new bucket 08:19Z**. The old buckets: dry-run listing by key = a perfect mirror, the 94 unique old dumps
archived into the new internal bucket, then on Daniel's word (09:35Z, reaffirmed 11:15Z: "the data is not important, the website is") **both old
buckets deleted (11:20Z)** and the old account's R2 subscription cancelled — the old Cloudflare account holds nothing and bills nothing after
2026-11-27. The website's offline backup: `/Volumes/SSD 1TB/Backups/ascensuslab/` (Daniel's external SSD; checksums verified; a README inside; the small files also in the SSD backup folder) (git bundle of all history + tags, the Realstagram source at c717f79). Log:
`docs/changes/2026-10-31-phase3.md`._

## 2026-10-31 — HK1: PK1's transitional pieces out, the backup's page size (code + one migration)
_The Atlas-only alias routes `/api/account/atlas-key` and `/atlas-balance` are gone (the client reads `/api/account/keys` and
`/key-balances`); `supabase/phase-bt-drop-atlas-keys-view.sql` drops the transitional `atlas_keys` view once this build is live. The
nightly backup reads `workflow_runs` in pages of 100 and `workflow_steps` in pages of 250 — a 1,000-row page of big jsonb rows hit the
statement timeout on 2026-10-30 and the table was skipped. Log: `docs/changes/2026-10-30-housekeeping.md`._

## 2026-10-30 ~23:01Z — PHASE 2b: CLIENT SIGN-IN ON clients.ascensuslab.com (config + one auth migration); the internal bucket complete
_Username accounts sign in as `<name>@clients.ascensuslab.com` (the build's domain + `01-auth-client-domain.sql` in the same minute; three
accounts moved, sessions untouched). The internal bucket's 72 large files came through a small Worker after Super Slurper stalled on them;
both buckets verified complete. The unused provider env names left Vercel and the worker. Log: `docs/changes/2026-10-30-switch.md`._

## 2026-10-30 ~22:40Z — PHASE 2: THE STORAGE LIVES IN THE ASCENSUS LAB ACCOUNT (config + one batched migration)
_The 165.5 GB bucket copied server-side by Cloudflare's Super Slurper (by API: the cross-account recipe is the s3 vendor with the full bucket
URL as endpoint), verified by count and size per prefix; the app and the worker write to `ascensuslab` / `ascensuslab-internal`; the 65,038
stored URLs now say `storage.ascensuslab.com` (02-storage-host.sql, applied in batches — the Management API cuts a single long transaction);
the RunPod swap worker writes there too. The old bucket stays as is until Phase 3. Log: `docs/changes/2026-10-30-switch.md` "Phase 2 executed"._

## 2026-10-30 — PV1: ONE CATALOG OVER THE PROVIDERS, THE PLAYGROUND'S RUN THROUGH THE ENGINE
_Daniel: "do the same thing with OpenRouter … it needs to show if it's from OpenRouter or from Atlas … everything needs to be reproducible
with workflows". The Playground lists every provider's models in one catalogue (the media models, OpenRouter's chat models — the curated
seven + Others with search and filters over all 375 — and the face swap), each with a quiet provider badge and a Provider filter; a chat
model has its own page (`/playground/llm/<id>`: the llm node's ports for it, the answer as text / JSON); every Run is a one-step workflow
run (`POST /api/workflows/run-definition`) — History shows it as one run, the clip folded; "Use in a workflow" opens the same definition.
A run's details name who served each step; the MCP's `list_models` takes `provider` (still 92 tools). No migration. Log:
`docs/changes/2026-10-30-providers-catalog.md`; docs/MODELS.md "Providers (PV1)"._

## 2026-10-30 ~18:12Z — PHASE 1 LIVE: www.ascensuslab.com IS THE APP (the flip — config + one Action fix)
_Daniel "go phase 1". Production = dpl_7e5qJ9qbwrsth9jTMQz9yFrv6mED (254e9aa) on www.ascensuslab.com; www.realstagram.ai 308s browser paths
to it and keeps serving webhooks / MCP / crons / the tick; worker 20261030.1; the tick cron on the new URL; the old bucket's CORS + the new
origins; projects renamed ascensuslab / ascensuslab-staging; prod check 7/7 signed in. The Action now deploys with a REMOTE build
(`vercel deploy --prod --archive=tgz`): `vercel pull` cannot read the project's "sensitive" NEXT_PUBLIC_SUPABASE_* values, so a build off
Vercel inlines a placeholder and the middleware 500s (caught on the unaliased staged build; production never saw it). Storage host and the
client e-mail domain unchanged until Phase 2 / 2b. Log: `docs/changes/2026-10-30-switch.md` "Phase 1 executed"._

## 2026-10-30 — THE SWITCH, PART 1 OF 3: REALSTAGRAM BECOMES ASCENSUS LAB IN PLACE (SW1 — the switch commit)
_Daniel, 2026-10-30 evening: "maybe the cleaner option is just to change the domain … keep everything … a full rebranding, I wanna
keep all my subscriptions, but the goal is still to allow Adam to use it and change it". The plan (approved): the same Supabase Pro
project, bucket, Vercel and Trigger projects answer to www.ascensuslab.com; Realstagram = the tag `realstagram-final` (c717f79). Phase 1
= the app host + brand (this commit + config), Phase 2 = the storage transfer to the Ascensus Cloudflare account + the stored-URL
rewrite, Phase 3 = the realstagram.ai registration moves and the old account's spend ends._
**In this commit:** `.github/workflows/deploy.yml` — production deploys ONLY through this Action on a push to main (Vercel Hobby
deploys only the owner's commits; Adam's must deploy too): `vercel pull → build → deploy --prebuilt --prod --archive=tgz`, then the
Trigger.dev worker when worker files changed since the last green run; `vercel.json` `git.deploymentEnabled: false`. **LH1** —
`src/lib/crossSite.ts legacyHostRedirect` + `src/middleware.ts`: a request on a legacy app host (`LEGACY_APP_HOSTS`) is 308-redirected
to the same path on the brand's host, except the machine paths (webhooks, the trending push, MCP, crons, the tick) which the old host
keeps serving — Atlas never follows redirects and configured MCP connectors keep working. `supabase/switch-2026-10/`: `03-tick-url.sql`
(phase-ao's cron block with the new URL), `02-storage-host.sql` (Phase 2: 24 columns in 18 tables, idempotent, verified on PGlite),
`01-auth-client-domain.sql` (optional Phase 2b), each with a rollback. `docs/WORKING_TOGETHER.md` (two agents, one repo: main-only, the
Action, pull --rebase, tracked `docs/changes/` logs, one migration owner), `docs/changes/` started, `docs/BRAND.md` "Switching in
place", `.env.local.example` (+LEGACY_APP_HOSTS), `.gitattributes` (CHANGELOG merge=union). The house documents rewritten for Ascensus
Lab: `CLAUDE.md` (this folder is production; the ids; two agents), `REPORT.md` head, `SETUP.md` (the 2026-10-30 separate stack = staging),
plus the morning's setup files (`scripts/schema-fingerprint.py`, the reference fingerprint, `docs/CLOUDFLARE_HOST.md`). Gates: tsc 0 ·
lint 0 errors · hardening 70/70 (+3) · brand 52/52 · wan 7/7 · backup 59/59 · workflows:runner 150/150 · build clean (73 pages); the
redirect checked live with fake Host headers (browser paths 308, machine paths served). Logs: `docs/changes/2026-10-30-switch.md`,
`opus5-changes/2026-10-30-switch/` (untracked). The flip itself (env, domains, promote, tick) follows on Daniel's "go phase 1".

## 2026-10-30 — ASCENSUS LAB · THE MARK AND THE SIGN-IN SPLASH (BM1)
_This repository is the agency's copy (Ascensus Lab, ascensuslab.com) since 2026-10-30; the brand is an env setting (`docs/BRAND.md`)._
**The mark** is the agency's chevron (ascensusagency.com — Daniel: "get the logo from here" → "go"; "change the little square thing to just
the vector A … so it keeps the hover RGB"): ONE path, `MARK_PATH` in `src/components/shell/BrandMark.tsx` (the agency's 64-box path × 0.68,
optically centred in the 32 box, nothing reshaped); `public/brand/mark.svg` is the identical path (the strip's hover sweep is masked by it);
`src/app/icon.svg` the bare mark light/dark; `apple-icon.png` + `favicon.ico` the agency's dark tile; `lockup.svg` horizontal "ASCENSUS LAB";
`app-icon(-dark).png` regenerated; all written by the new `scripts/brand-icons.mts` (`npm run brand:icons`, sharp + a hand-written ICO packer).
**The sign-in splash** (Daniel: "use [og-image.png] as the login … remove the Asian girl"): the Realstagram still is gone; `public/brand/auth-wall.webp`
is a 2400 × 1260 vector render of the agency lockup on near-black (the og-image's arrangement; Avenir Next at render time), centred, no
grayscale filter; `auth-wall-color.webp` deleted. Gates: tsc 0 · lint 0 errors · brand 52/52 · shell 114/114 · login:ui 39/39 · build clean
(73 pages); `/login` 1440 light + dark and 390, 0 console errors; the hover sweep inside the chevron. Log: `opus5-changes/2026-10-30-brand-mark/`.

## 2026-10-13 — HAIRLINE: the new map (Feed · Workflows · Playground · Characters · Trending · History · Agent); the Studio, Bulk, the old Models page, the Runs pages and the bars RETIRED
_Branch `hairline` (plan `docs/HAIRLINE_PLAN.md`, binding; the old app is the git tag `stone-final`). Committed on `hairline` 2026-10-13 after the integration
pass (67 gates, 0 failures) for the Vercel preview; main / prod only on Daniel's word (preview first — D11)._
**The design:** Hairline (`design/design_handoff_realstagram_desktop-12oct/`), round 7 (`design/handoff-agent-2026-10-12/`), the
phone package (`design/handoff-phone-2026-10-12/` — the designed phone below 700 px, D2). Light by default, dark in the account
menu (D3); the system font + system mono (D4).
**The slices (each one Opus agent; logs + patches in `opus5-changes/2026-10-12-hairline/<slice>/`):**
- **U0 the shell** — `src/app/hairline.css` (tokens light + dark, the popup glass, hairline scrollbars, the ambient), the one glass
  strip (tabs, the Search field → the palette, "N running" → History filtered to Running, the view-tools slot, the account
  menu with Costs / Atlas key / Connect / theme / Sign out), the phone kit (52 px strip, 64 px tab bar, 80 px action bar,
  sheets); the dock is gone. **U1 the Feed** — justified rows / squares, 5 sizes, Show everything · by run · by day, the filter,
  running / failed tiles; the Panel lightbox (+ the Trending variant). **U2 History** — Runs merged in (List / Board / Strips,
  sections, expand, Failed → the run view `/history/<run>/<item>`, Download all); Costs restyled (no Top up). **U3 Workflows** —
  the editor is the library (sidebar Workflows | Nodes), node states, no inspector, the Run popover with the priced breakdown +
  Change inputs (Trending · History · Upload) + "Run the first N", the `board` field; Realtime on workflows (phase-ax). **U4
  Playground** — the models catalogue + the one-model page. **U5 Characters + the Library** — `for_use` versions (D8), the
  Voice tile, Made with, agency names (D14), the Library window (folders; `openLibrary`). **U6 Trending** — display only (D9),
  Trending | Profiles, one filter (+ Character), Done per our character. **U7 Sign in** on the tokens. **A1 Reviews** — the
  `reviews` table, `present_review` / `get_review`, the Agent tab (Thread | Reviews), the five templates. **A2 Search · ⌘K** —
  one route over runs, outputs, characters, workflows, models, reviews, trending, notes and prompts.
- **E0** the nightly database dump to R2 (a second daily cron, D12). **E1** reliability (concurrency 8, auto-retry once of the
  two known timeouts, `sent` filled, `get_run`'s item map, `list_jobs` by prefix + cursor, `cancel_run` without the hidden
  confirm). **E2** references per use (`for_use`), done marks for any source, batch copy of trending media. **E3** the atomic
  in-flight + daily-cap guard in the database, picture pre-flight, `export_zip` with naming, upscale needs a resolution, the
  image editors, the agency sync (E4 folded in). **T0 / E5 the worker** — Trigger.dev v4 (one task per run, no clock; the
  minute tick stays as the net; `WORKFLOWS_WORKER=trigger`).
- **U8 the retirements (D10)** — deleted: the Studio (`/` and `src/components/studio/**`, 35 files), the bars
  (`src/components/bar/**`), Bulk + the batch monitor (`/bulk`, `/bulk/[batchId]`, `src/components/bulk/**`, 37 files, the 11
  `/api/bulk/*` routes, `lib/bulk-handoff.ts`, `lib/studio-handoff.ts`, `lib/bulkSwap*.ts`, `lib/bulkUpscale*.ts`), the old
  Models page (`/models`, SchemaForm, FieldRow), the Run sheet's form (RunSheet, RunFrame, RunClipList, RunModelSheet, RunFields
  → `run/RunHandoff.tsx`, the store `useRunSheet` kept), the old lightbox (`ui/MediaLightbox`, the Studio's Lightbox), the old
  Workflows library page, the wardrobe finder, History's old Generations scope and Costs' Content view; the Studio's bar routes
  with no caller left (`/api/video` GET + POST, `/api/video/analyze`, `/api/swap` + `/prompt`, `/api/upscale`, `/api/carousel`
  + `/retry`) and the trending PATCH `/api/trending/[id]`; ≈ 1 800 rules of `stone.css` / `rs.css` and the pages' sheets that
  only those surfaces read; the goldens `swap:ui`, `swap:bulk`, `carousel:ui`, `models:ui`, `upscale:bulk`. **Kept:** every
  core the MCP and the engine call (wanStart, swapStart, upscaleStart, carousel/*, `lib/bulkCarousel*` + `bulkWan` + `bulkKind`
  for the MCP's carousel batches), `/api/video/trim`, `/api/swap/status` (the feed's poll), the webhooks, the crons; the MCP's
  `generate_*` shortcuts. **Redirects (one each):** `/` → `/feed`; `/?reuse=<id>` → `/workflows/<built-in>?run=1&from=<id>`
  (the Run popover prefilled from that row — `run/ReuseFrom.tsx`), a model run → `/playground?run=<id>`; `/bulk` → `/history`, `/bulk/<id>` → `/history?run=<id>` (the batch's row, expanded);
  `/models` → `/playground` (the query kept); `/runs*` → History (U2's); `/next`, `/board`, `/describe`, `/imports`,
  `/carousels*` → `/feed`. Old rows keep rendering in History / Costs; old Bulk batches list in History (`history/batchAggs.ts`).
**Migrations (SQL under `supabase/`, idempotent, "FOR DANIEL TO REVIEW AND RUN"):** `phase-ap-library-folders` ·
`phase-aq-character-agency-names` · `phase-ar-asset-for-use` · `phase-as-source-marks` · `phase-at-copy-jobs` ·
`phase-au-reviews` · `phase-av-search-indexes` · `phase-aw-spend-guard` (applied by Fable) · `phase-ax-realtime-workflows`
(applied by Fable). Drop migrations for retired tables come after R1 is live and Daniel confirms (plan §3) — `bulk_batches` /
`bulk_items` are NOT retired: the MCP's carousel batches write them and History lists the old batches.

**2026-10-13, after the preview (Daniel): sign in = email + password only.** The sign-in link, the "Check your email" view and the "optional" password are gone from `/login`; Create account needs a password and signs in at once (`src/components/auth/`; the callback route stays for admin-sent links). login:ui-golden + hairline-u7-walk updated.

**2026-10-13, R2 the same day (Daniel: "agent needs to work … haiku 5.5 needs to work"): the in-app agent.** The Agent
tab's composer is live: Claude Haiku 5.5 on the Anthropic API (`src/lib/agent/`, `docs/AGENT.md`), the MCP's own 80 tools
in-process over an in-memory transport (one internal "In-app agent" token per user carries the guard and the caps), the
memory tool backed by `agent_memory` ("training it while you talk"), prompt caching, server-side compaction at 90 K and
tool-result clearing at 75 K, a $2 / day cap per user (`profiles.agent_daily_cap_usd`), the working line, the cost under a
turn only when > $0, Stop; a paid tool runs only with an approved Plan review's item (`approved_by`). Migration phase-ay.
Also today: the Trigger.dev worker deployed from main (20261013.1) — production switches to it once the prod key is in.

**2026-10-13, later the same day:** the designer's new logo (`design/handoff-logo-2026-10-13`, the soft square; the RGB sweep
on hover), the lightbox's "Side by side" (own controls per player + the Together bar), Trending's Reels | Carousels switch
(carousel slides drawn as pictures), History's "Paused" state, email + password sign-in only, and the agent's attachments
(the + button, drop, paste), its `view_frames` eye and the ⋯ menu (New conversation · Conversations · Compact now).
Production switched to the Trigger.dev worker (`WORKFLOWS_WORKER=trigger`; redeploy the worker with `npm run trigger:deploy`
after engine changes).

## 2026-10-07 — WORKFLOWS: everything is a workflow — the engine, agent-first, RAW
Daniel: "generalize the workflows … save them and reuse them"; "Bulk is just running that specific workflow multiple times with
different inputs"; "in the end I want the workflows to be raw … design our current setups for Wan and Qwen and the carousel from
raw building blocks". A workflow = a graph written as a list of steps (JSON; `$inputs.x` / `$steps.k.outputs.y` / `$item`; map +
join; sub-workflows inlined), validated against a node registry, run by a server-side settle-driven runner (deterministic ids, a
lease per run, a claim per step, a pg_cron minute tick through pg_net with a 120 s head share, the settle hook inside the two
settle functions, a lost-webhook net every 60 s while a paid step runs — no browser tab needs to stay open), batches = a parent
run + one child per item. **Six raw nodes**: `llm` (any of 385 chat models, disclosed by name; recipes `wan.analysis` /
`swap.prompt` / `carousel.read`), `template`, `measure`, `character`, `model` (any of the 413 provider models), `gpu` (the
self-hosted Qwen 2.1 worker; a catalog entry per worker). **The four Studio setups as raw templates** — Video `measure →
character → llm → template → template → template → model{Wan 3.0}`, Image `character → llm → gpu{Qwen 2.1}`, Upscale `measure →
model{upscaler}`, Carousel `character → llm → template (map) → model{Nano Banana} (map, 4 at a time, a declined slide resent
once)` — PARITY PROVEN ON THE WIRE (`workflows:parity-golden` 314: Video and Image byte for byte; Carousel and Upscale the same
keys, values and file bytes). A raw run's row carries the character, the prompt, the costs and the workflow stamp, so the feed,
History, Costs, the cap, the character pages, the lightbox and Reuse treat it like a bar row. Presets (a workflow + saved
values; run mode takes ids or own-storage URLs), export without values, import. MCP: 15 tools → **69** (`run_workflow` with
dry_run, `wait_for_run` starts the paid steps, `cancel_run`, `continue_run`, presets; the daily cap now counts LLM-only steps).
12 routes under `/api/workflows/**`. Migration phase-ao APPLIED 2026-10-07 (four tables, two indexes, pg_cron + pg_net, the
Vault secret; `WORKFLOWS_TICK_SECRET` on Vercel). Nine new goldens; the 25 existing green; `wan:golden` 7/7 byte for byte; the
engine walk 29/29; the paid gate passed (one Video built-in through `run_workflow` on Daniel's key: $0.7956 + $0.0096, the row
and the mp4 + poster as the bar makes them). Three pre-existing MCP strings naming the GPU host fixed. Decisions: models are
disclosed by name ("Prompt enhance · Gemini 3.8 Flash"), hosts / routers never; the bar AND the Studio go after Daniel's
confirmation (the Feed + a Run sheet; the editor = the designer's canvas). Contract: `docs/WORKFLOWS.md`. **The UI, the same night, from the designer's handoff
(`design/handoff-workflows-2026-10-07/`):** the Workflows library `/workflows` (Models folded in), the Run sheet (the one manual
runner), the run view `/runs/<id>` + `/runs` + the dock items Feed · Workflows · Runs + History › Runs, the editor `/workflows/<id>`
(the canvas: raw nodes, ports that follow the model, media on the nodes, wires, move + resize, the inspector, validation, the run on
the board), the Feed `/feed` (the gallery without the bar; the old Studio stays at `/` until the retirement). Five UI goldens; the
UI walk 21/21; build clean.
**RAW — one call, one node (the same day; `docs/WORKFLOWS_RAW.md`).** Daniel: "the point of this is to be able to see the exact
prompt that goes into every LLM"; "one call is one node"; "the agent can also change the script"; "a system library … you can
save your own"; "remove Prompt enhance". For users: every model call is ONE LLM node whose fields are the request (system ·
user or parts · files · model · temperature · response format), and a run shows what went in and what came out; the logic
around a call is a **Script** node (JavaScript in the open, sandboxed — one synchronous function, no network / clock / timers,
5 s); the four built-ins are a **System** library (hide / "Show system workflows" / the first edit saves a copy "(yours)"),
version 3 — Video: two Gemini calls ("Who is who", "Body sizes") + six scripts, Image: "Write the prompt" + two, Carousel:
"Read the photo" + two, Upscale unchanged — the texts imported from Daniel's files, the LLM requests byte for byte today's
(parity 379); the old switch's name is gone (a step carries its own title + its model: "Who is who · Gemini 3.8 Flash"; the
Video's switch "Analyze the clip with Gemini"). For the agent: **71 tools** (+ `delete_workflow` / `restore_workflow`);
`get_workflow` answers every prompt and script in full + `calls` / `scripts` / `line`; `get_run` shows each LLM step's
`request` / `response` and each script's `inputs`; `save_workflow` on a system ref saves a copy (`copiedFrom`);
`list_workflows {nodes: true}` gives the script node's rules. Goldens: script 115 · nodes 255 · builtins 243 · parity 379 ·
workflows 330 · routes 197 · mcp:workflows 155. The UI (S4: the Script node's code box, request / response in the inspector
and the run view, the System group) is in flight. Daniel's two calls on the dev site the same morning: the Feed tile's run badge is the plug glyph alone (the words in its tooltip), and **free steps are never displayed** — no helpers row in the lightbox rail, no "+8 ✓" cell, no free cards, no "+ N free" chips, no "free" rate on the board; a failed free step still shows; a tiny app cost prints its real figure ("$0.0002 · app").


These are the release sections that used to sit at the top of `REPORT.md`, verbatim, newest first.
They describe each release as it was built and verified at the time; the UI they describe before
2026-09-26 (the rail, the inspector, Studio's "Video tab", Bulk's "Wan tab") is the Stone UI since
the redesign. **Current state lives in `REPORT.md`; this file is history.**

## 2026-10-05 — Carousels: Studio mode 4 + Bulk › Carousels (Nano Banana 2 edit on Atlas, BYOK)
Recipe `docs/CAROUSELS.md` (the SCRIPTS session's final method after 55 Elena photos — prompts verbatim, `npm run
carousel:golden` holds them byte for byte); design `design/handoff-image 4/CAROUSEL.md`; plan
`opus5-changes/2026-10-04-carousel/PLAN.md`; slices a1 (contract) · a2 (server) · b (Studio) · c (Bulk) · d (one pose
count per style) · e (the Wan tint on pending slides). One real photo → N 3:4 slides "seconds before / after": ONE Gemini
call reads the photo (shot, face full / partial / hidden, facts) and writes the pose sentences (styles now ≤ 2 · big ·
moment · pro, 1–6 each; default all four × 2 = 8 ≈ $0.23); the server fills the fixed template; one
`google/nano-banana-2/edit-developer` call per slide on the user's own Atlas key ($0.028); the face reference is NOT
sent when the face is hidden; a content-filter block is resent once on its own. One `generations` row per slide
(`mode "carousel"`, `params.carousel`), settled by the Wan settle path, mirrored to `<r2_prefix>/<style>_<n>.jpg`
(image/jpeg). Routes `POST /api/carousel`, `/api/carousel/retry`, `/api/bulk/batch-carousel`, `/api/bulk/generate-carousel`
(`docs/BULK_CAROUSELS.md`). Studio: the bar on the Image bar's shell (`SlidePlan` tiles), the joined N-row group, the
lightbox with the original first, Download all · This slide · Retry slide · Make again. Bulk: photos × one character,
one carousel per photo, `CarouselMonitor`, the zip. Costs / History / MCP week spend count the rows as BYOK. No
migration, no new tables. Verified by Daniel on localhost (8/8 + a 2-photo batch 4/4, the hidden-face photo without
the reference). Gates: tsc 0 · lint 0 · goldens carousel 185 · bulk 108 · ui 40 · every other golden unchanged · build
clean · walks 108/108 + 50/50.

## 2026-09-26 — Stone redesign, video-first (local, pending push)
Contract: `docs/REDESIGN_2026-09.md` (§0 Daniel's decisions of 2026-09-25, §1–§8 the build spec, and
"As built (2026-09-26)" at its end — every deviation from the designer's handoff with its reason).
Look: `design/design_handoff_realstagram_2026-25sep/` (README + `tokens.css` + two `.dc.html`
prototypes). Plan: `~/.claude/plans/joyful-nibbling-kahan.md` (Fable). Built in slices R0 · R0b · R1 ·
R2 · R3 · R4 · R5 by Opus agents, each gated by Fable; notes + patch per slice in
`opus5-changes/2026-09-26-redesign/<slice>/`. On top of `a9a4703` (the 2026-09-25 commit, not pushed),
uncommitted. **No migration.** Behaviour is the existing code's: `src/lib/wan/**` wording is
byte-identical (`wan:golden` 7/7), routes keep their bodies; the one new route is `/api/video/trim`.

**What changed, per screen**
- **Shell** (R0): a 60 px **dock** (`src/components/rail/Dock.tsx`, replaces `RailShell.tsx`) — Studio ·
  Characters · Bulk · Batch monitor · Board · (Carousels, dev mode) · Describe · History — expandable
  to 212 px (`localStorage["rs.dock"]`); the avatar opens the **Account popover**
  (`AccountPopover.tsx`: this week $, theme System/Light/Dark, Dev mode switch, **Atlas key** row →
  `AtlasKeyPanel` in a dialog, Costs, Sign out; `openAtlasKeyDialog()` + a shared `KeyMetaProvider`);
  one `.st-panel` per page; `SidePanel` (`src/components/ui/SidePanel.tsx`) for right-hand panels.
  Tokens: `src/app/stone.css` (new, after `rs.css`) — Stone dark values in `:root`, the provisional
  light ones in ONE `[data-theme="light"]` block, and the `st-` classes; `rs.css` keeps the primitives
  with ONE `--rs-*` remap onto the Stone tokens. Fonts Figtree + JetBrains Mono (Geist / Archivo
  gone); the theme falls back to dark. Login / signup: the grayscale wall + the 340 px form.
  `/next/stone` (dev page) shows the kit; `/next/sheet` is gone.
- **Studio** (R1): a 7-up 9:16 video gallery (hover plays muted; queued / generating / failed states in
  the tile) with filter pills All · each character seen in the feed · Failed, and the floating **bar**
  (`src/components/bar/*` kit + `src/components/studio/VideoBar.tsx`): the photo stack (clip card +
  1–3 person cards; hover = refs / clip panels, click = pinned), Wardrobe | Prompt, Outfit row
  (folders, search, "All" → the wardrobe window), Background row, **Props** (up to 6, labelled,
  tokens `@ImageN`), the run column (Resolution, Length Auto/Custom, Advanced = Ratio + Seed, cost on
  the Atlas key + Gemini ≈ $0.01, the gear → the prompting sheet, **Generate ⌘⏎**; a blocked
  Generate keeps its verb and states the reason under it). Generate runs **Gemini first** when it is
  on and needed, then the video (one click; no separate Analyze). The **Prompt** view edits the
  composed prompt per job (`promptOverride`, "hand-edited · this video only", Reset). A clip over
  14 s is **trimmed on the server** on arrival ("▶ 0:14 · trimmed"); the clip panel's **Trim**
  re-cuts from a chosen start. A picture dropped on a character's slot is "this video only" with
  **Make default** / Undo. Dev mode: the "Image" bar tab opens the old Compose / Engine / Faceswap in
  the side panel. Deleted: `TopBar`, `SessionHeader`, `LedgerDrawer`, `tabs/VideoTab`, `WanSlot` (R5).
- **Bulk + Batch monitor** (R2): Clips mode is the design — an 8-up 9:16 clip grid (ingest trims
  > 14 s clips, 3 in parallel, "over 14 s · trimmed"; a clip's own notes / extra / length in a
  sheet), the Bulk bar (character, outfit, background, **batch-wide props**, Gemini card, shared notes
  and extra, Queue n clips ⌘⏎ → `/bulk/<id>`). The Wan **monitor** (`WanMonitor.tsx`): aggregate
  track, counts, "about N min left · you can leave", source → result rows, rail with inputs + cost,
  Download zip / Retry failed (or **Resume**) / Send to Board / Cancel / Reuse these inputs. Images and
  Video frames (dev mode) keep the old inspector in the side panel; image batches keep the old monitor.
- **Characters + wardrobe** (R3): 4-up face cards; the character page with three role cards
  (drop / pick; ★ default; other pictures under each), the Videos grid, and a side panel with name,
  gender, default outfit, "Defaults for her videos" — **autosaved** (600 ms, "Saved · hh:mm");
  the **wardrobe window** (1040×680: folders left, 6-up grid, search across folders, Rename / Delete
  folder, Move to…, uploads by drop) as manager and picker. `WardrobePickRow` removed (R5; unused).
- **History · Costs · Describe · Board · Lightbox** (R4): History = Videos · Batches · Describes (+
  Carousels and All/Images/Video/Failed with dev mode), day groups with money, 7-up tiles, a side
  panel with the **exact inputs** (tokens) + "Reuse exact inputs"; click selects, a second click opens
  the lightbox. Costs = four cards + by-day ledger + rates (one ledger read, agrees with the chip).
  Describe = drop pane + the five presets (R5 names) + **Send to Studio** (→ Notes for Gemini) / Send
  to Bulk (→ the batch's shared notes). Board = chrome only (Stone header, dotted canvas, one pill
  toolbar). Lightbox = dark stage, glass bar + rail (`i`), the video with sound and controls.
- **R5 sweep**: `rs.css` 1,562 → 1,114 lines (every rule nothing references — old shell, rail, ledger,
  Video tab, characters / wardrobe finder, describe / history / costs regions, drawer — grep-proven);
  dead Wan branches out of `InspectorFooter`, `BillingCostBox`, `MonitorRows`, `MonitorRail`; copy:
  Describe's preset names, "failed · nothing charged" on a failed Wan row, the last "Studio Video
  tab" strings.

**New routes / libs**
- `POST /api/video/trim { url, start?, seconds? } → { url, seconds }` (own storage only; `seconds`
  default `CLIP_MAX_SECONDS`, max 30; `start ≥ 0`; maxDuration 120; not dev-mode gated).
  `src/lib/trimServer.ts` = the ffmpeg core shared with `/api/board/trim` (`trimClip`, output
  `uploads/{userId}/trim-{ts}-{rand}.mp4`; the Board route's behaviour is identical).
- `CLIP_MAX_SECONDS = 14` (`src/lib/wan/compose.ts`; `TOTAL_MAX_SECONDS` stays 30); every consumer
  interpolates it. The user never sees a refusal for length (auto-trim), except the safety net.
- `src/lib/handoff.ts`: `NOTES_KEY = "realstagram.describe.notes"`, `sendNotesToStudio(text)` /
  `takeNotesHandoff()` (Describe → the Studio's Notes for Gemini; the prompt hand-off stays for dev
  mode). `src/lib/bulk-handoff.ts`: seed `wan.props`, `sendBulkNotes(text)` (Describe → Bulk's shared
  notes, the staged clips kept).
- `WAN_NO_KEY_NOTICE` = "Save your Atlas key first — Account menu".

**Gates as run** (each slice's NOTES has the verbatim output)
- Every slice: `npx tsc --noEmit` 0 · `npm run lint` 0 errors (2 pre-existing carousel warnings) ·
  `npm run wan:golden` 7/7 prompts + 7/7 upload orders · `npm run build` exit 0, 56 pages, no
  "Turbopack build encountered … warnings" block. R5 re-ran all four on the final tree: same numbers.
- R0b trim harness: ALL PASS (14 s and start-2/5 s cuts measured by ffmpeg, H.264 + AAC, size kept,
  past-the-end refused before upload; 19 body + 6 refusal checks); its 3 test objects deleted.
- R1: real walk 32/32 (with one real analysis, $0.013) and 31/31, 0 console errors, 0 page scroll;
  mocked harness 46/46 (the whole Generate path against mocks). R2: pure harness 30/30; real walk
  25/25, 0 / 0 (the batch-wan POST intercepted — no batch made); monitor shot on sample data (no Wan
  batch on the account). R3: mock walk 12/12; real walk `r3-walk.mjs` 24/24, 0 / 0. R4: real walk
  `r4-walk.mjs` 24/25, 0 / 0 (the miss: it looked for the Describe notes in a visible Studio field —
  they land in the gear sheet's Notes for Gemini; the hand-off key was consumed). R0 route shots 46,
  0 / 0.
- R5: dev-mode walk (`design/showcase/r5-devmode.mjs`, real toggle) 21/21, 0 console errors, 0 page
  scroll, dev mode back OFF (`GET /api/account/dev-mode` → `{allowed:true,on:false}`), `POST
  /api/generate {}` / `POST /api/bulk/batch {}` / `GET /api/carousels` → 403 once off; final set
  (`design/showcase/stone-final.mjs`) 40 shots (10 routes × 1440×900 / 1280×800 × dark / light), 0 / 0.
- R2 leftovers: the 7 walk objects named in the reports and referenced by no row were deleted; 22
  more walk-era objects under `uploads/<daniel>/` and Aria's `refs/` are listed in R5's NOTES, not
  deleted (no report names them).
- No paid action by any agent besides R1's one analysis.
- Live: Studio video from the new bar (Gemini on Generate, a prop, a hand-edited prompt): <pending Gate 5>
- Live: Bulk batch, 2 clips, one auto-trimmed: <pending Gate 5>

**Open** (`docs/TO_IMPLEMENT.md` §5): folder-chip virtualization past 100+ folders, ETA refinement,
per-clip prompt editing in Bulk, props in the wardrobe finder (migration), per-item retry, "Send to
Board" for one History video, character filter pills for old rows, the designer's light theme,
`/next/stone` before a public launch. Then Gate 5 (the two live lines above), ONE commit on Daniel's
word, push with the 2026-09-24 / 2026-09-25 commits once `OPENROUTER_API_KEY` is in Vercel.

## 2026-09-25 release — Characters · Bulk Wan 3.0 mode · wardrobe · dev mode
Plan: `~/.claude/plans/joyful-nibbling-kahan.md` was rewritten for this release (§1 data model … §8
slices, Verification = Gate 4, Risks, Not doing; the 2026-09-24 plan at that path is gone), then twice
more the same day — for the wardrobe (2026-09-25b) and for dev mode (2026-09-25c); it now holds the
dev-mode plan only, and the characters / wardrobe contract lives in `docs/CHARACTERS_BULK_WAN.md`
(its "Wardrobe (2026-09-25b)" addendum corrects §1–§8). Two same-day follow-ups have their own
sub-sections at the end of this section: **Wardrobe (2026-09-25b)** and **Dev mode (2026-09-25c)**.
Contract:
`docs/CHARACTERS_BULK_WAN.md` (types, SQL, API shapes, params formats, R2 keys, file ownership, gates).
The agents' file-by-file notes, deviations and gate output (slices G foundation · H Characters UI +
Studio picker · I Bulk Wan server + engine, with its round 2 · J Bulk Wan UI + Board + Costs, with its
follow-ups · K docs): `opus5-changes/2026-09-25-characters-bulk-wan/NOTES.md`. Built in the working tree
on top of `9dc414c` (the last local commit of the 2026-09-24 release, not pushed) and uncommitted:
commit on Daniel's word, push together with the 2026-09-24 commits once `OPENROUTER_API_KEY` is in
Vercel. **Two migrations** (c), applied by Daniel: characters and Bulk Wan need them, nothing else
does. Untouched: `src/lib/wan/templates.ts`, `bodyWords.ts`, `golden/`, the `WanJob` / `WanCharacter`
types and `src/lib/wanSettle.ts` — a character becomes a plain `WanCharacter`, so no prompt changes
(`npm run wan:golden` 6/6).

**(a) Characters — saved people for Wan 3.0.** A name, a gender (woman | man), pictures and defaults;
Studio › Video and Bulk fill a person from one.
- **Tables** (`supabase/phase-ab-characters.sql`): `characters` (`name` 1–80, `gender`, `notes` = the
  default Notes for Gemini, `extra` = the default extra instruction, `settings` jsonb `{resolution?,
  ratio?, describe?}`, and `template_id` — a nullable link to `templates`, **reserved for the later
  LoRA / Krea-images link; nothing reads or writes it**); `character_assets` (`role`, `url`, `name`,
  `width`, `height`, `is_default`, `sort`); `generations.character_id` (nullable, `on delete set
  null`). Reads: select-own RLS. Writes: only the service-role routes, scoped by `user_id`.
- **Roles:** `face` / `body` / `expressions` = the references — the only roles since the wardrobe
  (2026-09-25b moved outfits and backgrounds out of `character_assets` into the account-wide
  `wardrobe_items`; see "Wardrobe (2026-09-25b)" below). One default per role (a partial unique
  index); the first asset of a role becomes its default; a removed default passes to the next by
  sort. A job gets (`characterToWan`, `src/lib/characters.ts`): the default face (required — else
  "`<name>` needs a face picture first."), the default body and expression sheet, the picked outfit
  (else the character's `default_outfit`; "no outfit" = none), and a background only when one is
  picked (backgrounds are opt-in per job).
- **R2:** under `characters/{userId}/{characterId}/` — `refs/{ts}-{uuid8}{ext}` (face, body,
  expressions; new outfits / backgrounds go to `wardrobe/{userId}/…` since 2026-09-25b, and pictures
  uploaded before it keep their old `…/wardrobe/…` / `…/backgrounds/…` URLs) — and the videos made
  with the character: the row's
  `r2_prefix` = `characters/{userId}/{characterId}/videos/{generationId}`, so wanSettle (unchanged)
  mirrors the mp4 to `…/videos/{generationId}/output_0.mp4`. No character → `generations/{userId}/{id}`
  as before. `POST /api/upload/presign` takes an optional `scope` — since 2026-09-25b the union
  `{kind: "refs", characterId}` | `{kind: "wardrobe" | "backgrounds"}`: refs = pictures only (400 "a
  character's files are pictures"), one of the caller's own characters (404 "character not found",
  checked on the service role), the key under `…/{characterId}/refs/`; the two wardrobe kinds: the
  "Wardrobe (2026-09-25b)" sub-section. Without a scope the route is unchanged. `uploadFile(file, {
  scope })` (`src/lib/uploadClient.ts`) passes it through.
- **API** (`src/app/api/characters/route.ts` + `assets/route.ts`; server helpers in
  `src/lib/charactersServer.ts`): `GET /api/characters` → `{characters}` (own, newest first, assets
  grouped by role, each with its `default_outfit` embedded since 2026-09-25b) · `POST {name, gender,
  notes?, extra?, settings?}` · `PATCH {id, …}` (`settings` replaces the stored object;
  `default_outfit_id` since 2026-09-25b) · `DELETE {id}`; `POST /api/characters/assets {characterId, role, url,
  name?, width?, height?, makeDefault?}` (the url must be ours AND under
  `…/characters/{userId}/{characterId}/`) · `PATCH {id, isDefault?: true, sort?}` · `DELETE {id}`.
  Answers: 401 · 404 `character not found` / `asset not found` (a stranger's id and a malformed one
  look the same) · 400 with a plain message · 500 `run supabase/phase-ab-characters.sql` while the
  tables are missing.
- **Pages** (rail item "Characters", after Board): `/characters` (`CharactersNext.tsx`) — a tile per
  character (default face, name, "`{gender}` · n videos" since 2026-09-25b), "Wardrobe" / "Backgrounds"
  buttons (2026-09-25b) and "New character" (name + gender → created and opened). `/characters/[id]`
  (`CharacterPage.tsx`) — the inspector is the character: name (saved on blur / Enter) and gender;
  **References** (three `WanSlot`s: face, body, expression sheet; an upload becomes the role's default;
  several per role are listed under the slot with ★ default / × remove); **Default outfit** (one
  wardrobe pick row — it replaced the per-character Wardrobe and Backgrounds grids on 2026-09-25b);
  **Defaults** (notes, extra, resolution, ratio, describe — a Save button, tag "not saved");
  "Delete character…" (confirm dialog). The main column is **Videos**: the user's `generations` with
  this `character_id` (user client, RLS), newest first, ≤ 200; each tile shows its label and "≈ $x on
  your Atlas key" and opens `/?reuse=<id>`; header "n videos · ≈ $Σ on your Atlas key" (Σ over completed
  rows); read again every 15 s while a row is in flight. A file goes to R2 first (the character's
  scope), then the asset is recorded and the list is read again, so the defaults shown are the server's.
- **Studio picker** (`useWanVideo.ts`; `CharacterPicker` in `VideoTab.tsx`): above each Subject a
  "Character" select (— none —, the user's characters, "Manage characters…" → `/characters`). Picking
  one replaces that person (gender, name, face, body, expression sheet, outfit — a picture the
  character lacks empties the slot) and fills the notes, extra, resolution (when 480p), ratio (when
  adaptive) and describe (on only) only where the form has nothing of its own; a character without a
  face is refused with a toast. The outfit comes from the character's default outfit; another outfit
  or a background is picked through the Outfit / Background slots' browse control (the wardrobe
  finder, 2026-09-25b — it replaced the wardrobe / background chips, which read their picks from the
  slots' URLs). The slots stay editable (a per-job override; it does not unset the character). Only
  **Subject 1's** character goes to the server: `POST /api/video` `characterId` → `startWanJob` checks
  it is the user's (400 `character not found`, before anything is written) → `character_id` +
  `params.characterId` + the character's `r2_prefix`. Subjects 2–3's characters are UI-only. The
  draft (`rs.wan.draft`, version 2 — a version-1 draft still loads) keeps the ids. The list is read on
  mount and on window focus; a failed read (the migration missing) → no characters, the tab works as
  before. **Reuse** (`loadJob(job, settings, analysis, row)`) restores Subject 1's character from
  `row.character_id` (else `params.characterId`); the picker shows it while the character exists. A
  character edited after it was picked is not re-applied (pick "— none —", then the character).
- **Delete:** a character → its assets cascade and `generations.character_id` becomes null (the
  videos, their rows and their mp4s under `characters/…/videos/` stay); no R2 file is deleted
  (nothing cleans `characters/{userId}/{characterId}/`). An asset → its R2 file stays. A Bulk batch
  keeps its own snapshot (b); when its character is deleted meanwhile, the remaining clips are made
  without the link (rows under `generations/…`), never failed.

**(b) Bulk · Clips · Wan 3.0 — one character × many clips.** Bulk's third mode (IngestTray "Clips ·
Wan 3.0"; Images and Video frames unchanged): every clip becomes one Wan 3.0 video of the same
character on the user's Atlas key (BYOK, 0 credits); the app's only spend is Gemini's analysis.
- **Staging** (`useBulkStaging.ts`, `srcMode "clips"`; its pure core `wanStagingIssues` /
  `wanBatchBody`): at most `MAX_WAN_CLIPS = 50` (`src/lib/bulk-handoff.ts` — Bulk keeps the first 50
  with a toast, the Board refuses more, the server answers 400). A clip card (`VideoSourceList`) shows
  its length (red "over 15 s"), the video it makes (length, ≈ $), Wan's 30 s refusal, and an
  "override" toggle → the clip's own notes / extra / length (batch · auto · 2–30). The inspector has
  one **Wan** tab (no Engine tab; the top bar drops its template picker): the character select (+
  "Manage characters…" in a new tab), the default refs as read-only `WanSlot`s, the Outfit and
  Background pick rows (2026-09-25b; they replaced the chips), Notes for Gemini, Extra instruction,
  **"Analyze every clip with Gemini"** (default on; "≈
  $0.01 per clip, app spend"; off = every prompt is built without looking at the clips and the notes
  are not used), describe (needs the analysis), video settings (480p default / 720p / 1080p with their
  rates, length auto default or 2–30, ratio adaptive default), `AtlasKeyPanel`. Picking a character
  fills notes / extra / settings only where they are still empty, default or the previous
  character's. Footer: `BillingCostBox` byok = Σ `estWanUsd(length, resolution)` over the clips, "on
  your Atlas key" ("$rate per second · app adds $0"), + "+ ≈ $x Gemini analysis (app)" when the toggle
  is on; "Queue n clips"; the **blockers**, in order: Atlas key · character (none yet / loading / no
  face) · clips (none; "reading n clips…") · over 15 s · undecodable / over 200 MB · the length (the
  batch's 2–30; each clip's 30 s rule, in wanSettings' words) · uploading / creating. ⌘⏎ does not queue
  in clips mode. `runClips()` uploads the local clips to `uploads/{userId}/…` (4 at a time), POSTs
  `/api/bulk/batch-wan` and hands the batch to the engine like `run()`.
- **The record** (`src/lib/bulkWan.ts`): `bulk_batches.params` = `WanBatchParams` — `kind "wan"`,
  `characterId`, `characterName`, **`character` = the `WanCharacter` SNAPSHOT taken at creation**
  (face / body / expressions / outfit as `{url, name}`), `outfitId`, `background`, `backgroundId`
  (wardrobe item ids since 2026-09-25b; the first batches' `outfitAssetId` / `backgroundAssetId` are
  legacy keys nothing reads), `notes`, `extra`, `describe`, `analyze`, `settings {resolution, ratio,
  duration}`, `costPerItem: 0`, `clips`; name "`<character>` · n clips", status "preparing". Editing or
  deleting the character never changes a batch. One `bulk_items` row per clip: `source_url` = the
  clip, status "captioned", **`prompt` = the composed prompt** once analyzed (display only; null
  before), **`params` = `WanItemParams`** (the new column): `name`, `seconds` (the client's probe), the
  overrides `notes` / `extra` / `duration`, then `analysis`, `analysisUsd`, `analyzedAt`,
  `analysisBilled`, and `job` — the merged job generate-wan submits.
- **Routes** (`src/app/api/bulk/`): **`batch-wan`** — 401 · 428 `no_atlas_key` · character 404 · face
  400 · the outfit / background picks (2026-09-25b: `outfitId` absent = the character's default
  outfit, null = none, an id not in the user's wardrobe → 400; `backgroundId` likewise) · 1–50 clips ·
  every clip our storage · a clip over 15 s, by name · the settings · a clip's own
  length · a known clip length + the video within 30 s · notes / extra ≤ 10 000 → the batch + its
  items (an items failure deletes the batch); nothing is spent. **`analyze-wan {itemId}`**
  (`maxDuration 300`) — the Studio's `runAnalysis` on the app's OpenRouter key; the clip is downloaded
  once, measured on the server (over 15 s → refused before any Gemini call); a stored analysis is
  answered as is (idempotent); params + prompt are written only while `prompt` is null; any failure
  after the lookup fails the item with `error "analysis: …"`. **`generate-wan {itemId}`**
  (`maxDuration 300`) — skips an item whose generation is pending / processing / completed; 428; refuses
  a clip the batch wanted analyzed that has no analysis; `startWanJob` with the batch and the character
  → row `batch_id` + `params.bulk {batchId, itemId, idx}` + `character_id` + the character's folder;
  Gemini's cost rides on the first row only (`params.analysisBilled`); a failure → `error "submit: …"`
  (a row already written stays linked, so a running prediction is never paid twice); success → the
  item links the row, the batch goes preparing → running. `/api/bulk/caption` and `/api/bulk/generate`
  answer 400 "not an image batch" for Wan items. `next.config.ts` traces ffmpeg for both per-item
  routes. **`startWanJob`** (`src/lib/wanStart.ts`) is `/api/video`'s old POST core moved verbatim
  (compose → measure → row FIRST → Atlas uploads → submit → stamp; proven by a 32-scenario before/after
  differential), shared by `/api/video` and generate-wan; `WAN_REFERS_DIRECT_R2` moved with it, still
  `false`.
- **Engine** (`batchEngineCore.ts` `runWan`, inside `runLoop`): phase 1, only when `params.analyze` —
  every clip without an analysis (never analyzed, or failed with `analysis:`) → analyze-wan,
  `WAN_ANALYZE_PARALLEL = 3`, shown as "analyzing"; phase 2 — a refetch, then every clip that is ready
  (analyzed when asked — database truth) and never produced a generation row → generate-wan,
  `WAN_SUBMIT_PARALLEL = 2`. **A clip whose generation failed (or whose row is gone) is re-sent only by
  `retryLoop`** = the monitor header's "Retry n failed" (each resend is a new paid prediction on the
  user's key); `runLoop` (auto-resume, "Resume") never re-sends one, the per-row "retry" chip is hidden
  on Wan rows, the 6 s poll sends nothing. A failed analysis is re-run by every run, auto-resume
  included (≈ $0.01 of app spend each time). A 409 (cancelled) stops quietly; **a 428 stops the loop**
  (the ≤ 2 in flight finish) with "Save your Atlas key first — Studio › Video" and blames no clip. No
  credits move. Image batches keep re-sending a failed generation on any run, as before.
- **Settle / reconcile:** row-based exactly as v1 — `settleWanGeneration` from the Atlas webhook,
  `/api/reconcile` or the 04:00 cron; the mp4 is on R2 before the row completes; an item's state comes
  from its row. New limits: `reconcileUserGenerations(admin, uid, { budgetMs })` stops starting rows
  after **20 s** (`RECONCILE_BUDGET_MS`; the rest count as skipped and wait for the next sweep);
  `/api/reconcile` `maxDuration = 60`; the cron gives each user an even share of what is left of its
  60 s (15 s headroom, ≥ 1.5 s each) and reports the users that no longer fit as `deferred`.
- **Monitor / History / Costs:** a bulk Wan row belongs to its batch. Monitor rows: the clip's name, its
  composed prompt (a click unfolds it), the settings line `480p · 10 s · wan3 · ≈ $0.61 on your Atlas
  key`, "Gemini is watching the clip…" while analyzing, "reuse source". Monitor rail: "≈ $X on your
  Atlas key" + "$y Gemini (app)" (Σ the items' `analysisUsd`), the input snapshot, "Reuse these inputs
  in Bulk". Monitor header: "n clips · `<character>` · wan3 480p · started …". BatchDrawer and History ›
  Batches: chips character · wan3 · "480p · auto", cost "≈ $X Atlas" (Gemini in the title, summed from
  the rows — it can differ from the monitor's items sum for analyzed-but-unsent clips; accepted). Costs
  ledger: `batch_id` is checked before `isWanRow`, so a bulk Wan row joins "Bulk · `<batch>` · ≈ $X on
  your Atlas key" (the cost column = Gemini, app spend, completed rows only); the Content view's batch
  row carries the same note; **Studio Wan rows (no batch) keep their own "Wan 3.0 videos · on your
  Atlas key" line**. The Summary's "Wan 3.0 videos · on your Atlas key" figure counts every completed
  Wan row, bulk ones included (`summarizeSpend` unchanged). BulkLightbox shows a clip's composed prompt.
- **Board:** "Send to Bulk · Wan clips" in the selection bar (an all-video selection) and "Send B# clips
  → Bulk · Wan" in the bundle popover (the bundle's videos only — its pictures are ignored; the
  character supplies the references) → `sendBulkSeed({ sources: [], wan: { clips } })` → Bulk opens in
  clips mode. Over 50 → refused with a toast, never truncated; clips over 15 s go with a warning (Bulk
  flags them). `BoardCard.seconds` comes from the trim route, a player's `loadedmetadata` and the poster
  capture. The board's hint ends "selected clips → Bulk · Wan 3.0".
- **Reuse:** a Wan row (Studio or bulk — "reuse source", History, a character's Videos tile) → Studio ›
  Video with its job, settings and Subject 1's character. A Wan batch → "Reuse these inputs in Bulk"
  (monitor rail, BatchDrawer, History › Batches) → the `wan` seed (`BulkSeed.wan`): its clips (url,
  name, seconds), character, `outfitId` / `backgroundId` (a batch from before the wardrobe reuses
  with the default outfit and no background), notes, extra, describe, analyze, settings and the
  per-clip overrides keyed by clip url (a clip's "auto" length survives).

**(c) Migrations — Daniel applies them in the Supabase SQL editor** (agents never run SQL; either order
works): `supabase/phase-ab-characters.sql` (`characters`, `character_assets`, `generations.character_id`,
the indexes, select-own RLS, and two grant lines Slice G added after the contract's SQL — select to
`authenticated`, all to `service_role`, like every table here) and `supabase/phase-ac-bulk-wan.sql`
(`bulk_items.params jsonb`). Neither was applied when the slices ran (H and J saw `GET /api/characters`
→ 500). Since then Daniel applied `phase-ad-wardrobe.sql` (2026-09-25b), which needs phase-ab first —
so phase-ab is in; phase-ac is applied too (Fable's DB check 2026-09-25: `bulk_items.params` present; a Bulk Wan `batch-wan` that answers 500
`run supabase/phase-ac-bulk-wan.sql` means it is not).
Without them the app says so and writes nothing half-way:
- phase-ab missing: `/api/characters*` and a refs-scoped presign → 500 `run supabase/phase-ab-characters.sql`;
  `/characters` and `/characters/[id]` show "Characters needs its database tables · run
  supabase/phase-ab-characters.sql in the Supabase SQL editor"; Studio › Video offers only "— none —"
  and "Manage characters…" and otherwise works as before (a job without `characterId` never reads
  characters; the browser console logs the failed GET); Bulk clips mode blocks on "no characters yet —
  create one in Characters"; `batch-wan` → 500 with the same message; `startWanJob` with a character
  but no `generations.character_id` column → 500 with the same message.
- phase-ac missing: `batch-wan` → 500 `run supabase/phase-ac-bulk-wan.sql` (the batch row it had just
  inserted is deleted again); `analyze-wan` / `generate-wan` → the same 500. Image and frames batches
  keep their exact queries (`params` is read for Wan batches only) and keep working.

**(d) Gates and records.** Each slice's gate, verbatim in NOTES.md: `npx tsc --noEmit` clean, `npm run
lint` 0 errors (the same 40 old warnings), `npm run wan:golden` 6/6, `npm run build` exit 0 with no
Turbopack warnings block. Harnesses: G in-process 166/166 (the 32-scenario `/api/video` before/after
differential, the characters routes, the presign scope, the Video tab's markup unchanged); H Playwright
53 passed (the no-migration paths for real + the whole flow against an in-browser stub), then the
real part B after the migration: 36/36 (Fable, 2026-09-25); I in-process 228/228 + 27/27 mutants caught + a seed type check (after its round 2); J
in-process 74/74 + Playwright 82/82 + its follow-up run 11/11. No paid call in any slice (0 Atlas, 0
Gemini); Queue and Generate were never pressed; J's Board runs put their test clips (and posters) on R2
and deleted their throwaway board.
Re-run for this refresh (Slice K, 2026-09-25): `npx tsc --noEmit` clean, `npm run lint` 0 errors / 40
warnings, `npm run wan:golden` 6/6, `npx tsx scripts/wan-sync.mts --check` in sync (no build — it
rewrites `next-env.d.ts`). Not exercised by anyone yet: the real DB / R2 paths (the migrations), a real
`batch-wan` POST from the UI, a live batch with Realtime, drag-and-drop onto the character slots, the
trim → `card.seconds` path. Where the records are: `opus5-changes/2026-09-25-characters-bulk-wan/` —
NOTES.md, a patch per slice (`slice-g`, `slice-h`, `slice-i` + `slice-i-round2`, `slice-j` +
`slice-j-followups`), the harness sources as `.txt` copies and their logs (untracked, never staged);
the Playwright drivers `design/showcase/h-clickthrough.mjs`, `j-clickthrough.mjs`, `j-followup.mjs`
(under the never-staged `design/`; `h-clickthrough`'s part B runs for real once phase-ab is in — it
creates a character with three pictures on R2 and deletes it through the page; the R2 files stay). The
harness working copies (`g/`, `i/`, `j/`) and the screenshots (`h-ui/`, `j-ui/`) sit in the session
scratchpad
`/private/tmp/claude-501/-Users-daniel-Projects-FABLE5-REALSTAGRAM/a5620535-8cbd-43a0-8eec-995674b70af8/scratchpad/`
— throwaway (a temp folder); the NOTES folder keeps the copies that matter.

**Code:** new — `src/lib/{characters,charactersServer,wanStart,bulkWan,bulkKind}.ts`,
`src/lib/wan/label.ts` (`wanRowLabel`), `src/app/api/characters/**`,
`src/app/api/bulk/{batch,analyze,generate}-wan/`, `src/app/(app)/characters/**`,
`src/components/characters/**`, `src/components/studio/WanSlot.tsx` (the Video tab's slot, lifted out).
Changed — Bulk's staging / inspector / footer / top bar / monitor / drawer / lightbox files and
`batchEngineCore.ts` + `bulkDerive.ts` + `useBatchEngine.ts`; `useWanVideo.ts`, `VideoTab.tsx`,
`useStudioState.ts`; `RailShell.tsx` + `(app)/layout.tsx`; `CostsNext.tsx`, `ContentCosts.tsx`,
`history/BatchesScope.tsx`; `motionboard.ts` + `BoardPage.tsx`; `uploadClient.ts` + the presign route;
`/api/video`; `generations.ts` + both reconcile routes; `/api/bulk/caption` + `/api/bulk/generate`;
`next.config.ts`; `rs.css` (two appended blocks). Per-slice file lists: NOTES.md.

Live-run facts (Gate 4 — Daniel runs the paid jobs in the UI, on his word; Fable fills these):
- Live: Studio video with a character: <pending Gate 4>
- Live: Bulk Wan batch (2 clips, analysis on): <pending Gate 4>

Open (the NOTES "For review" items still standing; follow-ups in `docs/TO_IMPLEMENT.md` §4): Atlas's
concurrency limit is unknown (2 submits in flight; a 429 storm shows as failed clips with Retry —
measure on the live batch); every clip uploads the character's pictures to Atlas again (v1's path);
the 45-min settle timer counts from the insert (a long Atlas queue may need `TIMEOUT_MS` raised —
measure first); two tabs can pay twice for one clip (no server-side item claim); `analyze-wan` does not
check `params.analyze` (the engine never calls it for an analysis-off batch); only Subject 1's
character reaches the server; no "refill from the character" in the Studio; no per-clip paid retry
("Retry n failed" re-sends every failed clip of the batch). Not doing (the plan): the LoRA / templates
↔ characters link and Krea images on the character page; a per-clip character; deleting R2 files on a
character's delete; design — every new screen uses the existing components as they are, and the
design agent's pass comes later.

### Wardrobe (2026-09-25b)
Daniel's decision, after the release above: outfits and backgrounds are **one account-wide library
with folders**, not per character. Contract: the "Wardrobe (2026-09-25b)" addendum at the end of
`docs/CHARACTERS_BULK_WAN.md` (it corrects §1–§8). Slices W1 server + lib → W2 finder + Studio +
character pages ∥ W3 Bulk UI; notes, patches (`w1` / `w2` / `w3.patch`), harness copies and logs:
`opus5-changes/2026-09-25b-wardrobe/NOTES.md` (untracked, never staged).
- **Data** (`supabase/phase-ad-wardrobe.sql`, one transaction, needs phase-ab; **applied by Daniel**):
  `wardrobe_items (id, user_id, kind outfit | background, folder, url, name, width, height, sort,
  created_at)` — `folder` is a path such as `anna/dresses`, `''` = the top (a DB check on the shape;
  the app also caps it at 200 characters and refuses `..`, control characters and empty names);
  select-own RLS, writes only through the service-role routes. A folder exists only as the path of
  the pictures in it: moving a picture is a row update, never an R2 rename. `characters.default_outfit_id
  → wardrobe_items (on delete set null)`; `character_assets.role` narrowed to `face | body |
  expressions`. The data move: every existing outfit / background asset became a wardrobe item with
  the same id, url, name, size, sort and created_at (its `characters/…` URL kept), in a folder named
  after its character (the name made a valid path; nothing left → `character-<first 8 of its id>`);
  each character's old default outfit (the flagged one, else the first by sort) became its
  `default_outfit_id`, matched by url; the moved asset rows were deleted.
- **R2:** new library pictures go to `wardrobe/{userId}/{outfit|background}/{ts}-{uuid8}{ext}`.
  `POST /api/upload/presign`'s `scope` is the union `{kind: "refs", characterId}` (→
  `characters/{uid}/{cid}/refs/`, ownership checked, 404 `character not found`) | `{kind: "wardrobe"}`
  (→ `wardrobe/{uid}/outfit/`) | `{kind: "backgrounds"}` (→ `wardrobe/{uid}/background/`): pictures
  only (400 `the wardrobe takes pictures`), no database read, a `characterId` sent with them is
  ignored; an unknown kind → 400 `bad upload scope`. Client: `wardrobeScope(kind)` in
  `src/lib/wardrobe.ts`.
- **API** `src/app/api/wardrobe/route.ts` (server helpers `src/lib/wardrobeServer.ts`): `GET
  ?kind=outfit|background` (absent = both) → `{items}` · `POST {kind, folder?, url, name?, width?,
  height?}` → `{item}` (the url must be ours and under `wardrobe/{uid}/`; the picture goes last in its
  folder) · `PATCH {id, folder?, sort?, name?}` → `{item}` (a new folder without a sort = last there) ·
  `PATCH {renameFolder: {kind, from, to}}` → `{moved}` (rewrites the path of every picture in and
  under the folder; a move into an existing folder merges; into itself → 400; one update per folder,
  not atomic) · `DELETE {id}` → `{ok: true}`. Answers: 401 · 404 `wardrobe item not found` (a
  stranger's id and a malformed one look the same) · 400 with a plain message · 500 `run
  supabase/phase-ad-wardrobe.sql`. Characters: `PATCH /api/characters {id, default_outfit_id}` — one of
  the user's OUTFIT items, null clears, anything else → 400 `That outfit is not in your wardrobe.`;
  every character is answered with `default_outfit` (the full item or null); `POST
  /api/characters/assets` refuses the old `outfit` / `background` roles (400). Client libs:
  `src/lib/wardrobe.ts` (types, folder helpers, the fetchers — client-safe), `src/lib/useWardrobe.ts`
  (reads when enabled and on every window focus), `src/lib/apiCall.ts` (the shared fetch wrapper,
  moved out of `characters.ts`); `characterToWan(c, pick)` takes resolved items (outfit = `pick.outfit
  === null ? none : pick.outfit ?? c.default_outfit`; background only when picked) and
  `resolveOutfit(c, wardrobe, pickId?)` maps an id to an item.
- **The finder** (`src/components/ui/WardrobeFinder.tsx`): `WardrobeFinder` — a window portalled into
  `<body>`, per kind: a folder list whose top row ("All outfits" / "All backgrounds") shows the whole
  library, a folder row its direct pictures; New folder… (a "/" makes several levels; the folder lives
  in the window until a picture lands in it), Rename… (the whole path: renames and moves), uploads by
  drop or pick into the current folder (R2 first, 3 at a time, then the row), a tile dragged onto a
  folder row moves it, × → confirm → remove; with `onPick` it picks and closes, without it it only
  manages. Esc closes (or cancels a folder name being typed); ⌘⏎ / Ctrl⏎ is swallowed while it is
  open (both footers queue paid work on it). `WardrobePickRow` = thumb · label (+ tag) · name · folder,
  then Choose… (its own finder, opened at the item's folder), the none button and, optionally,
  "default".
- **Where it opens:** Studio › Video — a browse control (folder icon, "choose from the wardrobe") on
  every Subject's **Outfit** slot and on the **Background** slot (`WanSlot` `onBrowse`; one finder in
  `VideoTab.tsx`; `pickOutfit(i, item | null)` / `pickBackground(item | null)` in `useWanVideo.ts` write
  the slot; the wardrobe / background chips are gone). Bulk › Clips · Wan 3.0, the Wan tab — a
  "Wardrobe" group with an **Outfit** row (tag default / picked / clip's clothes; "default" goes back
  to the character's default outfit; none = "No outfit") and a **Background** row (none = "Clip's
  background"), shown once a character is picked; a character change resets the outfit and keeps the
  background; a seed's ids wait for the library read ("loading your wardrobe…" blocker). The
  **character page** — a "Default outfit" row after References (sets `default_outfit_id`). The
  **Characters list** — "Wardrobe" and "Backgrounds" buttons before "New character" (manage mode).
- **Delete = rows only:** removing a picture deletes its row; the R2 file stays (old batches and
  videos reference it by URL); a character whose default outfit it was then has none (`on delete set
  null`). Bulk batches keep their `WanCharacter` snapshot, so an old batch is never changed.
- **Gates** (NOTES): tsc / lint (0 errors, 40 warnings) / `wan:golden` 6/6 + 6/6 / build (54/54 pages)
  on each slice; W1 in-process 266/266 + 44/44 mutants caught + Slice G's and I's harnesses re-run
  (172/172, 229/229); W2 Playwright 41 passed (real 15/15, the full flow against an in-browser stub
  24/24) · 15 pending the migration; W3 in-process 61/61 + hook 33/33 + Slice J's harness rewritten
  75/75 + 29/29 mutants, Playwright 9/9 real · 7 pending the migration (stubbed rehearsal 13/13). The
  migration landed after the slices; Fable then ran the real passes: `w2-clickthrough.mjs` part B
  36/36 and `w3-clickthrough.mjs` pass 2 22/22 (2026-09-25). No SQL run by an agent, no paid call.
- **Open** (NOTES "For review"): POST checks the `wardrobe/{uid}/` prefix, not the kind's subfolder;
  `renameFolder` is not atomic (a failure midway leaves the earlier folders renamed — atomic needs an
  RPC); the Studio's finder opens at the top, not at the picked picture's folder; an empty folder made
  in the window is gone after close; page toasts sit under the finder's scrim (it reports inline); the
  Background row has no tag; before a migration Bulk's footer still says "no characters yet"; the dark
  scrim barely darkens (design pass); keyboard-only moves are not possible (drag only). No search.

### Dev mode (2026-09-25c)
The focus is Wan 3.0 video: the Krea **image** features are not production-ready, so they are
**switched off for everyone — hidden in the UI and refused by the server** — except for an account
with dev mode on. Off: Studio › Image (Text→Img / Img→Img / Faceswap·beta), the template / LoRA
system, Bulk's Images and Video frames modes, Carousels. Stays: Studio › Video (Wan), Bulk › Clips ·
Wan 3.0, Characters + wardrobe, Board (Wan clips), Describe, History (old images still render),
Costs. Nothing is deleted. Plan: `~/.claude/plans/joyful-nibbling-kahan.md` (the dev-mode plan);
notes and `dm1.patch`: `opus5-changes/2026-09-25c-dev-mode/NOTES.md` (slices DM1 server + flag, DM2
hiding).
- **Who:** both must hold — the account's email is on the **allowlist** and its **`profiles.dev_mode`**
  is true. The allowlist is server-only (`src/lib/devModeServer.ts`, never imported by client code):
  env **`DEV_MODE_ACCOUNTS`** (optional; comma-separated emails, trimmed and lowercased) — when set it
  REPLACES the built-in default `admin@clients.realstagram.ai`, `daniel@clients.realstagram.ai`
  (keep both in it if you set it). `profiles.dev_mode boolean not null default false`
  (`supabase/phase-ae-dev-mode.sql`, **applied by Daniel**; no policy or grant change — profiles has
  no user UPDATE policy on purpose): written only by the service-role route, so with the default
  false images are off for everyone until an allowlisted account turns them on.
- **Toggle:** the rail's account popover (`RailShell.tsx`; since 2026-09-26 the dock's Account popover,
  `AccountPopover.tsx`, as a switch) — a check "Dev mode — images, templates, carousels", shown only when `allowed` → `POST /api/account/dev-mode {on}` → toast "Dev mode on/off —
  reload other tabs" (a failed POST → "Dev mode not changed"). `GET /api/account/dev-mode` → `{allowed,
  on}` (`on` is false when not allowed, whatever the column says); POST: 401 · 403 `not allowed` · 400
  `on must be true or false` · 404 `profile not found` · 500 `run supabase/phase-ae-dev-mode.sql`
  before the migration.
- **Server gate** `requireDevMode(user)` right after each route's 401 check → 403 `Images are switched
  off — dev mode only.` (500 with the migration's name while the column is missing; the allowlist is
  checked first, so a non-allowlisted account gets 403 without a DB read; any other read error fails
  closed = off). Gated (12 routes, 20 method / paths): `generate` POST (auth + gate moved to the top, so
  `?dryRun=1` now needs a signed-in dev-mode account), `faceswap` POST, `i2i/describe` POST,
  `bulk/batch` POST, `bulk/caption` POST, `bulk/generate` POST, `templates` GET / POST / PATCH /
  DELETE, `carousels` GET / POST / PATCH / DELETE, `carousels/analyze` GET / POST, `carousels/retry`,
  `carousels/poll`, `carousels/settle` (POST). **Deliberately open** (Wan uses them): `PATCH
  /api/bulk/batch` (batch status), `GET /api/bulk/caption` (the key probe behind the Wan footer),
  `/api/carousels/key` (the Atlas BYOK panel); also untouched: `GET /api/i2i/describe`, `describe*`,
  `video*`, `bulk/*-wan`, presign, `characters*`, `wardrobe`, reconcile, webhooks, crons, credits.
  The Bulk engine (`batchEngineCore.ts`) stops on a 403 from caption / generate with the notice (no
  item marked failed); the Wan loop is untouched.
- **Client flag** `src/lib/useDevMode.tsx`: `DevModeProvider` (once, in `src/app/(app)/layout.tsx`)
  reads the GET on mount and on window focus; `useDevMode() → {loaded, allowed, on, images (= on),
  setOn, refresh}`; any failure → off (fail closed). **The layout waits for the flag:** the rail renders
  at once, the page (`children`) only once `loaded` (a bare `<main aria-busy="true" />` meanwhile), so
  Studio / Bulk mount effects (`?reuse=`, seeds) never run before it is known.
- **Hidden when off** (DM2): the rail's Carousels item; Studio — Video only (the tab is derived, so
  going off mid-session can't leave it on an image tab), no template chip, reuse of an image /
  faceswap row → toast "Images are switched off — dev mode only.", no Reuse on image rows in the
  Lightbox and the Ledger (the Ledger's header "Reuse exact inputs" chip stays visible but disabled
  on an image row); Bulk — clips mode only, Wan tab only, image / frames seeds refused (same toast),
  Retry / Resume and auto-resume only on video batches, old image batches open read-only; Board — only the Wan-clips send (read at init: a toggle
  on the Board applies after a reload); `/carousels` and `/carousels/[id]` → "Carousels are switched
  off"; History — no Carousels scope; Describe — no "Use as prompt" / "Send to Bulk". The Bulk seed is
  now taken before (and independently of) the templates read — which also fixed the old "templates
  failed → seed dropped" bug.
- **Bringing images back later:** per account — put the email on the allowlist (the default two, or
  `DEV_MODE_ACCOUNTS` in Vercel) and switch dev mode on in the account menu. For everyone — remove
  the `requireDevMode` calls from the 12 routes and make `useDevMode().images` true (or drop its
  consumers); flipping the column's default alone is not enough (the allowlist is checked first).
  The column and route can then stay or go. Tracked in `docs/TO_IMPLEMENT.md` §4.
- **Gates** (NOTES): DM1 tsc / lint (0 errors, 40 warnings) / golden / build (55/55 pages) + in-process
  239/239 (each gated method / path off → 403, not allowlisted → 403, pre-migration → 500, on →
  reaches its next check; the open routes never read `dev_mode`; the engine stop) + the same harness
  on the pre-DM1 route copies: 94 checks fail as they should + a signed-out smoke; DM2 in-process 45/45
  + 6/6 mutants; the browser OFF walk ran only as a rehearsal (25/25) because the migration was not
  applied yet; after it Fable ran the real toggle walk (`dm2-clickthrough.mjs`): 41/41, OFF and ON,
  dev mode left OFF on the daniel account. The non-allowlisted case (no toggle, POST → 403) is
  proven by DM1's harness; no browser run with a non-allowlisted account (no password at hand).
- **Open** (NOTES): "Retry" on a DONE image batch would PATCH it back to `running` before the caption
  403 (hidden in the UI when off, so unreachable today); a network blip on a focus refresh hides
  images until the next focus (fails closed); other open tabs pick the toggle up on focus, the Board
  only after a reload.

## 2026-09-24 release — OpenRouter for every LLM call · SKY removed · Wan 3.0 video
Plan: `~/.claude/plans/joyful-nibbling-kahan.md` (Guarantees, Phases 1–4, Not doing — that file now
holds the 2026-09-25 plan; this one is gone from it). Wan 3.0 port contract: `docs/WAN30_PORT.md`. The
agents' file-by-file notes, deviations and gate output (slices A core · B server · C Studio UI · D
polish · E docs · F per-resolution pricing): `opus5-changes/2026-09-24-wan30/NOTES.md`. Built
local-first on top of `d484950`, one push on Daniel's word (committed locally as `1b7e1e2`, `0ca5d6b`,
`9dc414c`; not pushed as of 2026-09-25). **No DB migration**: no new table or column; every SKY column
and row stays.

**(a) Every LLM call → OpenRouter → `google/gemini-3.8-flash`.** `src/lib/openrouter.ts` is the only
LLM transport (`chat` / `chatJson` / `visionWithInlineFallback`); model ids live only in
`src/lib/llm-models.ts` (five slots, all the same model):
- bulk captions (`/api/bulk/caption`) + Studio "Describe → prompt" (`/api/i2i/describe`):
  `captionForCharacter`, the same verbatim system prompt as before;
- the Describe tab (`/api/describe`, `describeImage`): rows now store the serving model slug in
  `describes.model` and the real cost in `describes.usage.usd`;
- the carousel planner (`src/lib/carouselPlan.ts` `planCarousel`): same metaprompt, strict JSON-schema
  reply (the fence-stripping retry is gone), on the APP's key; the Atlas key is still required (428)
  because the Nano Banana slide edits bill it;
- the two Wan 3.0 analysis calls (c).

Each call sends `usage:{include:true}` and gets its real cost back from `usage.cost`. It is stored only
for Describe rows and Wan analyses (`params.analysisUsd`); Costs still shows describes at the flat
`EST_DESCRIBE_USD` $0.01, and caption/planner costs are not recorded. Carried over from grok.ts: the
inline data-URL resend when the provider can't fetch the image, one retry on 429/5xx/network, the
110 s / 45 s / 60 s budget inside `maxDuration=120`. New: a refusal guard (a `content_filter` finish, a
`refusal`, a safety-worded provider error or an "I can't… / Sorry," reply → 422, never retried, never
stored as a caption). Gate: caption A/B on 20 real bulk sources that held Grok captions
(`scripts/caption-ab.mts`): 20/20 ok, 0 refusals, ≈ $0.004 per caption. **Gone:** Grok
(`src/lib/grok.ts`, xAI `grok-4.6`, env `GROK_API`) and Luna (Atlas chat `openai/gpt-5.6-luna`,
`lunaAnalyze`). Env: **`OPENROUTER_API_KEY`**, server-only, must be in Vercel before the push.

**(b) SKY removed** (the RunPod ComfyUI SCAIL-2 video worker, model `sky`). Gone: the Studio SKY video
tab (its pose / prompt / WAN-LoRA controls included); Bulk's **Videos** (pairs) mode; the Board's
resolution/fps controls in the bundle popover, "Send B# to Bulk · Videos" / "Send bundles → Videos" and
the SKY `jobs` block of the Export-zip manifest; the SKY `/api/video`; `/api/bulk/batch-video`;
`/api/bulk/generate-video`; `src/lib/video-submit.ts`; `src/lib/video-presets.ts`; `PairList.tsx`; the
`sky` payload in `persistAndSubmit` / `runpod.ts` (`Model = "turbo" | "raw"`); the per-video credit
cost (`getVideoCost`, app_settings `credit_cost_per_video`); the template WAN-LoRA fields
(`wan_hf_url` / `wan_strength` are no longer read or written); env `RUNPOD_SKY_ENDPOINT` +
`RUNPOD_SKY_ENDPOINT_AGENCY`.
Stays: old SKY rows render as videos in the gallery, History, Lightbox and Costs (generic video code:
`mode='video'`, the `[video]` prompt prefix); **Reuse of an old SKY row pre-fills the Wan 3.0 flow**
(driving clip → the clip, reference image → Subject 1's face; toast "SKY was removed — inputs loaded
into the Wan 3.0 flow"); old SKY video batches stay viewable but can't be re-staged or resumed. The
Board keeps drop / trim / bundles (a visual grouping then; since 2026-09-25 they send their videos to
Bulk · Wan clips) / Send to Bulk ▸ frames or images / Export zip. The DB is untouched (columns + rows
stay). Historical record on disk: the worker source
`~/Projects/comfyui-test-bench/sky_api/` (no git) and the `~/Projects/sky-serverless-infra` package.
Ops after the push: the sky endpoints `pqsh8ifjsf22qs` (owner) and `5ht3w7dyd03cvy` (agency) can be
deleted (workersMin 0, no idle cost meanwhile).

**(c) Wan 3.0 — the Studio Video tab.** Replaces one to three people in a clip with the user's
characters; Wan keeps the clip's movement, camera and sound. Model
`alibaba/wan-3.0-prime/reference-to-video` on **Atlas Cloud, on each user's OWN Atlas key** (BYOK: the
same encrypted `atlas_keys` row carousels use). The key gates only Generate — a job can be prepared and
analysed without one. The flow:
1. **Files → R2, as always**: the clip; per person a face (required) + optional body, expression sheet,
   outfit; an optional background — `uploadFile` → `uploads/{userId}/…`. The draft (R2 URLs only) lives
   in `localStorage["rs.wan.draft"]`, so a refresh loses nothing.
2. **Live prompt in the browser**: `compose()` (`src/lib/wan/compose.ts`, the SAME pure code the server
   runs) on every change — read-only, `@ImageN` / `@Video1` tokens highlighted, upload order listed.
3. **Optional Analyze** (`POST /api/video/analyze`, the app's OpenRouter key, nothing persisted): two
   parallel Gemini calls with strict JSON schemas — who's who (clip + notes + faces + outfits +
   background → who replaces whom, who stays, clip notes, requested changes, a description) and body
   sizes (each woman's body picture → a size per scale, enums from `bodyWords`). Needed with 2–3 people
   (the prompt must say whom each one replaces). Gemini only fills slots; every prompt word comes from
   the templates. Gemini gets pictures as JPEG ≤ 1024 px and a clip over 8 MB re-encoded to ≤ 720 px;
   Atlas gets the originals.
4. **Generate** (`POST /api/video`, `maxDuration 300`): auth → own-storage URL guard (`isOwnStorageUrl`,
   SSRF) → the user's key, else **428 `no_atlas_key`** → the server re-composes (the browser's prompt is
   a preview) and measures the clip with ffmpeg → **the `generations` row is inserted FIRST**, under the
   Studio card's own id (a UUID in the body, so the Realtime INSERT lands on that card; an id already
   taken → 409, nothing written) → each file is fetched from R2 and uploaded to Atlas (`uploadMedia`;
   pictures in `@Image` order, then the clip) → `generateVideo` (`submitWan`, with `webhook_url` when
   `ATLAS_WEBHOOK_BASE_URL` is set) → the row becomes `provider_job_id "atlas:<id>"`, `processing`. A
   failure after the insert fails the row (502). Since 2026-09-25 the steps from compose to the stamp
   live in `src/lib/wanStart.ts` `startWanJob` (moved verbatim, shared with Bulk's generate-wan), and
   the body may name a `characterId` (the section above).
5. **Settle** (`src/lib/wanSettle.ts` `settleWanGeneration`): the Atlas webhook (`/api/webhooks/atlas`:
   when no carousel slide matches, it looks up `generations.provider_job_id = "atlas:" + session_id`)
   when the base URL is set; reconcile (`/api/reconcile`, which the Studio feed polls every 12 s while a
   job is active, and the 04:00 cron) as the safety net and the local-dev path. Done → **the mp4 is
   mirrored to R2 at `generations/{userId}/{id}/output_0.mp4`** (= `${r2_prefix}/output_0.mp4`; a video
   made with a character goes under `characters/…/videos/{id}/` since 2026-09-25) before the row
   completes (never an Atlas URL); failed, cancelled, expired or timed out at Atlas → failed at once
   with Atlas's reason; processing > 45 min → failed; no prediction id after 15 min → failed; Atlas not
   answering or the mirror failing → retried, failed after 2 h; no saved key → stays in flight. Writes
   are conditional on pending/processing (idempotent). Reconcile hands Wan rows to this path FIRST,
   and `/api/status` answers `atlas:` refs from the row, so RunPod's fetchStatus, pools, artifact rescue
   and refunds never see them.

**Row format** (`generations`): `endpoint:"atlas"`, `model:"wan3"`, `mode:"video"`,
`sampler_backend:"atlas"`, `provider_job_id:"atlas:<id>"`, `r2_prefix: generations/{user}/{id}`,
`prompt` = the label `[video] wan3 · {n}s · {res} — {first 80 chars of the notes or the extra
instruction}`. `params` = `{wan: true, job, prompt, uploads, settings, analysis: {people, assignments,
keep, notes, changes, problems}, atlasUsd, analysisUsd, creditCost: 0, seed, width, height}`. `job`
holds every file as an R2 URL, the clip's measured length and Gemini's merged outputs, so **Reuse**
(`video.loadJob`) restores it and the same inputs compose the same prompt. `width`/`height` are nominal
(the resolution's short side + the ratio or the clip's shape). Since 2026-09-25: with a character,
`character_id` + `params.characterId` and `r2_prefix: characters/{user}/{character}/videos/{id}`; a
Bulk clip's row also carries `batch_id` + `params.bulk {batchId, itemId, idx}`.

**Pricing:** per second of output, by resolution: 480p $0.0612 · 720p $0.126 · 1080p $0.252
(`WAN_USD_PER_SECOND`, `estWanUsd(seconds, resolution)`; Atlas's unit price on 2026-09-25, 10% under
its list price), billed by Atlas to the user's own key → `params.atlasUsd` (the estimate for the row's
resolution and length: 10 s ≈ $0.61 / $1.26 / $2.52), shown separately —
"Wan 3.0 videos · on your Atlas key" in Costs (Summary + Content), "≈ $x on your Atlas key" in the
footer, Lightbox and Ledger — never in `totalUsd` or credits. The Gemini analysis (≈ $0.01,
`params.analysisUsd`) is app spend and counts in `totalUsd` (a Wan row's `rowUsd` = its `analysisUsd`).

**Limits** (refused, never silently dropped): clip ≤ 15 s (≤ 14 s since 2026-09-26, and a longer clip is
trimmed on the server rather than refused) · clip + video ≤ 30 s · ≤ 10 pictures (the
refusal gives the count per person) · 1–3 people · prompt ≤ 20 000 chars · length 2–30 s or auto (= the
clip, capped by the 30 s rule) · 480p (default) / 720p / 1080p · ratio adaptive (default) / 9:16 / 16:9
/ 1:1 / 4:3 / 3:4 · audio on · seed only when set.

**Wording — source of truth:** `/Users/daniel/Projects/WAN3.0/prompts/wan30-replace-template/`
(`HANDOFF.md` — §2 = Daniel's 16 hard rules — plus `job.txt`, `character.txt`, `analyze.prompt.txt`,
`analyze_body.prompt.txt`, `body_words.json`, the Python it was ported from, `golden/`, `runs/`).
Copied VERBATIM into `src/lib/wan/templates.ts`, `bodyWords.ts` and `golden/` by `scripts/wan-sync.mts`
(each source's SHA-256 in the header); never edit those by hand — the procedure is in the `templates.ts`
header. **Golden gate:** `npm run wan:golden` (6/6 prompts byte for byte + 6/6 upload orders against the
Python) and `npx tsx scripts/wan-sync.mts --check` (the copies still equal their sources);
`npx tsx scripts/wan-analysis-dryrun.mts` checks Gemini message parity against a recorded run
(`--live` adds one real analysis, ≈ $0.01).

**Code:** `src/lib/wan/` — `types`, `templates`, `bodyWords`, `render`, `compose`, `settings` (pure,
isomorphic), `analyze` + `media` (server only), `request` (untrusted body → a clean job);
`src/lib/wanSettle.ts`; `src/lib/atlas.ts` (+ `uploadMedia`, `submitWan`, a browser-like User-Agent on
every Atlas call — Cloudflare 1010); `src/app/api/video/route.ts` + `analyze/route.ts`;
`src/components/studio/useWanVideo.ts` (state + draft, exposed as `s.video`) + `tabs/VideoTab.tsx`;
`src/components/ui/AtlasKeyPanel.tsx` (lifted from Carousels, shared). `next.config.ts` traces the
ffmpeg binary for both video routes. (2026-09-25: the `/api/video` core moved to `src/lib/wanStart.ts`,
the Video tab's `Slot` to `src/components/studio/WanSlot.tsx`.)

**Bulk Wan mode** (many clips × one character, Board bundles feeding it) was v2 here — **shipped
2026-09-25** (the section above); what is left of v2 is in `docs/TO_IMPLEMENT.md` §4.

Live-run facts (first real run, 2026-09-24, Daniel in the local UI):
- Atlas webhook on generateVideo: not testable locally (no public URL; `ATLAS_WEBHOOK_BASE_URL` unset, reconcile settled the run in ~2 min). Confirm in production after the push: a Wan row should complete via `/api/webhooks/atlas` before the next reconcile tick.
- Direct R2 URLs in refers (WAN_REFERS_DIRECT_R2): untried; the switch stays `false` (the upload path is the one proven live on 2026-09-24: 480p · 10 s · 5 pictures, row `b8523a0d`, completed in 2 min 10 s, 5.1 MB mp4 mirrored to R2).

