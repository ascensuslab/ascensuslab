# DS1 · Describe & generate gets Character swap's try view — 2026-12-13

**Asked (Bartolic, 12-13 13:58Z, to "should Describe & generate get this same view instead of its editable steps?"):**
"yes same view".

## What changed

- A Describe & generate try is now `SwapRunTry` with the shared `steps/LiveSteps` list, the same as Character swap
  (`SwapTry`: `if (!krea2On) return <SwapRunTry …/>`). Its steps: **Meta prompt** (the reader's instructions, the
  template's label as the line, e.g. "C · sees her references") · **Description** (the reader's model and price, the
  pictures it saw, its text) · **its generation model** as the `main` step (the pictures it got with their reference
  names, its prompt behind Show prompt with the tag chips, its settings, **Open in <model>**). No "Full prompt" step:
  the description is the prompt. The header tag says "Describe & generate".
- Open in <model> works for every generation model of Describe & generate, not only Seedream 5.5 Edit: `SwapTryView`
  gains `makerId` (the model its call got), `sentNames` (the run's `refLabels`; Character swap's are `swapSentLabels`)
  and `metaName`. `swapModelDraftOf` takes `SwapOpenFrom`, names the pictures from `sentNames`, puts the maker's own
  settings under its id, and writes the prompt with the composer's tags (`normalizeTags`: "Image 1" → @img1). On send
  `toModelPrompt` writes each model's own style back (Seedream: "Image 1"), so the words the model gets are the same.
  This applies to Character swap's Open too (was: the "Image 1" words as plain text).
- A setting is never a file or the run's bookkeeping: `swapParamsOf` / `swapSettingRows` skip http(s) values and
  `characterId`, `note`, `budget` (`SWAP_RUN_FIELDS`). The run's `note` showed as a setting on a real try.
- Character swap's try also shows the Meta prompt step now (the reader's instructions for that Control, line "For
  Depth map" / "For Room only"), and the Description step shows the pictures the reader saw.
- The bar: **Stop before generating** is gone (`DescribeFoot`); the press always sends `stop: false`. Everything else in
  the bar (To describe, References, Reader sees, Settings with Describe model, Meta prompt, Generate model, Generate) is
  unchanged.

## What a Describe & generate try no longer has (flagged to him)

Editing the description, the prompt or the references on a try and generating again from the edit; Write with this
(the meta prompt edited and run again); Generate again with the same prompt (Open in <model> now does this as a plain
model try); the Stop before generating tick. A failed try keeps Try again; an old try stopped before its model keeps a
Generate button.

## Not changed

The run, the workflow, the recipe, the server, Krea 2's try (the old step view), the shared LiveSteps files.

Gates: tsc 0 · lint 0 errors · describe 81/81 (DS1 checks) · character-swap 331/331 · character-swap-video 225/225 ·
happywan 37/37 · live-steps 16/16 · studio:play 140/140 · tries-view 11/11 · wan 7/7 · build clean · the try rendered
on a local page from run 4363394f's step rows (read-only, Seedream 5.5 Edit, four references), light and dark,
running and done, Show prompt, Show meta prompt and Open pressed, 0 console errors (not walked logged in).
Screens: project files `describe-generate-ds1/`.
