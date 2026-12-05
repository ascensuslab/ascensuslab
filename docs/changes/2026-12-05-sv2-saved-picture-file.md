# 2026-12-05 · SV2a · a saved carousel picture keeps its own file (server side)

**Status:** code committed (branch `ct-export`); the migration `supabase/2026-12-05-saved-picture-file.sql` is **NOT APPLIED**
(for Daniel). Until it is, nothing changes: no `file` is read, written or copied.

## The decision (Daniel, 2026-12-05)

A picture saved from a Trending carousel was remembered only by POSITION (`saved_items.item_id` + `media_index`). The
agency can re-send the post with fewer, more or reordered pictures (`trending_items.media`), so a save could silently show
another picture, or vanish from the list. Daniel: **"store the file itself"** — the save keeps its own stored copy.

## The design

- **Column:** `saved_items.file jsonb` (nullable): `{ url, poster_url?, key?, content_type?, src? }`, our storage only
  (`model.savedFileOf` refuses anything else — `isOwnStorageUrl`). Null = read by position, as before.
- **Probe:** `store.ts savedFileReady` — the same shape as `savedPicturesReady` (one probe per instance; true for good,
  false re-asked after a minute), asked only once `media_index` is there. Missing → every read / write is today's (the
  golden pins the unchanged read string).
- **Pin (when it is set):** `saveItems` → for every NEW picture pointer, `db.pin` → `pinPictures`, run after the answer
  (next/server `after()` through the store's `soon`, Next 16.2.10) — the save's answer is not slower. The copy is copy.ts's
  `copyMany` (the copier behind `/api/trending/copy`; its contract is unchanged): the post as the store answers it, so a
  picture the store already copied from exactly that address is an own-storage URL and passes through (no download); else
  the per-user key `uploads/{user}/trending/{post}/{n}-{sha1 of the source address without its query}.{ext}` with
  HEAD-and-reuse. The plain `{n}` key was not used: after a reorder it could answer another picture. Then `file` is written
  only where it is null (`update … is("file", null)`), so it is never cleared or replaced. A failure leaves `file` null and
  logs one warn line without query strings.
- **Read:** `dbSaved.saves` selects `file` (through `savedFileOf`); `groupSaves` gives a picture entry `file`
  (`SavedEntryFile { url, poster_url, kind }`, from its newest pointer that has one), and keeps it when the post no longer
  has that picture. An entry without a file behaves as before. The post's shared `item.media` is never rewritten.
- **Carry:** `moveItems` moves the row (the file goes with it); when the target already holds that picture without a
  file, the pointer kept takes the file before the other one goes. `unsave` is unchanged (the R2 object stays).
  **The Trash** copies whole rows (`to_jsonb(x)` in `trash_delete`, `jsonb_populate_record` in `trash_restore`, in both
  `2026-11-25-trash.sql` and `2026-12-05-trash-restore-keeps-what-failed.sql`), so `file` is carried with no change.
- **For the screens (SV2b):** `SavedEntry.file`, the types `SavedFile` / `SavedEntryFile` / `EntryMediaShown`, and the pure
  helper `entryMedia(entry)` → the pinned file, else `item.media[slide]`, else null.

## Not done (SV2b)

- The screens: `SavedPage` still filters an entry whose `item.media[slide]` is gone and draws `media[slide]`; it must read
  `entryMedia(entry)` (tile, lightbox, Download, Studio).
- A backfill of the picture saves made before (and of pins that failed): a one-off script over `file is null`.
- Applying the migration (Daniel).

## Checks

`npm run saved:golden` 259/259 (17 new `(s)` checks + 4 repins: the file probe and `file` in the reads), `tsc` 0, lint 0
errors, `wan:golden` 7/7, `ct:golden` green. Not verified: a real copy to R2 after a real save (needs the column applied
and a logged-in save).
