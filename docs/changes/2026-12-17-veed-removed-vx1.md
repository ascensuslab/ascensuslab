# VX1 · VEED removed from Dubbing + Lip-sync — 2026-12-17

**Asked (Adam, relayed by Bartolic 12-17 01:57Z "fix this"):** "please completely remove veed because i am doing lip sync
with latent sync selected but it ends up doing the lipsync with veed".

## What the runs say (production, read 12-17 ~02:00Z)

Every Dubbing + Lip-sync run of 12-17 (01:33Z–01:51Z, ten runs + one "Lip-sync again") was sent with `veed: false`, ran
its `lipsync` step (LatentSync on WaveSpeed) and skipped `lipsyncVeed`; every video row is `wavespeed-ai/latentsync`. The
last VEED runs are two resumes on 12-14 03:23Z. So the pick was honoured. What showed VEED: a finished try's details
panel (VE9 "Lip-sync again") offered **the other model**, so right under "Lip-sync · LatentSync" sat a VEED dropdown and
a "Lip-sync again" button (`useVoiceRelip` → `otherLip(made)`), and the run's outline kept a "Lip-sync · VEED" step.

## What changed

- `lib/voiceEngine/model.ts`: `LIP_MODELS` = LatentSync alone (`LipModel = "latentsync"`); `voiceDefinition` has no
  `veed` input and no `lipsyncVeed` step; `VEED_MODEL` gone. The Lip-sync dropdown (bar, Resume, Lip-sync again) lists
  LatentSync only, with its Temporary tag.
- `lib/recipes/voiceEngine.ts`: always LatentSync; finals = `lipsync`. A run made before (its outline still has
  `lipsyncVeed`, maybe `veed: true`) is lip-synced by LatentSync; the step it never calls ends skipped (runtime's rule).
- `lib/studio/voiceEngine.ts`: the press sends no `veed`; a draft saved with `lip: "veed"` reads as LatentSync.
- `lib/voiceEngine/resume.ts` + `_press.ts`: a resume body carries no `veed`; a tab opened before the deploy that still
  sends `veed` with Generate runs (the key dropped, LatentSync); one that sends `lip: "veed"` with Resume / Lip-sync
  again gets "VEED was removed: reload the page…" and nothing runs.
- `lib/studio/voiceResume.ts` + `useVoiceResume.ts`: "Lip-sync again" offers the model that made it (LatentSync);
  `otherLip` gone; the out-of-credits hint says "Top up WaveSpeed, then resume."; a try VEED made before is read once
  and offers nothing (`offNow`).

Not touched: Adam's own **Her voice** row on plain video models (`lib/voice/herVoice.ts`, its VEED · Sync v3 engines —
hidden for everyone but `RV_PREVIEW_EMAILS` since AU1), the VEED models in the Playground / Models catalog, old runs'
rows and videos.

## Gates

`tsc` 0 · eslint on the changed files 0 · `next build` clean (no Turbopack warnings block) · `voice-engine:golden` 55/55 (repinned: VEED cases → LatentSync; new: no VEED
step / input, a VEED draft reads LatentSync, the gone refusal, a stale `veed` press runs) · `price-lines:golden` 7/7 ·
`workflows:worker:golden` 109/109 ((p) is now "a run the app made with VEED picked before VX1 → LatentSync, VEED step
skipped") · `wan:golden` 7/7 · `feed:finals-golden` 70/71, the one red (`voice-engine: its finals are row-making steps`,
the `lipsync` node kind is not in `ROW_KINDS`) is the same on main before this change.

Deploy window: the site goes live before the worker; a run pressed in those minutes on the old worker calls
`skip("lipsyncVeed")`, which the new outline lacks; the task errors and the minute tick wakes the run on the new worker
(≤ ~10 min late, the dub not paid twice). No logged-in walk (the change is one option fewer in three existing dropdowns).
