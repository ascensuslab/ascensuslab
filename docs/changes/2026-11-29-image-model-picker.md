# IP1 · Image Studio's engine picker, two levels (2026-11-29, agency agent)

**Claim:** `src/components/studio/play/EnginePicker.tsx` (was `VideoModelPicker.tsx`), `enginePicker.css` (was
`videoPicker.css`, unchanged rules), `src/lib/models/enginePicker.ts` (new: one kit per kind), `src/lib/models/imagePicker.ts`
(new), `src/lib/models/pickerSpecs.ts` (was `videoSpecs.ts`, now per kind), `src/app/api/models/specs/route.ts`,
`public/studio/marks/{openai,xai,qwen,microsoft,luma}.svg`; the picker line + imports in `StudioPlay.tsx`; one CSS import in
each of `app/(app)/studio/{images,videos}/page.tsx`; a header comment in `videoPicker.ts` (its exports unchanged); a note in
`scripts/models-pictures/logos/ATTRIBUTION.md`.

**Ask (Adam):** Image Studio's model menu (Blueprints' ModelMenu) is badly presented: give it Video Studio's picker —
"Engine" + the name, Search, Featured family rows, All models by the other families, a family's versions beside it
(desktop) / in place (phone), each version with TRUE chips from its own input schema.

**Decision.**
- One component, `EnginePicker kind="image" | "video"`, driven by a kit (`ENGINE_KITS`): the list rule, the grouping, the
  Featured split, the chips, the daily labels, the empty text, the fallback tile. The video kit is VP1/VP1b's functions as
  they were (same cache keys, same fetches, same rows), so Video Studio renders and behaves as before (walked).
  `videoPicker.ts` keeps every export (`familyOf`, `familyByKey`, … — TE1 imports them).
- **The set:** ModelMenu's image rule, unchanged — the daily image models + every `image-to-image` one: 86 models today.
- **Featured** = the families of `DAILY_MODELS.image`, in the order it first names them, each with only its daily
  versions in that order (derived, so it follows the list): Seedream (5.5, 5.0 Pro) · Nano Banana (2 Dev, Pro Dev) ·
  GPT Image (2.6 Sunburst, 2.6 Flare) · Grok Imagine (Grok Image 2.0 Dev). Their other 37 versions (Seedream 4.x / 5.0
  Lite / Flash, Nano Banana 2 / 2.1 / Lite / Pro, GPT Image 1.x–2.5, Grok Imagine Image …) are in no row: Search finds
  them, and the trigger names one when it is the current model (nothing disappears from what the Studio could pick).
- **IP1b (Adam, same day):** every image family, Featured included, lists ALL its listed versions, newest release first
  (no "daily first"): Seedream 14 · Nano Banana 16 · GPT Image 10 · Grok Imagine 4 (86 in rows, Search unchanged). No
  release date exists (snapshot, sync script, provider's public list: none), so the order is the version number in the
  name, then the plain one before its variants, a developer build right after its plain sibling. All models' rows: same
  order as before. Video kit: byte-identical output (dumped before/after).
- **IP1c (Adam, same day):** a version without a number takes an explicit rank (`UNNUMBERED` in `imagePicker.ts`): Nano
  Banana reads 2.x (+ Lite, builds) → Pro (+ Dev, Ultra) → the first, plain Nano Banana. Seedream drops the "v" before
  the number ("Seedream 4.7", as its daily labels). Other featured families checked: none needs a rank.
- **All models** = the other 10 families, no duplicates: FLUX 5 · Qwen Image 4 · Wan 4 · Vega 4 · Midjourney 8 · MiniMax
  Image 4 · MAI Image 5 · Luma Uni 2 · HiDream 1 · Ready-made 5 (the product apps). Curated rules in `imagePicker.ts`,
  fallback = the catalog's family / vendor. Version tag: Edit · References · Sequence · Layers · Blend · Style transfer ·
  Remove background · Product (from the id).
- **Chips (image)**, read from each model's inputs, unknown → no chip:
  - size: the native options of `resolution`, else `size` — "1k / 2K / 1.5K" read as K, pixel sizes ("2048*2048",
    "1024x1536", "768sq") as their long side; shown as K to the nearest half ("1K–4K", "768 px–4K"), the exact pixels in
    the tooltip. "auto", "default", named shapes and free text are not sizes. No such input → the price tiers' values.
  - refs: the picture slots the Studio fills (Blueprints' `mediaFieldsOf`): a list's `maxItems` (+1 per single slot) —
    "up to 14 refs", "2–5 refs" (Midjourney Blend), "1 ref"; a list with no max → no chip (Vega, HiDream).
  - not shown: pictures per run (`num_images` / `n`) — the Studio does not send it, so it would not be true there.
- `GET /api/models/specs?kind=image` (and `kind=video` as before): the same server cache, now per kind (6 h per instance,
  12 schemas at a time through `getModel`, `Cache-Control: private, max-age=3600`); the browser caches it an hour.

**Gates.** tsc 0 · lint 0 errors (46 warnings, none new) · wan:golden 7/7 · studio:play-golden 35/35 · build clean.
Walk: headless Chrome over CDP, a throwaway stand-in page (deleted, never committed) with the real `EnginePicker`, the
real catalog and the real `pickerSpecs()`, both pickers, 1440 light + dark and 390 light + dark: open, Featured, a family
beside (Nano Banana, FLUX; video Kling) / in place (GPT Image, video Wan, Back), search "nano banana 2.1" → 4 rows, a
version picked (`onPick` → the id, the trigger renamed), Escape closes; 0 console errors, no horizontal scroll.
**Not a logged-in walk** (`WAN_USER` / `WAN_PASS` are not on this machine): `/studio/images` itself was not opened signed in.

**Migration?** No.
