# DU1 · The Duration menu scrolls; "Auto" = the reference video's length (2026-11-30, agency agent)

**Ask (Adam):** (1) in the Studio's Settings, scrolling inside the Duration menu to reach the longer lengths closed it;
(2) with a reference video (@Video1), the Duration offers "Auto": the same length as that video.

**Claim:** `src/components/playground/InputsPanel.tsx` (`Menu`), `src/components/playground/playground.css` (`.pg-menu`),
`src/lib/studio/play.ts` (`LIKE_VIDEO`, `durationLengths`, `nearestLength`, `autoDurationOf`, `autoDurationLabel`,
`withAutoDuration`), `src/components/studio/play/StudioPlay.tsx`, `scripts/studio-play-golden.mts`.

**The scroll bug.** `Menu` (every Settings menu of the Studios and the Playground) closed on any `scroll` event caught on
the document, so the list's own scroll closed it; and at the list's end the wheel chained to the fold behind
(`.st-settings` scrolls too), which closed it as well. Now a scroll inside the list is ignored and the list has
`overscroll-behavior: contain`; a scroll of the page behind still closes it (and the 250 ms grace on opening stays).

**Auto.** Offered when the try sends a video and the engine's duration has length options (a duration typed as a number
has no menu: no Auto). Value `"like-video"`, never sent: it resolves to the option nearest the video's length, clamped to
the list, a tie taking the longer (9.4 s on 4–15 → 9; 22 → 15; 2 → 4). It is the starting value while no length was picked
for the try — over Smart; a length picked by hand (Smart included) stays; with no video a stored Auto falls back to the
model's default. Menu and Settings summary read "Auto · 9 s"; while the length is read, "Auto", no price, and Generate
answers "Reading the video's length. Try again in a moment." The price and the run get the resolved number.

**The length** is read in the browser from the attached file's metadata (`useMediaSize`, the same read as "Like picture 1")
for every source — Trending (the clip actually attached, which may be trimmed, not the feed's `duration_seconds`), uploads,
her videos. No DB change.

**Smart** (−1, the model picks the length) stays an option; the Studio now names it "Smart" (the schema labels it "-1").
Playground unchanged apart from the scroll fix.

**Golden** `studio:play-golden` 83/83 (+8 DU1: the examples, the tie, reading, hand-picked, no video / unreadable, no
duration, Smart, Seedance 2.0 r2v body sends 9).
