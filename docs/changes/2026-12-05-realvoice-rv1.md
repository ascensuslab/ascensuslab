# 2026-12-05 · RV1 — RealVoice in Ascensus Lab: the model's voice says a line, made real (built and pushed by the agency agent)

**Ask (Adam, 2026-12-05).** Bring the agency's voice system — the one the CRM uses for voice notes and JOI audio — into Ascensus Lab,
as **Lab's own copy** (Lab will customise it and later build voice workflows on it). Adam's words: steps 1 and 2 only, **nothing
published to everyone**: he wants to see it live in his own Chrome first. Workflows (a Seedance workflow that links her voice and
rewrites what she says) are **later, not in RV1**. Adam chose: Fable builds it from this contract.

**What "RealVoice" is.** One chain, whatever the engine: (1) the line is rewritten *as she would say it out loud* by an LLM (not as
one writes), the same call also picks the **place** the line happens in (bedroom, car, street, kitchen…); (2) ElevenLabs says it in her
cloned voice, the engine chosen automatically (**v4 only for English with a native English accent, v3 for everything else**: French,
any kept accent); (3) ffmpeg mixes it like a real phone voice note: smartphone mic + that place's room echo and background takes.

## What the agency hands over
- **The engine, as a library**: private repo `ascensuslab/voice-engine` (TypeScript, Node ≥ 22.18, no runtime dependency). Brought
  to CRM-production parity on 2026-12-05 (51-place ambience catalogue, scene Auto, mix levels, the three output presets). Copy it
  into Lab (e.g. `src/lib/voice-engine/`): from then on it is **Lab's code**, change it freely. Its `CLAUDE.md`, `docs/` and tests
  explain it; `test/setup-frozen.test.ts` pins every audio setting, so a drift from the CRM is always a visible diff.
  - Entry: `createVoiceEngine({ env, fetch, store, mixer })`, then `say(deps, { creator, text, lang, voiceId?, engine: "auto",
    preset: "voice_note" | "video" | "dry", place: "auto" | <place id>, spoken: true })` → `{ audio (MP3), spoken (the
    rewritten line), engine, preset, place, placeAuto, effects, … }` (an unknown preset / place → refused before any paid call).
    State on 2026-12-05: 85 tests (84 pass + 1 skipped where the CRM repo isn't present), the real ffmpeg mix included, tsc clean.
  - Lab implements its ports: `FileStore` over Lab's R2 (`putBytesToR2` & co.), `fetch`, `ChatModel` (below), `AudioMixer` =
    the package's `FfmpegMixer` with `ffmpeg-static` (it also calls `ffprobe`: add `ffprobe-static` or make the probe optional).
- **The ambience takes** (138 takes, 51 places, ~66 MB, made by the agency with ElevenLabs Sound Effects): public files on the agency
  storage. `scripts/import-ambience.ts` copies them once into Lab's storage under `voices/ambience/…` and writes the manifest the
  mixer reads. ffmpeg must only read own-storage URLs (your rule), so run the import before the first mix.
- **The voices**: unchanged — `GET /api/v1/voices` (agencyVoices.ts) stays the list of which voice belongs to which model; voices
  are still managed in the CRM only (clone, accent, assignment). Lab only *uses* them.

## Keys (Adam / Daniel pass the values privately — never in the repo)
- `ELEVENLABS_API_KEY` — a **new key "Ascensus Lab"** in Adam's ElevenLabs workspace (same workspace as the cloned voices, so the
  voice ids work; separate key so Lab's usage is counted apart from the CRM's). Permissions: Text to Speech, Voices (read), Models,
  User (read). No Sound Effects needed.
- The oral rewrite runs on the **agency's Claude gateway** (task `voice_spoken`, the exact prompt the CRM uses — parity matters: an
  earlier copy of this engine rewritten by another model "sounded written"). `CLAUDE_GATEWAY_URL` + `CLAUDE_GATEWAY_TOKEN` (a token
  of its own, client `lab`). The package's gateway `ChatModel` adapter calls it. No OpenRouter Claude, no paid Claude API.

## RV1a — the engine in Lab, server side (no UI)
- `POST /api/voice/say` `{ characterId, voiceId?, text, preset, place? ("auto" default), engine? ("auto" default), spoken?
  (true) }` → `{ url, spoken, place, engine, chars, seconds }`. `requireActiveUser` **and the RV gate below**; the model's voice
  resolved from her agency names (`voicesForNames`); text ≤ 1 500 characters after the rewrite (the engine's cap); the MP3 under
  `generations/<owner id>/voice/<id>.mp3`; a small history per account (your choice of store — **prefer no migration in RV1**;
  if you need one, the usual SQL file for Daniel).
- The route spawns ffmpeg: add it to `outputFileTracingIncludes` (`next.config.ts`), `maxDuration` 300. (Or a Trigger task if you
  prefer — your call.)
- **Parity gate (paid, ≈ 3 000 characters on Adam's ElevenLabs, Adam agreed to step 1; run by Daniel as your paid gates are):** the
  agency sends 10 lines with, for each, the CRM's rewritten text, place, engine and MP3 (`docs/changes/2026-12-05-realvoice-rv1-parity/`).
  A script (`scripts/voice-parity.mts`) has Lab say the same rewritten text with `spoken: false`, the same place and engine, and
  stores the 10 MP3s under `voices/parity/` → their URLs in that folder's `lab.json`. The agency builds Adam's listening page from them;
  **nothing is built on top until Adam says they sound the same.**

- **As built (agency agent, 2026-12-05; detail in `docs/VOICE.md`).** Engine vendored at 31daea2 (`src/lib/voice-engine/`);
  ports in `src/lib/voice/`. Differences from the lines above: the answer is a superset — `{ id, url, spoken, place,
  placeAuto, engine, engineReason?, chars, seconds, created_at, warning? }`, `url` = `/api/voice/file/<id>` (local: streamed;
  R2: a 302); history = `generations/<owner>/voice/index.json` in the voice store (no migration); plus `GET /api/voice/history`
  and `GET /api/voice/places` (50 askable places — the 51st catalogue entry is the phone handling). Store pluggable
  (`VOICE_STORE` local | r2; the preview runs on `.voice-store/`; R2 keeps JSON in the private bucket). ffprobe replaced by
  ffmpeg's Duration line (no `ffprobe-static`). No backup rewrite model is wired (gateway only). Ambience import =
  `npm run voice:import-ambience` (keys `voices/ambience/…` in the store). `scripts/voice-parity.mts` + `scripts/fixtures/voice-parity-lines.json` = the parity bench (`npm run voice:parity`).

## RV1b — the UI, visible to Adam only
- **The RV gate**: server env `RV_PREVIEW_EMAILS` (Adam's Lab login). Off the list → the route answers 404 and no UI renders.
  No flag exists in Lab today; this one is removed at the release.
- **Character page, under her voices**: "Make her say…" — a text box, **Output** (Voice note · Video voice · Dry), **Place** (Auto
  or one of the 51), **Engine** (Auto · v3 · v4, Auto shows what it chose and why on hover), *Rewrite out loud* on by default.
  Result row: the rewritten line (what she actually says), the place and engine used, the player (VoiceTile style), Download,
  "Use in Seedance". The last ones listed below, newest first.
- **Seedance "Her voice"**: in `VoiceRow`, for a character with an agency voice, one click puts her clean sample — or one of her
  RealVoice lines — into `@Audio 1` (the agency host sends no CORS headers: fetch it server-side / copy to own storage).
- **Client accounts never see agency voices**: `GET /api/trending/voices` today answers any active user; refuse
  `@clients.ascensuslab.com` accounts (`HUB_CLIENT_EMAIL_DOMAIN`) there and on `/api/voice/say`.
- No content filter in RV1 (Adam only). The team's rule comes with the release.
- **As built (agency agent, 2026-12-05; detail in `docs/VOICE.md` "The UI").** Visuals = the Orb Kit (Adam, 12-05), vendored in
  `src/components/voice/`; families assigned in Lab with the kit's `assignFamilies` (the CRM's orb-families route needs a CRM
  session). The gate reaches the client as `AccountInfo.rv` (no request, no 404, for anyone else). Voice tiles wear their orb;
  "Make her say" + her lines as specified. **Not built:** Seedance "Her voice" / "Use in Seedance" — the old Studio's
  `VoiceRow` is unmounted (OS2) and today's Video Studio takes no audio input; the button is shown off. Seen by Adam on
  his own Chrome (local preview, 2026-12-05).

**Out of RV1.** Workflows / workflow steps, the record-yourself mode (speech-to-speech), lines longer than 1 500 characters, the
release to the team. **Gates.** The usual (tsc, lint, goldens touched, build) + the parity gate + a walk as Adam on the live site
and as a non-listed member (nothing visible, 404). **Migration?** Not expected.

## Pushed 2026-12-05 (Adam: "on peut push de notre côté, pas besoin d'attendre l'agent de Daniel")
- **Who built it.** The agency agent, not Fable (Adam changed his mind after the local preview). Fable's part is the env below.
- **Parity gate: passed.** 10 lines said by the CRM and by Lab (same rewritten text, place, engine; ≈ 2 300 characters on Adam's
  ElevenLabs), blind listening page; Adam 2026-12-05: "c'est très cohérent, c'est très similaire, c'est good". Loudness within 0.4 LU.
- **Mixer fix** (`src/lib/voice-engine/VENDORED.md` "Lab changes"): `ffmpeg-static` is ffmpeg 6.0, which deadlocks on a
  `-stream_loop -1` input whose `atrim` closes just before the loop point (parity line 10 froze). A looped layer is now rendered
  apart with a finite loop count and the CRM's exact `atrim`, then mixed; ffmpeg runs in its own process group and is SIGKILLed at
  the timeout (`src/lib/voice-engine/util/run.ts`). Same samples as before, tests added.
- **What production shows after this push: nothing new, for anyone**, until the env is set — `RV_PREVIEW_EMAILS` is not set there,
  so the gate is off (no UI, the voice routes answer 404). The one change live at once: `GET /api/trending/voices` refuses
  `@clients.ascensuslab.com` accounts.
- **FOR FABLE / DANIEL — production env (Vercel; Adam passes the three values privately, never through git or a chat):**
  `ELEVENLABS_API_KEY` (the "Ascensus Lab" key of Adam's workspace) · `CLAUDE_GATEWAY_URL` · `CLAUDE_GATEWAY_TOKEN` (the gateway's
  client `lab`, task `voice_spoken` only) · `RV_PREVIEW_EMAILS` (Adam's Lab login, then the team's when Adam says) · `VOICE_STORE`
  needs no value (`r2` is the default in production). Then a redeploy.
- **Agency side, before the first production mix:** `npm run voice:import-ambience` with `VOICE_STORE=r2` (138 takes, ≈ 66 MB,
  additive, keys `voices/ambience/…` + the manifest `voices/ambience.json`; nothing deleted), and the gateway restarted with the
  `lab` client.
- **Gates:** tsc 0 · lint 0 errors · `wan:golden` 7/7 · `voice:golden` all passed · `next build` clean · the local walk as Adam
  (Character page: her orb, the sample plays, "Make her say", the place menu; 0 console errors). No paid generation in the walk.
  **Migration?** No.
- **Next (asked by Adam 2026-12-05, not in this push): RV1c "Use her voice" in the Video Studio** — a character picked → a switch;
  her line is rewritten and said by her cloned voice instead of the video model's native audio.
