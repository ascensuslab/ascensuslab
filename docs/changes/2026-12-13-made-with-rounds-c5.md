# C5 · Made with: her runs in one round, her sheet reads side by side (2026-12-13)

**Why.** C4's Server-Timing split of `GET /api/characters/made-with` on www (`b-results/made-with-after.md`):
- The route spends ~250 ms on the server. Of that, **runs ~150 ms** is two serial rounds: the rows' runs, then
  their batches.
- **Sheet ~145 ms** is her stored list, then the marked runs, one after the other.
- After C1 + C2, a click's Made with read still ends 254-290 ms after the page's last JS
  (`b-results/character-page-after.md`). By the audit's rule (> ~100 ms), C5 came back.

**What** (server only; same answer):
- `lib/feedRunRows.ts` `runColsWithOwnedParent(cols)` = `${cols}, parent:parent_run_id(${cols}, user_id)`. This is
  G1's many-to-one embed through the FK column, plus the batch's owner.
- `lib/characterRowsServer.ts` `readRowRuns` reads in ONE round: each run comes with its batch embedded.
  - The service role has no RLS, so a batch is kept only when its `user_id` is the account's. That is what the second
    round's `.eq("user_id")` did. It is also kept only when its id is the one the run names. Its `user_id` is left out
    of the answer, and no run carries `parent`.
  - The answer is the same runs in the same shape: the rows' runs, then each batch named for the first time, once.
  - `started_by` missing gives the same 42703 fallback, with the embed kept.
  - If the embed is refused, that part is re-read without it, the later parts too, and the batches get main's second
    round.
- `lib/sheetBuildsServer.ts` `readSheetHidden` reads her stored list and the marked runs side by side (`Promise.all`).
  - The answer is the same: no character → null, any throw → null, a marker read that answers an error → her stored
    list alone.

**Pins.** `npm run characters:reads-golden` gives 27 (was 17).
- B is repinned: one read, not two.
- F compares the one round against main's `readRowRuns`, copied verbatim, on a fake service client that embeds the
  parent with its owner.
  - 10 cases: another account's batch, a batch gone, two levels, a batch the rows also name, another account's run,
    130 ids over two parts, 150 children of one batch.
  - Pinned for each case: the same runs (order and columns), the same `asked`, and the same runs store after
    `noteRuns` (G1's parity). The fallback gives the same.
  - Also pinned: reads per case, the exact columns, no `parent` or `user_id` in the answer, a mis-keyed batch left out,
    and the fallback's read sequence (also without `started_by`).
- `readSheetHidden` = main's on 10 cases × page and whole list. Both reads are out before either answers.
- 15 planted faults, all red.

**Real database** (read-only, the service key, the walk account; 150 and 600 of its rows):
- The one-round answer = main's two rounds: the same set of runs, the same `asked`, no `parent` or `user_id`.
- Main 758 ms → 392 ms, and 1,468 → 1,138 ms, from this container.
- 1,000 sampled child runs: 0 batches of another owner.
- PostgREST's row order inside one read differs between the two queries. Main never fixed it either.
