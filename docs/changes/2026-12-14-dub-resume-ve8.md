# VE8 · A dub whose lip-sync failed goes on from the dub (2026-12-14)

**Ask (Adam):** WaveSpeed ran out of credits after two dubs were made and paid for. Resume those tries at the lip-sync,
with the dub already made, and pick the lip-sync model at that moment.

**In the Studio.** A failed Dubbing + Lip-sync try whose voice step is done shows, in the output's place: "The dub is done
and kept. Only the lip-sync failed.", why in plain words (the stored error on hover), the lip-sync model and **Resume
lip-sync ≈ $** (the lip-sync's price alone; none while the reel's length is not known). The model offered is the one that
failed, or the other one when its credits ran out. Resuming makes a new try in the open session, put on show at once; the
failed one then says "Resumed in Try N". Two or more such tries in the session: **Resume all N ≈ $**, with the model
picked. Any other failure reads as before; "Use again" still starts over from the reel.

**The server decides** (`lib/voiceEngine/resume.ts`). The press sends `{ resume: <run id>, lip, id, session }` to
`POST /api/studio/voice`, same RealVoice gate. The reel, the character, the stamp and the dub are read from that run's own
rows; a file address in the request is never used, and an `audio` sent with a plain press is dropped. Refused in words:
not the caller's run, not this engine's, still going, has its video, no finished dub, no reel, already resumed (a resume
on its way or done). Tries that failed before this change resume too: their dub is on the `voice` step.

**The run.** Same workflow and recipe, with its own outline (`voiceResumeDefinition`): one more input, `audio`, and a
`voice` step that hands it on. ElevenLabs is never called; the lip-sync runs on the original reel. A resumed run that
fails can be resumed in its turn. `voiceDefinition` and older snapshots are unchanged.

**App and worker of different ages.** That `voice` step is a `script`, which a worker from before VE8 refuses when it runs
it as a node: the run fails at its first step, free, and can be resumed later. It never dubs again. New worker, old app:
no run has `audio`, so nothing changes.

**Known limit.** "Already resumed" is a read before the insert: two tabs pressing within the same second can both go.

**Files:** `lib/voiceEngine/{model,resume}.ts`, `lib/recipes/voiceEngine.ts` (worker), `api/studio/voice/{route,_press}.ts`,
`lib/studio/{voiceResume,stripRead}.ts`, `studio/play/voice/{useVoiceResume,VoiceResume,useVoiceEngine,VoiceBar}`,
`voiceResume.css`, `StudioPlay.tsx`.

**Gates:** tsc, eslint, `voice-engine:golden`, `workflows:worker:golden` VW (o)–(r) (the real recipe, (r) with the recipe from
before VE8), the Studio, dubbing and voice goldens, build. Nothing real was generated.
**Migration?** No. The recipe changed: the worker deploys with the app.

## VE8b · Reel lengths are read when the Studio opened in a background tab

**Bug.** Opened in a background tab, the Studio never got its reels' lengths, so Generate had no price for the whole
visit: Chrome puts off media loading in a tab not shown yet, and the detached `<video>` elements never answered.

**Now** (`lib/studio/mediaRead.ts`, pure; `useMediaSize.ts`): a video's read starts once the tab is visible, its element
is held until it answers and let go after. Nothing in 10 s of visible time → opened again, 3 times at most, then null.
6 videos at once. A null video is read again on a later mount or when the tab is shown again, 30 s apart at least, and
stays null meanwhile (no "Reading…" again). Pictures are read as before.

**Gates:** `voice-engine:golden` VE8b. **Migration?** No.
