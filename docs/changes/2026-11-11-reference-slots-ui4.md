# 2026-11-11 · UI4: the Characters tab, her avatar, the New character dialog (Fable; one Opus agent)

**Ask.** The reference slots, direction **D · Sheet** (the handoff `design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/`
CHANGES §8–§10 and "Touches elsewhere"). Daniel, 2026-11-11 ~12:00Z: "just finish everything urself the designer is done". The avatar
rule is Fable's decision 6 in `opus5-changes/2026-11-11-reference-slots/DECISIONS.md`: slot 01's original, then the old `avatar_url`,
then nothing (the 01 figure). Brief: `opus5-changes/2026-11-11-reference-slots/BRIEF-UI4-cards-avatar.md`.

**What.**
1. **The avatar rule lives in one place.** `characterAvatar` (`src/lib/characters.ts`) returns slot 01's **original**. It never
   returns the no-background copy. When slot 01 is empty it returns her thumbnail (`avatar_url`), and with neither it returns null. A
   face with no slot (a picture from before the slots) is no longer an avatar. The signature is widened to
   `Pick<CharacterWithAssets, "assets" | "avatar_url">`, so every caller works unchanged: the Studio's four modes, Costs, NodeFields,
   the Feed, jobsView, RunView, History, Trending (3), RunPopover, CharacterSettings, her page, the list.
   - **Two server reads select `characters` rows themselves**: ⌘K (`src/lib/search/server.ts` `readCharacters`) and the Reviews' names
     (`src/lib/reviews/store.ts` `namesFor`, for the board and a review's page). Both now go through ONE read, NEW
     `src/lib/characterAvatarServer.ts`: `slotFaces` reads `character_assets` by `slot = 1` for every character (100 ids per read),
     and `avatarOf` applies the order 01, else `avatar_url`, else null. Before, ⌘K read the ★ face, and only for characters with no
     thumbnail. The Reviews read `avatar_url` only, which was a miss in the first pass, found in review. Before phase-cf the slot read
     fails, answers no faces, and every avatar is `avatar_url`.
2. **The Characters card** (`src/components/characters/Characters.tsx`, desktop and phone):
   - The chips come from `slotsModel.setChips`: `Set · {n} of 18` (title `References: {n} of 18`), or `No set` in `--m-mute` (title
     `References: none of the 18 yet`). Then `Turn` (title `She has a turn`), only when she has one. Then Voice, unchanged. The Face,
     Body and Sheet chips are gone.
   - The picture is `characterAvatar`'s at the 400 thumb, with today's crop (`50% 25%`). With no picture, the 01 figure fills the
     card's `--m-tile` box at `top: 10%`.
3. **Her page's header and the switcher** (`CharacterPage.tsx`): only the avatar spans, the meta line and three import lines changed.
   - The avatars are drawn by the shared `CharacterPic`: 200 px in the header, 64 px in each switcher row. They are cropped
     `object-position: 50% 30%` (two existing rules in `characters.css`). With no picture they show the 01 figure at `top: 14%`, using
     UI1's `.ch-avf` rules.
   - A man has no figure (decision 12). His card and avatars show the tile alone.
4. **A new character's meta line reads `Not used yet`.** Her page's meta line (desktop and phone) now uses UI1's `pageMeta`: no video
   and never used reads `Not used yet`. Every other case reads as before.
5. **The New character dialog** lost the line `A face is all it needs. Body and expressions are optional.` Nothing else changed.
6. **The settings sheet's Thumbnail** (`CharacterSettings.tsx`, fixed after review). Once 01 is filled her avatar is 01, so a
   thumbnail picked there would show nowhere and the upload would look like it had failed. The Thumbnail row is now drawn only while 01
   is empty (`slotAssets(c).bySlot[FACE_SLOT]`). Its hint reads `Shown while 01 is empty. Not a reference — Wan never sees it.`, and
   its clear link reads `Remove the thumbnail`, because clearing now leads to the 01 figure, not to a face picture. A thumbnail kept
   from before stays stored. It shows again, with its clear, if 01 is ever emptied.

**Calls made here (for review).**
- **The card also falls back to her thumbnail.** It uses the same `characterAvatar` as everything else: 01, else the thumbnail, else
  the figure. CHANGES §9 draws only "01 or the figure". With the rule in one place, a character who has a thumbnail but no 01 shows the
  thumbnail.
- **The ambient on her page and on the list follows the rule.** A character with old pictures but no 01 and no thumbnail now has no
  ambient (CHANGES §8 turns it off for a character with no pictures).
- **Until each character's set is imported (SL5), avatars go missing.** A character with no 01 and no thumbnail shows no avatar in
  the Feed, History, the Studio, Trending, Costs, ⌘K and the Run popover, and the figure on her own pages. This is MAP-ui S6's stated
  risk, and it is what the decision asks for.
- **`Card` is now exported** (it was private), so the new golden can render it.

**Before the push (for Fable; agents run no SQL).**
- **Who has no avatar once this ships.** After SL5's `--go`, run this read-only query. Settle each row it returns, by importing her
  set or with a data-only `avatar_url`, or hold the push until it returns none for the team:
  `select c.id, c.user_id, c.name from characters c where c.avatar_url is null and not exists (select 1 from character_assets a where a.character_id = c.id and a.slot = 1);`
  phase-cf recorded 0 slotted rows of 54, so until SL5 runs, every character with no thumbnail has no avatar outside her own pages.
- **An old face can come back through `avatar_url`.** Valentine's `avatar_url` is her copied ★ face
  (`supabase/team-2026-11/14-split-elena-valentine.sql`), and Elena's may be the same kind of file. SL5 deletes those reference rows
  (DECISIONS 4) but leaves `avatar_url` pointing at them. If her 01 is ever removed or moved to Extras, that old face shows again,
  where CHANGES §8 asks for the 01 figure. Fix (SL5, data only): clear `characters.avatar_url` wherever it equals the url of a row
  being deleted. Or record in DECISIONS 6 that this is intended. The Settings fix above at least makes it visible and clearable there.

**Not done (outside this slice; for Fable).**
- **⌘K's avatar in the palette.** The crop and the figure (CHANGES §8 lists search) are not drawn: only the server's select was in
  this brief.
- **CharacterPage's header comment** (lines 8–12) was not reworded, to keep the edit to that file as small as possible.

**Files.** EDIT `src/lib/characters.ts` (`characterAvatar`, the `FACE_SLOT` import, the `avatar_url` doc line) ·
`src/components/characters/Characters.tsx` · `src/components/characters/CharacterPage.tsx` (the two avatar spans, the meta line ×2,
the imports: `CharacterPic` in, `pageMeta` for `oneMeta`, `thumbFallback` out) · `src/components/characters/characters.css`
(`object-position:50% 30%` on `.ch-who .av img` and `.ch-swpop .av img`; nothing else) · `src/lib/search/server.ts` (`readCharacters`)
· `src/lib/reviews/store.ts` (`namesFor`) · `src/components/characters/CharacterSettings.tsx` (the Thumbnail row's gate, its two words)
· `scripts/characters-ui-golden.mts` (one check) · `scripts/search-golden.mts` · `scripts/reviews-golden.mts` (2 new). NEW
`src/lib/characterAvatarServer.ts`, `scripts/slots-cards-golden.mts`, this page.
Untouched: `References.tsx`, `TurnStage.tsx`, the References parts of `CharacterPage.tsx`, the lightbox, the Studio's pickers,
`charactersServer.ts`, `src/app/api/**`, `src/lib/mcp/**`, `characterModel.ts`, `slotsModel.ts`, `package.json`, `src/lib/wan/**`.

**Goldens.**
- `characters:ui-golden`: one check repinned, marked `UI4 REPIN`. It is check (k) "the list reads it once for every card": it now
  looks for `setChips(c, voices)` in `Characters.tsx`, where it looked for `refChips(c, voices)`. The (a) `refChips` checks stay green:
  `refChips` still makes the Voice chip.
- `search:golden` 69 → 71:
  - The fixture moved: Aria's ★ face sits in slot 1.
  - One check repinned, marked `UI4 REPIN`: "aria: the avatar falls back to the ★ face" is now "aria: the avatar is her slot 01".
  - Two new checks. The first pins the rule on five fixtures: an unslotted ★ face gives no avatar; 01 comes before the thumbnail;
    02 never counts; with no 01 the thumbnail is used; another user's 01 never shows. The second pins the read's source. After
    review it is repinned (marked `UI4 REPIN`) to the shared `slotFaces` / `avatarOf`, since the query moved to the new file.
- `reviews:golden` 71 → 73: two new checks on `namesFor`. One pins the rule on four characters (01's original, not its copy and not
  the thumbnail; no 01 gives the thumbnail; an unslotted ★ face and another user's 01 give none). The other checks the time before
  phase-cf (the slot read fails, so every avatar is `avatar_url`).
- NEW `scripts/slots-cards-golden.mts`, 28 checks (20, then 8 more after review), run with `npx tsx`:
  - A: the rule;
  - B: the card rendered on desktop and phone (the chips with their titles, no Face / Body / Sheet chip, the picture, the figure, the
    man, the thumbnail fallback, the rest of the card as built);
  - C: `CharacterPic` at 200 and 64, and how it is wired in the page and the list;
  - D: the dialog rendered;
  - E: the CSS;
  - F: the settings sheet rendered: no Thumbnail row with 01 filled; with 01 empty, the row, the hint and `Remove the thumbnail`;
  - G: the shared server read (its query, 100 ids per read, a failed read gives no faces) and `avatarOf`; search and reviews both use
    it, and neither has its own query.
- Mutation checks (each made, run, then restored with `diff -q`):
  - the search avatar order swapped: 2 checks fail;
  - `characterAvatar` with the thumbnail first: 5 fail;
  - the figure fallback removed: 3 fail;
  - after review: the Settings gate off: 2 fail (slots-cards F); the Reviews back to `avatar_url` only: 1 fails in reviews and 1 in
    slots-cards G; the shared read without its slot filter: 1 fails in search and 1 in reviews.
- Rerun and green, with no change: feed:ui 293 · history:ui 96 · trending:ui 276 · trending:copy 94 · studio:ui 369 · runs:ui 117 ·
  run-sheet:ui 120 · editor:ui 813 · workflows:nodes 287 · slots 66 · references 28 · wan 7/7.

**Gates (agent, 2026-11-11 13:54:42–13:56:00Z, `date -u`).**
- tsc 0
- lint 0 errors (the 27 old warnings, none in these files)
- characters:ui 177/177 · search 71/71 · slots-cards 20/20
- feed:ui 293/293 · history:ui 96/96 · trending:ui 276/276 · trending:copy 94/94 · studio:ui 369/369 · runs:ui 117/117
- workflows:nodes 287/287 · slots 66/66 · wan 7/7 byte for byte
- `characters.css` through Lightning CSS: 0 warnings

**Gates after the review's repair (agent, 2026-11-11 14:16:12–14:18:33Z, `date -u`).**
- tsc 0
- lint 0 errors (the same 27 old warnings; eslint on the seven touched files: clean)
- characters:ui 178/178 · search 71/71 · slots-cards 28/28 · reviews 73/73 · reviews:ui 65/65 · mcp:reviews 29/29 · library:ui 162/162
- feed:ui 293/293 · history:ui 96/96 · trending:ui 276/276 · trending:copy 94/94 · studio:ui 369/369 · runs:ui 117/117
- workflows:nodes 287/287 · slots 66/66 · seedance 142/142 · wan 7/7 byte for byte

Not run by the agent (they are Fable's): `npm run build` and the walk. No dev server, no paid generation, no SQL.
