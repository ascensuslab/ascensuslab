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
    plain fit, as before it landed. When the rest of its boxes are settled it lines up once more, so the end is
    today's in every case: one move per group normally, two in the capped case (the audit's read, (a)).
  - A group whose tiles change (added, replaced, removed) lines up once again. While it waits it keeps its last
    line-up for the pictures still there.
- `useSubjectBoxes.ts` `useSheetBoxes(tiles)` replaces `useSubjectBoxes`.
  - One state change per group, not one re-render per answer.
  - A group whose boxes are all known lines up in the render itself: a repeat visit (0 moves), or a picture replaced
    by one whose box is known (no plain frame between, no read). A box that lands between a render and its effect is
    stepped by a microtask (no ask and no timer would).
  - The cap counts from when the group's tiles first waited, across re-renders (a focus refresh's new character).
- `References.tsx` hands `sheetFits` the boxes `useSheetBoxes` gives. `sheetFits` itself is unchanged.
- Bust-up (06) and half body (07) were never lined up, so their two box reads are no longer asked:
  16 GETs instead of 18.

**Pins.**
- `npm run sheet-lineup:golden` (new, 35 checks). On main it fails at the import.
  - (1) The final layout = today's `sheetFits` on the same boxes. 300 seeded cases × desktop + phone, plus main's fit
    frozen on two fixed sets. At the cap, the layout = today's fit without the missing box.
  - (2) One re-line per group while boxes land one by one (a real React render).
  - (3) A failed box (route 500 → fallback; both failing → none) and a slow one past the cap. (a) The late box lines
    the group up once more (2 moves), ending as today's (100 seeded cases × desktop + phone); never a second cap.
  - A repeat visit lines up in the first render. A replaced picture waits on its own group. (b) One replaced by a
    picture whose box is known lines up in that render; a box landing between render and effect still lines up.
    (c) A re-render at ~2 s with the same pictures leaves the cap at ~3 s.
  - Wiring: the same GET and its cache.
- 17 planted faults, all red (the audit's three greens included: no once-more, no microtask, `since` reset per run).

**Local** (the built app, prod data): picture moves in **2 frames** (one per group), 16 moves (each picture once),
cold and click, 1440 and 390. 0 console errors.
