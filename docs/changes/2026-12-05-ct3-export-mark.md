# CT3 · The Ascensus mark on what is in the Content Tracker, and its details on click (2026-12-05)

Adam, 2026-12-05: content added to the Content Tracker is marked with the Ascensus logo in Saved "so we can see and know
which content was added to the Content Tracker", and a click gives the details — added by whom, and the date. CT1 = the
server rules, CT2a = the shared module + Saved, CT2b = the Feed. This slice changes the mark and adds its details; no
rule, route behaviour, dialog or toast wording changed.

## Status carries who and when (`src/lib/ctExport/model.ts`)
The CT's `status` items now also answer `by`. `statusResultsOf` keeps `by` (trimmed, ≤ 120 chars) and `at` (`ctAtOf`: an
ISO string kept as written, a ms number → ISO, anything else dropped) on `CtStatusItemResult`. `/api/ct-export/status`
passes them through unchanged (its header comment names `by?`).

## The mark (`src/components/ctExport/CtMark.tsx`, `ctExport.css`)
- `CtMark({ mark, variant })` — the brand mark (`shell/BrandMark`, `MARK_PATH`: never a copy of the art) in a small chip:
  18 high, radius 3 (a small tag, DESIGN.md), the agency's dark tile `#0f0f11` .84 + a white hairline ring + a shadow, so
  it reads on light and dark pictures in light and dark mode. Top-right, under the saved tag / quick Save as before.
- States (pure `ctMarkInfoOf` in `lib/ctExport/ui.ts`): **in the CT** when at least one file is (none moving) — "2/4"
  beside it when only some of a post's files are (`ctCountOf`); **Sending…** with the mark dimmed while any moves;
  **failed** = the mark + a small red dot (also on an "in" mark when one of the post's files failed).
- The mark is a button: pointerdown / keydown / click stop there, so it never opens the lightbox, picks, holds or paints.
- `CtTileMark` = `CtMarkInfo` + `retry` (the failed files sent again through `useCtSend`). `useCtTiles.marks` and
  `markOf(targets)` now return it; FeedGrid's `ctMarks` / FeedTile's `ct` carry it (same prop names).
- The lightbox: `CtSendButton` "quiet" shows the mark button ("In Content Tracker" / "Sending…" / "Couldn't copy", + "2/4")
  as soon as the file has a CT state, and it opens the same details; never sent → "Send to Content Tracker" as before.
  The set bar's tool is unchanged (inert when every file is in).

## The details (popover)
`AnchoredPop` (the app's popup glass, portalled, closes on an outside press or Esc), role dialog, 260 wide. Pure rows from
`ctDetailsOf(mark, fmt)`: title "In the Content Tracker" / "Sending to the Content Tracker…" / "Couldn't copy to the
Content Tracker"; rows Model · Added by (or "—") · Added (`ctDateOf`: `Intl.DateTimeFormat(viewer's locale)`, day / short
month / year / hh:mm — "5 Dec 2026, 11:42" in en-GB). A post of several files: one block + "4 files" when every file's
details are the same (to the minute), else one block per file ("File 2 of 4"; a file never sent reads "Not in the Content
Tracker"). Failed: the reason in plain words (our error code's words, else "The Content Tracker couldn't copy the file.",
the CT's own text under it) + **Try again**. Presses inside the popover stop there (React bubbles portals through the tile).

## The Feed
Same components through `useCtTiles` / FeedGrid — nothing changed in `FeedNext.tsx`.

## Golden
`npm run ct:golden` 105 (+13, section m: by / at parsing, `ctAtOf`, the mark's states and "2/4", the date, the popover's
rows one file / several same / several differing / sending / failed, the failed ids). Repin: ct "g the answer, in order"
— its fixture's `at: "t"` (not a time, now dropped) became an ISO time with a `by`. saved 224, feed:ui 321, wan 7/7.

Not verified here: the walk in a browser (no dev server in this slice) and the real CT answering `by`.
