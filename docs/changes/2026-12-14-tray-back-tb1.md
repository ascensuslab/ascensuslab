# TB1 · The running-jobs tray opens what a row was started with; an Enhance keeps the bar it was pressed from (2026-12-14)

**Ask (Bartolic, 12-14 13:41Z, with a screenshot of the tray: "Pose control · Skeleton" running, "Enhance prompt ·
Gemini 3.8 Flash" done, "Pose control · Previs" done):** "I wanted to fix an image. I wanted to add clothing and enhance
the prompt. 'Enhance the prompt' showed up in the queue, but when I click on it, it doesn't show the inputs again with the
enhanced prompt, just as it was … when I'm in the queue and I click there, it should take me to the exact inputs I had
with the enhanced process." Then: "So whenever there's an item [in the] queue, it should take me to whatever the inputs
were there, right?"

**Cause.** An Enhance (EP3) was stamped `{ page: "enhance", tool, model, for }` only: nothing of the bar it was pressed
from. Its tray row went to `/studio?kind=…` (the Studio as left), and its answer was put in whatever box was open when
it came back — or nowhere, once the page had been left (the browser's poll stops with the page). A try's row
(`?show=<run>`, NT1) put the try on show but kept the bar as it was (NT1's choice, after UA2's "a tap only shows it").

**What changed.**
- `lib/studio/enhance.ts`: `enhanceStampOf` keeps `bar` = the bar as a try's stamp holds it (`stampOf`, with every
  picture, the left-out ones too: model, prompt as typed, pictures, the model's settings, her, the template), left out
  when the page would pass 20 000 characters (the run routes take 24 000); `enhanceBarOf` reads it back,
  `enhanceBarKey` = which setup a bar is (model, her, the pictures in use in order — the prompt's @img1 … are their
  places), `enhancedDraftOf` = that bar over what is open, the enhanced prompt in the box (the template goes with it, as
  with a normal Enhance).
- `composer/useEnhance.ts`: the press stamps the bar. Its answer is put in the box only while the bar is still that
  setup; otherwise a toast "Prompt enhanced … Open" goes back to that setup with it. `resume` waits for an Enhance that
  is still writing when its row is opened (the box read-only, as for a press); `reopened` arms ⌘Z / Undo for one opened
  done.
- `lib/runTray/model.ts`: every Studio row goes by `?show=<run>` — an Enhance and the Prompt tool's try too (before: the
  bare Studio). The Meta prompt again (a step inside an old swap try, no stamp of which try) still opens the Studio.
  `server.ts`: an Enhance's row shows the bar's first picture.
- `StudioPlay.tsx` `?show=`: the try on show in its session as before, then `backRef` puts what the run was started with
  back in the bar, the way the try's own Use again does — `openedDraft` (a plain model, Motion control, Seedance creative,
  Voice), `customUseAgainOf` (Character swap / Pose control, Describe & generate, Krea 2: her three pictures as sent, once
  the characters are read), `carouselDraftOf` (the Carousel), `useTools.againOf` (Cut-out, Depth map, the Prompt tool;
  ToolTry's Use again now calls the same function). An Enhance: no try on show; its bar with the enhanced prompt, the
  session it was pressed in. Every such toast has Undo (the bar from before). Nothing runs.
- `lib/originals.ts` `studioOfUse` + the run route: an Enhance's `bar` is not counted as a use of the Trending originals
  in it (it is kept to go back to; the Generate from it counts them).

**Not changed / flagged.** A tap on a try in the strip still only shows it (UA2); only the tray's click brings inputs
back. An Enhance pressed before this change has no bar: its row says so and offers "Copy the prompt". The Undo on the
toast is an addition he did not ask for (it guards the bar he had open).

**Checks.** `enhance:golden` 23/23 (5 new, K), `run-tray:golden` 31/31 (2 repinned: the Prompt tool and the Enhance now
`show`). `tsc` 0, lint 0 errors on the touched files. The Studio goldens that read these files: same output as `main`
(already-made, draw, library-handoff, originals load error, outfit-extraction, saved, studio-play load error, team are
red on `main` too). Not done: a logged-in walk of www (cloud thread) and no paid call.
