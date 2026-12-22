# RealVoice — a character says a line, made real (RV1a + RV1b, 2026-12-05)

Contract: `docs/changes/2026-12-05-realvoice-rv1.md`. RV1a = the server side, RV1b = the UI (below). Preview: nothing is
released; only the logins of `RV_PREVIEW_EMAILS` see anything.

## The chain
`POST /api/voice/say` → (1) the line rewritten **as she would say it out loud** + the **place** it happens in, by ONE call
to the agency's Claude gateway (task `voice_spoken`, the CRM's prompt) → (2) ElevenLabs says it in her cloned voice; engine
Auto = **v4 only for a clearly English line said by a native English accent**, v3 for everything else (the CRM's rule;
the line's language is guessed cautiously — unknown = v3) → (3) ffmpeg mixes it: smartphone mic, the place's room echo and
background takes (`voice_note`); `video` = the same place without the phone filter; `dry` = the clean voice, no scene.

## The module
- `src/lib/voice-engine/` — the agency's engine, vendored at commit 31daea2; **Lab's code now** (`VENDORED.md`).
- `src/lib/voice/` — Lab's ports and the routes' logic:
  `store.ts` (which store) · `localStore.ts` · `r2Store.ts` · `mixer.ts` (`LabMixer`: ffmpeg-static, no ffprobe; looped layers rendered apart and a SIGKILL timeout — the ffmpeg 6.0
  freeze of 2026-12-05, `VENDORED.md` "Lab changes") ·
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
- ~~`GET /api/voice/history?characterId=`~~ — removed by CV1 (2026-12-20) with Make her say; the lines already made stay in
  the voice store (`generations/<owner>/voice/index.json`) and `scripts/crm-voices-import.mts` sends them to the CRM.
- `GET /api/voice/file/<id>` → the MP3 (local: streamed; r2: 302 to the public file). The session's account only.
- `GET /api/voice/places` → `{ places: [{ id, label, group, kind, auto, ready }] }` (the 50 askable places; the 51st
  catalogue entry is the phone handling the mixer adds itself).

`GET /api/trending/voices` now answers client accounts 404 (they never see agency voices).

## The UI (RV1b, 2026-12-05) — `src/components/voice/`
- **Who sees it.** The `(app)` layout puts the gate's answer in the account context (`AccountInfo.rv`, the server's
  `rvAllowed` — a boolean, never the list). Off it, the UI asks nothing (no request, no 404 in the console) and the
  Character page is exactly as before. On it, `useVoiceGate` asks `GET /api/voice/places` once per page load (404 = off).
- **The orbs** = the agency's Orb Kit (the CRM's "A · Abstract" orb), vendored as `orb/voice-orb.js` (+ `voice-orb.d.ts`;
  the UMD wrapper made an ES module, nothing else changed) behind `VoiceOrb.tsx` (one shared WebGL context, a static
  gradient without WebGL, a still frame under reduced motion; `playing` = speech motion, `active` = a line being made,
  `onPlay` = the orb is the play button). **Families**: the CRM's assignment (`GET /api/voices/orb-families`) needs a CRM
  session, so Lab assigns them itself — `orbFamilies.ts`: the kit's `assignFamilies` over the agency's whole voice listing
  (sorted ids): one family per voice, never twice (≤ 32), deterministic; may differ from the CRM's colours, and a new
  voice can shift the colours of the ids sorted after it. Silver stays the recording orb's.
- **Real level**: a line's orb moves with its real audio level (`useAudioLevel`: Web Audio analyser) only when the file
  route answers the MP3 directly (local store); a redirect to the public storage (r2) or an agency sample (no CORS) keeps
  the kit's synthetic speech motion — routing a cross-origin file through Web Audio would play silence.
- **CV1 (2026-12-20): the Character page's Voice tab is now the CRM's marketing voice studio** (`components/characters/voiceStudio/`,
  `/api/crm-voices/*`, `docs/changes/2026-12-20-crm-shared-voices.md`). The three bullets below (Voice section, Make her
  say, Her lines) are history: `VoiceSection`, `VoiceTile`, `RealVoicePanel`, `VoiceLineRow` were removed.
- **Character page, Voice section** (`VoiceSection`, `VoiceTile` with `orb`): each voice tile wears its orb at the left
  (the orb is the play button; Download · Open and the bars stay). Under the tiles, **Make her say** (`RealVoicePanel`):
  her voice's orb (livelier while generating) · the text box with its counter (1 500) · Output (Voice note · Video voice ·
  Dry) · Place (Auto, then the 50 places by group — `AnchoredPop` menu; off for Dry; a place without imported takes says
  so on hover) · Engine (Auto · v3 · v4) · Rewrite out loud (on) · the voice menu when she has ≥ 2 voices · Generate
  (⌘ Enter). The route's `error` / `warning` text shows under the foot.
- **Her lines** (`VoiceLineRow`, `GET /api/voice/history?characterId=`), newest first: the orb (play), what she says (a
  click / hover shows what was typed), chips Output · Place (· Auto) · engine (Auto's reason on hover for a line made on
  this page — the history does not keep it), the time, Download (`<her name>-<id>.mp3`), **Use in Seedance — off**.
- **Seedance "Her voice" is not built**: the old Studio's `VideoMode` `VoiceRow` (the brief's target) is no longer mounted
  (OS2: every old Studio address redirects), and today's Video Studio leaves audio fields out of its bar
  (`lib/blueprints/model.ts mediaFieldsOf`: `accept !== "audio"`). Putting her sample or a line into Seedance's audio input
  needs the Studio's bar to take audio first (a slice of its own, RV1c); the button stays off with that tooltip until then.
  RV1c (below) put her voice in the Video Studio itself; the row's button stays off.

## Her voice in the Studio (RV1c, 2026-12-05) — `docs/changes/2026-12-05-her-voice-rv1c.md`
- **Where**: the Video Studio, under the engine and her — only with `AccountInfo.rv`, a video model, her picked and ≥ 1 agency
  voice of hers (`useHerVoice.ts`). Off: nothing renders, nothing is asked, Generate's request is unchanged.
  AU1 (2026-12-12, Bartolic: "for now just hide this"): only for a login on `RV_PREVIEW_EMAILS` (`AccountInfo.herVoice`);
  the agency's other owners don't see it. Her voices reach a model's audio input through the Studio's drop box instead
  (`docs/changes/2026-12-12-studio-sounds.md`).
- **What**: a switch (off) → "What she says" (400), Rewrite out loud, Place, Method **Real voice** (id `lipsync`, the lip-sync pass; any video model) ·
  **Imitation** (id `audioref`, the audio reference; a model whose schema has an audio input: Seedance `reference_audios`; the model hears her line and
  speaks it in its OWN imitation — not her real voice, paid test 2026-12-05), Lip-sync engine **VEED**
  (`veed/lipsync`) · **Sync v3** (`sync/lipsync-v3`) with their price per second. State in `draft.herVoice`.
- **Generate**: `POST /api/voice/say` preset `video` first → its `publicUrl` (R2 store only; local → "Her voice in a video needs
  the R2 voice store (VOICE_STORE=r2)", no run). The video run: duration ≥ her line + 0.5 s, the prompt's last line
  (`HER_VOICE_LIPSYNC_LINE` / `HER_VOICE_AUDIOREF_LINE` in `src/lib/voice/herVoice.ts` — the wording to tune), the audio input
  or the native audio off (`generate_audio` / `audio`); `params.studio.herVoice` records it.
- **The lip-sync pass** (`useVoicePass.ts`): the try's video + her MP3 → one lip-sync run (`video_url`, `audio_url`, Sync v3
  `sync_mode` default), stamp `{ page: "voice", voiceOf }`; the try shows "Adding her voice…", then the voiced video; "Add her
  voice" restarts a pass that never started or failed. Client-side chain (preview); never twice per try.
- **Her line is reused**: while her, the voice, the text, Rewrite out loud and the place are unchanged, Generate reuses the
  line made last on this page visit (no new ElevenLabs characters, the same audio on a retry); any change makes a new one.
- **Paid tests (2026-12-05, Seedance 2.0 Mini Reference-to-Video 480p)**: the Lip-sync pass on VEED keeps her real voice
  (output audio = her line, correlation 0.999), cuts the video to her line's length and re-encodes it (≈ 2.3 Mb/s, same
  size and fps), $0.084 for 6.4 s. Audio reference does NOT replay her line (correlation −0.08): an imitation by the model.
  Sync v3 not run yet. Details: the change note.
- **Generate's price** counts her voice (`herVoicePriceOf` / `herVoicePriceText`): the video priced at the duration Generate sends
  with her line (`withHerVoice`), + the lip-sync pass (engine $/s × her line's seconds). Her line's length = the reused line's
  exact seconds, else typed chars × 0.12 s (Rewrite out loud) / 0.09 s, marked "≈". `docs/changes/2026-12-05-her-voice-price.md`.
- Golden: `npm run voice:her-golden`.

## Hear her voice (VP1, 2026-12-12)
- **Where**: every orb of a voice you pick — the Video Studio's Her voice control (her orb), the Voice engine's "What she
  says" (its orb + each voice in "The voice" menu: a `lead` on the blueprints `Menu` option), the Character page's Make her
  say (its orb + each voice in its voice menu). The voice tiles already played their sample (unchanged).
- **What**: a click plays a short preview, a second click stops it; another orb switches to its voice. One preview at a time on
  the page (`useVoicePreview.ts`: one `<audio>`, the app's volume, `onePlayer.ts`'s slot shared with the voice tiles and the
  lines). The orb moves like speech while it plays (livelier while it loads), a hairline ring marks it. When the last orb
  of the playing voice leaves the screen, the sample stops. Hover tip: "Play her voice" / "Stop" (HoverTips in the Studio,
  the native title on the Character page). `PreviewOrb.tsx`; pure part `src/lib/voice/preview.ts`.
- **Source = free**: the agency listing's own sample of the voice (`sample_url`, ~5 s, on the agency's media host or our
  storage) — the browser plays the file, nothing is generated per click. The listing drops any voice without a playable
  sample (`readVoices`), so every voice shown has one; a voice that somehow has none gets a still orb, the click does nothing,
  the tip says "No preview" and why. A file the browser could not play: the tip says so on the next hover.
- Golden: `npm run voice:preview-golden`.

## Playing a sample (VP2, 2026-12-13)
- **The bug** (Adam: "clicking play sometimes does nothing"): a sample's first load that failed (a cold or slow storage worker,
  a network blip) left the `<audio>` dead — `error` set, `networkState` NO_SOURCE, `paused` still false — so the next click
  only "paused" it and every later play() rejected at once until the page was reloaded; the players swallowed the rejection.
  Also, the app's one volume muted (or at 0) played the sample in silence.
- **Now** (`src/lib/voice/playback.ts`, pure; `useSamplePlayer.ts` for the voice tiles and her lines; `useVoicePreview.ts`
  for the orbs): a click plays from the gesture — `ensureAudible()` (volume.ts: muted / 0 → the sound back on, the Sound
  control shows it), a dead element `load()`ed again, the one-at-a-time slot claimed, then play(). The state (idle · loading ·
  playing · error) comes from the media events and play()'s promise, never from `paused` alone; an interrupted play()
  (AbortError: a pause or another voice) is not an error. Loading: the ◯▶ breathes (the orb gets livelier), its tip says
  "Loading the sample…". No sound after 15 s (`LOAD_TIMEOUT_MS`): it stops and says so. A failure shows its reason under the
  player in red with **Retry** (tip: "Load the sample again and play it"); the orbs' previews keep their "could not be played"
  tip and retry on the next click (the file is loaded again).
- **The agency's storage worker** (`ascensus-storage…workers.dev/o/…`, another repo) answers GET 200 / Range 206 but HEAD 404 and
  no `Access-Control-Allow-Origin`: nothing here HEADs or fetch()es its samples (a plain `<audio src>` only; the waveform
  decode is for our own storage, `canDecodeSample`), so it needs no change for playing.
- Golden: `npm run voice:play-golden` (the bug replayed on a spec-like fake `<audio>` with the old click, then fixed).
