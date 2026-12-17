# SL6 · Saved: generations filed in the content folders — Generated on top, To copy below (2026-12-17)

**Ask (the owner, 12-17 03:51Z):** "our model has different types … Anna Branding, Walking Reels, and for Eleanor, we have
Biker Girl and Outdoor Lifestyle. When we save content, we want to save it to that exact folder, except that exact folder
already has videos that are not generated that we just want to copy … if we save the generation, we just add another
step where we later have to organize the already saved generations to that specific tab." Then (03:54Z): "we should
still be able to see all generation in saved even tho they are filtered in saved folders right, we need to be clearly
able to distinguish between generated content and content that needs to be copied or is imported or saved from
trending right". His pick on the card (03:56Z): **"Same folder, two shelves"** (over a Generations subfolder in every
content folder, and over one Generations folder with content labels).

**Before:** an open folder drew every reel first and its outputs under them (anna-branding: 239 reels, then 1
generation), so a generation saved into a content folder was buried. Save started on `<her folder>/Generations`, then
someone moved the outputs by hand. Uploads (SU1, earlier on 12-17) counted under From « Our generations ».

**Built:**
- **Two shelves in every folder** (`SavedPage`): **Generated · N** on top (the outputs made in the app — `data-shelf=
  "generated"`), then **To copy · N** (`data-shelf="copy"`): the uploaded files first (their own grid, `data-saved-uploads`),
  then the reels, posts and pictures saved from Trending. The next page's sentinel sits under everything (one), so a
  folder with more than 60 generations fills its top shelf as pages load (the list is still cut at the same offset for
  both kinds — `listSaved`). The lightbox walks the outputs as drawn (Generated, then uploads).
- **From = All · Generated · To copy** (was All · Trending · Our generations; the URL keys stay `ours` / `trending`, old
  links read the same). An uploaded file is To copy, never Generated (`model.outputPasses` + `isUploadRow`) — this
  reverses SU1's choice, on his words "imported … needs to be copied". Remade / Content Tracker / Made by still set From.
- **All generations** — a row in the folder pane under All saved (`SavedTree generated`, spark outline, the count =
  the tree's outputs minus uploads): All saved with From = Generated (search and the popover's filters off; Kind and sort
  kept). The crumb reads « Saved / All generations »; leaving it for a folder or the Trash sets From back to All. The
  phone's folder sheet has the same row.
- **A mark on every output tile**: the foot tag (FT1's place) is always drawn now, not only in team mode — a filled spark
  + who made it (« Generated » when no one is known), or an arrow up + who uploaded it (« Uploaded by Daniel · 15 Dec »)
  — `TileTag` `mark: "made" | "upload"`. Reels keep their own look (Trending's tile), so every tile says which shelf it is.
- **Folder cards** count « N generated · M to copy » (`cardWords(total, outputs, uploads)`; the tree's `uploads`).
- **Save starts in the content folder** (`store.homeInside`, used by `findOutputs` → `POST /api/saved/outputs` `home`,
  i.e. the Studio's Save and the Feed tile's quick Save): inside her folders only, (1) the folder holding the most of the
  Trending reels the outputs were made from (their run's `params.originals`, OG1 — `originalItemsOf`; a tie = the newest
  save), else (2) the folder this person last saved an output into (`actorOf(user)`; one person's account = anyone's),
  else her Generations as before (her Generations card's tag now reads « Save falls back here », was « Studio saves land
  here »). Reads only; a failed read keeps her Generations. The Feed's quick Save opens on its own
  guess at once and moves to the server's answer when it comes (only while the selection has not been touched — SavePicker).
- `SavedDb.uploadIds` (the account's upload rows, `model` "upload" + `mode` "edit") and `SavedDb.sourcesOfRows` (rows →
  their runs → `originals`) on `dbSaved`; the memory db leaves them out (nothing counted).
- Activity words: `POST /api/saved/outputs` = « Opened Save on a generation » (the Feed uses it too now).

**Live data (read 12-17):** only 3 of the 68 most recent saved generations came from a reel saved in one of her folders
(most start from Trending directly), so rule (2) — the last folder used for her — decides most starts. No migration;
nothing moved: the outputs already in her Generations stay there.

**Not changed:** the Feed (`/feed`, Media › All generations) — the saved tag and its picker as SV1; the Feed's set bar and
lightbox « Save to… » start where they did; the count line still says « N reels · M outputs ».

**Checks:** `saved:golden` 420/420 (+18 `(sl6)`; repins (l) (n) (x) (sl5) named in the log), `feed:ui` 349/349 ((sd1)
repin: two FeedGrids), trending:ui 352, studio:source 73, studio:keep 51, save-guard 30, saved-early 106, kept-lists 92,
saved-rank 38, studio-saved-seed 76, library:ui 196, saved-upload 66; walks (fake data) `saved-cards-walk.mts` 42/42 (new
section 9: the shelves, the upload's tag, a generation on top, From inside a folder, All generations, the phone sheet),
studio-saved 33/33, saved-filters 73/73, saved-drag 30/30, saved-upload 20/21 (check 4 « · 0 MB » fails on main too).
Gates: tsc 0, lint 0 errors, wan:golden 7/7, build clean. Screens: /mnt/project-files/saved-logic-1216/sl6-*.png.
