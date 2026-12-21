# SL7 · Saved: no Generations folders — generations live in the content folders, loose in her folder when nothing fits (2026-12-21)

**Ask (the owner, 12-21 11:50Z):** "The team doesn't really like that we have a generations folder, and then we can also
simultaneously filter through just generated. So the generations folder kind of doesn't make sense. I think what makes
sense is that we have our folders like Anna Branding, RealUniGirl, ViroReels, whatever, and then we just save the
generations inside those folders, and then when we go into saved, we have the filter to filter through generated and
through … original saved content. … what if they don't fit any type of content?" Proposal (the coordinator, 11:50Z):
drop the Generations folders; the girl's own folder is the catch-all; the same All · Generated · Originals switch on every
folder, looking through everything inside on her top folder; existing Generations items move to the content folder of the
reel they were made from when known, else up into her folder; nothing deleted. **His word 11:53Z: "ok go show me the
design after"** (= build it, show screenshots before it goes live; the SQL waits for his "apply").

**What was already there (SL1/SL6) and stays:** a filter or search on an open folder looks through everything inside it
(one flat grid, each tile tagged with its folder); every folder shows Generated on top, then the originals; the pane's
« All generations » row; Save starts on the folder holding the reel(s) a generation was made from (`store.homeInside`
rule 1), else the folder this person last saved a generation into for her (rule 2).

**Built:**
- **No folder is special by name any more.** Removed: `GENERATIONS_FOLDER`, `isGenerationsName`, `generationsPathOf`
  (`lib/saved/model.ts`), SL3's « Generations first » sort in `buildTree`, `store.ensureGenerations` and its two calls in
  `characterFolder` (a character's folder is made / linked alone), the folder card's « Save falls back here » tag
  (`FolderCards` `her` prop, `.lands` CSS). A folder someone names « Generations » is an ordinary folder.
- **Where a Save starts** (the fallback after `homeInside`): her own folder (the top-level one linked to her, CF1), no
  character → nothing picked (`home` = ""). `store.findOutputs`, `useSavedMarks.quickSaveHomeOf` (the Feed's quick Save),
  `saveGuard.herSaveFolderOf` (« Save to Katzu instead », « Each model's folder »), `useCtSend.ctHomeFolderOf` (« Save for
  her ») — all her own folder. The picker's start path is `"<her folder>[/<content folder>]"`.
- **The filter's word:** From = **All · Generated · Originals** (was « To copy »), the shelf heading « Originals », the
  cards « 2 generated · 6 originals » (`SAVED_COPY.fromOpts`, `copyHead`, `cardWords`, `cardTip`). The URL keys stay
  `ours` / `trending`.
- **The existing Generations folders:** `supabase/saved-folders-2026-12/03-dissolve-generations-folders.sql` — **not
  applied; waits for Bartolic's "apply"** (run it after this code is live). Production dry run 12-21 (read only): 6 folders,
  101 pointers → Anna 6 · Aria 20 · Isa 1 · Katzu 25 · Valentine 46 up into her own folder; Valentine 1 → Playback, 1 →
  Talking; Elena 1 → Biker girl (the reel each was made from is saved there). 0 would duplicate a pointer already in
  the target. The emptied folders are removed. Ids + undo: `docs/changes/2026-12-21-saved-no-generations-records.md`.

**Not changed (flag):** rule 2 of `homeInside` (the last content folder this person saved a generation into for her)
still decides most Save starts, so a generation does not always start on her own folder — it starts where this person
filed the last one for her; the picker always opens, so it is one click to change. The Feed's tag, the Trash, the
Content Tracker send and the MCP are untouched.

**Checks:** tsc 0 · lint 0 errors · `saved:golden` 420/420 (repins named in the log: (o) generationsPathOf → gone, the
Save's start folder words, her folder made alone, CF1 delete count 3 → 2, (v) SL3 → SL7 order, (sl6) card / From words)
· `save-guard:golden` 30/30 (REPIN: « instead » and the split → her own folder) · `feed:ui-golden` 360/360 (REPIN
`quickSaveHomeOf`) · `saved-rank` 38 · `saved-early` 106 · `studio-saved-seed` 76 · `kept-lists` 92 · `studio:source` 73 · walks
on fake data: `saved-cards-walk.mts` 44/44 (REPIN: Elena › Biker girl + Gym, generations loose in her folder, From's words;
`WALK_CLIP=<webm>` serves a clip for the video tiles), `studio-saved-walk.mts` 33/33 (the folder renamed Outdoor
lifestyle), `saved-lightbox` 25/25, `saved-drag` 30/30, `unsave` 38/38. `saved-filters-walk` 72/73 and `saved-upload-walk`
check 4 fail the same on main. Screens: `/mnt/project-files/saved-no-generations-1221/`.

## Tile fix (his comment on screenshot 6, 12-21 12:24Z: "the timer displaces the who generated")
On a narrow video tile (under 140 px, the default size) FT1 lifted the who/day tag above the length, so it sat higher than on picture tiles. Now the tag keeps the foot line on every tile and the length moves up on the right (`feed.css`, FT1 block). A Clean outfit try (Kept tag) keeps the old way; under 84 px the length is back on the foot. Walks 44/44 and 33/33, feed:ui-golden 360/360, build clean.
