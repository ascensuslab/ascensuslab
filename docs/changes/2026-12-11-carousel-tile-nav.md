# 2026-12-11 · CB-NAV · Flip through a carousel's slides on its tile

**Ask (Bartolic, 12-11):** a carousel post tile in Trending (and the Studio's Trending tab, the same Hub) shows slide 1
and "1/N"; he wants to browse the slides without opening it: arrows on the tile, and a sideways trackpad swipe over it.

**What changed**
- `TrendingReels.tsx`: `ReelTileView` takes `pics` (all the post's slides). `useSlideNav` holds the slide on show; the
  corner reads `{at+1}/{N}`. ‹ › (`SlideArrows`) show on hover (desktop, not in Select mode, hidden at each end); they are
  spans inside the tile's button that keep their press and click (no open, hold or paint). A native, non-passive wheel
  listener on the cell takes a sideways-dominant wheel (|dx| > |dy|): 30 px = one slide, then locked until 180 ms of
  quiet, so one swipe (with its inertia) = one slide; an up/down wheel is never touched, so the page still scrolls.
  Hover warms the next slide's still. A click opens the lightbox at the slide on show (`onOpen(id, slide)`).
- `TrendingPage.tsx`: whole-post rows (not the Carousels tab's slide rows) carry `pics`; `tileSigOf` includes them;
  `gridOpen` opens `<id>#<slide>`.
- `trending.css`: `.tr-nav` (white glass circles at mid-height).

**Where it shows:** every whole-post tile of the Hub: a profile's Posts (Trending page), All content's posts, in both
the Trending page and the Studio's Trending tab. The Carousels tab already draws each slide as its own tile (unchanged).
Phone: no arrows (unchanged tile).

**Checked:** tsc 0, eslint 0 on trending/, wan:golden 7/7, trending:ui-golden 346/350 and studio:source-golden with the
same 4 failures as main before the change. Logged-in walk at 1440 light + dark and 390: arrows flip 1/8 → 3/8, swipe =
one slide per gesture (6 swipes: 1→2→3→4→3→4), vertical wheel over the tile scrolls the page, click opens the
lightbox at slide 2/2 of the post, 0 console errors.
