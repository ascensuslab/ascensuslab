# 2026-11-25 · Blueprints: the Anna preset checked against the content run's files; Seedream 5.5 in the catalog

**Catalog (commit from the Mac):** `bytedance/seedream-v5.5/edit` and `/text-to-image` synced and curated. The edit
model's upload field is `reference_images` (1 to 10); the page's input builder takes any list upload field, so no code
change was needed. Its `size` includes `1584*2816`.

**The preset (`src/lib/blueprints/annaWalking.ts`), now verbatim from the files behind the approved videos:**
- Swap: prompt C + tattoo line, as `2026-11-20-swap/a1_jobs.json` (it already was).
- Outfit: the `pass3_jobs.json` base prompt: adds "Image 3: her face. Image 4: her face from other angles." and keeps
  "her face, skin, tattoos" (no "hair"); pictures are now swap, outfit, face, faces sheet.
- Video: `run480/core.txt` with the Nov 22 `run_tat.py` tattoo line (@Image4 = her body, tattoos and shape only);
  pictures are now result, face, faces sheet, body, reel.

**Pictures:** the jobs' Faces sheet is byte for byte her Faces template. Their face shot (`4b88ced3`) and face-blanked
full body (`full-anna`, `72a1ccfa`) are not in the app; slot 1 and slot 12 (same pose as full-anna) stand in until the
exact files are added to her pictures.

**Also:** `models-page-golden`'s tab-strip check repinned for the Blueprints tab (red on main since BP1).

Gates: tsc 0 · lint 0 errors · blueprints:golden 20/20 · models:golden 165/165 · models-page-golden 319/319 ·
shell:golden 147/147 · trending-ui-golden 276/276 · wan:golden 7/7 · build clean.
