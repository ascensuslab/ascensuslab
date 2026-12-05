# RealVoice — a character says a line, made real (RV1a, 2026-12-05)

Contract: `docs/changes/2026-12-05-realvoice-rv1.md`. Server side only; the UI is RV1b. Preview: nothing is released.

## The chain
`POST /api/voice/say` → (1) the line rewritten **as she would say it out loud** + the **place** it happens in, by ONE call
to the agency's Claude gateway (task `voice_spoken`, the CRM's prompt) → (2) ElevenLabs says it in her cloned voice; engine
Auto = **v4 only for a clearly English line said by a native English accent**, v3 for everything else (the CRM's rule;
the line's language is guessed cautiously — unknown = v3) → (3) ffmpeg mixes it: smartphone mic, the place's room echo and
background takes (`voice_note`); `video` = the same place without the phone filter; `dry` = the clean voice, no scene.

## The module
- `src/lib/voice-engine/` — the agency's engine, vendored at commit 31daea2; **Lab's code now** (`VENDORED.md`).
- `src/lib/voice/` — Lab's ports and the routes' logic:
  `store.ts` (which store) · `localStore.ts` · `r2Store.ts` · `mixer.ts` (`LabMixer`: ffmpeg-static, no ffprobe) ·
  `engine.ts` (the wiring; `LabVoiceService`: her voices = the agency listing `agencyVoices()` + `voicesForNames()` on her
  `agency_names`) · `sayServer.ts` · `request.ts` (the body) · `errors.ts` (engine failures → JSON) · `gate.ts` +
  `routeGate.ts` (the RV gate) · `history.ts` · `keys.ts` · `places.ts`. Golden: `npm run voice:golden`.

## Env (names only; values never in the repo)
| Name | What |
|---|---|
| `ELEVENLABS_API_KEY` | the key "Ascensus Lab" in Adam's ElevenLabs workspace (the cloned voices live there) |
| `CLAUDE_GATEWAY_URL`, `CLAUDE_GATEWAY_TOKEN` | the agency's Claude gateway (client `lab`); without them only `spoken: false` works |
| `RV_PREVIEW_EMAILS` | comma list of the logins that see RealVoice (case-insensitive); everyone else → 404 |
| `VOICE_STORE` | `local` (default outside production) or `r2` (default in production) |
| `VOICE_STORE_DIR` | optional: the local store's folder (default `.voice-store/` at the repo root, gitignored) |
| `TRENDING_API_URL`, `TRENDING_API_KEY` | already set: the agency's voice listing (which voice is whose) |
Optional, passed through: `ELEVENLABS_BASE_URL`, `ELEVENLABS_MENU_COLLECTION_ID`, `ELEVENLABS_MENU_COLLECTION_NAME`. No
other variable reaches the engine (no OpenAI-compatible backup rewrite: if the gateway fails, the line fails, nothing paid).

## The store
- **local**: `.voice-store/` — every file and document on the disk (atomic writes: temp file + rename; one lock per key in
  the process). ffmpeg reads the ambience takes from the disk. The preview runs on it.
- **r2** (for the release, not used yet): MP3s in the public bucket (`putBytesToR2`, immutable keys); JSON documents
  (history, ambience manifest, voice-list snapshot) in the **private** bucket `R2_BACKUP_BUCKET`, updated with
  ETag + `If-Match` (optimistic, retried); `delete` refuses.
- Keys: `generations/<owner>/voice/<id>.mp3` (+ `dry-<id>.mp3`, the clean voice kept apart), the history
  `generations/<owner>/voice/index.json` (last 200, newest first), the ambience `voices/ambience/<take>.mp3` + the manifest
  `voices/ambience.json`. No table, no migration.

## The ambience import (once, before the first mix)
`npm run voice:import-ambience` (`-- --dry`, `-- --only bed-night,bus`): downloads the agency's 138 public takes (51 places,
~66 MB; free downloads, no ElevenLabs) into the configured store, skips what is there, writes the manifest. Reads
`VOICE_STORE` from the environment or `.env.local`. Until it runs, Auto still works but the places are heard only as their
room echo (the mixer has no takes) — `GET /api/voice/places` says `ready: false`.

## The routes (all: session + the RV gate; off it → 404 `{ error: "not_found" }`, client accounts always)
- `POST /api/voice/say` `{ characterId, voiceId?, text (≤ 1 500), preset, place? = "auto", engine? = "auto", spoken? = true }`
  → `{ id, url, spoken, place, placeAuto, engine, engineReason?, chars, seconds, created_at, warning? }`. 400 with a
  sentence for a bad body, a voice that isn't hers, no voice; 503 `not_configured` (key / gateway missing); 502/504/429 for
  ElevenLabs; `maxDuration` 300; ffmpeg traced (`next.config.ts` `/api/voice`).
- `GET /api/voice/history?characterId=` → `{ lines }` newest first (each with its `url`).
- `GET /api/voice/file/<id>` → the MP3 (local: streamed; r2: 302 to the public file). The session's account only.
- `GET /api/voice/places` → `{ places: [{ id, label, group, kind, auto, ready }] }` (the 50 askable places; the 51st
  catalogue entry is the phone handling the mixer adds itself).

`GET /api/trending/voices` now answers client accounts 404 (they never see agency voices).
