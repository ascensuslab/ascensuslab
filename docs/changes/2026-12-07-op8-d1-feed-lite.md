# OP8 · D1 — the Feed reads its list lite (2026-12-07, overnight, Bartolic's go)

**What the person feels:** All generations (`/feed`) opens on a read of 18 kB on the wire instead of 148 kB (149 kB
instead of 585 kB unpacked, the admin account's newest 100 rows). The tiles are the same; the Lightbox reads the whole
row of what it shows.

## Where the bytes were
Production, the account's newest 100 Feed rows (Management API, read-only): params = 525 of 605 kB, and inside it a
model run's `run.sent` (207 kB) + `run.inputs` (201 kB) — the prompt and every picture URL sent to the provider, twice.
The tiles read four keys of them: the shape (`aspect_ratio`, `ratio`) and a video's `duration`
(`feedItems.ts arOf`, `jobsView.ts lengthOf`). The Lightbox's Made from (`listedSourcesOf` → `runMediaOf`) and Info
(`infoOf` → `settingRowsOf`) read the rest.

## What changed
- **A computed field** `public.params_lite(generations)` (supabase/op8-feed-params-lite-2026-12-07.sql, applied
  ~16:35Z, backup 12-07 01:22Z COMPLETED; SECURITY INVOKER, stable, execute for authenticated + service_role): the row's
  params with `run.inputs` cut to aspect_ratio / ratio / duration, `run.sent` to aspect_ratio / duration,
  `run.estimate` to its usd (`readRunParams` needs it), no top-level `atlasKey`, and `run.lite: true`. Any other row
  comes back as it is. PostgREST selects it as `params:params_lite`, so the row type does not change.
- **The Feed's three list reads** (the newest 100, the newer-only focus read, the older pages) ask for
  `LITE_ROW_COLUMNS` (`src/lib/jobs.ts`). `feedRead` falls back to the whole columns when the database has no
  `params_lite` (a fresh staging), so the code works with or without the SQL. Reads by id (the active poll, the swap
  heal) and Realtime stay whole.
- **Merging** (`jobs.ts mergeOnto`): a whole row replaces a lite one; a later lite read over a whole row of a FINISHED
  output keeps the whole params (they no longer change); a row in flight takes the lite one (its progress is in params).
- **The Lightbox** (`FeedNext`): when it opens or steps, the shown output's row and its two neighbours each side are
  read whole by id (`useJobsFeed whole`, ≤ 40 ids, one read out per id); Made from and Info fill in from it (≈ 6 kB).
- **PF-8:** the older-rows cursor also sends a plain `created_at <= cursor` beside the `.or(…)` keyset (the Feed's
  older page and `/api/characters/made-with`). EXPLAIN (analyze, buffers) as `authenticated`, cursor 3,000 rows down:
  shared buffers 3,598 → 814, 13.2 → 7.5 ms; the index condition now carries `created_at <=`.

## Proof
`npm run feed:lite-golden` (new): A the columns; B fixtures (a GPT edit run, a Wan video run, a swap, a run in flight)
draw the same tiles and the same Lightbox items but Made from / Info, whole vs lite; C the merge rules; D (read-only,
with a `.env.local`): the database's `params_lite` equals the golden's mirror on the account's newest 300 rows, and those
300 rows draw the same tiles (`feedItemsOf` + the character and the quick-save folder) and the same Lightbox items.
Local production build, admin: first read 17.8 kB transferred (live main: 148.4 kB); opening a tile read the row whole
(6.5 kB) and Info listed Model, Size, Quality, Moderation, Output format, Cost; 0 console errors.
Not proven without a paid call: nothing here calls a provider.
