# C3 · Her reference sheet lines each group up once (2026-12-13)

**Why.** SA1 lines her figures up by the person's box in each picture. A group shares one height for the person (the
heads 01-05 and 14-18; the bodies 08-13). Each box answer re-lined its whole group. On www (a7da4f29) her pictures
moved inside their tiles in **9-16 separate frames per load**: 38-63 moves for 16 lined-up pictures, each moved
2-3 times, from the sheet's draw to the last box (~1.0-1.2 s). The layout-shift API counted almost none of it, because
a first fit remounts the picture. Counted frame by frame in `b-results/character-page-after.md`.

**What** (client only; no new route; the per-URL read and its immutable cache unchanged):
- `sheetFit.ts`: `fitGroupsOf`, `nextLineUps`, `lineUpBoxes`, `waitingGroups`, `SHEET_FIT_CAP_MS` (3 s).
  - A group keeps the plain fit until EVERY box of its tiles is settled. "Settled" means known, or failed: the read's
    own fallback decides, as before. Then it lines up once.
  - At the cap it lines up with the boxes settled so far. A slow box never holds its group, and its tile keeps the
    plain fit, as before it landed. A box landing after that re-lines nothing.
  - A group whose tiles change (added, replaced, removed) lines up once again. While it waits it keeps its last
    line-up for the pictures still there.
- `useSubjectBoxes.ts` `useSheetBoxes(tiles)` replaces `useSubjectBoxes`.
  - One state change per group, not one re-render per answer.
  - Its first render lines up a group whose boxes are already known (a repeat visit: 0 moves).
  - The cap counts from when the group started waiting.
- `References.tsx` hands `sheetFits` the boxes `useSheetBoxes` gives. `sheetFits` itself is unchanged.
- Bust-up (06) and half body (07) were never lined up, so their two box reads are no longer asked:
  16 GETs instead of 18.

**Pins.**
- `npm run sheet-lineup:golden` (new, 28 checks). On main it fails at the import.
  - (1) The final layout = today's `sheetFits` on the same boxes. 300 seeded cases × desktop + phone, plus main's fit
    frozen on two fixed sets. At the cap, the layout = today's fit without the missing box.
  - (2) One re-line per group while boxes land one by one (a real React render).
  - (3) A failed box (route 500 → fallback; both failing → none) and a slow one past the cap. A late box changes nothing.
  - A repeat visit lines up in the first render. A replaced picture waits on its own group.
  - Wiring: the same GET and its cache.
- 13 planted faults, all red.

**Local** (the built app, prod data): picture moves in **2 frames** (one per group), 16 moves (each picture once),
cold and click, 1440 and 390. 0 console errors.
