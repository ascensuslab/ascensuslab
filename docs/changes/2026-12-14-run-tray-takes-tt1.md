# TT1 · The running-jobs tray: one row per try of a press, and the try tiles show only who made them (2026-12-14)

**Ask (Bartolic, 12-14 10:06Z, with a screenshot):** "ok if i run multiple tries then they dont show up correnty in
notfications" — Session 7 had Try 38 to Try 41 running (two Describe & generate presses on Katzu, Tries 2 each), the
tray said "2 running" with two rows. And at 10:06:30Z: "i dont see the point of having "try [number]" remove that part
just display the name of who generated".

**Cause.** Character swap, Describe & generate and Krea 2 make a press's Tries as ONE run: its `swaps` step maps over the
takes (child rows of `workflow_steps`, `map_index` = take − 1), and the Studio's strip draws each take as a try of its
own (`StudioPlay tilesOf`, tile key `<run>#<take>`). The tray (NT1) read one row per run, so a press with Tries 2 was
one row, its state the whole run's (running until the last take ended), its picture the first output, and its click
(`?show=<run>`) always opened take 1. Checked on his two runs of 10:05Z (`032d3164…`, `d6df1851…`: `studio.swap.tries`
"2", children 0 and 1). Plain models (one run per try), Motion control (one run per press = one try), Carousel and the
tools were already one row per tile.

**What changed.**
- `lib/runTray/model.ts`: a row has a `key` (the run's id, or `<run>#<take>`) and a `take`; `takesOfRun` (the take
  engines' Studio tries: their stamp's Tries, clamped 1–4; anything else 1), `takeStateOf` (a take's own state the way
  the Studio's `swapTryOf` decides it: its picture made → done; its step failed, or skipped with the provider's words →
  failed; the run ended without its picture → failed; else the run's queued / running / paused), `trayHrefOf(…, take)`
  → `/studio?kind=…&show=<run>&take=<n>`. The × and « Clear finished » keep row keys; a × pressed on a whole run before
  this still takes its takes away. An answer from an older build (no key) reads as one row per run.
- `lib/runTray/server.ts`: one more narrow read, only when a listed run has several takes — `workflow_steps` key `swaps`,
  `map_index` not null, by `run_id` (the `workflow_steps_run_key_idx` index), scoped to the account; each take's row has
  its own status, end time, error and picture (its output, else the picture it started from, else her face), newest
  take first as in the strip.
- `components/runTray/RunTray.tsx`: rows keyed and dismissed by `key`. The look is unchanged.
- `StudioPlay.tsx`: `?show=<run>&take=<n>` puts that take on show (`<run>#<n>`); a take the strip doesn't hold falls back
  to the run's first, as before.
- `session/TileMarks.tsx`: the tile's white tag is only who made it ("daniel", tooltip "Made by daniel"); no tag
  outside team mode (every try is yours there). The try's number still names it elsewhere (the tile's hover title, the
  try's header, download file names, the Lightbox) — not asked; one line each to drop.

**Checks.** `run-tray:golden` 31/31 (6 new: P · a press of several tries, A · an older answer). `tsc` 0, lint 0 errors on
the touched files, `wan:golden` 7/7. The Studio goldens that read these files: same results as `main` (draw, library-
handoff C, outfit-extraction F, saved (p), studio-play's tsx load error are red on `main` too). `readRunTray` run against
a mocked client with his two runs' real step shapes: two rows for the press, take 1 done with its own picture, take 2
running, each linking to its own take. Not done: a logged-in look at the live tray (no paid run to make one).
