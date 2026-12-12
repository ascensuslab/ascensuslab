# DG8 · Describe & generate: every picture model can generate; a failed take says why (2026-12-11)

**Asked (Bartolic):** "Some models do not work, and the Generate button is just greyed out" (Qwen Image 3.0, Wan 2.7 …);
"Generate didn't work: Step swapCheck: The swap failed" happens a lot.

**Cause 1, greyed button.** `makerFromModel` (lib/describeGenerate/generators.ts) read the RAW schema: it knew only a list
of "W*H" sizes or an aspect ratio. 30 of the 80 picture-edit models fell out (null = "takes no reference pictures") and
the button stayed blocked: free-text sizes (Qwen Image 3.0 / 2.0, Flux 2, MiniMax H3, Seedream 4), Wan 2.7's "1K"/"2K",
one-picture models (MAI 2.5, Luma Uni, Flux Kontext), no-size models (MAI 2.6), Vega's `size` tiers + lead `image`.
**Fix:** read the fields as the Image Studio offers them (`studioFieldsOf`: free sizes and Wan 2.7 become "W*H" lists,
also in `useSeedreamSizes`); a Maker can now be `size: "none"` (the model picks its size; Settings say so), `one`
(a single-picture field gets the first reference), `lead` (Vega: `image` first, `images` the rest), `resField` (Vega's
tier in `size`; "none" = no resolution field, e.g. Nano Banana 1 / Luma). The run spec carries them
(`images|max|size[|resField|one|lead]`, old specs read as before). Scan of all 80 image-to-image schemas: 0 left out.

**Cause 2, "The swap failed".** The 3 such runs today: GPT Image 2.6 Flare / Sunburst and Grok 2.0 Dev refused the content
(their safety filters). The map step skipped the take and the reason was lost. **Fix:** `mapOutputs` adds
`skippedErrors` when an item was skipped with an error; `swapCheck` (Character swap, video swap, Describe & generate,
Krea 2) appends "The model said: …". Old runs (outlines without the `errors` port) keep the old words.

Gates: tsc 0, lint 0 errors, wan:golden 7/7, describe 72/72, outfit-clean 164/164, worker 82/82, system-runs 25/25;
character-swap (2), character-swap-video (1), parity/builtins (container env) fail the same on main.
