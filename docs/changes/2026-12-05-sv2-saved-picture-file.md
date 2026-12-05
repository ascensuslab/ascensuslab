# 2026-12-05 · SV2a · a saved carousel picture keeps its own file (server side)

**Status:** code committed (branch `ct-export`); the migration `supabase/2026-12-05-saved-picture-file.sql` is **APPLIED**
(by Daniel, 2026-12-05). Before it was, nothing changed: no `file` was read, written or copied.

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

## SV2b · the screens and the backfill

- **The one reading:** `src/lib/saved/pinned.ts` — `pinnedOf(entry)` (a picture entry's own file, own storage only, else
  null) and `pinnedByPicture(rows)` (address `<id>#<n>` → the newest pointer's file). Without a file every caller does
  exactly what it did before (same URLs, same calls).
- **Saved tab** (`SavedPage.tsx`): `EntryRow.file`; `savedPick`, the tile (`entryMedia(r)`), the lightbox and Compare
  filters read `entryMedia`, so a pinned picture whose post lost it stays; the lightbox item = `lbItemsOfEntry(real,
  r.slide, undefined, r.file)` (the file on the stage, thumb and Download; `post.index` the picture saved; its size only
  when media[slide] is the same kind); Download original (tile, lightbox, Compare) → `downloadUrl(file.url)`, no copy call.
- **The set's zip** (`/api/export/zip` → `exportEntries.savedEntries(wants, items, pinned)`): a picture asked alone with
  a file → that file; read only when both probes are true.
- **The Studio's Saved source** (`SourcePane` → `dropOfEntry`): `TrendingDrop.file`; `bringTrending` brings it as it is
  (no `/api/trending/copy`; a video longer than the place's cut is trimmed from the file), cache key `file|<url>|…`.
- **Left by position on purpose:** Trending's own tiles (the live post), the OG1 use badges (runs are counted by the
  post's place), Do manually (opens the whole post), `run/clipSources.ts` (pictures are not clip sources).
- **Backfill:** `scripts/saved-pin-backfill.mts` — `npm run saved:pin-backfill` (dry-run: per account, pointers with no
  file / readable at their place; writes nothing) · `npm run saved:pin-backfill -- --apply [--limit N] [--account <uuid>]`
  (Fable, after the migration: `pinPictures` + `copySavedPicture`, 4 at a time; pinned / already pinned / position gone /
  failed; re-runnable). Column missing → one line, exit 0 (the dry-run against production today says exactly that). It pins
  the picture at that position TODAY: a post re-ordered before the run cannot be recovered.
- **Checks:** `npm run saved:golden` 271/271 (12 new `(t)` checks + 4 repins in `(m)`: the row's type, the tile's media,
  the lightbox call, the lightbox Download). Not verified: a logged-in walk with a real pinned file, the zip and the Studio
  bring-over against production data, `--apply` (needs the column).

## SV2c · a pinned picture is the save's OWN copy

- **The finding (production, 2026-12-05):** `copySavedPicture` let a picture already on our storage pass through, so a
  real save pinned the AGENCY's own object, e.g. `trends/profiles/instagram_<handle>/posts/<shortcode>_3.jpg`. That key
  is named by the picture's POSITION and belongs to the agency's namespace: its CRM writes it with a plain PUT (no exists
  check), re-writes position keys when a profile is purged and imported again, and a purge may delete the objects. The
  save did not own its file — against "store the file itself".
- **The rule:** a source on our storage passes through ONLY when it is this user's own pin
  (`uploads/{user}/trending/{post}/{n}-{10 hex}.{ext}` — `isOwnPinKey`). Anything else (`trends/…`, `trending/…`, any
  other key) → `store.ts copyStoredPicture`: HEAD of the source (gone → the pin fails, `file` stays null), the key
  `savedPictureKey(…, version)` = the same shape, hashed with the source's address + `#` + its ETag (else
  `<size>-<last-modified>`; `storedVersionOf`) so a reused key always means the same bytes; HEAD-and-reuse there, else a
  server-side copy (`r2.ts copyInR2`, S3 CopyObject inside the bucket, `CopySourceIfMatch` = that ETag, immutable). A
  remote source keeps today's path and key (copyMany, its contract unchanged). A video: the source's poster object
  (`poster_url` if ours, else `<key>.poster.jpg`) copied to `<new key>.poster.jpg`; none there → no `poster_url` (no
  ffmpeg in the pin; the screens' poster fallback applies). `file.src` = the address copied from (no query), `file.key`
  = the new key. Nothing is written, overwritten or deleted under `trends/` or `trending/`.
- **The repin:** `npm run saved:pin-backfill -- --repin-shared [--apply] [--limit N] [--account <uuid>]` — rows whose
  `file` key / url sits under `trends/` or `trending/` (`isSharedSavedFile`). Dry-run (default): the count per account.
  `--apply`: each copied from THAT file's own address (`repinSharedFile` → `copyStoredPicture`, not the post's place
  today), then its `file` REPLACED by `replaceSharedFile` — the one sanctioned replacement, only while the row still
  holds exactly that file and only by an own, non-shared file; `setFile` stays "only where null". Prints repinned /
  moved meanwhile / failed. Limit: a shared key the agency already re-wrote holds ITS picture now — copied as it is.
  The plain `--apply` backfill now also goes through the new rule ("pinned" = an own copy).
- **Checks:** `npm run saved:golden` 279/279 (8 new `(u)` checks + 1 repinned `(s)`: the copier over `trending/…`).
  Not verified: a real CopyObject on R2 (CopySourceIfMatch, MetadataDirective REPLACE), the repin against production.
