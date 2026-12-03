# DG1 · Describe & generate (2026-12-03)

**Asked (Bartolic, dictated):** a new custom engine, "basically text to image, but with original image from trending or
saved, that is gonna be described". Input an original picture or a whole carousel (bulk exactly like Character swap),
her references picked freely (his run used face front, bodies sheet, expressions sheet), Neon describes the original
with a template, Seedream 5.5 makes a completely new picture from the references and that prompt. No depth map or other
intermediate step. The Neon template will be swapped for his real one once found.

**Built:**
- Image Studio › Engine › Custom › **Describe & generate** (`custom:describe`), after Carousel. Its pane says what one
  press runs: Gemini 4 Neon once (≈ $0.05) and Seedream 5.5 Edit per try ($0.054).
- System workflow `describe-generate` (`lib/describeGenerate/definition.ts`, recipe `lib/recipes/describeGenerate.ts`,
  route `POST /api/studio/describe` via `runSystemRoute`). Steps: describe (Neon: the template's instructions as the
  system prompt, the original, the ask naming her references in order) · paragraph · swapPrompt (Neon's words ARE the
  prompt) · swaps (Seedream 5.5 Edit, `reference_images` = her picked references only; the original is never sent) ·
  swapCheck. The step keys are Character swap's on purpose: the try is read by `swapTryOf(…, { describe: true })` and
  shown by `SwapTry` (Original · Meta prompt · Generate), with the Meta prompt step's editable Instructions / Ask / Result,
  Write with this, the editable prompt and pictures, Generate again, Try again, Stop before generating, the Lightbox.
- The bar (`play/describe/DescribeBar.tsx`): Character swap's place for the originals (`swap-picture`: drag, +, Put N,
  a Trending carousel's slides; up to 20, one run each), then every picture of hers as tiles — a tap puts one in or takes
  it out, the picked first, numbered in the order Seedream gets them; "Her defaults" = face front, Bodies sheet,
  Expressions picture else Faces sheet. Foot: Instructions (the helper templates menu; Templates opens the dialog to
  edit or add), Settings (Quality, Shape), Stop before generating, Tries, Generate.
- The starter instructions (`lib/describeGenerate/template.ts`) are a built-in helper template
  "Describe · candid photo (starter)", written to aim at the a192 prompt style. **They are Claude's, not his**; his own
  goes in through Templates (add or edit) with no code change.
- Runs stamp `params.studio` (model `custom:describe`, settings incl. the template and refs, `swap.tries`), so tries list
  per take, a tap puts the engine + original + refs back, and the originals tracking (OG1) counts the original.

**Refactors on the way:** `useSeedreamSizes` (from `useSwapPress`), `SizeSettings` (from `SwapFoot`), `placeSlots`
(from `SwapPics`), `startSwap(body, route)`, `NeonTemplateMenu pickOnly`, `swapChange` / `swapRetry` aware of the kind.

**Goldens:** new `npm run describe:golden` (26). Repins: `character-swap:golden` H (four helper built-ins; the merged
list adds the starter), CB (the Custom rows add Describe & generate; `?engine=describe`); `character-swap-video:golden` K
(`bulkBar` includes Describe & generate). `studio:source-golden` (W, S) and `workflows:golden` (admin.rpc) fail on main
before this change too.

**Not done:** no logged-in walk from the cloud container (no env there); no paid run.
