# UA1 · Use again on custom engine tries (2026-12-03)

Bartolic: after a Character swap / Describe & generate picture is done he wants to put all its inputs back in the
engine bar, change one thing (e.g. the generation model) and generate. Then: "just replace the button 'generate again'
with 'use again' instead."

- SwapTry: the Swap step's "Generate again" / "Swap again" (SA1, a one-click new take) is replaced by **Use again**:
  nothing runs; the try's engine, her, the picture, the settings go back in the bar.
- `lib/studio/customUseAgain.ts` (pure): the try's stamp through `openedDraft`; Describe & generate takes its
  references and clothing exactly as sent (inputs.refs / refLabels / clothing) and the stamped describe model, meta
  prompt, generation model, quality, shape; Character swap's face / bust / body as sent become the bar's Her photos
  overrides where they differ from the character's own.
- Carousel try's header "Again" (already a refill) is renamed "Use again" so all engines say the same.
- The Next row's edited "Swap again / Generate" and failed-try "Try again" stay.
- Video Character swap is off (NEON_VIDEO_OFF), so not touched.
