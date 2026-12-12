# 2026-12-12 · OP9 · The shell is in the first flush again: no Suspense boundary around the (app) layout's reads

**What.** The (app) layout renders `AppData` (keys, ambient, team, RV gate, agency seat) without the Suspense boundary
#341 put around it. The order is unchanged:
1. claims;
2. the no-user 307;
3. the profile (bounded) and the kill switch;
4. the rest together (each bounded, `shellSeed.SHELL_READ_MS`);
5. the shell.

The whole document leaves in one piece, as before #341. The bounded reads, `shellSeed.ts` and its golden stay.

**Why.** The helper's www walk on 5763248 (walks/results-341.md) found that React 19.2.4's server runtime handles a
document with a pending boundary at the first flush in two steps:
1. It writes `requestAnimationFrame(function(){$RT=performance.now()})` (react-dom-server, `shellTimeRuntimeScript`).
2. When the boundary arrives, `$RC` holds its reveal until `$RT + 300 ms`. This is React's batching of reveals, and it
   applies to every streamed boundary.

Our boundary held the whole shell and the page, so on a warm reload (cached assets, an early first frame) the top bar
painted about 0.25 s later than before #341. Cold loads were held on 4 of 9.

| warm reload of /studio, top bar painted (ms from navigation start; harness, reads 50 ms) | first byte | top bar |
|---|---|---|
| before #341 (main f01011e) | 123–133 | 143–162 |
| #341 (the boundary) | 67–75 | **390–412** |
| #341 with `$RT` kept undefined (React's hold off) | 67–75 | 149–172 |
| this change (no boundary) | 123–135 | 144–201 |

On www the helper measured the top bar at 472–530 ms after the first byte with the hold, against 219–261 without it.

Defeating the hold instead (keeping `$RT` undefined) would rely on React's internal global. It also buys nothing on
the warm reload's top bar (149–172 vs 144–201). The only gain is that the head and the boot read start one read step
sooner on a cold load. Not taken.

**What #341 gave that this keeps.** Every read is bounded, so a hung read no longer means no answer at all. Harness:
- a hang: first byte at 6.0 s, both steps at their 3 s deadline (main before #341: none in 120 s);
- 500s: the fallbacks;
- locked: the same 307, with 0 account-name hits.

What goes: the head leaving one read step early (25–60 ms on www). Getting it back without a boundary means doing
both steps in one read, the SQL function in audit-1207/wave3/shell-fn/write-up.md. With the boundary gone, that
function's gain shows on screen again, and it stays his decision.

**Pins.** `shell-seed` 13/13: the layout has no Suspense (code lines only), and the order is claims → 307 → profile →
the deactivated 307 → AppData's reads → AppShell. Plant red: the boundary put back.

Harness proof: proof-noboundary.json in audit-1207/wave3/flush/ (reads held 300 ms):
- first byte 629–637 ms with the document in one piece (#341: 318–330 first byte, shell in a later chunk; main 625–634);
- locked 307 and signed-out 307;
- failing: the fallbacks;
- hang: 6.0 s.
