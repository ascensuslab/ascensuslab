# 2026-12-07 · OP5b · The Content Tracker marks have one poller

**Why (audit CT-2, the browser half; Bartolic's overnight word of 12-07 15:32Z).** Two pollers asked the same files every
4 s: `useCtStatus` (each instance: the moving files on screen) and the module-level `watchSent` (the files a send just
queued), both emitting into the same marks; neither stopped in a hidden tab; and each answer built a new Map, so every
marked tile re-rendered on every poll answer even when nothing changed.

**What changed** (`src/components/ctExport/useCtStatus.ts`)
- `watchSent` is the page's ONLY poller. `useCtStatus` has no timer: it reads its tiles once (new tiles, after a send),
  hands the files still moving to the watch with the new `watchQuiet` (polled on the same schedule, settled with no
  toast; a file a send is watching keeps its own entry and toast) and listens on the bus.
- A hidden tab polls nothing: the watch schedules no timer while `document.visibilityState` is hidden; its existing
  tab-return hook polls once when the tab comes back.
- `mergedCtStates` (pure): the same Map when an answer changes nothing → the marks keep their identity.
- The server half (the Lab's own export table: NE-2, NE-3, NE-8) is a redesign: not tonight.

**Proof:** `ct:golden` (w): the same answer → the same Map; a hidden tab → 0 polls in 4.4 s (main: one at 4 s), one at
once on return; a quiet file rides the sent file's poll and settles without a toast; the sent one gets its one toast and
the next poll asks only what is left; the hook has no timer. tsc 0 · eslint 0 · build clean · goldens as on main.
Note: the admin account is off the Content Tracker gate, so the walk sees no marks (the poll path is proven by the golden).

**Migration?** None.

**After the read (audit):** the watch ends after its budget (≈ 22 min); files still moving then froze until a reload.
Now, while files on screen are moving, a tab return hands them to the watch again with `{ now: true }` (one poll at
once; files the watch still holds are skipped, so a live watch is not polled twice). Golden w6 (fails on the earlier
head: no poll at the return). Left as is: quiet files stay watched (bounded, ≤ 22 min) after their page unmounts —
dropping them on unmount could drop another mounted page's file that shares the id.
