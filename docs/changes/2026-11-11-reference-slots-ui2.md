# 2026-11-11 · UI2 — the References sheet of 18, her turn stage, Extras with Put in a slot (Fable; one Opus agent)

**Ask.** Direction **D · Sheet** for the 18 reference slots (Daniel, 2026-11-11; the handoff
`design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/CHANGES.md` §1–§6 and §11; the settled points in
`opus5-changes/2026-11-11-reference-slots/DECISIONS.md`). Brief: `opus5-changes/2026-11-11-reference-slots/BRIEF-UI2-references.md`.
Built on UI1 (`slotsModel.ts`, the figures, the tokens and CSS, upload progress) and SL1 (the slot column, its writers and fetchers).

**What.**
1. **`References.tsx`, rewritten.** The head: `References` · `{n} of 18` (filled slots only) · `Pictures | Templates` · the quiet
   `Upload`. At 390 the switch is a full-width row under the head. The body: her turn, then the sheet. At 1440 the sheet is the
   heads row (03 04 01 05 02 · 16 17 14 18 15) and the floor row (06 07 · 10 08 09 11 · 12 13); at 390 it is 5 · 5 · 4 · 4. Extras
   come under it. Every slot is a tile with a full-size button, titled `{nn} · {name}` and labelled `Add …` / `Open …`.
   - **Empty slot:** her figure (none for a man) and the add mark (1440). A click or tap opens a picker for one picture, for that
     slot.
   - **Filled slot:** her picture whole on the tile floor, the no-background copy or else the original, contained. A click or tap
     opens the lightbox. Options (1440 only) opens Replace · Move to Extras · Download original · Remove picture.
   - **States:** a file over it; uploading or being replaced (the new picture at 50 % with the real 2 px bar); failed (red). The
     numbers sit under the tiles, and 14–18 carry their marks.
   - **Extras, as built:** the label edited in place, the tag, the label asked before an upload (the tile outlined in ink while it
     asks), `Add an extra`. Pictures stand whole on the tile floor. Their menu opens on **Put in a slot**: the 6 × 3 grid of
     01–18, where an empty number moves the picture in and a filled one swaps. Use it for and Remove picture follow.
   - **Dropping files (1440):** files over References get the dashed outline and the `Drop to add` card, and each one goes by its
     name. One file on a tile takes that tile. A drag carrying several files never targets a tile.
   - **Templates:** the sheet's place stays empty until the next slice's view drops into the `templatesView` prop.
2. **`TurnStage.tsx`, new.** With `characters.turn`: the 60 frames are stacked. Once they have all loaded she turns once
   (53 ms a frame; not under reduced motion) and rests on frame 6. Drag (width × 1.15 / 60 px a frame), ← → and Play (36 × 36) all
   turn her. The ring and dot show where she faces. Dragging shows the dragging look. Without a turn: the body-front figure and the
   chips `01 08 09 10 11` (filled / missing dashed). Make her turn (the "later" states) is not built.
3. **`CharacterPage.tsx`.** Files are placed by `slotsModel.placeFiles` (one on a tile → that tile, replacing a filled one; several
   by their names) and the drop toast says where they went. A slot upload → `addSlotAsset` (`replace` when the tile was filled); an
   Extras one → its label, or a label ask when the name has no number. The bar shows the real upload 0–70 % (uploadFile's
   `onProgress`), then 100 % when the row is recorded, then a re-read. A tile leaves its bar only when a read that shows the picture
   lands. A failed upload turns its slot red until the next try at that slot, or until its own toast closes (`toast({ onDismiss })`,
   new in `ui/feedback.tsx`). Move to Extras is `setAssetSlot(id, null)`; Put in a slot or a swap is `setAssetSlot(id, n)`; each is
   followed by a re-read. The slot's remove dialog reads `Remove {nn} · {name}?` / `It leaves her slot. The file stays in storage.`
   Gone: the ★ write and `Make it the main one`, and a slot's Use it for / Name. The soft "Not added" check is kept and now covers a
   slot before phase-cf too. Her old Face / Body / Expression sheet rows (no slot) are drawn nowhere.
4. **`characterModel.ts`.** Removed: `referencesSub`, the face / body / expressions `groups` with their add tiles, `mainEvery`,
   `main`, `untagged`, `extrasSub` (DECISIONS 10), and `refTag` / `refTiles`, which only those groups used. Added: `extras`,
   `extrasAdd`, `extraOpen`, `extraOptions`. The card's "Not used yet" (`lastUsedLine`) stays.
5. **The lightbox, as built**, with one change: its set is now her filled slots in number order, then her extras
   (`refLightboxItems(c, names)`). A slot's top bar reads `{nn} · {name}`, with her name under it and Info Slot · Size · File. Its
   redesign is the next slice's (UI3), in this one function.

**Departures from CHANGES.md** (each in the log):
- A menu near the screen's right edge opens to the left; CHANGES draws it left-aligned.
- While one file is over a tile, the section's card hides.
- An uploading tile's button is off.
- Menus focus their first row, Esc gives focus back to Options, and ↑ ↓ move between rows.
- The turn's play-once waits for its frames to load.
- Two CSS rules for 701–1399 px: the sheet goes under her turn rather than past the screen, and its families wrap. Nothing moves at
  1440.
- The turn's drag is `touch-action:pan-y`, so a finger on the phone's 380 px stage still scrolls the page.

**Files.** NEW `src/components/characters/TurnStage.tsx`, this page. EDIT `References.tsx`, `CharacterPage.tsx` (beside UI4's
avatar / meta lines), `characterModel.ts`, `characters.css` (one short block after UI1's), `src/components/ui/feedback.tsx`,
`scripts/characters-ui-golden.mts`, `scripts/team-golden.mts`. Untouched: `charactersServer.ts`, `src/app/api/**`,
`src/lib/mcp/**`, `src/components/lightbox/**`, `Characters.tsx`, `src/components/studio/**`, `slotsModel.ts`, `src/lib/wan/**`.

**Goldens.** `characters:ui-golden` 157 → 177, repins marked `UI2 REPIN` where they stand:
- (c): five tile-tag checks retired; two new checks take their place (extraTag, and the removed words).
- (f): all five repinned for the sheet.
- (h): the groups, the extras' class `.ch-xref`, and the soft failure (now by place).
- (l) §1b: the set, an extra, the lightbox on a reference, the wiring.
- NEW (p), 23 checks: the sheet at 1440 and 390, the states, both menus, the drop card, Templates' place, Extras going up, the stage
  with and without a turn, the page's wiring, `onDismiss`, the CSS.

`team:golden` 302: 3 repins (the lightbox fixture in slots with `refLightboxItems(c, {})`; References' props; the wiring regex).
"References' markup in a team = alone" stays green.

**Gates (agent, 2026-11-11 13:56–13:57Z — `date -u`).** tsc 0 · lint 0 errors (27 old warnings) · characters:ui 177/177 · team
302/302 · media:ui 81/81 · slots 66/66 · wan 7/7 byte for byte. Also shell 149, models:page 321, studio:ui 369, and the in-flight
slices' slots-cards 20/20 and slots-templates 28/28. characters.css through Lightning CSS: 0 warnings. Not run (Fable's):
`npm run build`, the walk. No paid generation, no SQL.

**After review (2026-11-11, 14:17–14:23Z — `date -u`).** Three fixes:
- **Put in a slot now knows about uploads in flight.** An extra's menu draws the numbers with a picture going up to them as off
  (`aria-disabled`, ` · uploading` in the title, faint, no click), and the page's `onPutInSlot` returns early for such a slot.
  Before this fix, two things could go wrong:
  - Swapping an extra into a slot that was being replaced put the extra where the Replace then landed. SL1's replace deletes
    whichever row holds the slot at that moment, so the extra was deleted and the picture meant to be replaced survived as an
    extra.
  - Moving an extra into an empty slot that was uploading sent the upload to Extras.
- **Play cancels the play-once**, as a drag or a key does. Before, the last frame to load would restart the turn.
- **Progress events that do not move the rounded percent no longer re-render the page.** The patch hands the list back unchanged
  and `setPending` skips an unchanged list, so a file causes at most 70 renders.

`characters:ui-golden` is now 178: one new check, one repin (`UI2 REPAIR REPIN`, the moves' `onPutInSlot`), and two checks
extended. The gates are green again: tsc 0 · lint 0 errors · characters:ui 178/178 · team 302 · media:ui 81 · slots 66 · wan 7/7 ·
shell 149 · models:page 321 · studio:ui 369 · slots-cards 28 · slots-templates 28 · slots-lightbox 46.
