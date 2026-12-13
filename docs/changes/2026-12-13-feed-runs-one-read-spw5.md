# SP-W5 15 · All generations: the runs in one read (names and Kept tags sooner) + Saved's list read timed (2026-12-13)

**Why.** Measured on www (c8176da, cold loads): All generations draws its pictures when the generations read ends, then
makes three Supabase trips in a row (~230 ms each from a walk): the runs the rows name, the batches those runs name
(useFeedRuns round 2), the Clean outfit facts (useCleanKept). The grid's text (names, batch rows) landed ~520-550 ms
after the pictures, the Kept tags ~750-800 ms. Saved's GET /api/saved/items?limit=60 waits 450-600 ms on the server and
nothing says where. Plan: `/mnt/project-files/audit-1207/wave4-1212/b-results/feed-saved-plan.md` (G1+G2, S1; the
audit's six conditions).

**What.**
- `lib/feedRunRows.ts` `runColsWithBatch(cols)`: the runs' columns + `status, kept:outputs->clean->kept` + the batch
  embedded, `parent:parent_run_id(cols)` — PostgREST's many-to-one through the FK column. Checked on the database
  (read only, the walk account's own first page): `workflow_runs!parent_run_id(…)` names the OTHER direction on this
  self-reference (the children, an array), `!workflow_runs_parent_run_id_fkey` is refused (PGRST200); the column
  form answers the parent row or null, and the store it leaves equals the two rounds' (91 runs, field for field).
- `useFeedRuns.readRuns`: one read per part with the embed. A batch named for the first time is asked and kept from
  the embed (null = not visible: asked, unnamed, as the empty second round left it); one already asked is not touched;
  two levels only, as before. A refused embed → that part again plain and the second round, for the page's life; the
  42703 started_by fallback keeps the embed.
- `useCleanKept.noteCleanFacts`: the runs read lays done runs whose `kept` names a try (keptStepOf) into the Kept store;
  a run going, failed, or done before OC2 (its tag reads outputs->>image) is read and polled as before.
- Saved (S1, measure only): GET /api/saved/items answers Server-Timing (`lib/saved/timing.ts`: gate, folders, shown,
  saves, items, own, names, people, list, json, bytes, n); the store's reads timed through a Proxy (`timedSavedDb`),
  the body the same JSON, stringified once.

**Bytes (the embed repeats a batch once per child).** The walk account's real first page: today 25,455 + 275 B raw
(3,305 + 210 gz) in two reads → 30,090 B raw / 3,472 gz in one. The biggest batch in the database (100 children of
one parent): 27,498 → 57,303 B raw, 2,434 → 2,947 B gz. The embedded columns are the light ones the store already
reads (name = definition->>name, three input URLs, ~270-330 B), never the definition.

**Pins.** `feed:ui-golden` (sp15), 7 checks: parity with main's two rounds, verbatim in the golden (every run's info and
every id asked) over 8 cases × both paths (embed, refused embed); one read per part; started_by missing; the Kept
store's seeding (done + kept 1 / 2 only) and its guards; the wiring (runColsWithBatch, never `workflow_runs!`, the Kept
hook still polls every run not ended). `saved:golden` (sp15), 4 checks: the same answer through timedSavedDb, parts
timed, a throwing read keeps no time, the route's header and body. Repins: feed-ui (wd) the columns now chosen in
readPart; team D the body stringified once. Plants 14/15 red (the green one is equivalent: keptStepOf already needs
"done").
