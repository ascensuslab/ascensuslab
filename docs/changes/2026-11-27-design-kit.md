# DS1 · One design kit: every page on the same corners, heights, title row and colours (2026-11-27)

**Why.** Bartolic: "so this was supposed to be quick changes … everything is still very junky … go with the design
philosophy of Ascensus Labs … keep the functionality exactly as it is … Maybe some buttons are circular, maybe some UI
elements … The design needs to be very consistent in all of these pages, and there shouldn't be any margin errors".
The pages built fast in November (Studio, Edit, Blueprints, Templates) had drifted from Hairline: pills and circles,
radii 7 / 9 / 10 / 12, two or three control heights in one row, 15 px titles next to 20 px ones, hex colours, duplicated
phone titles, × badges hanging outside tiles.

**The kit** (`docs/DESIGN.md`, tokens at the top of `src/app/hairline.css`): corners by role `--r-media 2 · --r-thumb 3 ·
--r-icon 4 · --r-row 5 · --r-ctl 6 · --r-pop 8`; heights `--h-ctl 28 · --h-ctl-sm 26 · --h-main 34`; state colours
`--m-green · --m-blue · --m-amber` beside `--m-red`. Round only: switches, slider knobs and playheads, status dots,
brush dots, Instagram's highlight covers. One title row everywhere: 60 px, the title 20/600, the meta 12.5 beside it.

**What changed (looks only — no behaviour, no text, no route).**
- Create: Studio (both), Edit, Blueprints, Templates, Carousel, the Add window: every chip is a button (28, radius 6);
  the character chip 32 with her face 24; Remove × inside the tile's corner, the use tick bottom-right; one height per
  row; dialogs on the popup glass (radius 8, foot buttons 34, a sheet on the phone). The touch-only ‹ › order arrows on
  Studio pictures are hidden on a desktop again. Size rectangles are one height in every row.
- **Bug fixed:** Blueprints' size rectangles were bare text on a fresh load ("Picture 13:41:14:3…") — PS1 moved their
  CSS to `playground.css` and Blueprints did not load it; `blueprints/page.tsx` now does, as the Studio pages.
- Title rows: Library, Saved and Trending's band row 1 is 60 (was 52), so the band is 104 and what sits under it starts
  at 153 (`.tr-scroll`, `.svd-tree`, `.libp-tree`, `.libp-detail`, `.libp-drop`); the Carousel's mode row 60 (was 52,
  `‹ Studio` without the divider, as the Templates page); Trash's head is one 60 px row with its line as the meta.
- Templates on the phone: a pushed screen ("Templates", back to the Studio, "n saved"), no "Image Studio" strip.
- Playground: Copy id / Download / History / the Next buttons are the Studio's quiet buttons (28, radius 6, 12.5/500).
- Settings: the keys' switches are the page's other switch (34 × 20, a white knob when off; 44 × 26 on the phone); the
  Team table is one set of columns for every row (a subgrid) — a row's buttons no longer shift its columns, money never
  wraps; buttons and fields 28.
- Characters: New character 28 (the dialog's foot 34), fields 28, the voice ▶ radius 6; the Character page on the app's
  16 px gutter (was 24), its crumb link not underlined, a long extra name ends in "…".
- Library / Saved / Trending: search and buttons 28, the page switch 28.
- Old unlinked Studio pieces (the bulk): the tick and × squared.

**Goldens.** Repinned (named in the files, "DS1 repin"): `characters:ui-golden` (l) ▶ radius `var(--r-ctl)`;
`library:ui-golden` (I) the drag badge radius `var(--r-icon)`; `trending:ui-golden` (o) `.tr-scroll` top 153. Failing
on main before this slice and unchanged: `characters:ui-golden` (j) and (p), `team:golden` EM4, `studio:ui-golden` SR1
the door (and it stops at `design/handoff-studio-2026-10-17/…`, untracked, absent in a cloud container — run it on the Mac).
Green: wan 7/7, feed, history, hub, login, models:page, progress, saved, shell, slots (cards, lightbox, templates),
blueprints, keys, brand.

**Checked** on a signed-in dev server at 1883 px, light and dark, every page in the strip and Create's menus.
No migration, no paid run.

## Follow-up (DS1b, 2026-11-28): the phone check on the live site
Walked 15 pages at 390 × 844 on www.ascensuslab.com after the deploy (no page scrolls sideways; no pill or circle outside
the list). What it showed, fixed (looks only):
- Templates repeated its title under the pushed strip: the phone rule `.st-tplshd{display:none}` sat before the row's own
  rule, which won; now in its own block after it. Its "For" chips ran off the right edge (a `flex:none` box in a wrapping
  row); they wrap now. Its list sits on the 16 px gutter under 760 px (was 12).
- Trash on the phone said "Trash" twice: the head is its one line now (64 px, 16 px gutter); section names and the tiles'
  names inset as the Library's.
- Settings: rename / delete on a key were underlined glyphs, + Add key and the connector's Revoke underlined text; now icon
  buttons (26, radius 4) and quiet buttons (28; 36 on the phone). "Revoke it" inside the older-URLs sentence stays a link.
- The phone Team list: today's spend and the added date end on one right edge in every row.
- DS1c: the Playground's ★ covered the provider's badge that every designed model picture carries top-right (always on the
  phone, on hover on a desktop); it sits in the picture's bottom-right corner now (`.pg-cell` is a size container, the
  picture is square). models:page golden 320/320.
Seen first on the live pages with the rules injected, then built. Goldens: team 301/302 (EM4, as before), keys 108,
studio:play 32, slots:templates 35.
