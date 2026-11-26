# 2026-11-26 · ST1h · Seedance 2.5 Flash reference-to-video in the Studio and the Playground

**Why.** Bartolic: "i dont see seedance 2.5 flash reference to video in studio selection". The catalog snapshot
(synced 2026-10-06) did not hold `bytedance/seedance-2.5-flash/reference-to-video`; the provider added it later.

**What.**
- `catalog.snapshot.json`: the one record added with `npm run models:sync -- --only=bytedance/seedance-2.5-flash/reference-to-video`
  (the other 416 records and `syncedAt` untouched). The provider's public lists, schema and example were read in a
  browser (this cloud container cannot reach the provider) and served to the unchanged sync script through a local
  fetch shim. The record: video, task image-to-video, 480p $0.073/s, 720p $0.157/s (estimated, per the provider).
- `curated.json`: the model is curated (influencer), so it is in the Playground's curated list and has its schema
  and example fixtures under `scripts/fixtures/models/`.
- `blueprints/index.ts DAILY_MODELS.video`: "Seedance 2.5 Flash" after Seedance 2.5, so the Studio's (and the
  Blueprints steps') model menu lists it among the daily video models.
- Its inputs come from its own schema, as for every model: up to 10 reference pictures (`reference_images`) and 5
  videos (`reference_videos`), Duration (Smart by default in the Studio, 4 to 30 s), Resolution 480p / 720p /
  720p-esr / 1080p-esr, Ratio (adaptive default), Sound, Watermark, Return last frame, Output format.
- Not added to the Playground's Important shortlist (`important.json`); that list is Daniel's to edit.

**Goldens.** `models:golden` 165/165 and `models:page-golden` 319/319 repinned for one more catalog row (416 → 417
media, 792 → 793 rows, curated 72 → 73, reference-to-video family 30 → 31, the Flash image-to-video now has a twin
line). No migration, no paid run.
