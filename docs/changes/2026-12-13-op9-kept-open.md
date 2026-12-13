# 2026-12-13 · OP9 (vi) · The Studio shows your recent tries at once when you open it again

Daniel's yes (03:48Z, the card "Show the Studio's recent tries at once when you open it again?"). The audit's five
conditions are below, with where each one is met.

**Why.** Measured on www ((iv), `audit-1207/wave3/walks/results-studio-open.md`): a press on the Studio link waits
297 ms for the open read, out of 444 ms to the first tile. The read's own work is small (gate ~2 ms, `studio_open`
~52 ms, ~10 ms more). The rest is the trip to the function in Frankfurt, and only the browser can skip that.

**What.** `src/components/studio/play/openKept.ts`:
- When the Studio is left (useSessions' cleanup), it reads the open answer again, the same GET. That answer is kept
  in memory and in sessionStorage, for this keeper (account + person) and the session that was open on leaving.
- The next visit takes it once and paints it: the session chips, the strip and the tries' states. The fresh read is
  made as before, and it replaces everything it covers (`openPrimed.refreshOpen`):
  - The strip takes its first page again (useStudioRuns' effect follows the epoch).
  - Every useTries puts the fresh states over the ids the fresh read covered (`peekFresh`, not taken, `freshOver`).
- The answer is read on leaving, not the one from the start of the visit. So the tries you made in that visit are in
  it, and the only things that can be one read old are what changed elsewhere.

**The conditions.**
1. **Per keeper + session, memory and sessionStorage, the hint's rules.**
   - The take happens once and clears the slot, whatever it holds. It needs the same keeper and the same kept session
     (null matches only null), an age of at most 10 minutes, and the shape check (`isKeptShape`).
   - Sign-out clears it (AccountMenu, beside the hint). A leave read that started before a sign-out keeps nothing.
   - A keeper of "me" or "" is never kept for, and a take as "me" drops nothing.
   - A leave read that lands while a new visit is open keeps nothing. A cleanup caused by a keeper change reads nothing
     (`whoNow`, set in a layout effect).
2. **The kept answer only paints, and the fresh read always runs and wins.**
   - The kept paint waits one task (`setTimeout 0`). A fresh answer already in hand, such as a document load's boot
     read, paints instead.
   - The fresh sessions replace the list, with no merge. A session picked while the kept answer showed stays open if
     the fresh answer lists it.
   - A fresh read that fails, or isn't in within 10 s, leaves nothing kept standing: the strip and the states read the
     database, and the usual "Sessions were not read" message shows. A late answer is ignored.
3. **Writes.**
   - Tile actions on a kept tile (delete, move, save, open) go to the server as today, and the server checks them.
   - A tile the fresh answer drops just goes.
   - Changes to the sessions themselves (add, rename, clear, delete, take tries out, "Only my sessions") wait until the
     fresh answer is in, and are then made on it.
4. **Pins.** `npm run studio-open-kept:golden` (95 checks) covers:
   - another keeper, another account, another session, null against an id;
   - the cap (at it, past it, from the future) and sign-out;
   - storage-only reads and memory-only reads, a bad shape, "me";
   - the leave read (failed, bad answer, sign-out meanwhile, a visit meanwhile, two visits, the time kept);
   - refreshOpen: the fresh page replaces the kept one even when it is empty; a failed fresh read clears everything;
     peek is not take; an old epoch sees nothing;
   - freshOver, and the wiring.
   I planted 35 breaks and all 35 turn it red.
5. **www.** The helper measures the first tile on a repeat press against today's 297 / 444 ms, at 1440 and 390.

**Local check** (the production build against the fake database, a 150 ms hold on each read, `wave3/vi/`). Times are
from the press to the first tile:

| visit | 1440 | 390 | after that |
|---|---|---|---|
| first press, nothing kept | 510 | 513 | – |
| repeat press, a try made elsewhere since | 69 (12 tiles) | 41 | 494 / 487: 13 tiles, the new one first |
| repeat press, nothing changed | 71 | 25 | – |
| repeat press, a try gone since | 70 (13 tiles) | 32 | 493 / 527: 12 tiles, the gone one gone |

Each visit makes one open GET at the press and one on leaving, with 0 non-GET requests. Console errors: 0, apart from
the harness's missing realtime socket. A document load of /studio with an answer kept paints once (836 / 779 ms): the
boot read was already in hand.

**Cost.** One more GET of /api/studio/open each time the Studio is left by a link: ~11 ms of database time, and 9.5 kB
gzipped. Leaving by a reload or by closing the tab reads nothing, and then nothing is painted next time.

**Not covered.** A Generate pressed in the ~0.3 s before the fresh answer is stamped with the kept open session. If
that session was deleted elsewhere in the meantime, the try is in History and not in the strip.
