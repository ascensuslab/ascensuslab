# 2026-12-12 · OP9 · A signed-in page's head leaves before the layout's second round of reads

**What.**
- `src/app/(app)/layout.tsx` still checks the session (getClaims, local since M1) and the profile with its kill switch
  before anything is sent. Both redirects stay real 307s.
- The rest of its reads (key states, ambient still, team seed, RV gate) moved into `AppData`, under
  `<Suspense fallback={null}>`. So the head (the 17 stylesheets, the page's scripts) and the root layout's boot reads
  (Studio, Library, History) leave after one read instead of two to three.
- The reads moved, unchanged, to `src/lib/shell/shellSeed.ts`. Each one is now bounded: `SHELL_READ_MS` = 3 s, then its
  fallback.

**Why the kill switch stays before the boundary.** Next renders the page segment in parallel with the layout and streams
its payload as soon as it is ready. A redirect thrown after the flush would come after the page's own data. The local
harness showed this with the Studio page's props in a locked document. Before the flush, nothing of the page leaves:
a 307 is answered and the browser follows it.

**Proof (local harness: `next build` + `next start` against a fake Supabase, every REST answer held 300 ms;
audit-1207/wave3/flush/).**

| case | main (before) | this change (after) |
|---|---|---|
| /studio first byte | 625–634 ms | **318–324 ms** |
| /studio shell + page | 626–634 ms | 621–628 ms (same) |
| locked account (the layout's read) | 307 → /login?error=deactivated | the same 307; 0 names, team or key names in it |
| signed out | 307 → /login | the same |
| /runs (a page's quick redirect) | 307 → /history | the same |
| /playground?run= (a page's redirect after a read) | 200 + meta refresh (already streamed) | the same |
| every read fails (500) | 200, the fallbacks | the same, first byte at 324 ms |
| every read hangs | never answers (> 120 s) | first byte 3.0 s, done 6.0 s, the fallbacks |

The filmstrips (Chromium 1440, 20 Mbps, cache off) show the same sequence in both builds, earlier after the change:
- a cold /studio: the empty ground (809 → 445 ms), then the shell with an empty page area (842 → 762), then the Studio
  (1309 → 1095);
- Feed → Playground (a client navigation): the top bar is in every frame of both builds (nav-frames.txt).

The same harness found one thing that was already there before this change: a 307's body (Next's error document)
carries the page segment's payload. Browsers do not show it. For the Studio, that payload is the public model list.

**Expected on www.** The layout's second step is 1–2 reads from fra1 (23–58 ms each, results-263.md), so the head and the
boot reads leave about 25–100 ms sooner on every signed-in document load. A warm cache gains less: the shell still paints
when the reads answer.

**Pins.** `shell-seed` golden 13 (new, `npm run shell-seed:golden`):
- a value, a rejection and no answer through `within`;
- every reader with a fake fetch that answers, says deactivated, throws, answers 500, or hangs: always the fallbacks,
  never a throw, a hang ended at the deadline;
- the layout's order: claims → no-user 307 → profile → deactivated 307 → the boundary → AppData's reads → AppShell, and
  the profile read never inside AppData.

Plants red: the team read unbounded, the profile read unbounded, the kill switch moved inside the boundary, `within`
passing a rejection on (a crash), a 30 s deadline.

Repinned: `feed-light` B's display list names shellSeed.ts instead of the layout (the ambient still's code moved).
