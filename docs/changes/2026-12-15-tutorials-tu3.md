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
