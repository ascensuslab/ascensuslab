# 2026-11-11 · UI7 — her templates: the Templates view (Fable; one Opus agent)

**Ask.** The References switch `Pictures · Templates` (direction **D · Sheet**, picked by Daniel; the handoff
`design/2026-11-11-reference-slots-brief/handoff/reference-slots-round-1/CHANGES.md` §12, drawn 28) shows, in the sheet's place, the
eight templates made from her slots. Daniel, 2026-11-11: "just finish everything urself the designer is done" · "ok lock in and be
fast". The data is `characters.templates` (key → URL, DECISIONS.md 7; written by the import, SL5). Brief:
`opus5-changes/2026-11-11-reference-slots/BRIEF-UI7-templates.md`.

**What.** One new component, `src/components/characters/TemplatesView.tsx` (props: the character and the phone flag; it renders
nothing else and fetches nothing):
1. Its own `.ch-sheet` holding UI1's `.ch-tgrid` (the design's `.dsheet > .tgrid`): the eight in the order drawn — Face 02 01 03 ·
   Angles 04 01 05 02 03 · Expressions 01 14 18 15 17 16 · Body 08 09 11 10 · Poses 08 12 13 · Upper body 01 06 07 · Character
   08 09 11 01 02 03 · Everything 01–18 — 4 to a row at 1440, 2 at 390 (the CSS).
2. A template that is ready (slotsModel `templateViews`: nothing missing AND a picture) is a button on a 16:9 white card with the
   hairline: a 400 px preview of the stored picture (lazy; the original if the variant fails), `title="{Name} · made from
   {numbers}"` (Everything: "all 18"), `aria-label="Open the {name} template"`; its name and numbers under it.
3. One still missing pictures, or not made yet, shows the missing numbers as dashed chips in place of the picture (more than six:
   the first five and `+N`), its name in `--m-mute`; it opens nothing. A template made before one of its slots emptied waits too
   (CHANGES §12: "a template still missing pictures shows the missing numbers"); re-making it is a later slice.
4. A click opens the template in the app's lightbox (on `document.body`; the phone's full-screen layer on a phone): the ready
   templates in the order drawn as the set, each the ORIGINAL file, `Face · 02 01 03` in the top bar, `Ember · Templates · 16:9 ·
   2 / 8` beside it, the File row, Download original, Open original ↗.
5. Download, 24 px at the card's top right, 1440 only: a real `<a href download>` to the stored file, `title="Download"`,
   `aria-label="Download the {name} template"`. For a file on our storage the click saves the file itself through `downloadUrl`
   (the lightbox's; the storage host is another origin, and a browser ignores `download` across origins — VoiceTile's way); any
   other URL follows the link.

**Mounting it** (References is being rewritten beside this slice; Fable wires it): in the sheet's place inside `.ch-sheetwrap`,
beside her turn stage, when the switch says Templates — `<TemplatesView c={c} phone={phone} />` (`import TemplatesView from
"./TemplatesView"`).

**Files.** NEW `src/components/characters/TemplatesView.tsx`, `scripts/slots-templates-golden.mts`, this page. Untouched:
`References.tsx`, `CharacterPage.tsx`, `slotsModel.ts`, `characters.css`, `scripts/characters-ui-golden.mts`, `package.json`,
`src/lib/wan/**`.

**Golden.** NEW `scripts/slots-templates-golden.mts` 28/28 (`npx tsx`; the package.json name is Fable's): the view rendered with all
eight at 1440 and 390, with some missing (five ready, a stale one, two not made, Everything's `+2`), nothing missing but not made,
a new character; the lightbox's set and the lightbox rendered open; the wiring; the UI1 CSS it draws on. Offline: any fetch throws.

**Gates (agent, 2026-11-11 13:35–13:38Z — `date -u`).** tsc 0 · lint 0 errors (27 old warnings) · slots-templates 28/28 · wan 7/7
byte for byte. Not run (Fable's): `npm run build`, the walk. No paid generation, no SQL.

**Known, not this slice (review, 13:4xZ).** The shared lightbox (`src/components/lightbox/Lightbox.tsx`) leaves the focus on the
opener behind it and owns neither Enter nor Space on a picture: a template opened from the keyboard, then → to another, then
Enter / Space clicks the focused card again and the lightbox jumps back to it; Tab walks the page behind the `aria-modal` dialog.
The References slot tiles and the Feed have the same gap. The fix belongs once in `Lightbox.tsx`, for every page that uses it
(its patch is in `LOG-UI7.md`), not in this view.
