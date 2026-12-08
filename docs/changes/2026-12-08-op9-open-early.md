# 2026-12-08 · OP9 · The Studio's open read starts at the press of a link to it

**What.** A press (pointerdown, then click as a fallback) on an in-app link to `/studio` starts the same
`/api/studio/open` read the Studio would make after its code loads and hydrates. The Studio's `useSessions` takes that
promise once if it is for the same keeper and the same kept session and is under 10 s old; otherwise (or if it failed)
it reads as before. New file `src/components/studio/play/openEarly.ts` (`leadsToStudio`, `startOpen`, `takeStarted`,
`keptSessionOf`, `openUrlOf`, `useStudioEarlyOpen`); one call in `AppShell`'s Frame.

**Why.** Walk 4's warm waterfall: 318 ms from the click to the open request (RSC + chunk + hydration), the request
451 ms, paint 106 ms. Starting it at the press overlaps the two. P was picked over S (the read riding the navigation)
in `audit-1207/wave3/op9.md`: no change to the page's rendering, no router cache staleness, a prefetch never runs it.

**Not covered.** First loads, reloads and typed URLs (no press to start from). Modified clicks, `target`, `download`,
other origins, `/studio/...` sub-paths and presses while already on `/studio` start nothing.

**Also.** Four pins on the strip's `used` (readOf, usedOf, inputsOf, stripUsed) asked in the 271 review.
Golden: `npm run studio-open:golden` (49).
