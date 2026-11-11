# 2026-11-11 · UI3 — the lightbox for references: no background first (Fable; one Opus agent)

**Ask.** A filled slot or an extra opens the app's lightbox on her **no-background copy** (direction **D · Sheet**, picked by Daniel;
the handoff `design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/CHANGES.md` §7, drawn 18, 19 and 14; DECISIONS.md
8 — the phone acts through the lightbox's (i) sheet — and 9 — Copy id copies the asset's uuid). Daniel, 2026-11-11: "just finish
everything urself the designer is done" · "ok lock in and be fast". Brief: `opus5-changes/2026-11-11-reference-slots/BRIEF-UI3-lightbox.md`.

**What.**
1. **A reference mode in the shared lightbox**, through one optional field, `LbItem.reference` (`cut` = the copy, `copyId` = the
   asset's uuid, `card`, `extra`, `actions`). An item without it — the Feed, History, Trending, Saved, Reviews, the Studio, Made with,
   UI7's templates — renders exactly as before (checked: 64 renders of the old and the new lightbox, desktop and phone, every variant,
   identical but for the roots' new `tabindex="-1"`).
2. **1440.** The stage opens on the copy, standing on its floor on `--m-tile` with the hairline (`top: 5%`, bottom-aligned); the switch
   `No background` · `Original` (radiogroup `Show`, the References head's control) after the spacer; Original = the file as it came,
   contained on `#000`. No copy yet → the original and no switch. The top bar: `01 · Face front`, `Ember · 1 / 23`, the switch, `← → ·
   i · esc`, Details (`Details · i`), Download original, Close (`Close · esc`). The strip's thumbs stand whole on the floor (an extra's
   on `--m-sel`). Details: the card `Ember · 01` / `Face front`; Info `Slot` (an extra: `Label`) · `Size` · `File` (the name it came
   with) · `Added` (`11 November`) · `Added by` (team accounts only, the name alone); the note `The download is the original file, never
   re-encoded. The no-background copy is made from it.`; Download original + its format, `Download no background` + PNG (outline),
   Open original, Copy id (the uuid). `Kind` and `Use` are gone for references.
3. **390.** Close · `01 · Face front` · `1 / 23` · (i); the switch centred under the bar; the picture in a box at its shape; the strip.
   (i) opens a sheet: the Info rows, a separator, `Replace` · `Move to Extras` · `Download original` · `Copy id` · `Remove picture` (red)
   — Replace, Move to Extras and Remove call the page's handlers that the item carries (an extra: Remove only). Replace opens the
   lightbox's own picker for one picture in the same tap and hands the page the file chosen. A picture the page holds (one going up to
   its slot, or with a write in flight) offers none of the three, as its tile's Options are off then.
4. **Focus and keys, once, for every page.** On open the focus moves into the dialog and goes back to the opener on close (if it is
   still there and nothing else took the focus); Tab and Shift+Tab cycle inside; Enter and Space on the stage are the lightbox's and
   never press the tile or card behind it (the gap LOG-UI7 found). A window over the lightbox (the Library, a menu, the Save picker
   and now the confirm dialog, which the phone's Remove picture opens) owns its keys. "Open" means an item is drawn: when the open item
   leaves the set (a removed picture) the lightbox counts as closed, so the next open starts fresh (on the copy, no Side by side, no Raw).
5. **The builder** `src/components/characters/slotLightbox.ts` — `slotLightboxItems(c, names, handlers, team)`: her filled slots in
   number order, then her extras in row order, everything above. References still uses its own `refLightboxItems`; the lines that swap
   it in are in `LOG-UI3.md` (References and CharacterPage are another slice's, being rewritten beside this one).

**Files.** `src/components/lightbox/{lightboxModel.ts, Lightbox.tsx, PhoneLightbox.tsx, lightbox.css}`, NEW
`src/components/lightbox/RefSwitch.tsx`, NEW `src/components/characters/slotLightbox.ts`, NEW `scripts/slots-lightbox-golden.mts`, this
page. Untouched: `References.tsx`, `CharacterPage.tsx`, `TurnStage.tsx`, `Characters.tsx`, `src/lib/characters.ts`, `TemplatesView.tsx`,
every existing golden, `package.json`, `src/lib/wan/**`.

**Golden.** NEW `scripts/slots-lightbox-golden.mts` 51/51 (`npx tsx`; offline — any fetch throws): the set, the model helpers, the
reference mode at 1440 and 390, the switch, the rows, Copy id, the phone sheet's actions (a held picture's too), Replace's picker, the
other lightboxes as they were, the focus and key wiring, the CSS and the words (every one from `SLOT_COPY`). Fourteen deliberate breaks
were each caught.

**Review repair (14:30–14:50Z).** Two findings, both fixed: the state after a removed picture (the reset now follows the item being
drawn; the wiring also closes and forgets a key that left the set) and the phone's actions on a held picture (`handlers.held`; the
wiring's Replace returns while that slot has an upload). Found while checking the wiring: the first wiring would have failed `npm run
lint` (`react-hooks/refs`: Replace called References' `pick`, which touches refs, from a set built in render), so Replace now hands the
page the file. The new wiring was type-checked and linted on a scratch copy of References (0 errors).

**Gates (agent, 2026-11-11 14:23–14:25Z — `date -u`).** tsc 0 · lint 0 errors (27 old warnings) · slots-lightbox 46/46 · feed-ui
293/293 · history-ui 96/96 · trending-ui 276/276 · library-ui 162/162 · characters-ui 178/178 · wan 7/7 byte for byte; also media-ui,
reviews-ui, saved, studio-ui, trending-copy, team, models-page, slots-templates, shell-ui all green. Not run (Fable's): `npm run
build`, the walk. No paid generation, no SQL. After the repair (14:46–14:49Z): tsc 0 · lint 0 errors (27 old warnings) ·
slots-lightbox 51/51 · feed-ui 293/293 · history-ui 96/96 · trending-ui 276/276 · library-ui 162/162 · characters-ui 178/178 · wan 7/7;
also media-ui 81/81, saved 203/203, trending-copy 94/94, reviews-ui 65/65, studio-ui 369/369, team 302/302.
