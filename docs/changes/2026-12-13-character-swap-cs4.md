# CS4 · Character swap's last step: what Seedream got, and Open in Seedream 5.5 Edit — 2026-12-13

**Asked (Bartolic, 12-13 12:47Z):** "showing prompts in a very small box … kind of useless … There should be a prompt
and then show prompt, and it should be expanded into a big version … the most important thing is the last generation,
the model that is actually used for generation … a clear view of what's been inputted to that model … click a button
from there and it will take us to that model, like, standalone model with those inputs."

## What changed

- The shared list (LS3a, from the Motion control thread's branch, cherry-picked as is): a text reads as two lines with
  **Show <name>** (a big centred view, word count, Copy, Esc) and Copy; a step marked `main` stands out as a panel and
  carries `open` → "Open in <model>".
- Character swap's **Seedream 5.5 Edit** step is the `main` one: the four pictures it got (the map, her face, bust and
  body, each opens in the Lightbox), its prompt (Show prompt), its settings (Size, Output format, Background) as rows,
  and **Open in Seedream 5.5 Edit** once the prompt is written.
- Open puts the plain model in this page's bar: Seedream 5.5 Edit, the prompt word for word (its "Image 1 …" words, as
  Seedream got them; no @ tags put in), the four pictures in order, the settings. Nothing runs
  (`swapModelDraftOf` in `lib/studio/characterSwap.ts`, `swapOpenModel` in `StudioPlay`).
- `SwapTryView.makerSettings`: Seedream's settings as its call got them (before the call: as the run was asked).
  `swapSettingRows` is shared by the Inputs popup and the step; `swapSentLabels` is the one list of the picture names.

## Not changed

The run, the recipe, the foot, Describe & generate and Krea 2.

Gates: tsc 0 · lint 0 errors · character-swap 326/326 (CS4 checks) · character-swap-video 225/225 · describe 76/76 ·
happywan 37/37 · studio:play 140/140 · tries-view 11/11 · build clean · the try rendered on a local page from run
8760b1e4's step rows (read-only), light and dark, Show prompt and Open pressed, 0 console errors (not walked logged
in). Screens: project files `character-swap-cs4/`.
