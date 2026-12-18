# VX2 · VEED removed everywhere + Dubbing v2.5 — 2026-12-17

**Asked (Bartolic 12-17 06:13Z):** "Adam is having some issues with vid again. Can you just remove vid from everywhere?
We're using latent sync for the dubbing video." With Adam's screenshot: "i don't understand why there is veed written
here. was veed used for this generation?" — the Studio Lightbox Info of a Dubbing + Lip-sync try (Try 34, made 12-17
01:35Z, before VX1) showing **"Veed: Off"**. And 06:14Z: "I want v2.5 added as an option."

## What Adam saw

No VEED generation exists since 12-16 (production `generations`, read 06:1xZ); every Dubbing + Lip-sync video of 12-17 is
`wavespeed-ai/latentsync`. The row was the Lightbox printing the run's raw inputs (`settingRowsOf`): runs made before VX1
were sent `veed: false` (VEED was the other lip-sync choice), which reads "Veed: Off". So VEED was never used for it.

## What changed

- **The try's details** (`lib/studio/voiceEngine.ts` `voiceTryRows`, `StudioPlay` → `plainTryItems`' new `settings`):
  a Dubbing + Lip-sync try words its own rows instead of the raw inputs — Dub model, Dub into (the language's name),
  Speaker similarity, Lip-sync: LatentSync. No "Veed" row on any try, old or new. Only the two runs VEED really made
  (`veed: true`, 12-14) say "Lip-sync: VEED", because that is what made them. A resumed try says "Dub: Kept from the try
  it resumed"; a line's text stays the Prompt row.
- **Dubbing v2.5** (`lib/voiceEngine/model.ts` `DUB_MODELS`): a "Dub model" dropdown in the bar's foot (dub mode only):
  Dubbing v2 (the default, what every run so far used) · Dubbing v2.5 (tag New). The same ElevenLabs project API with
  `model_id: "dubbing_v2.5"`; ElevenLabs' docs (https://elevenlabs.io/docs/overview/capabilities/dubbing) say it is
  priced the same as v2 and takes the same cloning strength 0–10, so the price and the similarity row are unchanged.
  The path: the press's `dubModel` input (sent only when v2.5) → `readVoiceAsk` → the node's `dubStart` op `model` →
  the step route (validated with `isDubModel`) → `projectFormOf`. No `dubModel` anywhere = v2, so an app and a worker
  of different deploys always agree (the site deploys first; an old worker never sends it). Errors name the model used.
- **Her voice** (Adam's row on plain video models, `RV_PREVIEW_EMAILS` only since AU1): VEED removed; Sync v3 is its one
  lip-sync engine. A draft or a stamp that says `veed` reads as Sync v3. Sync v3 costs more ($0.22/s on Atlas vs VEED's
  $0.013/s); its 8 runs so far were all VEED (last 12-15).
- **The catalog** (`lib/models/catalog.ts` `isRemovedModel`): `veed/lipsync`, `veed/fabric-1.0/image-to-video` and
  `…/fast/image-to-video` are left out at load, so no Playground page, model picker or Show all models lists them and a
  run of one is refused as unknown. The snapshot keeps them on purpose (the sync then never reports them as new);
  `curated.json`, the VEED family (`families.ts`) and its vendor label went. Their two generated pictures stay in
  `public/models/` (unused).

Old runs keep their videos and rows; nothing was deleted. No paid run was made.

## Gates

`tsc` 0 · eslint 0 errors on the changed files · `voice-engine:golden` 59/59 (+2 VX2) · `voice:her-golden` repinned
(Sync v3 alone) · `models:golden` 189/189 (the whole snapshot less VEED's 3) · `models:page-golden` 312/312 (K4 / PC1
repinned 883 → 880, 507 → 504, curation 100 → 99, veed out of the developer table) · `price-lines` 7/7 ·
`workflows:worker` 109/109 · `dubbing`, `run-tray`, `studio:play`, `feed-light`, `characters:ui`, `wan:golden` 7/7 green ·
`next build` clean. Red on main before and after, unchanged: `feed:finals` 70/71, `workflows:nodes` 2 C checks,
`workflows:golden` (admin.rpc).
