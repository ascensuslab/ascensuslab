# 2026-11-25 · Seedream 5.5 in the model catalog

**What.** `bytedance/seedream-v5.5/edit` and `bytedance/seedream-v5.5/text-to-image` added to the curated set
(`src/lib/models/curated.json`, vertical influencer, beside 5.0 Pro) and synced with
`npm run models:sync -- --only=<both ids>`: two snapshot records, their schema + example fixtures. Nothing else in the
snapshot moved (`--only`). `layer-decomposition` (also 5.5) was left out.

**The edit model's inputs.** `prompt` (required), `reference_images` (required, 1–10, uploaders), `size` (24 presets,
default 2048*2048, includes 1584*2816), `output_format` png|jpeg, `background` auto|transparent|opaque.
Price: edit $0.0344 / picture, text-to-image $0.028 / picture.

**Goldens.** Count repins only: `models-golden` (curated 69 → 71, catalog 413 → 415, unified 789 → 791) and
`models-page-golden` (the same counts and the filter counts: Text in +1, Image in +1, Image out +2; image-to-image and
text-to-image families +1 each). The one remaining `models-page-golden` failure (the strip's tabs now include
Blueprints) is from BP1 and was red on main before this change.
