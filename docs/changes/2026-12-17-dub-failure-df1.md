# DF1 · Dubbing + Lip-sync: a failed dub says why, and a retryable one is sent once more (2026-12-17)

**Ask (Adam, via Bartolic's "fix this"):** "sometimes it doesn't work … so it never fails again". His Try 41 (Anna Lush,
0:17 reel, into American English, similarity 10, LatentSync) failed with ElevenLabs' words « The parent project failed, so
this language could not be dubbed. See the project for the underlying cause. »

**What the data says (production, read 12-17).** Of the 10 dubs of 12-17 01:33–01:51Z, two failed, both the SAME reel
(`uploads/…/1797471200450-49273b92.mov`, IMG_6372), 13 minutes apart, each about 20 s after its start (the project's
preparation, before any dubbing). The 8 others of the same batch, sent together, all dubbed. The failing file is like the
ones that worked: iPhone 17 Pro .mov, 2160×3840 H.264 30 fps, mono AAC 48 kHz, speech throughout (same loudness), the same
four metadata tracks, 97 MB (the others 116–154 MB). So it is that reel's content, not the file, the size, the load or the
settings. ElevenLabs keeps the real reason on the PROJECT (`GET /v1/dubbing/project/{id}` → `error {code, message,
retryable}`; the language's `code: project_failed` says only "read the project"), and the app never read it: the key is
a deploy-time secret. **Looked up on Bartolic's okay (12-17 02:27Z, a one-off read-only GitHub Action with the
secret, removed after):** both failed projects (`proj_3001ma0t8nnkey2tea4x91ce6vzr`, `proj_1001ma0v09v4eag91rnj84tyvkdy`)
say `source_content_flagged` — « The source media was flagged by content moderation, so it can't be dubbed. »,
`retryable: false`. They are the only failed dubbing projects on the workspace. So that reel can't be dubbed by
ElevenLabs; with this change the try says so, and it is not sent again.

**Change.**
- `lib/voiceEngine/dubV2.ts`: the language's error is read whole (`dubErrorOf`: code, message, retryable). A language that
  failed with `project_failed` makes one more read, of its project, and the try shows the project's reason: « Dub
  (ElevenLabs Dubbing v2): ElevenLabs couldn't prepare the reel: <ElevenLabs' message> » (`projectFailureOf`; the
  language's own words when the project gives none or can't be read). The server log keeps the project id, the code and
  retryable (`voice/engine dub: project … failed [code, retryable]: …`), since the step's row drops its job on failure.
- `lib/workflows/nodes/voice.ts` (worker): when ElevenLabs says `retryable: true` (« resubmitting the same input could
  succeed »), the dub is sent ONCE more as a new project (`DUB_AGAIN_MAX` = 1), the row marked `asking` first (VE7's rule:
  a task that stops there never sends a third); its job is kept with `again: 1`; if that fails too the words end « It was
  sent twice. ». `retryable: false` (the reel or the account is the cause) is never sent again. Cost: the second sending is
  a new ElevenLabs project, billed like a press of Generate again (a failed project is billed at creation too).
- `lib/voiceEngine/turn.ts`: a mark carries `again` (absent = the first sending).

**Not changed:** the lip-sync (the "Remove VEED from lip-sync" thread), the settings, the bar.

**Gates:** tsc 0, eslint 0 on the files, `voice-engine:golden` 57/57 (the real node, route and client against a faked
ElevenLabs; repin: the failed `languageLookOf` now also carries `code` and `retryable`), `dubbing:golden`, `wan:golden`
7/7, `npm run build` clean. Nothing real was generated. **Migration?** No. The worker's file changed: it deploys with the app.
