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

## Lab changes (logic changed here, on purpose)
1. **Looping layers without `-stream_loop` in the mix** (2026-12-05, `effects/mix-args.ts` `loopedLayerArgs` /
   `parseShowinfo` / `atrimSegments` / `floatWav` / `mixTotal`, `rendered` layers in `buildMixArgs`; `effects/mixer.ts`
   `renderLoop`). ffmpeg-static is ffmpeg **6.0**, whose demuxer thread deadlocks (0 % CPU, forever) when a
   `-stream_loop` audio input is closed by its `atrim` within ~0.2 s before the loop point — the parity bench's line 10
   (park take 2, offset 12.75 s) froze 3/3; a generated-tone case freezes 4/6 (`npm run voice:golden`, "info" line).
   ffmpeg 4.1 (the CRM) and 9 don't. Now each looping layer is read apart with a FINITE loop count (nothing closes it
   early), `ashowinfo` gives ffmpeg's own frame timestamps, the CRM's `atrim=0:<total>` is applied to them as
   libavfilter's trim does, and the mix reads that WAV (no loop, no seek, no atrim; every later filter, level and the
   input order unchanged). Same audio as the CRM graph: decoded PCM vs the old graph differs only by the random mic hiss
   (rms 13 / 32768, the same as two runs of the old graph; checked at 4 offsets incl. the frozen one, old graph on
   ffmpeg 9 there). NB: with `-ss` + `-stream_loop`, ffmpeg's looped timestamps overlap, so the CRM's layer replays part
   of the take after the loop point; that is kept as is. Output `-t` capped at `MIX_MAX_OUTPUT_SECONDS` (304 s).
2. **A real timeout** (2026-12-05, `util/run.ts` `runBounded`, used by `FfmpegMixer` and Lab's `LabMixer` probe):
   `execFile`'s timeout only sent SIGTERM, which the frozen ffmpeg never read. Now the binary runs in its own process
   group; at the deadline (`MIX_TIMEOUT_MS` 60 s for a whole mix, its loop renders included; `PROBE_TIMEOUT_MS` 20 s)
   the group gets SIGKILL and the call rejects at once with `ProcessTimeoutError`; output capped (64 KB by default).

Lab-side overrides live in `src/lib/voice/`, not here: `LabMixer` (ffmpeg-static; the dry voice's length read from
ffmpeg's Duration line instead of ffprobe) and `LabVoiceService` (her voices from the agency listing; never unlinks).
