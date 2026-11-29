# PR2 · Prices in the Studio's engine menu (2026-11-29, agency agent)

**Claim:** `src/lib/models/pickerPrice.ts` (new), `src/lib/models/enginePicker.ts` (a `price` member per kit),
`src/components/studio/play/EnginePicker.tsx` (the chip after the others), `enginePicker.css` (`.vp-chip.price` muted),
`scripts/studio-play-golden.mts` (+2 checks).

**Ask (Adam):** in Image Studio and Video Studio's engine picker, one price chip per version so costs compare at a glance —
video per second, images per image; versions only (not the family rows, not the trigger); existing price data only.

**Decision.**
- **Source:** the version's own `CatalogEntry.price.rows` — the catalog's price list (the committed snapshot, overlaid by
  the daily `model_prices` rows: `catalog.ts`), the same tiers the Playground's price and the Studio's estimate start
  from. The picker already has each entry from `/api/models?all=1&kind=…`; nothing new is fetched, nothing hardcoded.
- **Unit:** video → the tiers billed per second (`/s`, `/s (estimated)`), else per video; image → per image (`/pic`,
  `/image`), else per run (`/generation`, `/task`, `/request`). Unit words via the Playground's `unitWord`. Other units
  (per MP, per token) and $0 tiers ("Calculated from inputs") are ignored → no such tier, **no chip** (Vega video, Bach,
  MiniMax H3 Max / Fast / Developer, FLUX 2 Flex, GPT Image 2.5 developer builds today).
- **Range** = min–max over those tiers: resolution, quality, sound on / off, web search on / off all count (the audio
  surcharge is inside the range, not hidden). **Video upscale tiers** (`-sr` / `-esr`, read like the resolution chip)
  are left out of the range, as the resolution chip leaves them out; the tooltip names their top ("upscaled up to
  $0.59/s"). **Extras** billed on top ("Price for the input image", "Additional …", "each additional megapixel", prompt
  expansion) are left out and the chip reads `from $X` (MiniMax H3, Seedream 5.0 Pro edit, MAI Image 2.5, FLUX 2 Pro).
  A tier the list marks estimated → `≈` (Seedance, GPT Image, MAI, Qwen 3.0).
- **Format:** ≥ $0.10 two decimals, below two significant digits; one `$`, an en dash: `$0.061–0.25/s`,
  `≈$0.14–1.23/s`, `$0.034/image`, `$1.20–1.80/video`, `$0.086–0.13/run`, `from $0.08/s`. No spaces around the
  slash (keeps most rows on one line). Tooltip: the range in words + "list price" (+ "estimated: the exact price is shown
  before it runs").
- Examples today: Wan 3.0 Prime `$0.061–0.25/s` · Wan 3.0 `$0.04–0.16/s` · Seedance 2.5 `≈$0.14–1.23/s` · Seedream 5.5
  `$0.034/image` · Nano Banana 2 Dev `$0.028–0.061/image` · Nano Banana Pro `$0.14–0.25/image`.

**Gates.** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · studio:play-golden 49/49 (+2: chip labels
across units / upscale / extras / none, and the tooltip). Build not run.
**Walk:** headless Chrome, 1440 × 900, light (Wan, Seedance, Seedream, Nano Banana) + dark (Wan, Nano Banana): a
throwaway public stand-in page (deleted, never committed) rendering the real `EnginePicker` fed by the real catalog list
and the real `pickerSpecs()`; menu opened, every version row's chips read back; 0 console errors, no horizontal scroll.
**Not verified:** a logged-in walk of `/studio/images` and `/studio/videos` (no `WAN_USER` / `WAN_PASS` on this Mac);
390 width; whether the list price matches a user's own key discount (the Studio's quote stays the exact figure).

**Migration?** No.
