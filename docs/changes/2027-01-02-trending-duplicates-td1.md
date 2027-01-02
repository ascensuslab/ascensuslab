# TD1 · No more second copies of Trending files (2027-01-02)

**Why.** Bartolic wants Cloudflare near $10 a month. About 220 GB under `trending/` are second copies of files we already have
under `trends/`, and December made about 70 GB of new ones.

**The cause.** The agency writes each file into our bucket (`trends/…`) and into its own. For many profiles its feed gives the
Worker's address of its own copy (`…workers.dev/o/trends/…`). The copier passes a file through only when its address is on our
storage, so the first time such a Reel was shown, it was downloaded and stored again as `trending/<network>/<item>/<n>`.
Evidence: on December 31 at 16:33Z 12 copies of one profile appeared; our storage served none of those files at that time, the
Worker answers the same keys, and the bytes are the same.

**What changed.**
- `src/lib/trending/agencyFile.ts`: the Worker's `/o/trends/<key>` → our `trends/<key>`, when a HEAD finds it with the feed's
  size. `copy.ts` and `storeCopy.ts` then record our file and the agency's poster. Otherwise they copy as before.
- `src/lib/trending/duplicates.ts` + the task `trending-duplicates`, started by hand. It compares size and MD5 (a file uploaded
  in parts is read to get its MD5), re-points the items' `files` only with `{ apply: true }`, reads every table that can hold
  an address, and writes the list of copies nothing names any more to the private bucket. If a table can't be read, or the
  runs, the generations, the saves or the items are empty, it stops and lists nothing.

**It deletes nothing.** The order: the run without `apply`, its numbers read; the run with `apply`; a day later a fresh list;
then the files on that list go, on the owners' word (given 2026-12-31 and 2027-01-02).

**What stays.** Posters, highlights, avatars, copies used in a run or anywhere else, copies with no identical file.

**Checked.** `npm run trending:duplicates-golden` (26), `trending:store-golden` (286), `trending:mirror-golden` (115), types, lint,
the production build. The listing and comparison also ran against the real bucket with made-up items: 155 s and 600 MB of
memory for 790,000 files, 181 GB removable, and up to about 40 GB more that only the worker can compare (files sent in parts). Not checked before the merge:
the run on the real database, which only the worker can reach.

**Undo.** The re-pointed items keep where the file came from (`src`); until the copies are deleted, nothing is lost.

## TD1b · The follow-up (the same day)

**The first run, reading only** (24 minutes, 12 cents): 101,365 copies, 224.6 GB. Every one the items name came from the Worker's
address, and none differs from its file under `trends/`. 99,792 (220.4 GB) can go; about 380 stay because runs, pictures or copy
jobs name them, and the rest have no identical file.

**What was missing.** A run stores which Trending item its file came from ("made from this", the use badge, Done by itself). For a
file under `trends/` that is looked up in the item's `media`, by the file's path (`originalsServer.ts hitsOn`). These items' feed
names the Worker's address (`/o/trends/…`), so the look-up found nothing. Pictures and Reels opened from Trending carry their
item with them and were not affected; a file given by its address alone was. Now `/o/trends/<key>` counts as `trends/<key>`, as
`mediaIds.ts mediaIndexOf` already did. This is why the items are re-pointed only after this is live.

**Also:** the cleanup reads four old tables no code uses any more (`reviews`, `outfit_picks`, `agent_threads`, `agent_messages`), and
its progress lines show in the worker's log.

**Checked.** `originals-lookup:golden` 79 (one line repinned: the Worker's address was "none"), `originals:golden`,
`trending:duplicates-golden` 26, types, lint, the production build.
