# 2026-11-21 · UX1 — quick UX cleanups (History names, Studio door, Playground shortlist)

Bartolic picked "quick cleanups first" from a ranked UX list (the bigger reel flow and per-reel page come later).

**History.** A run made from an agency reel is named by the reel's handle ("@lena.moves") instead of its 4-character
run id; the id stays in the tooltip and on Copy. How: the runs list also selects `inputs->>clip`; `reelIdOfClip`
(historyModel.ts) reads the reel id from the clip's storage key (`trending/{network}/{id}/…` or
`uploads/{user}/trending/{id}/…`); the hook reads those ids' `author_handle` from `trending_items` (readable by every
signed-in person) in one query per 120 ids. A failed read only means no handles. Runs without a reel (a photo, a batch)
keep their id. All six row layouts (List, Board, Strips; desktop and phone) use one `RunName`.

**Studio front door.** With no drafts, the empty "Continue" box is gone and Recent runs takes the whole row (12 runs
on desktop, 4 across on the phone). A recent run's label is her name and the short mode ("Isa · Wan") instead of a
truncated "Wan 3.0…"; the full mode stays in the tooltip.

**Playground.** The Important shortlist (`src/lib/models/important.json`) follows the models in use now (see that file).

Goldens: `history:ui-golden` +2 checks (UX1); `studio:ui-golden` SR1 "the door empty" repinned (no Continue box,
Recent runs wide) + 1 check (UX1 label).
