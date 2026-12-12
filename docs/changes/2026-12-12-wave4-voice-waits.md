# Wave 4 · A3 — the Voice engine waits on the task's checkpointed wait; its jobs are kept and resumed (2026-12-12)

**Found by:** the audit thread's read of e4e56fa..bcf60b2, finding 3, CONFIRMED. The audit's ask for the fix: the
submitted job stored before the first checkpointed wait, so a resumed or retried step polls the same job and never
submits again (no double spend), pinned.
**Brief:** `/mnt/project-files/audit-1207/wave4-1212/brief.md` part A.3.

## What was true (live since VE1 / VE2, PRs 308-311)
- `nodes/voice.ts` waited for ElevenLabs Dubbing v2 (up to 55 min, a look every 10 s) and for LatentSync on WaveSpeed
  (up to 85 min, every 15 s) with an in-process `setTimeout` inside each node's start. In the Trigger.dev task that is
  compute: `workflow-run` has `maxDuration: 3600`, so a long dub + lip-sync could be killed mid-poll. The paid result
  was lost, and the step failed only once its claim expired (60 / 90 min). Every other recipe wait is the task's
  `wait.for` (checkpointed, not compute).
- While a node waited, the run's heartbeat (`next_wake_at`) was not moved, so after ~13 min the minute tick woke a
  second task for the run.
- A task that stopped mid-wait left nothing to resume from: the job ids lived only in the process.

## The fix
- `NodeCtx.wait` (types.ts): the recipe task hands every node start its wait, which moves the run's heartbeat past the
  pause first and then calls the task's `wait.for`. The voice and lipsync nodes pause only through it (a timer only where
  there is no task: a golden, an in-process caller).
- `NodeCtx.saveJob`: a node keeps the job it submitted on its step's row (`outputs.job`, a conditional write at the
  step's attempt) BEFORE its first pause: the dub's project + language ids, the LatentSync job id. A failed write is
  logged and the node goes on.
- `NodeDef.resume` + runtime.ts: a running, unlinked step whose row holds a kept job and whose node can resume is
  claimed again at the SAME attempt and handed to `resume` (it never submits), then lands like a start (done / linked /
  failed). The voice node resumes the dub; the lipsync node resumes the job and writes the reel's row with the same
  deterministic id (a second insert is the 23505 it already accepts). Her line (instant) keeps nothing.
- The start's landing (done / link / 409 / retry or fail) moved into one `land()` shared by start and resume; nothing
  else in the runtime changed.
- After each pause `ctx.wait` reads the run (the audit's read at 212de81): ended, paused, or taken by a newer task (any
  wake's pokeRun, the newest task wins) → the runtime's `Stop` (`isTaskStop`). The nodes rethrow it around their waits
  and the runtime's catch around start and resume rethrows it, so the step and its kept job stay for the run's owner:
  two tasks never follow one job for up to 85 min, and a cancelled or paused run is not polled on.

## Pin (red on main, green here)
- `workflows-worker-golden` VW: the REAL voice and lipsync nodes and the voice-engine recipe through `runTask` on the
  fake database, the app's signed step route faked. (a) one run end to end: the 10 s / 15 s pauses go through the
  task's wait, each job is on its step's row at the first pause, the heartbeat is moved past each pause, the kept job is
  replaced by the outputs. (b) and (c): a task that stops in the dub's (then the lip-sync's) wait and never comes back,
  then a newer task: it looks at the same job (0 more dubStart / lipStart), attempt still 1, the run ends done.
  On main: 7 of 8 red (the end-to-end "done" check passes on both).
- Added on the audit's read (head 212de81): (d) a 26-look dub: the heartbeat is past EVERY pause (plant: the heartbeat
  removed → red); (e) a resume whose claim write is lost looks at nothing and lands nothing (plant: the lost claim
  ignored → red); (f) the lip-sync's task wrote its row and stopped before landing: the resume's 23505 is the answer,
  0 more lipStart, attempt 1 (plant: 23505 a failure → red); (g) a newer task takes the run during the dub, (h) the run
  cancelled during the dub, (i) cancelled during a RESUMED dub: the old task stops after that pause, 0 more looks,
  nothing landed, the job kept — (g)-(i) red at 212de81 (plants: either rethrow removed → red).

## Not changed
- What the app's step route does (Vercel), the voice keys, the costs, Adam's Make her say / Her voice / Dubbing page.
