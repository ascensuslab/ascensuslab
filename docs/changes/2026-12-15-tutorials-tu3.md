# TU3 · Tutorials: one slot per video Bartolic records (2026-12-15)

**Ask (Bartolic, 12-15 03:47–03:50Z):** the tutorials he will record — Trending UI, Studio UI, Media, Playground; in the
Studio the custom engines (for now Pose control and Describe & generate) and all the standalone models grouped; in
video Motion control and the standalone video models; the Claude connector later, in depth once a proper connector
exists — then *"yes all tutorials should have a page u can build that"* and *"show me design before for tutorials and
also make me a checkmark on what videos i need to make"*. The design (a Claude Design canvas in the app's look) was OK'd
at 04:12Z (*"I think it looks alright"*).

**The page** `/tutorials` (the old TU1 page was removed 12-01; the address 307'd to the Studio until now):
- The title row: Tutorials · "N of 9 recorded".
- Four sections, a 16:9 slot per video (`lib/tutorials/videos.ts` `TUTORIAL_SECTIONS`): **The app** (Trending Hub,
  Studio, Media, Playground) · **Image Studio** (Pose control, Describe & generate, Picture models) · **Video Studio**
  (Motion control, Video models) · **Later** (Claude connector: shown, never counted, takes no link).
- Under each slot: the tick box (empty = To record, green = Recorded), the title, one line on what it covers.
- A recorded slot is a dark frame with a play button; a press puts the player there, playing (Loom's or YouTube's embed
  player, YouTube without cookies; a video file on our storage plays in a `<video>`). Nothing loads before the press.
- **The owners fill the slots on the page**: "Add video link" (an empty slot) / "Change link" (a recorded one) opens a
  field in the frame; Save → `POST /api/tutorials { id, url }`. Only a Loom page, a YouTube page or a video on our
  storage is taken (`embedOf`). So a new video needs no deploy. Everyone else sees the same page without the buttons
  ("Not recorded yet").
- Where: a **Tutorials** link on the strip's right, first in the right group (so the search box and the account keep
  their places), lit on its page; on the phone a row in the account menu (after Library) and a pushed screen named
  Tutorials (`PhoneStrip pushedOf`). Not a top tab (`destOf("/tutorials")` = null).

**Storage, no migration.** One `workflow_presets` row per slot (`workflow_slug` "tutorials:video", `name` = the slot's
id, `values { url, by }`) on the agency's team account (`agencyAccountId`), read with the service role by the server
page for everyone signed in; written only by an agency owner (`agencyOwner`, read fresh; "View as a manager" = no). A
link is replaced, never deleted. After a save the page refreshes its server data (`router.refresh`).

**Files.** New: `src/lib/tutorials/{videos,videosStore}.ts`, `src/components/tutorials/{TutorialsPage.tsx,tutorials.css}`,
`src/app/api/tutorials/route.ts`, `scripts/tutorials-golden.mts` (`npm run tutorials:golden`, 10/10). Changed:
`app/(app)/tutorials/page.tsx` (the page instead of the redirect), `components/shell/{dest.ts,Strip.tsx,PhoneStrip.tsx,
AccountMenu.tsx}`, `app/hairline.css` (`.hl-tut`). `lib/tutorials/{types,carouselSwap}.ts` stay as they were.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · tutorials 10/10 · shell-ui 148/148 (repinned, TU3 REPIN: the strip's
marks 4 → 5 and data-tab + "tutorials", the right group Tutorials · running · search · account, the phone menu's rows +
Tutorials; + one check: the link lit only on its page) · unified-studio 39/39 · draw 27/28 (the same red on main:
"?tool=draw picks Draw") · build clean. The look: a throwaway dev page (deleted) rendered the strip + the page with
sample links at 1440 light and dark, 390, the link field's refusal and a press on play — 0 console errors, nothing wider
than the screen. Not walked logged in (no login in the cloud), so the server read and the owner gate were not run live.

## TU3b · a list he grows himself, a top tab, uploads to our storage (12-15 05:51Z)

**Ask (Bartolic):** *"it should be just flexible how many videos I want to have"* (he is recording more: Qwen 2.1,
Carousel, Krea 2, saving…, and may merge some), *"The tutorials page is another tab next to playground"*, and *"how are
they gonna be embedded there? Like, through our storage, right?"*.

What changed against the first cut above:
- **Flexible list.** The nine slots are now only the starting plan (`TUTORIAL_PLAN`). An owner can **add** a tutorial
  (an "Add tutorial" tile at the end of each section), **edit** one (title, one line, section, video) and **remove** one,
  all in one dialog. The count is over whatever is listed (Later is still not counted).
- **Uploads to our storage.** The dialog's "Upload a video" sends the file straight to our R2 bucket (`uploadFile`, the
  same presigned upload the Studio uses, up to 500 MB, `library: false`), which also writes the poster still; the tile
  shows that still behind the play button. A Loom or YouTube link still works.
- **A top tab.** Tutorials is the fifth top tab, after Playground (`STRIP_GROUPS`, mark = a circled play), lit on
  `/tutorials`; on the phone the bottom bar has five tabs (`.hl-tabbar` grid 4 → 5). The right-group link, the account
  menu row and the pushed phone screen of the first cut are gone (`Strip.tsx`, `AccountMenu.tsx`, `PhoneStrip.tsx` back
  to main).
- **Storage.** `workflow_presets` slug **"tutorials:item"** (was "tutorials:video"), one row per tutorial on the agency
  account: `name` = the title, `values { section, sub, url, order, plan?, hidden?, by }`. No rows = the plan is shown.
  The first owner write copies the plan into rows; remove = `hidden: true` (its video file stays where it is).
  `POST /api/tutorials { id?, title, sub, section, url }` saves (no id = a new one, at the end of its section),
  `DELETE /api/tutorials?id=` removes; both answer the whole list; both agency owners only. Activity words added
  (`lib/activityWords.ts`). At most 60 tutorials, a title 80 characters, a line 160.

**Gates (TU3b).** tsc 0 · lint 0 errors · wan:golden 7/7 · tutorials 12/12 (rewritten for the list) · shell-ui
148/148 (TU3 REPIN for the fifth top tab: marks, data-tab, the phone bar; + destOf/groupOf on /tutorials) · models
page 312/312 (TU3 REPIN: the ten tabs) · character-swap 416/416 (TU3 REPIN: the top bar labels) · unified-studio 39/39 ·
draw 27/28 and team 314/318 (the same reds as main) · character-early, dubbing, feed-early, history-ui, kept-lists,
library-early, playground-grid, profiles-early, saved-early, studio-open, studio-open-kept green · build clean. The
look: a throwaway dev page (deleted) with the strip + the page at 1440 light and dark, the new / edit dialogs, the
manager view and 390 with the phone sheet: 0 console errors, nothing wider than the screen. Still not walked logged in.

**TU3c fix (12-15 06:2xZ).** Live, `/tutorials` still 307'd to the Video Studio: OP8's redirect rule in `next.config.ts`
answers before any page renders, so the new page never showed. The rule is removed (`op8:golden` repinned: no
`/tutorials` rule). Lesson: when a removed page comes back, look in `next.config.ts` `redirects()` too.
