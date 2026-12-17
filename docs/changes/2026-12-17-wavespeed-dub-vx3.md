# VX3 · WaveSpeed's Video Translator as a Dub model — 2026-12-17

**Asked (Bartolic 12-17 09:51Z):** "can we add the wavespeed dubber on the website too please, is the 2.5 on it?" The
dubber = WaveSpeed's AI Video Translator (`wavespeed-ai/ai-video-editor/video-translator`), the backup tested that morning
as Method 1 (memory `lipsync-dubbing`, files `/mnt/project-files/dub-backup-test-1217/`): it cloned the voice, kept the
music, found the spoken language itself, $0.25 for a 17 s reel.

## What changed

- **Dub model** (Dubbing + Lip-sync, dub mode) = Dubbing v2 (default) · Dubbing v2.5 (New) · **WaveSpeed Translator**.
  With it, Dub into lists its 28 languages only (our tags mapped by `wsTargetOf`: en-US → en, pt-BR → pt, zh / cmn →
  zh-CN, fil → tl), and Speaker similarity is hidden (it has none: `voice: "clone"` is its only voice).
- **The run** (`lib/voiceEngine/wavespeed.ts` `startVideoTranslator`, `server.ts`): the voice step's `dubStart` op with
  `model: "wavespeed"` starts one prediction `{ video, target_language, source_language: "auto", background: "keep",
  voice: "clone" }` on the app's `WAVESPEED_API_KEY`; its id is the dub job's `projectId`, its `languageId` is
  `WS_DUB_JOB` ("wavespeed"), so a status look knows it even without the run's inputs. Done = the dubbed video's sound
  taken out as an MP3 on our storage (`audioOf(…, "mp4")`, the same as ElevenLabs' FLAC), then LatentSync puts it on
  the original reel as usual. A failure is never sent again by itself (it may have been paid). `jobOf` now takes the
  video among the outputs (the translator answers [video, .srt]).
- **Price** (`voicePriceOf` / `voiceBulkPrice` / `voicePriceLines`, the new `dubModel` argument): $0.25 per started
  minute of each reel (WaveSpeed's page: "charged per minute of source video, rounded up to the next whole minute"; the
  button's "$0.25/s" is wrong there), billed to the app's key, no ElevenLabs credits; plus LatentSync.
- Refused before anything is paid: a language it lacks (the bar blocks Generate; `readVoiceAsk` and the step route
  refuse it too). Errors name "WaveSpeed Video Translator".

No `dubModel` = ElevenLabs v2 as before; the app deploys first, an old worker never sends `wavespeed`. No paid run was
made: the first real one is Daniel's in the UI.

## Gates

`tsc` 0 · eslint 0 errors on the changed files · `voice-engine:golden` 62/62 (+3 VX3, DUB_MODELS repinned) ·
`price-lines` 7/7 · `workflows:worker` 109/109 · `dubbing` · `studio:play` 143/143 · `wan:golden` 7/7 · `next build`
clean.
