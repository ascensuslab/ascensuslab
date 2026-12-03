# The design — Hairline, on one page (DS1, 2026-11-27)

Every page follows this. The rules are the designer's (Hairline, 2026-10-12 — `docs/HAIRLINE_2026-10.md` §1; the house rules of the
2026-11-24 Studio / Blueprints brief) and Bartolic's (quoted with their dates). The numbers are tokens at the top of
`src/app/hairline.css`; a page's CSS uses them, never its own. Slice: `docs/changes/2026-11-27-design-kit.md`.

## The rules that stand
- "One glass strip; flush panels split by 1 px hairlines; at most one sidebar per page; corners 2 px media / 6 px controls /
  8 px menus; **no pills**; system font (SF Pro); hairline scrollbars." (the designer, 2026-10-12)
- "Hairlines, not borders: a hairline is an inset shadow in `--m-edge`; an outline on a control is an inset ring in
  `--m-edge-2`. Dashed borders only mark a place to add."
- "Actions are buttons: one black main action per area, carrying the price when it spends; icon buttons with tooltips in
  full words; quiet outlined buttons, never underlined; an underline only for a link inside a sentence; no '…' in labels."
- **Say less.** Daniel, 2026-11-05: "there's a lot of unnecessary text … it should be intuitive what goes where."
  Bartolic, 2026-11-27: "remove all the bloated text like face sheet … make the pictures look bigger".
- **Conventional.** Simple, familiar layouts where the next button is obvious; inventive ones were "horrible".
- **Consistent.** Bartolic, 2026-11-27: "The design needs to be very consistent in all of these pages, and there shouldn't
  be any margin errors" — "Maybe some buttons are circular".
- Light and dark from the same tokens. The phone is below 700 px: touch targets 44, inputs 16 px, the strip names the page.
- The model, never the provider. Originals are sacred: previews only.

## The kit (`src/app/hairline.css`, DS1)
| | token | value | used for |
|---|---|---|---|
| corner | `--r-media` | 2 | a big picture or video (a lightbox, a panel). Grid tiles (Trending, Saved, All generations) are square: 0 |
| | `--r-thumb` | 3 | small tiles (a picture in a panel, a try in a strip, a reel in a sheet), tags and badges on media, faces ≤ 20 |
| | `--r-icon` | 4 | small icon buttons, a segment in its track, tick boxes, Remove ×, faces 24–28, step numbers |
| | `--r-row` | 5 | menu and list rows |
| | `--r-ctl` | 6 | everything pressed: buttons, chips, fields, segmented tracks; boxes and cards |
| | `--r-pop` | 8 | menus, popovers, dialogs, sheets (a phone sheet 8 8 0 0), the empty state's icon tile |
| height | `--h-ctl` | 28 | every quiet button, menu button, field, segmented track, icon button — **one height per row** |
| | `--h-ctl-sm` | 26 | inside menus and small cards |
| | `--h-main` | 34 | the black main action of a foot or a top bar (Generate, Next, Generate all) |
| colour | `--m-green` · `--m-blue` · `--m-amber` · `--m-red` | | chosen / in use · to review · working · failed and delete |

Round on purpose, and only these: switches, slider knobs and playheads, status dots, the brush-width dots, Instagram's
highlight covers.

**Type.** Page title 20/600 −0.015em in a 60 px row (padding 0 16, the meta beside it 12.5 mute); section and dialog title
15/600; group label 12/600; controls 12.5/500 (the black button 600); sub-lines 12.5 mute; small 11.5; badges 10–10.5
tabular. Sentence case, no emoji.

## The pieces
- **Title row** — every page: 60 high, padding 0 16, the title 20/600 (a crumb's parent mute 500), the meta 12.5 mute
  beside it, its controls 28 on the right, the light hairline under it. Library, Saved and Trending carry it as row 1 of
  their band (60 + the 44 filter row; the grid from 153); the Carousel's `‹ Studio` sits in it as on Templates.
- **Main action** — black (`--m-btn`), radius 6, 34 in a foot or bar, 28 inline among quiet buttons, 13/600, the price on it.
- **Quiet button** — transparent, the `--m-edge-2` ring, radius 6, 28, 12.5/500, hover `--m-glass-2`.
- **Filter chip** — a button: 28 (26 in a menu), radius 6, the ring; on = black. A small tag that is only a label (≤ 22) is radius 3.
- **Character chip** — 32, radius 6, the ring, her face 24 radius 4; on = `--m-glass-3` + a 1.5 px ink ring (the Copy
  sheet's, Blueprints', the Add window's).
- **Segmented** — track 28 (the phone kit 32 / 36), radius 6, `--m-sel`, padding 2; segments radius 4; on = `--m-glass-3`
  and the small shadow, 600.
- **A picture in a panel** — radius 3; its number top-left (16, radius 3, black .6); Remove × in the top-right corner,
  inside (18, radius 4, black .6); the use / leave-out box bottom-right (16, radius 4). Nothing hangs outside a tile.
- **Menus** — the popup glass (`.hl-pop`), radius 8, rows 30–32 radius 5, the current one `--m-sel`.
- **Dialogs and sheets** — radius 8, a 52 px header with a hairline under it, title 15/600.
- **Empty state** — a 56 px icon tile radius 8, one 14.5/600 line, at most one short sentence, one button.
- **The phone** — the strip carries the page's name: a page never repeats it in its own bar; a page opened from another
  (Templates from the Studio) is a pushed screen (`usePushedStrip`: back · name · count).

## Checking a page
1440 light and dark, 390 (the phone); nothing pokes out of its box; one control height per row; no circle outside the list
above; no hex colour in a page's CSS (tokens only); a 0-error console.
