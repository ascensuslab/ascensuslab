# MF1 · The use badge opens "Made from this" (2026-12-11)

**Ask (Bartolic):** the ✦ badge (how many runs used this Trending item as a reference) opened the Lightbox on the original
with the generations tucked into the strip; "we just need a better ui more separating the generation and original, it can
still be in lightbox maybe".

**Built:** `src/components/originals/OriginalFamily.tsx` — a view in the Lightbox's frame (scrim, 44 px glass strip,
"Made from this · @handle", ✕): the **Original** alone on the left (its own pane, a reel plays muted), **Made from it · N**
on the right as a grid, newest first (who · model, day; a play mark on videos; skeleton tiles while reading).
- Original click → THE Lightbox on the original (the shared rule).
- Generation click → THE Lightbox on it, **Side by side with the original** on open (`pair`), arrows walk the generations only.
- Closing the Lightbox comes back to the view; esc here closes. Phone: original on top (42vh), 3-column grid below.
- `useOriginalBox()` keeps its `{ open, node }` shape, so the hosts (Trending Hub, Studio Trending/Saved, Saved page) are
  untouched. A stale read is dropped (sequence number) when another badge opens first.
- z 39 (the Lightbox, 40, opens over it). Imports lightbox.css itself (not every host does).

**Checked:** tsc 0, eslint 0 on the touched files; local harness (mock data, no DB) at 1440 light/dark + 390 + the click to
Side by side; screenshots in the PR thread.
