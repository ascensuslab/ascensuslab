# 2026-11-12 · Agency ask — the character sheet as a fill-in template (Adam → Daniel)

**Ask (Adam, 2026-11-12, after seeing the References · Templates view).** "The character sheet is good." What he wants on
top of it: a **template** we start from for every NEW model. Each of the 18 wanted poses is already drawn as a ghost in
the background of its slot, so making a model's sheet = dropping the matching picture into each slot. Nothing to guess
about framing or order.

**For every template, two outputs: the SEPARATE pictures, then the ASSEMBLED sheet.**

| Template | Slots (in order) | Separate | Assembled |
|---|---|---|---|
| Face | 02 01 03 (front, left profile, right profile) | 3 files | 1 sheet |
| Angles | 04 01 05 02 03 | 5 files | 1 sheet |
| Expressions | 01 14 18 15 17 16 | 6 files | 1 sheet |
| Body | 08 09 11 10 (front, left side, back, right side) | 4 files | 1 sheet |
| Poses | 08 12 13 | 3 files | 1 sheet |
| Upper body | 01 06 07 | 3 files | 1 sheet |
| Character | 08 09 11 + faces 02 01 03 | 6 files | 1 sheet |
| Everything | 01–18 | 18 files | 1 sheet |

Same numbering as `src/lib/characterSlots.ts` (SL, 27e141b) — nothing renumbered, the 18 slots and the 8 templates are
yours unchanged. The only differences from what References shows today:
1. **Empty slots are the starting point**, not a gap: a new model opens on the 18 ghosts (your `public/figures/NN-shape`
   drawings), and the sheet fills as pictures are dropped in (by slot, or in bulk by leading number in the file name).
2. **Each template is downloadable both ways**: the originals that make it (separate) AND the assembled picture, plus one
   "download all" (separate/ + assembled/).
3. A template still missing pictures shows its assembly anyway, with the missing numbers as ghosts.

**Where it is now.** Adam's agent built it in the agency CRM, Owner only (Studio → Character sheets,
ascensusagency.com/dashboard/studio/character-sheets), so Adam can use it today. Originals are stored unchanged.

**For Ascensus Lab (your call, no deadline).** If you want the same in References: "New character" opening on the 18
ghosts, and a Download separate / Download assembled pair on each template card. No schema change needed on our side.
Nothing in this repo was changed by this note (docs only).
