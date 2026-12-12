# 2026-12-12 · OP11 · History's first pass no longer waits for the Realtime channel's user check

**What.** When the document's early read is waiting (`hasHistoryEarly`, a look that clears nothing: an answer started
under 10 s ago and not taken), `useHistoryRuns` asks its first pass at mount. Before, the first pass was the channel's
`afterSubscribe`, which runs only after `cachedUser()` (`/auth/v1/user`). The channel's own pass is then a **live**
re-read, once: the runs and the bar rows, and only the moving runs' children and outputs. A later (re)subscribe is a full
read, as always. Without an early read (a client navigation), nothing changes.

**Why.** After PR 332 the read left with the HTML on www and answered at 0.81 to 1.45 s, but the rows did not come
sooner (median 1.77 s against 1.78 s). The first pass was still waiting for `/auth/v1/user`, which starts after the
scripts and ended 0.2 to 0.5 s after the answer (`audit-1207/wave3/op11-early/www-1212.md`). The live pass on subscribe
also reads again what moved between the snapshot and the subscribe. Before, that waited for the 10 s poll.

**Cost.** One live re-read per cold open: direct reads of the top-level runs and the bar rows, and none of the route.
There is no second route read.

**Proof** (the real hook in Chromium, `op11-early/run3.cjs`, the channel's user check made to take 600 ms):
- With an early read waiting, the first rows came at 79 ms and there were 0 route GETs. One live pass ran at the subscribe. A run shown running in the snapshot, which finished inside the window, showed as finished at 673 ms.
- With no early read, the first rows came at 679 ms, after the check, with 1 route GET.
- Plants:
  - "The channel's pass always full" gave a second route GET.
  - "No mount pass" put the first rows back at 676 ms, and the finished run stayed shown as running.

**Pins** (`history-ui` EB7):
- `hasHistoryEarly` is true only for a fresh, untaken read, and the look clears nothing.
- The mount effect comes ahead of the channel.
- The channel's pass is live once, then full.

Plants red:
- the channel's pass always full
- the flag never reset
- no mount pass
- the look clearing the read
- the look ignoring the mark
- the look ignoring the age

**Left.** The first pass still waits for the characters (`fetchCharacters`, `/api/characters`). That read starts after the scripts and ends at about the same time as the user check. Starting it from the boot is the next step, and it is a change to a shared file.
