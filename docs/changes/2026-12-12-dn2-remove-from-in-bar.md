# DN2 — the set bar's « Remove from <model> » in words (2026-12-12, agency agent)

**Adam:** "when I select outfits, the selection menu shows no way to remove them from the model, only to delete them — I have to
right-click each one. Add Remove for the model to the selection menu, so several outfits leave a model at once without being
deleted from the Library."

**What it was:** the bar already had it — in a model's folder the tools pill's last icon was Remove from <name> (links only,
`unlinkSel`) — but it was drawn as the TRASH icon, so it read as Delete.

**Change** (`LibrarySelect.tsx`, `library.css .libp-unlink`): on the desktop, in her folder, it leaves the icon pill for a worded
button after it — her photo + « Remove from Isa (2) » — with the tip "Remove 2 pictures from Isa · Take it out of Isa's folders.
The picture itself is kept in the Library". Several pictures at once, as before (only her links go; Undo-free as before). The
phone keeps an icon but a person-minus, never the trash. Pictures (no model) keep « Remove » with the trash. Delete stays on the
right-click menu.

**Gates:** tsc 0 · lint 0 errors · `library:ui-golden` (r) her-Raw bar repinned (Compare leads the pill; the worded button checked:
live, her photo, the tip) — 148/162, the 14 others already failing on main (All outfits row, CP1 Compare) · characters:ui
crashes on main already (CompareLightbox's CSS import under tsx) · build clean · walk (Adam's Chrome, localhost:3005, Isa ›
Clean, 2 selected): the button and its tip shown, 0 console errors; nothing removed.
