# CS3 · Character swap works like a Motion control try — 2026-12-13

**Asked (Bartolic, 12-13 12:01Z card pick "Motion control's foot + one refs list", then 12:06Z):** "How motion tool works,
you just have all your inputs in one place, you click generate and it works … all the intermediate steps … We want
them still to be visible, but … it's kind of redundant to have like a whole section for them and to click on them and
make them be editable … see the progress like when the depth map is generated when the scene description is generated
when the full prompt is generated … once the final generation is done, we also have the option to see all the
intermediate steps. But not edit them, like, you can see them, you can copy them". 12:25Z: every engine try gets a live
timeline (thread "Show live steps in engine tries", Motion control first); Character swap uses the same list (LS1).

## What changed

- **The foot is Motion control's** (`composer/PromptFoot`): Control on top, then **Seedream settings** read from
  Seedream 5.5 Edit's own Atlas schema (Shape, Output format, Background; the hidden sync / base64 fields and the
  engine's own fields left out, `SWAP_OWN_FIELDS`), Tries, **Inputs** (the popup: the Control and its preview, img1 =
  the map made during the run, img2–4 her pictures, the template with `{the photo}` where DeepSeek writes, the settings)
  and **Generate** with its price. No prompt box (ET2's rule for engines).
- **Shape "Picture 1"** keeps the picture's shape at Seedream's 2K tier (`swapLikeFrom`: sizes ≤ 4.63 MP), as before;
  4K only by picking a shape. The price now follows the size (`seedreamEditUsd`: tier + $0.008 per reference, from the
  Atlas readme) instead of one flat swap price.
- The settings travel as one run input `params` (`definition.ts`, json, optional); the recipe spreads them into the
  Seedream call (`seedreamParams`, `seedreamFormat`: png or jpeg, else png). Old runs without it are unchanged. The draft
  keeps them as `p.<name>` keys (Motion control's pattern); the stamp keeps the bar's own (so "Picture 1" stays for Use again).
- **The try** (`SwapRunTry` in `swap/SwapTry.tsx`): the picture on the stage, and beside it the shared **LiveSteps**
  list (`steps/LiveSteps.tsx`, LS1): Depth map · Room only · Description (DeepSeek's paragraph) · Full prompt ·
  Seedream 5.5 Edit, each with its state as it happens, what it took and cost, its picture (tap = the Lightbox) or its
  text with Copy. Nothing is editable. Use again when it ended.

## What is gone (flagged to Bartolic)

- The "Stop before the swap" tick in the foot (a draft that had it on now runs straight through).
- Editing a step and Swap again from the edit; Write with this on the Meta prompt step; Again on the depth map.
- Kept: a failed or cancelled try still has Try again / Carry on; an old try that stopped before the swap still has a Swap button.

## Not changed

Describe & generate and Krea 2 still show the old step view (they share `SwapTry`). The workflow's steps, the
templates (`src/lib/characterSwap/templates.ts`), the video Character swap (off). References were already one plain list (HFD3).

Gates: tsc 0 · lint 0 errors · character-swap 317/317 (CS3 checks; press regexes repinned for the per-place size) ·
character-swap-video 225/225 · describe 76/76 · happywan 37/37 (narrowed to a video preview) · studio:play 140/140 ·
tries-view, studio:source, studio:keep, enhance, blueprints, setting-help, carousel:templates, system-runs green ·
wan:golden pass · build clean · the foot, Inputs and the try (done and running, from run 8760b1e4's real step rows,
read-only) rendered on a local page, light and dark, 0 console errors (not walked logged in). Screens: project files
`character-swap-cs3/`.
