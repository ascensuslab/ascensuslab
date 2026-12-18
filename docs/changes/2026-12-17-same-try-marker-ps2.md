# PS2 · Studio sessions: the tiles of one try of N are marked as one — 2026-12-17

**Asked (Bartolic 12-17 15:45Z, right after PS1 went live):** "there should still be a kind of marker … a visual
indicator that the N is equal to five tries are all from the same tries, right, even though they display separately
in the sessions."

## What changed (`StudioPlay.tsx`, `play.css`)

- The strip's tiles of one try (PS1's `<run>:<part>` tiles: a GPT N press, a Carousel's slides) sit in one group
  (`groupsOfParts` → `<span class="st-grp" role="group">`, labelled « Tries 64–68: one press, 5 pictures »): 2 px
  apart instead of 6, with one line under the whole group (mute; ink when the tile on show is one of them).
- Every such tile carries its place bottom right, « 2/5 » (`PartMark`, `.st-tpart`, the badge look of the kit: 16 high,
  10/600 tabular, `--r-thumb`); the maker's tag bottom left keeps clear of it.
- The session in full (the grid, ≥ 701 px): the group is `display: contents` (its tiles are grid tiles as any), each
  keeps its « k/N » and a short line under it.
- Each tile stays its own try (PS1): click, Save, Download, Select, Remove from session as before.

## Gates

tsc 0 · lint 0 errors · build clean · studio:play 147/147 (+1 PS2 check). Walk (admin login, POSTs blocked) at 1440
light + dark, 390 and the session in full: Adam's N = 5 try → one group « 5/5 … 1/5 » with the line under it (his N = 4
tries made since → groups of 4, shown at once while still running); the 12-16 carousel → one group of 12; group tiles
as tall as the rest. Console: none but the Carousel bar's price quote 400 (the walk server has no storage keys).
