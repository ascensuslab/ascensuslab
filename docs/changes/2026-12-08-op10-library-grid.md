# OP10 · The Library page draws only the tiles near the screen (2026-12-08)

Wave 3, slice B (LIB-2). Bartolic's word: "Start, merge each as it passes" (audit thread card, 12-08 02:07Z). Brief:
`/mnt/project-files/audit-1207/wave3-brief.md` § B.

## Why
The Library page drew every tile at once (907 on the team account today, 894 with an « added by » tag, 8,481 elements) and
every state change re-rendered all of them: one long task of 183–238 ms when the data lands, and 121–231 ms for each
select click, growing with each picture added.

## What changed
- `libraryGridModel.ts` (new, pure): the page's grid opens a view (folder · kind chip · search) with 120 tiles and draws 180
  more each time its end comes within 1,200 px of the scroller's edge (Trending's "load on scroll", OP6, over a list that is
  already read whole). The picture whose detail is open and the one being renamed are always drawn, with 60 more after them
  (a Lightbox step past the drawn ones, Open in Library `?open=`). What was drawn stays drawn for the view, so a scroll
  position survives the detail, the Lightbox and every re-read.
- `LibraryBody.tsx`: `LibTile`, a `memo` tile of primitives (thumb URL, caption, tag, cur / on / selecting, the rename's
  draft, the Clean state object) with ONE stable callbacks object for the whole grid; it draws through the same
  `SelectTile` (gestures unchanged). `DrawMore` = the end sentinel (an IntersectionObserver rooted at the nearest scroller,
  re-armed after each step). The Upload tile and the upload previews follow the last tile, as before. The pick window (no
  Select mode) still draws every tile. In All outfits the body builds no tiles.
- `badgeOf` (a JSX per tile per render) → `cleanOf` + `onRetry`: the tile draws `CleanBadge` itself; CleanPanel's poll
  already keeps the same object when nothing changed (OP5b), so a quiet Clean poll redraws no tile.
- `AllOutfits.tsx`: its cards are built only while All outfits is shown. `PictureMenu.tsx`: the pictures' map only while
  a menu is open.
- An upload running draws the view to its end (the audit's read, 12-08): its previews, the Upload tile's progress and the new pictures are its only feedback.
- Unchanged on purpose: Select all, the paint's set, the counts, search and the Lightbox's order all use the WHOLE view
  (`shown`), never the drawn tiles. The Library has no shift-range select (none before either).

## Numbers (local `next start` of main b666af6 vs this branch, same live database, admin via a one-time link, 1440 light)
| | main | branch |
| --- | --- | --- |
| elements after load (1440 / 390) | 8,481 / 7,415 | 1,425 / 1,146 |
| tiles drawn at load | 907 | 120 (all 907 after a scroll to the end) |
| long tasks at load | 1 × 183–238 ms | 0 |
| enter Select mode (hover box) | 1 commit, 1,876 fibres, long task 136–206 ms | 1 commit, 423 fibres, no long task |
| select one more tile | 1,876 fibres, 121–175 ms long task; click event 136–224 ms | 304 fibres, no long task; click event 24–56 ms |
| Select all | 1,876 fibres, 231 ms | 421 fibres, 0 long tasks |
| open the detail | 2 commits, 3,730 fibres, 262–354 ms of long tasks | 2 commits, 585 fibres, 0 |
| hover a tile | 0 commits | 0 commits |
| first load to the first tile (cold, US container → eu DB) | 2.3–4.9 s | 1.5–3.0 s (network-bound, noisy) |
| back from /trending to tiles | 0.39–0.79 s | 0.08–0.13 s |
"Fibres" = components whose props changed in the commit (React's devtools hook); a memoised tile that bails out still
counts once, so the branch's numbers are an upper bound. A Clean poll tick could not be measured (it needs a running batch,
which is paid); by construction an unchanged answer keeps the same state objects and redraws no tile.

## Walk (branch, 1440 light + dark, 390; nothing pressed that spends, saves or deletes) — 0 console errors
Select all over undrawn tiles → "907 selected", a scroll to the end shows 907 ringed, Esc clears · detail open / close keeps
the scroll (6000 → 6000) · `?open=` the 700th picture → 761 drawn, its tile ringed, the panel open · the Lightbox from tile
118, six steps right, closed → the panel on the 124th, 184 drawn · a mouse paint over four tiles → 5 selected · keyboard
Space on two tiles → 2 selected · search "ref-body" → 4 tiles, "4 pictures" · All outfits 222 cards, no body tiles ·
Aria › Raw 12 tiles · the « added by » tags with their tips · the phone: a tap opens the detail sheet.

## Gates
tsc 0 · lint 0 errors · wan:golden 7/7 · `npm run library:grid-golden` 18/18 (new; 7 of 7 planted faults in the pure rule
caught) · the 11 goldens that read the Library identical to main (library-ui 147/162 and studio-source fail with the same
lines on both; characters-ui stops on the same CSS import on both) except raw-done P 9, **repinned**: it pinned
`badgeOf: (it) => <CleanBadge` in the page, now `cleanOf: cleaning.stateOf, onRetry: cleaning.retry` and the tile's
`<CleanBadge st={clean} …/>` · build clean. No SQL, no paid call.

## Left
LIB-10 (a write re-reads the whole Library; patch what changed) and LIB-11 (the split) — not needed for this; the page
component still re-renders on a select (now cheap). All outfits' cards are not windowed (222 today).
