# 2026-12-07 · OP5a · Voice lines have a daily cap per person, and a made line is never lost (VE-3 + VE-9)

**Ask.** The 12-07 audit (VE-3, VE-9), overnight brief section A3, on Bartolic's overnight word of 12-07. Nothing paid
was called to build or prove this.

**What was wrong.** `sayForCharacter` (`src/lib/voice/sayServer.ts`) counted nothing before `say()` (the Claude-gateway
rewrite + ElevenLabs + the mix, on the agency's keys), and the history write came after the audio: a failed write threw
→ the route answered 500 and the paid line was orphaned (its MP3 stored, nowhere in the list, not shown).

**What it does now.**
- **The cap, before any paid call.** The account's history (`index.json`) is read once (strict: an outage throws, it is
  never taken as "none made") and `voiceCapRefusal` (`src/lib/voice/history.ts`, pure) refuses with **429
  `voice_daily_cap`** and a sentence ("You made 50 voice lines in the last 24 hours — the daily limit is 50. Nothing
  was made or paid; try again later.") when this person's lines (`by` = the session's actor) in the last 24 h reach the
  cap. The check sits after the character read and before the agency listing and the engine.
- **Default 50 lines per person per 24 h**, env name `VOICE_DAILY_LINES` (a whole number ≥ 1; not set tonight).
  Chosen from the data, read-only 12-07: one account holds a voice history (9 lines since 12-05); the busiest
  person-day so far is 9 lines / 729 characters → 5× = 45, rounded up to 50. A line is already capped in length by the
  body check (`VOICE_MAX_CHARS`), so lines (not characters) are counted.
- **Countable from what is kept.** The history keeps the last 200 lines per ACCOUNT (`VOICE_HISTORY_MAX`, unchanged).
  So a count can be trusted, a second rule holds the account at 200 lines per 24 h: when the history is full and its
  oldest kept line is under 24 h old, every person is refused ("This account made 200 voice lines in the last 24
  hours…"). While that rule holds, every line of the last 24 h is still kept, so the per-person count is exact.
- **A made line is never lost.** After the audio exists the history write is tried 3 times (200 / 400 ms apart); if it
  still fails, the line is answered anyway with the warning "Her line was made, but it couldn't be added to the voice
  history — keep this one from here." and each failure is logged with the line id.

**Known limit (the audit's read, not fixed tonight).** The count is read before the paid call and written after it, so
K requests sent at the same instant can all pass together (cap + K − 1 lines): a loop is stopped, a burst is not.
Behind the RealVoice preview gate that is acceptable.

**What the Studio does when the cap refuses her voice on a video Generate** (read from the code):
`StudioPlay`'s generate calls `herVoice.prepare()` BEFORE any video run; `prepare` posts `/api/voice/say`, and on the
429 `sayLine` (apiCall) throws the route's sentence, `prepare` catches it, shows it in the Her voice control
(`setError`) and returns null, and the generate returns: **no video run is sent, nothing paid, the words shown**. The
video is never sent without her voice silently. RealVoice's own panel shows the same sentence (apiCall's error text).

**Proof without paying.** `voice:golden` (new block, the engine `say` and the agency listing injected as stubs, fetch
stubbed to throw, a real local store): the cap's env reading; per-person counting over 24 h; the full-history rule;
under the cap (2) two lines made and both in the history; at the cap 429 `voice_daily_cap` with the words and **the
engine stub NOT called**; a history write that throws 3 times still answers the line with the warning; no network.
On main 3a6870c the block stops at its first check (`voiceDailyLines` does not exist). `voice:golden`'s one failure
(the never-ending command's child process outliving the SIGKILL in this container) fails identically on main.
`her-voice-golden` all passed (unchanged).
What could NOT be proven without a paid call: nothing on the refusal side (it comes before every paid call); a real
R2 outage on the history write is simulated, not observed.

**Gates.** tsc 0 · eslint 0 on the changed files · `wan:golden` 7/7 · goldens vs a clean main worktree: identical except
`voice-golden`'s failing lines, which are the same; `clean-batch-golden` ran 5 extra live-read checks only where a
production `.env.local` was present (environment, not this change) · `next build` clean, no Turbopack warnings. No page
changed (server only); the Studio path was read, not walked (walking it would press a paid Generate).

**Files.** `src/lib/voice/history.ts`, `src/lib/voice/sayServer.ts`, `scripts/voice-golden.mts`.

**Migration?** None.
