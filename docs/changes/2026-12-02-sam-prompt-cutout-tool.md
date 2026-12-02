# 2026-12-02 · SAM 3's prompt is editable; SAM 3 in the Cut-out tool

The owner (12-02 ~02:33Z): "i want it to be able to be editable … also add the sam3d in the cutout engine", then
"it should default to person … we can have a gender woman/man … in the character page".

- **The default word** = the character's gender (the Characters page already has Woman / Man): "woman" / "man",
  "person" with no character (`samPromptFor`, src/lib/characterSwap/templates.ts). A run sent without the input reads
  "woman" (what SAM was asked before), so old runs and goldens stay as they were.
- **Video swap, Cut-out step**: with SAM 3 picked, a box "What SAM 3 cuts out" under "Cut out with". A changed word =
  Cut out again on the same swap (`videoNext`, line "SAM 3 looks for “…”"). New input `samPrompt` on the outline
  (optional; sent with the SAM cut-out only).
- **Picture swap, Body match**: the mask's SAM call sends her gender word too (`samPrompt` input, optional).
- **Studio Cut-out tool**: SAM 3 first in "Cut out with" (Bria, Midjourney still there), with the same box. Two steps
  (SAM's mask → the free `maskcut`), so its own system workflow `sam-cutout` (src/lib/studio/samCutout.ts, recipe
  src/lib/recipes/samCutout.ts, route POST /api/studio/cutout). The tool try reads the `cut` step's url, not the mask;
  the stamp keeps the word (Use again puts it back). $0.0055 a cut-out.

Goldens: character-swap-video 185/185 (new S·, T· checks), character-swap 256, reels 93, parity 549 (sam-cutout listed
with the other system workflows), worker 82, wan 7/7. tsc 0, lint 0 errors, build clean.
