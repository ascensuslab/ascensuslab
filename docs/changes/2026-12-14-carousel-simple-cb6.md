# CB6 · The Carousel works like Motion control — 2026-12-14

**Asked (Bartolic, 12-14 08:43Z, right after carousel run 07fb0386):** "also the carousel mode must have the same ui
thing as the motion control and character swap where we have checkboxes instead not like full control".

**Read as:** a Carousel try shows its steps as Motion control's and Character swap's tries do (the shared live step list:
a ✓ per step as it ends, what each step got and made, long texts as two lines + Show + Copy, nothing editable), instead
of CB5a's "full control" steps column (stages, editable prompts, Make this slide again). The foot is the same
`PromptFoot` as theirs. The prompt mechanism, the model pickers (CM1) and the prices (CM1b) are unchanged.

## What changed

- **The try** (`carousel/CarouselTry.tsx`): the stage keeps the grid of her picture + the slides (tap = the Lightbox,
  Save, Download, Cancel while it runs, Use again when it ended). Beside it the shared **LiveSteps**
  (`steps/LiveSteps.tsx`, untouched): Meta prompt (what the reader is asked) · Her positions (its answer, in plain
  words) · one step per slide (Now 1, Big 1 …: its model · quality · 3:4, price, time, the pictures it got and what it
  made, its prompt with the img1 / img2 chips) · Grid meta prompt · The four shots · Grid 1 · Cut into 4. Every slide /
  grid step is a `main` step with **Open in <its model>** (that plain model in the bar with exactly what the slide got,
  `carouselCallOpen` → `openedDraft`; nothing runs). Built by `carouselLiveSteps` in `lib/studio/carouselSteps.ts` (pure)
  from the run view `useSwapViews` already polls.
- **The foot** (`CarouselBar.tsx` `CarouselFoot`): `composer/PromptFoot` with the model pickers on top (Prompts with ·
  Slides with · Grid with, as before), **Settings** folded (Slides 1K · Grid 4K · 3:4; each call's Quality as a model's
  own row; a model that picks its own size shows "auto"), **Inputs** (`carouselSentView`: img1 her picture, img2 her
  face, img3 her bust for the Grid; the settings as sent) and Generate with its price.

## What is gone (flagged to Bartolic)

- CB5a's steps column: the stages, the editable prompts, **Make this slide again / Make this grid again** and the takes
  (`CarouselSteps.tsx`, `useRemakes.ts`, the remake definitions). The DB shows no remake ever made (0 runs stamped
  `carousel-step`). Open in <model> is the way to redo one slide now.
- Kept on purpose: the Positions **Edit** (the template manager he asked for in CM1). Easy to remove if he wants.

## Not changed

The run, its recipe, the prompts and templates, the prices, the Positions panel, LiveSteps / useRunSteps (shared,
untouched), the run tray. Old runs read as before (the view is read from the stored steps).

Gates: tsc 0 · lint 0 errors · wan:golden 7/7 · build clean · character-swap 329/329 (CB5a remake checks → CB6 live-step
checks) · carousel-templates 76/76 (G/H repinned to the foot) · carousel-bulk 75/75 · carousel-grid 49/49 · studio-play
140/140 · live-steps 19/19 · feed-finals 68/69 (the known voice-engine red on main; the remake fixtures replaced by a
one-step definition). Screens drawn from run 07fb0386's stored steps (read-only), light / dark / 390:
`/mnt/project-files/carousel-simple-cb6/`. No paid run.
