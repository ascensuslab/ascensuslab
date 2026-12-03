# SS2 · The session area a bit bigger (2026-12-03)

**Asked (the owner, 12-03 00:20Z):** "no not a whole redesign just the session need to be a bit bigger". Three layout
options (a gallery, a split view) were drawn first; he declined them, so the layout stays.

**Built** (`src/components/studio/play/play.css` only)
- Your tries grows with the window: `clamp(260px, 36vh, 340px)` instead of a fixed 224 (324 at a 900-high window), so a
  tile is ~146 wide instead of ~95. The header row 42 → 48.
- Session tabs a size up: 32 high, 14 px; "Your tries" 14 px; the tabs keep up to half the header (380 max) before
  Select and the count take room.
- Phone: a try tile 104 → 150 high.
