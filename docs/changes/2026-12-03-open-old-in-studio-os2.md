# OS2 · Every old generation opens in the one Studio (2026-12-03)

**Asked (Bartolic):** "old generations, if I open them in Studio, it's gonna open an old, ruined version of the old Studio
… adapt them … to be visible in the new studio like a generation."

## Why
"Open in Studio" on anything not made by the new Studio (an old Wan bar video, a Qwen 2.1 swap, an import, a Playground
or workflow run, an upscale, an old carousel slide) went to the old modes (`/studio/image|wan?from=`), which no longer
work. The survey of every completed row (34 shapes) is in the thread.

## What changed
- `lib/studio/rowStamp.ts` (pure): `stampOfRow(row)` reads any finished row as a Studio stamp — the model, the prompt as
  sent, the pictures in order, the settings. A model row → its own model; a Wan bar row → Wan 3.0 Prime; a Qwen swap and
  the old RunPod pictures → the Image Studio's default model (Seedream 5.5 Edit) with the same pictures; an upscale → the
  BytePlus upscaler with its source; an old RunPod video → Wan 3.0 Prime with its clip.
- `fromRow.studioTargetOf` / `studioTargetOfRun`: every output → `/studio/images|videos?open=<row or run id>` (Studio
  tries, Blueprints, Edit and carousel runs unchanged). The old `?from=` is no longer linked.
- `play/openAny.ts`: `readOpen(id)` — a run with a Studio stamp or a carousel opens as before; anything else is read from
  its row (a run's final row, FG1) through `stampOfRow`. The opened output is put in the strip as a try (its run, or the
  row itself), so its result shows on the stage; a tap / the side panel read it the same way (`readTryInputs`).
- `useTries`: a try may be a row id (an output with no run); a run's step rows (`final: false`) never stand for its result.

## Checks
tsc 0 · lint 0 errors · build clean · `studio-play` 131/131 · `history-ui` 98/98 (OS repinned: `?open=` hrefs) ·
`character-swap` 285/285 · `studio-ui-golden` crashes at SR1 on main before this change too (not run past it) · the
adapter run over one real row per shape: every shape maps.
