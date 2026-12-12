# 2026-12-12 · OP9 (iii) · The tries' states in two reads, not three

**What.** `readTryViews` (src/components/blueprints/triesView.ts) is used by both the Studio's open read on the server
and useTries in the browser. It now makes two reads:
- the runs;
- ONE generations read, `or(run_id.in.(ids), id.in.(uuid-shaped ids))`.

`splitTryRows` splits that one read back into the two lists the old reads gave:
- a run's rows: `run_id ∈ ids`, compared exactly, as the text column does;
- the tries that are a row of their own: `id ∈ ids`, in any case, as the uuid column does, with only the four columns
  that read carried.

A row can be in both lists. `tryViewsOf` is unchanged.

A database without `generations.run_id` keeps the three reads, as before.

**Why.** On www, the states part of /api/studio/open takes 89–182 ms with three reads in parallel, against 39–76 ms for a
single read (results-341-347.md). The database time of each read is 1–4 ms (wave3/shell-fn/open-explain-1212.txt), so
the cost is the extra request. The folded SQL runs in 1.3–1.4 ms (+4 ms planning) as a BitmapOr over the two indexes.

**One difference, on purpose.** Only uuid-shaped ids go into the `id.in` part. Any other value fails the whole read on
the uuid column; PostgREST answers 22P02, checked. Before, such an id failed only the own rows' read, whose error was
ignored, so own came back empty for every id. Now the uuid-shaped ones are still read. With only real ids, as the
Studio sends, the answer is the same.

**Pins** (`studio-open` 76, `tries-view` 11):
- Parity: one fixture holds a step row before its result, another account's row with my run id, a failed run with no
  row, a running run, an own row, and a collision (a requested id that is also a generation whose run_id is another
  requested id). The answer equals `tryViewsOf` over the three old reads, computed from the same tables.
- Two reads, both scoped to the account.
- The id part leaves out a local id.
- A run with no generations still answers.
- splitTryRows keeps a row in both lists, matches the id in any case and the run_id exactly.

Plants red:
- the account scope dropped;
- own matched by run_id;
- no uuid filter;
- own keeping run_id/final;
- the id compared exactly.

The or() syntax was checked against the live REST API with the public key. It parses (the anon role then has no grant,
42501), and a non-uuid in the id part answers 22P02.
