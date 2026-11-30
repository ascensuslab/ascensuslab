# PR2b · "Per image" tiers listed per megapixel, in the Studio's engine menu (2026-11-30, agency agent)

**Claim:** `src/lib/models/pickerPrice.ts` (the reading + its tooltip line), `scripts/studio-play-golden.mts` (+2 checks).
Follows PR2 (`docs/changes/2026-11-29-pr2-engine-prices.md`).

**Ask (Adam):** versions whose price list says "/MP" showed no price chip (PR2 skipped "/MP" tiers) — give them a chip,
wherever the other chips appear (variant rows included).

**Decision.**
- **Rule:** an image version with **no per-image tier** whose tiers are listed `/MP` but **labelled "Per image, …"**
  reads them as a **flat price per image**. Today that is the GPT Image 2.5 Flare / Sunburst Dev builds: "Per image, 1K
  (total pixels <= 2 MP)" $0.03 · 2K $0.05 · 4K $0.08. The provider mislabels the unit: the rate rises by tier (a real
  per-MP rate would be flat), the model's profile says "a flat per-image price by 1K / 2K / 4K resolution tier", and Dev
  is meant to be cheaper than the non-Dev build (≈$0.093–0.26/image).
- A first take multiplied each rate by the label's MP cap (≈$0.06–0.66/image, above non-Dev); dropped on review. No
  other `/MP` tier in the catalog is a genuine per-MP output price with a size to multiply by, so there is no
  MP-multiplication path: every other `/MP` tier stays out (FLUX 2 Flex still has no chip; Ideogram / Krea keep their
  per-image sizes and ignore "Custom size · per megapixel"; LTX video ignores `/MP`). Per-token units stay ignored.
- **Order:** per-image tiers first, then these "Per image" `/MP` tiers, then per-run tiers. Extras on top keep PR2's
  "from" (`from ≈$0.03/image`).
- **Format:** always `≈`; range over the tiers: `≈$0.03–0.08/image`. Tooltip: "About $0.03–0.08 per image, by the
  settings picked · list says /MP, read as a flat price per image · list price, estimated: …".
- The chip is computed per version (`ENGINE_KITS.image.price`) and drawn by `chipRow`, which every row uses — family
  versions, Search, Favourites and a model's variants ("Edit · Dev") — so nothing changed in the component.

**Gates.** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · studio:play-golden 53/53 (+2: chips across
the rule / order / extras / other `/MP` out / video; the tooltip). Build not run.
**Walk:** headless Chrome 1440 dark, a throwaway public stand-in page (deleted, never committed) rendering the real
`EnginePicker` fed by the real catalog list + `pickerSpecs()`; GPT Image 2.5 Flare's variants opened, the Dev rows'
chips read back.
**Not verified:** a logged-in walk; light / 390; the live `model_prices` overlay (the snapshot's rows were used); the
provider's actual billing (its readme speaks of per-token billing; the Studio's quote stays the exact figure).

**Migration?** No.
