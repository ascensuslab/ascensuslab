# Wave 4 · A4, A5, A7, A8 — Dubbing: one lay per dub, a deleted dub ends, no partial temp files, the v2 error read (2026-12-12)

**Found by:** the audit thread's read of e4e56fa..bcf60b2, findings 4, 5, 7, 8 (LIKELY), each reproduced here first.
The audit's ask: one PR for the four, one pin commit red on main, one fix commit per finding.
**Brief:** `/mnt/project-files/audit-1207/wave4-1212/brief.md` part A. A4, A7, A8 are Adam's agent's files
(`src/lib/dubbing/*`, DB1/DB2); A5 is ours (VE2, `src/lib/voiceEngine/dubV2.ts`). Behaviour only, no design change.

## What was true, and the fix
- **A4** `server.ts refreshDub`: two refreshes of one finished dub (a reload while the track was laid: the old request
  still runs on the server and the new page polls 1.5 s later; or a second tab) BOTH downloaded the FLAC, ran ffmpeg and
  uploaded the same key. Fix: a claim on the history entry (`lay: { until, token }`, written through the store's atomic
  `updateJson`: R2 If-Match, the local store per key). Only the holder lays; another poll answers "working" until the
  file is stored. A failed lay frees its own claim; a claim left by a killed function expires after 330 s (the route's
  300 s and a margin).
- **A5** `dubV2.ts languageLookOf` read a failed target's reason from `error.error`. ElevenLabs answers
  `DubbingError { code, message, retryable }` (OpenAPI `DubbingLanguageResponse.error`), so the reason was always lost
  ("ElevenLabs couldn't dub it."). Fix: read `error.message`. The old pin used the never-sent shape and is repinned.
- **A7** `media.ts`: `layDubbedTrack` left ffmpeg's partial output in the temp folder when ffmpeg failed or was killed
  (its 250 s timeout); a warm function keeps `/tmp`. `cutPart`'s `unlink` was not awaited. Fix: `into()` removes `out`
  before the error is thrown; the unlink is awaited.
- **A8** `refreshV2` / `refreshV1`: a dub deleted at ElevenLabs (404 on the project, its language target or a v1 dub)
  threw on every refresh, so the dub stayed "working" for good and the page polled it every 5 s. Fix: a 404 on those
  reads (`eleven.ts isElNotFound`) files it failed with `DUB_WORDS.gone`, and it is answered from the history after that.
  A 5xx, a timeout and a 404 on the signed FLAC download still throw (passing, polled again).
- **A8b** (the audit's read of PR 337, in the wave 4 group PR): a 404 right after the dub was made can be ElevenLabs
  not having the project readable yet. `notFoundOf`: a 404 files the dub as gone only once it is 2 minutes old
  (`DUB_GONE_AFTER_MS`, from its `created_at`; an unreadable age counts as old); younger, the refresh changes nothing,
  so it stays "working" and the page asks again. Pinned both sides in `dubbing-golden` A8 (a v2 and a v1 dub 30 s old
  stay working and are asked again; the same at 2 min 1 s = failed in words).

## Pins (commit 1, red on main)
`dubbing-golden` wave 4 block, 8 red on main: A4 (FsStore: two concurrent refreshes = one lay, the second "working" at
once, then done from the history; controls: a failed lay retried, an expired claim laid), A8 (a v2 project / language /
v1 dub 404 → failed in words, then not asked again; control: a 503 still throws), A7 (a real ffmpeg on a 10-minute tone,
SIGKILLed once it writes: thrown, no `dub-*` file left; cutPart's unlink awaited). `voice-engine-golden` A5: the
`{ code, message, retryable }` shape (repinned from `{ error }`), plus blank and null errors.

## Not changed
The Dubbing page, its words besides the new `gone` sentence, the routes, the store, the costs, the Voice engine's
flow. No migration. No stored file deleted.
