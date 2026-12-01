# 2026-12-01 · Tutorials removed (TU2)

**Ask.** The owner, 14:56Z, right after Blueprints went (BK1): "ok remove tutorials too now".

**What changed.**
- The Tutorials page is gone: `components/tutorials/` (TutorialsPage, tutorials.css), `lib/tutorials/index.ts` and
  `lib/tutorials/ariaReel.ts` (the page's data for run 6d5019ed; git history keeps it).
- `/tutorials` is a 307 to `/studio/videos` (old links and bookmarks land in the Video Studio).
- The strip: the "tutorials" tab is out of `STRIP_TABS` and of the Studio's Video section, which now has one page and
  shows its row alone (as Image does since DT1). `destOf("/tutorials")` lights nothing (the redirect runs first).
- Kept: `lib/tutorials/{types,carouselSwap}.ts` — the Engine menu's Character swap example (`engineCustom.tsx`) and the
  character-swap golden read `CAROUSEL_SWAP`.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · shell 147/147 (repins: eleven tabs, the Studio group's dests, the
Video row alone, the Studio sheet's rows) · models-page strip check repinned (its 14 catalog failures are the same on
main) · character-swap 208/208 · `npm run build` clean. No migration.
