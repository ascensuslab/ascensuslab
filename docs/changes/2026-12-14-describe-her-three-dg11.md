# DG11 · Describe & generate: her three pictures by default (2026-12-14)

**Ask (Bartolic, 12-14 09:44Z).** "in describe and generate the default 3 pics should also be face front, bust up and knee
up body like in motion control". Supersedes DG2's "the References field starts empty" (12-03).

**Changed.**
- `describeHerRefs(c)` (lib/studio/describeEngine.ts) = Motion control's own defaults (`hwHerDefaults`: her face ★, her
  bust-up 06, her body front 08, each with its fallbacks: the grey swap extras, then her body ★), named as Her photos names
  them. One list, no second rule.
- `describeRefsOf(settings, character, cap)`: the field as shown and sent. A kept field stays as it is (old drafts, Use
  again); an empty one shows her three, as many as the picked model takes (her face first: Grok Image 2.0 takes 3, 2 with a
  clothing picture); an empty field emptied by hand for her stays empty (`refsFor`, the character the field was last
  changed for). × and + work on the field as shown. A character switch moves the kept ones (RS1/RS2); an empty field shows
  the new character's three.
- useDescribePress takes the bar's character (StudioPlay passes it).
- Nothing in the meta prompts or the run changes (A and C never assume how many references there are).

**Checked on the real characters (read-only).** Body front (08) is full length for Anna Lush, Katzu, Elena, Isa and
Valentine; knee-up only for Aria. Elena's and Valentine's pictures are the same files (21 of Elena's 25, slot 01 byte for
byte) — reported, not changed.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · studio:keep-golden 48/48 (3 new DG11) · describe:golden 81/81 · build.
