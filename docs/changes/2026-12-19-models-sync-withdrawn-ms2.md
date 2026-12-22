# MS2 — the daily models sync is green again; Seedance 2.6 + 2.6 Flash reach the app (2026-12-19)

**Ask (Bartolic, Elena video thread):** "let try this: Seedance 2.6 Flash 720p (its lowest)". The model was not in the
app: the daily Action `models-sync.yml` had failed every run since 12-13 (last red 12-18 11:25Z), so nothing new from
Atlas Cloud reached the catalog.

**Why it was red**
- `models:sync` exits 1 when a **curated** id is missing from the provider's list. Atlas withdrew Flux 2 Pro (edit +
  text-to-image, both in `curated.json`) on 12-13, so every run stopped at the sync step. (The "endpoint differs from the
  kind" lines for Flux 3 video / LTX 2.3 quality are report lines only; they never failed a run.)
- Behind it, two gates were red on `main` already: `brand:golden` (Enhance prompt's short list named an OpenRouter id
  outside `llm-models.ts`) and `workflows:nodes-golden` (the Voice engine's `voice` / `lipsync` / `depth` nodes were not in
  its kind list, and the lip-sync / depth node descriptions named the provider and the host).
- With the new catalog, `models:golden`, `studio:play-golden` (Flux 2 Pro gone from the snapshot), `quote:golden` (Wan 3.0
  Prime's list price moved) and `models:page-golden` (the curated count typed as 99) turned red too.

**What changed**
- `models:sync`: a curated model the provider withdrew leaves `curated.json` and its live fixtures in the same run, named
  in the drift report; the run stays green. More than max(3, 10 %) of the curated set missing at once reads as a broken
  list: nothing written, the run fails. The Action commits `curated.json` with the catalog.
- Goldens test our code, not the catalog of the day: Flux 2 Pro's record + schema + example and Wan Prime's / Nano
  Banana 2's records are frozen under `scripts/fixtures/models/frozen/` (README there); the page golden counts the
  curation from `curated.json` and the picker lead as the important set ∪ the curated set.
- Enhance's short list moved into `src/lib/llm-models.ts` (the one place LLM ids live); the lip-sync and depth nodes'
  descriptions no longer name a provider.
- `important.json` keeps `black-forest-labs/flux-2-pro/edit` (hand-edited; an id the catalog lacks is skipped).

**Catalog (synced 2026-12-19 07:5xZ):** +11 — Seedance 2.6 and Seedance 2.6 Flash (text / image / reference-to-video),
Kling 4.5 preview ×3, Seed Audio 1.5 video translation, BytePlus image upscaler; −27 withdrawn (Flux 2 Flex / Pro, MAI
Image 2.5 / 2.6, GPT Image 1 mini / 1.5, Meshy v7 / v7.1, three Seed Audio 1.5 modes); 533 price changes.
