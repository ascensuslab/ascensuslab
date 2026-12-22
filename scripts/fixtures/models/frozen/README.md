# Frozen golden inputs — not the live fixtures

These files are copies of the catalog fixtures as they stood at commit `dba2f6c` (the snapshot synced 2026-10-06),
taken on 2026-11-27 when `npm run models:sync` re-synced the catalog (417 → 507 media models). They are read ONLY by
the goldens, never by the app, and `models:sync` never writes here.

Why: some golden checks test the schema normaliser, the validator and the cost estimate on one specific schema
(Kling v3.0 Pro image-to-video: its 13 fields, the `cfg_scale` slider's refusal, the `resolution` enum's refusal, the
prefilled defaults, the 1080P tiers; Seedance 2.5's video-token estimate; the pricing list's record → price). Those are
facts about our code, not about the provider's catalog of the day. The re-sync dropped inputs from the Kling schema
(`cfg_scale`, `negative_prompt`, `resolution`, `shot_type`) and moved Seedance's 1080p price, so the checks read the
pre-sync copies here and keep testing the same behaviour. The live fixtures one folder up keep following the provider.

- `schemas/<slug>.json`, `examples/<slug>.json` — `git show dba2f6c:scripts/fixtures/models/{schemas,examples}/<slug>.json`
- `records/<slug>.json` — that model's record in `git show dba2f6c:src/lib/models/catalog.snapshot.json`

Read by: `scripts/models-golden.mts` (A–C on Kling, C on Seedance 2.5 image-to-video), `scripts/models-page-golden.mts`
(B / C on Kling), `scripts/quote-golden.mts` (E, the Seedance 2.5 reference-to-video record). Never edit them by hand;
replace one only together with the checks that read it.

**MS2 (2026-12-19).** Added the same way, from the snapshot at commit `7f38000` (synced 2026-12-12): Flux 2 Pro edit +
text-to-image (`records/`, `schemas/`, `examples/` — the provider withdrew both on 12-13; `models-golden.mts` A's x-hidden
size check and `studio-play-golden.mts` FM1's free sizes read them), and the records of Wan 3.0 Prime reference-to-video
and Nano Banana 2 edit-developer (`quote-golden.mts` E: the pricing list of 2026-10-21 → price, now on frozen records for
all three ids, since Wan Prime's list price moved in the 12-19 sync).
