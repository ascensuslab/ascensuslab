# ELS1 · Eleven Lipsync, a second lip-sync of Dubbing + Lip-sync — 2026-12-22

**Asked (Adam, 12-22):** add ElevenLabs' native lip sync to Ascensus Lab, as a new lip-sync model, so that he can test it.

## What changed

- **Lip-sync** (the bar's menu, a failed try's Resume, a finished try's Lip-sync again) = LatentSync (the default) ·
  **Eleven Lipsync** (New).
- **The run**: `lib/voiceEngine/elevenLipsync.ts`, `POST /v1/lipsync` (`video_url`, `audio_url`, `model_id:
  eleven_lipsync_v1`) then `GET /v1/lipsync/{id}`, on the app's `ELEVENLABS_API_KEY`, through the same signed step call.
  The signed MP4 is copied to our storage like LatentSync's. Two jobs at once on our plan: a refused start waits its turn
  (VE7); a paid POST is never sent twice. `dubV2.ts`'s `send` is now the shared `elevenSend`, unchanged.
- **One outline per model** (`voiceDefinitionOf`): an Eleven Lipsync run holds the step `lipsyncEleven` and no `lipsync`
  step. A model never stands in for the one picked (VX1's lesson), and a worker from before this deploy stops on the
  missing step instead of making the video with LatentSync; the updated one takes the run up with the same dub.
- **LatentSync is as it was**: no `lip` in its runs' inputs nor in its calls, the same outline. `/api/studio/voice` refuses
  a `lip` it does not know (400, nothing run).
- **Price**: 302.5 ElevenLabs credits a second of the REEL (18,150 a minute, ≈ $0.055/s), also when her line is shorter;
  its credits are added to the dub's in the bar, so the "not enough credits" warning counts both.
- The generations row, the Lightbox's Lip-sync row and every error name the model that made the video.

## Before it can run

The key needs the **Lipsync permission** (Write, which includes Read) in ElevenLabs › API keys. The key « Ascensus Lab » (the
one `docs/VOICE.md` names as the Lab's) did not have it; Adam said yes on 12-22 and it was added, nothing else on the key
changed. Checked after with a job that does not exist (404, was 401) and a start with no video (400, was 401): nothing made.
A key without it stops a run at the lip-sync, its dub kept, and says so.

No paid run was made: the first real one is Adam's. No migration.

## Gates

`tsc` 0 · lint 0 errors · `voice-engine:golden` 68/68 (+6 ELS1, `LIP_MODELS` repinned) · `price-lines` 7/7 ·
`workflows:worker` 112/112 (+3 ELS1) · `wan:golden` · `brand` · `dubbing` · `voice` · `models` · `workflows:nodes`,
`routes`, `catalog` · `blueprints` · `next build` clean. Red on main before this change, the same failures:
`settings-line`, `system-runs`, `feed:finals` 70/71, `studio:play` 149/150, `workflows:golden`, `workflows:builtins`,
`workflows:parity`.

Walk (12-22, signed in on localhost:3005, nothing generated): the menu, both prices, « Lip-sync again », light at 1518 and
phone layout light + dark at 606 (Chrome would not go to 390), 0 console errors.
