# 2026-12-05 · RV1c — "Use her voice" in the Video Studio (built by the agency agent, local preview only)

**Ask (Adam, 2026-12-05).** In the Video Studio, with a character picked, an option "Use her voice": what she says in the video
is rewritten the way she would say it out loud and said by her real cloned voice (RealVoice, RV1), instead of the video model's
own audio (poor). Two methods, both buildable, so Adam can compare them in paid tests he runs himself.

**Decision.**
- **Who sees it**: `AccountInfo.rv` (the RV gate), a video model in the Video Studio, her picked, ≥ 1 agency voice of hers.
  Otherwise nothing renders, nothing is asked, and Generate sends byte-for-byte the same request as before.
- **The control** (under the engine and her): her voice's orb + a switch (off). On: "What she says" (400, counter), Rewrite out
  loud (on), Place (Auto; RealVoicePanel's menu), Method **Lip-sync pass** (default) · **Audio reference** (disabled with
  "This model takes no audio" when the schema has no audio input), and for Lip-sync the engine **VEED** · **Sync v3** with
  their catalog price per second. Kept in the Studio draft (`draft.herVoice`, absent until touched).
- **Generate** with her voice on and a line: `POST /api/voice/say` (preset `video`) first. The say answer now carries
  `publicUrl` (the MP3's public https URL on the R2 voice store, `null` on the local store); null → "Her voice in a video needs
  the R2 voice store (VOICE_STORE=r2)" and no video run; a failed say → its error inline, no video run. Then the video run,
  changed only in: the duration (the smallest allowed value ≥ her line + 0.5 s, never Smart; none → the largest + a warning
  that her line's end is cut), one last prompt line (two named constants in `src/lib/voice/herVoice.ts`), the audio input
  (audio reference: Seedance `reference_audios: [publicUrl]`) or the native audio off (lip-sync: `generate_audio` / Wan's
  `audio` → false). The run's `params.studio.herVoice` = `{ lineId, method, engine, audioUrl, spoken, seconds }`.
- **The lip-sync pass** (Part B, client-side chain for the preview): when a lip-sync try settles with a video, ONE more run
  through `runDefinition`: the lip-sync model with `video_url` = the try's video, `audio_url` = her MP3 (Sync v3 also
  `sync_mode` at its default `cut_off`), the same character, note "Her voice · lip-sync", stamp `{ page: "voice", voiceOf:
  <try id>, herVoice }` (the strip reads only pages null / helper, so it is never a try of its own). The try shows "Adding her
  voice…", then the voiced video (Save / Download / the lightbox take it; "Silent original" opens the first one). Restartable:
  a try whose pass never started (page closed) or failed shows **Add her voice**. Never twice: a pass linked in the database
  (`params->studio->>voiceOf`) or started on this visit blocks another, unless every linked one failed. Auto-start only for
  tries sent on this visit (no spend on a reload).

**Files.** `src/lib/voice/herVoice.ts` (pure: wording, duration pick, audio / native-audio fields, inputs, stamps) ·
`src/app/api/voice/say/route.ts` (`publicUrl`) · `src/components/studio/play/herVoice/` (`useHerVoice.ts`,
`HerVoiceControl.tsx`, `useVoicePass.ts`, `herVoice.css`) · `StudioPlay.tsx` (the hook, the control, Generate, the try's
state) · `src/lib/studio/play.ts` (`draft.herVoice`) · `RealVoicePanel.tsx` (PlaceMenu exported) · `useRealVoice.ts`
(`publicUrl` typed) · `studio/videos/page.tsx` (the CSS) · `scripts/her-voice-golden.mts` (`npm run voice:her-golden`).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · voice:golden all passed · voice:her-golden all passed (new) ·
studio:keep-golden 39/39 · build exit 0, no Turbopack warnings block. studio:ui-golden (1 FAIL) and studio:source-golden
(3 FAIL) fail identically on origin/main without this change; studio:play-golden and characters:ui-golden crash on a CSS
import under tsx on origin/main too — not touched here.

**Migration?** No (stamps live in `workflow_runs.params`; no table, no column).

**Not verified.** No paid run was made: the say route, the two methods and the lip-sync pass are untested against ElevenLabs
and Atlas. Unknowns for Adam's tests: whether Seedance follows `@Audio1` as her speech; whether VEED / Sync v3 accept the
R2 MP3 and a Seedance MP4 as they are; Sync v3's `cut_off` vs `silence` on a video longer than the line; the prompt wording
(tune it in `herVoice.ts`). The browser walk is the orchestrator's. Kling's `voice_ids` (a list of voice ids, not files) is
deliberately not treated as an audio input. Strip tiles and multi-select downloads still show the silent original.
