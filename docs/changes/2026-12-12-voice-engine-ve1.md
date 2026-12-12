# VE1 · The Voice engine in the Video Studio (2026-12-12)

**Ask (Bartolic, 12-12):** a custom engine in the Video Studio for voice: dubbing then lip-sync from an original video,
and her line in the character's CRM voice (any voice selectable). On a video the voice comes from the video itself; on a
typed line it is her CRM voice. LatentSync through a temporary WaveSpeed key until it lands on Atlas (the default; VEED
on Atlas the second option).

**His rule (12-12, after PR 308's own tries list, player and steps column): "you're just adding an engine."** A Studio
engine adds only (a) its Engine-menu row, (b) its inputs in the bar, (c) its server-side run. Everything on the Output
side is the Studio's own, untouched: the strip and sessions, the Output's try view and player, the Lightbox, Save,
drag, All generations. PR 308's `VoiceOutput`, its JSON tries index and `/api/voice/engine` routes are gone (VE1b).

**One press = one run** of the system workflow **"Voice"** (`lib/voiceEngine/model.ts` `voiceDefinition`, recipe
`lib/recipes/voiceEngine.ts`, started by `POST /api/studio/voice` through `runSystemRoute` behind the RealVoice gate),
stamped with the Studio page and its session like every engine's run:
- `voice` (node `voice`): the reel alone → ElevenLabs Dubbing (the speaker's own voice, another language; also filed in
  the Dubbing page's list), its audio taken out as an MP3; the reel + a line → RealVoice's `sayForCharacter` (her first
  CRM voice by default, any agency voice — `SayBody.anyVoice`), video sound.
- `lipsync` (node `lipsync`, LatentSync on WaveSpeed, TEMPORARY) or `lipsyncVeed` (the model node, `veed/lipsync`, the
  account's Atlas key; `when: $inputs.veed`, so only VEED asks for the key): the audio onto the ORIGINAL reel. The
  LatentSync node writes its result as the step's generations row (completed, `image_urls` = the video, the workflow
  stamp with `final`), so the try view, the Feed and the Lightbox read it like any model's.
A line with no reel is not this engine (Make her say on the Character page does that).

**Why the app does the voice part:** the run moves in the Trigger.dev task, but ElevenLabs, the Claude gateway and the
agency voices list are Vercel-only env. The nodes POST the signed `/api/webhooks/voice-step` (`lib/voiceEngine/stepCall.ts`:
HMAC-SHA256 over `<ts>.<body>`, key derived from `ATLAS_KEY_SECRET`, set on both; base `ATLAS_WEBHOOK_BASE_URL`), which
runs `lib/voiceEngine/server.ts` (say · dubStart · dubStatus · lipStart · lipStatus) and answers; the node waits (dub
looked at every 10 s up to 55 min, LatentSync every 15 s up to 85 min). No new env on either side.

**LatentSync removal later:** give `LIP_MODELS`' latentsync row its Atlas id, make the recipe use the model node for it,
delete `wavespeed.ts`, the `lipsync` node and the lip ops. Errors name the step and the model ("Lip-sync (LatentSync ·
WaveSpeed): …"). Golden: `npm run voice-engine:golden` (the definition validated against the real registry).
Known: WaveSpeed LatentSync returned 25 fps for a 30 fps source and took 18 min on a 37 s video (12-11 test).

**Adam's RealVoice features stay as he built them (Bartolic 12-12 07:34-07:35Z).** Make her say, "Her voice" on the
plain video models (RV1c: `herVoice/`, `useVoicePass`) and `/dubbing` are Adam's and are NOT this engine's to change or
remove. Bartolic saw "Her voice" on Seedance only because PR 307 opened the RV gate to agency owners; he said leave it.
This engine's only footprint in his code: `useAgencyVoicesWhen` exported, `SayBody.anyVoice` (never set by
`/api/voice/say`) and its branch in `sayForCharacter`. Under the Voice engine the Her voice row is off (no catalog model).

**VE2 · the dub = ElevenLabs Dubbing v2 with Speaker similarity (Bartolic 12-12 08:14Z).** His manual flow is ElevenLabs'
Dubbing page with "v2", the target language and Speaker similarity 10, and it leaves no new voice in the account. The
Voice engine's dub step now does the same through the project API (`lib/voiceEngine/dubV2.ts`):
`POST /v1/dubbing/project` (source_url, `model_id: dubbing_v2`) → `POST /v1/dubbing/project/{id}/language`
(`target_language`, `voice_settings.cloning_strength` = the bar's Speaker similarity, 0-10, default 10; ElevenLabs'
own default is 7) → `GET …/language/{lang}` until `completed`, then `outputs.lossless_audio` (a signed FLAC) → an MP3 on our
storage for the lip-sync. Docs: https://elevenlabs.io/docs/api-reference/dubbing/create-project and
…/dubbing/language-targets/create-language-target. The bar shows Speaker similarity as the Studio's own range setting row
(`Setting`, the Duration slider's control) with the model named under it. Before VE2 the engine called Adam's
`lib/dubbing` (the old, deprecated `/v1/dubbing`), which also filed the dub on his Dubbing page; it no longer touches
`lib/dubbing` at all (only `elRefusalText` for the error words), and Adam's /dubbing page is unchanged.

**VE4 · the true cost and the agency's ElevenLabs credits (Adam 12-12).** Adam asked to see what a run really costs and
what is left on the ElevenLabs plan. Dub mode: Generate shows the TOTAL in dollars (the dub's ElevenLabs credits at the
plan's credit value + the lip-sync), with "≈ 3,938 credits" beside it; the hover splits it ("Dub ≈ 3,938 credits
($0.716) + lip-sync $0.175 (LatentSync) = ≈ $0.891."). Unknown video length: no number, the per-second rates in the
hover. The dub's rate lives ONLY in `lib/dubbing/price.ts` (`DUB_V2_CREDITS_PER_SEC`, `DUB_CREDIT_USD`). sayOn (her line in
her CRM voice) is unchanged: RealVoice has no per-line credits function, so only the lip-sync is priced, as before.
The top of the bar (and Adam's /dubbing page) shows "ElevenLabs credits · 130,423 / 307,080 used" from
`GET /v1/user/subscription` (`character_count` / `character_limit`; what is left and the reset date in the hover), read
server-side by `lib/dubbing/subscription.ts` through `GET /api/voice/credits` (session + RV gate, kept 60 s, `?fresh=1`
after a run), parsed by `lib/dubbing/credits.ts`. A failed read shows nothing and never blocks Generate. A run whose
estimate exceeds what is left gets a warning — "needs ≈ N, M left" by the counter and in Generate's hover — never a
block. The bar's languages are `lib/dubbing/languages.ts`' BCP-47 tags (`en-US`, `es-MX`, `pt-BR`…), which fit
`voiceRunInputs`, the `voice` node and its `target` input (`maxLength: 12`); a stored "en" still reads, an unknown tag
falls back to the default. Engine runs unchanged. `npm run voice-engine:golden` covers it.

**VE5 · renamed (Adam 12-12).** The engine the user sees is "Dubbing + Lip-sync" (`VOICE_NAME`): Engine menu row, engine button, side pane, tries/History label, the system workflow's and recipe's display name, the lip-sync generation's prompt and the ElevenLabs project name.
Stable: `custom:voice-video`, slug `voice-engine`, `/api/studio/voice`, settings keys, node/step ids; runs are found by slug, so past tries open unchanged (their snapshot keeps "Voice").

**VE6 · the menu chip tells the true price (Adam 12-12).** The Engine menu row "Dubbing + Lip-sync" read "lip-sync from $0.01/s"; it now reads "≈ $0.051/s · dub + lip-sync" (`voiceMenuPrice`: `DUB_V2_CREDITS_PER_SEC` × `DUB_CREDIT_USD` + the cheapest `LIP_MODELS` rate, the Studio's `usd`), its hover splits it (225 ElevenLabs credits a second; a line in her CRM voice is priced on the lip-sync alone). Run and Generate unchanged.
