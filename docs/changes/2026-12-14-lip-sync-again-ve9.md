# VE9 · A finished dub is lip-synced again with the other model (2026-12-14)

**Ask (Adam):** WaveSpeed was out of credits, so the resume panel (VE8) had put itself on VEED. He did not see it and got
two finished VEED videos where he wanted LatentSync, with no way to redo the lip-sync alone.

**In the Studio.** A finished Dubbing + Lip-sync try says in its details which model made it (Lip-sync: VEED), then offers
the other one and **Lip-sync again ≈ $** (the lip-sync's price alone; none while the reel's length is not known). It is a
new try in the open session with the dub kept; the finished video is not changed. Read from the run's and steps' rows, so
tries made before today have it too, after a reload as well. No dub or reel kept: the model is said, nothing is offered.

**The model never switches by itself.** The resume panel stays on the model the try was meant for, even out of credits:
"WaveSpeed has no credits left." and, beside the menu, "Top it up, or pick VEED." Resume all says on hover which model it
sends. A try cancelled before its lip-sync now reads "The lip-sync did not run." (it said it had failed).

**The server** (`lib/voiceEngine/resume.ts`): same `POST { resume, lip }`, everything still read from the run's own rows. A
finished run is now taken. Refused (`clashOf`): a run still going; a lip-sync of the same try with the same model on its
way; for a failed try, one already done with that model. The other model is always allowed. A resume's model is its
stamp's `settings.lip`.

**Unchanged:** the recipe and the worker, "Resumed in Try N" on a failed try, Resume all (failed tries only).
**Known limit (VE8's):** the check is a read before the insert; two tabs pressing within the same second can both go.

**Files:** `lib/voiceEngine/resume.ts`, `lib/studio/voiceResume.ts`, `api/studio/voice/_press.ts`,
`studio/play/voice/{useVoiceResume.ts,VoiceResume.tsx,voiceResume.css}`, `StudioPlay.tsx`.
**Gates:** tsc, eslint, `voice-engine:golden` (VE9), `workflows:worker:golden`, the Studio goldens, build. Nothing real was
generated. **Migration?** No.
