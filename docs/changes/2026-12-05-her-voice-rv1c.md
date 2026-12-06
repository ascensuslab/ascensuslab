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

**Paid tests, 2026-12-05** (Adam's agent; Seedance 2.0 Mini Reference-to-Video 480p, Anna Lush, a 77-character line; runs
sent through `POST /api/models/run`, because a local dev server cannot start workflow runs — `TRIGGER_SECRET_KEY` is not set
locally, so `/api/workflows/run-definition` answers 503):
- **Lip-sync pass, VEED** (`veed/lipsync`, `video_url` + `audio_url` only): accepted the R2 MP3 and the Seedance MP4 as they
  are. Output audio = her line exactly (waveform correlation 0.999). The output is cut to the audio's length (7.04 s video →
  6.39 s) and re-encoded at ≈ 2.3 Mb/s (source 7.6 Mb/s), same 496x864 at 24 fps. Cost $0.084. Face intact on the frames.
- **Audio reference** (`reference_audios: [publicUrl]`, `generate_audio: true`, the prompt naming `@Audio1`): the model does
  NOT replay her line — its audio is its own (waveform correlation −0.08, envelope 0.24; two ElevenLabs takes of the same
  line against each other: 0.50). This method gives the model's imitation, not her real voice; the control's hover text
  now says so. The Lip-sync pass is the one that keeps her real voice.
- **Sync v3** (`sync/lipsync-v3`): not run (quoted $1.41 for 6.4 s). Its required `sync_mode` defaults to `cut_off` and the
  inputs builder fills it (seen in the estimate call).
- **Each Generate made a new line** (two presses → two takes, 6.40 s and 6.74 s): ElevenLabs characters each time and a
  different audio on a retry. Fixed after the tests: `useHerVoice.prepare()` reuses the line made last (id, publicUrl,
  spoken, seconds; a ref, this page visit only) while her, the voice, the text, Rewrite out loud and the place are unchanged.
- **Layout fix after the tests**: at 1440x900 with Her voice on, the pictures bar was squeezed to a 20 px strip (of 150).
  The control is compact now (2-line text box, Method and the lip-sync engine on one row, their names as hover text) and,
  on desktop while it is on, the top of the side panel takes its content's height (up to all but 260 px) while the foot's
  settings scroll inside it: the pictures bar shows whole (152 px). The phone (page scroll) is unchanged.
- **Not verified**: the full UI chain (Generate → the try settles → the pass starts by itself), since local dev cannot start
  runs; Sync v3; lip accuracy by eye and ear (Adam's call).

**Migration?** No (stamps live in `workflow_runs.params`; no table, no column).

**Not verified (at build time; see "Paid tests, 2026-12-05" above).** No paid run was made: the say route, the two methods and the lip-sync pass are untested against ElevenLabs
and Atlas. Unknowns for Adam's tests: whether Seedance follows `@Audio1` as her speech; whether VEED / Sync v3 accept the
R2 MP3 and a Seedance MP4 as they are; Sync v3's `cut_off` vs `silence` on a video longer than the line; the prompt wording
(tune it in `herVoice.ts`). The browser walk is the orchestrator's. Kling's `voice_ids` (a list of voice ids, not files) is
deliberately not treated as an audio input. Strip tiles and multi-select downloads still show the silent original.

**Hover explanations and plainer names, 2026-12-05.** Adam did not understand the control, and its native `title`s never
showed for him. Every setting now explains itself on hover (300 ms) and on keyboard focus through the app's own mechanism,
`ui/HoverTips` (`tipAttrs` on each control; `StudioPlay` mounts `<HoverTips />` in the Video Studio on desktop, the videos
page imports `ui/hoverTip.css`): the switch, What she says, Rewrite out loud, Place, the two methods and the two lip-sync
engines. The texts live in `src/lib/toolHints.ts` (`HER_VOICE_HINTS`, `herVoiceEngineSay`: each engine's price per second is
the catalog's, the same one the button shows, and Sync v3's "about N times VEED" is computed from both). The native titles
are gone; `aria-label`s are kept. The method buttons now read **Real voice** (id `lipsync`) and **Imitation** (id
`audioref`); the ids and the stored draft are unchanged. No layout or behaviour change. Mounting HoverTips in the Video
Studio also gives the Lightbox's header buttons there their existing CT4 hover sentences.
