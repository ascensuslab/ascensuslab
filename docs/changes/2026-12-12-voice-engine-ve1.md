# VE1 · The Voice engine in the Video Studio (2026-12-12)

**Ask (Bartolic, 12-12):** a custom engine in the Video Studio for voice: dubbing then lip-sync from an original video,
and "make her say" with the character's CRM voice (any voice selectable). On a video the voice comes from the video
itself; on a typed line it is her CRM voice. LatentSync through a temporary WaveSpeed key until it lands on Atlas.

**What goes in decides what one press makes** (`lib/voiceEngine/model.ts` `modeOf`):
- a video alone → **Dub, then lip-sync**: ElevenLabs Dubbing (the speaker's own voice, another language; the dub is
  also filed in the Dubbing page's list), its audio taken out as an MP3 (ffmpeg; the dubbed video is kept as made),
  then lip-synced onto the ORIGINAL video;
- a line alone → **Make her say**: RealVoice's `sayForCharacter`, her first CRM voice by default, any agency voice
  pickable (`SayBody.anyVoice`, set only by this engine); the result is an audio line;
- both → **Her line on the video**: her line (video sound), lip-synced onto the video.

**Steps stay visible and redoable alone** (Output lists the engine's own tries, `VoiceOutput`): 1 the voice (listen
first; Redo, a dub with another language), 2 the lip-sync (takes, newest first; Lip-sync again with either model).
"Lip-sync straight after the voice" (on by default) claims the automatic take once (`PATCH {action:"claim"}`).
Errors name the step and the model ("Lip-sync (LatentSync · WaveSpeed): …").

**Lip-sync models:** LatentSync on WaveSpeed — TEMPORARY, `lib/voiceEngine/wavespeed.ts` is its only client, the app's
own `WAVESPEED_API_KEY` (set in the Vercel project, production, 12-12); started and polled by the server, the output
copied to R2. Moving to Atlas = give `LIP_MODELS`' latentsync row its Atlas id and delete that file. VEED on Atlas — a
workflow run on the account's own key, started in the browser like Her voice's pass (stamp page "voice", so the strip
never lists it), recorded on the try; its state read server-side with `readTryViews`.

**Storage:** the tries = one JSON index per account in the voice store (`generations/<owner>/voice-engine/index.json`),
like the dubs and the lines; files under `…/voice-engine/<try>/`. No migration. Gate = the RealVoice gate
(`requireVoiceUser`; the menu row says "Owners only" for anyone else).

**Routes:** `GET/POST /api/voice/engine`, `GET/PATCH/DELETE /api/voice/engine/[id]`. Golden: `npm run voice-engine:golden`.
Known: WaveSpeed LatentSync returned 25 fps for a 30 fps source and took 18 min on a 37 s video (12-11 test).
