# voice-engine — vendored into Ascensus Lab

Copied on 2026-12-05 (RV1a, `docs/changes/2026-12-05-realvoice-rv1.md`) from the agency's private repo
`ascensuslab/voice-engine`, **commit `31daea2`** ("Scene Auto, Claude gateway primary and Auto engine for notes"), `src/`
+ `data/ambience-takes.json` + `scripts/import-ambience.ts`.

**From now on this is Lab's code.** Change it freely; there is no upstream sync. The agency repo's `CLAUDE.md`,
`docs/` (French: `ARCHITECTURE.md`, `PRESETS.md`, `SETUP-DE-REFERENCE.md`) and tests (`test/setup-frozen.test.ts` pins
every audio setting against CRM production) are the reference for what each value means; they were not copied. Lab's
wiring is `src/lib/voice/` and `docs/VOICE.md`.

## What was copied
The import closure of `engine.ts` + `pipeline/say.ts`: `ports`, `engine`, `index`, `effects/*`, `elevenlabs/*`,
`library/*`, `llm/*`, `pipeline/say`, `spoken/*`, `store/fs-store`, `tags/v3`, `util/timeout`, `voices/*`, and
`data/ambience-takes.json` (138 takes, 51 places).

## Not copied
`cli.ts`, `mock.ts`, `beta/*` (alternative engines: Inworld, Cartesia, Qwen, HeyGen), `chat/*` (the OnlyChat
integration), `notes/*` (chatter voice notes), `extract/` (Python), `test/`, `scripts/` other than the import, `dist/`.

## Adaptations (all mechanical; no logic or value changed)
1. Relative imports lose their `.ts` extension (Lab's tsconfig has no `allowImportingTsExtensions`).
2. `index.ts`: the export lines of the files not copied (`beta/*`, `chat/*`, `notes/*`, `mock`) removed.
3. `scripts/import-ambience.ts` → `import-ambience.ts` here: its imports point inside this folder, the take list is
   imported as JSON (no `readFileSync` + `import.meta.url`), the CLI block dropped (Lab's CLI is
   `scripts/voice-import-ambience.mts`).

Lab-side overrides live in `src/lib/voice/`, not here: `LabMixer` (ffmpeg-static; the dry voice's length read from
ffmpeg's Duration line instead of ffprobe) and `LabVoiceService` (her voices from the agency listing; never unlinks).
