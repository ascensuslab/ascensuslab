# PR3b · a figure for the 10 run-quoted videos (2026-11-30)

Adam: every version must give an idea of the price. After PR3, ten video versions read "priced at run": their only tier on
the public pricing list is "Calculated from inputs" at $0.

**What changed.** `src/lib/models/pricingList.ts` `priceFromRecord(p, cat?)`: when no tier of a record has a price, it
keeps figures the provider publishes elsewhere, as ordinary price rows added after the $0 tier:
1. the record's raw `pricing` block (per second, by resolution), which was dropped before: Bach 1.0 Pro, MiniMax H3 Max,
   H3 Developer;
2. if there is no raw block, the public catalog record's base price (`price.actual.base_price` / `origin`, the model
   page's "Starting from"): the 6 Vega Video versions and H3 Fast.

Both are marked `estimated`. The sync (`scripts/models-catalog-sync.mts`) passes the catalog record it already reads. The
daily task (`src/trigger/modelPrices.ts`) now also reads the free, keyless catalog (`fetchCatalogPrices`). If that read
fails, the daily rows have no base price that day (a warning is logged). There is no schema change.

`pickerPrice.ts`: a tier labelled "Minimum price …" or "Starting price …" sets `floor`, and the chip reads "from $X/s".

**Chips now shown:** Vega 1.5 pro from $0.093/s · 1.5 lite from $0.045/s · 1.0 pro from $0.064/s · 1.0 lite from
$0.046/s · 1.0 pro fast from $0.052/s · 1.0 pro mini from $0.032/s · H3 Max from $0.048/s · H3 Fast from $0.044/s ·
H3 Developer ≈$0.045–0.061/s · Bach 1.0 Pro ≈$0.12–0.24/s. All other chips are unchanged.

**Snapshot.** Regenerated with `models:sync --only=` for the 25 records that gain rows: the 10 above, their Vega
text/image siblings, and 3 Gemini Omni edit/extend records that are not in the pickers.

**Estimate.** The $0 tier stays first, so `estimateUsd` changes only when a setting selects a new tier. Bach at its
default 1080p, 5 s now reads "≈ $0.60" (it used to say "priced when it runs"). The others are unchanged. The Generate
button still asks the provider's quote on the user's key first.

Gates: tsc, lint (0 errors), price / studio-play / size / quote / models / models-run / models-page / mcp-models / wan
goldens.
