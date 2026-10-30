# The nightly database backup (E0, 2026-10-12)

**Why:** the Supabase org is on the Free plan — no backups, no PITR. Daniel decided a nightly dump, not a paid plan
(docs/HAIRLINE_PLAN.md D12), and it lands before the first Hairline migration. Pro plans come at the commercial step.

## What runs when
- **Vercel Cron**, `30 3 * * *` (03:30 UTC daily) → `GET /api/cron/backup` (`vercel.json`; Hobby allows two daily
  crons — the other is `/api/cron/reconcile` at 04:00). Vercel sends `Authorization: Bearer $CRON_SECRET`; the route
  checks it with `authorizedCron` (`src/lib/cronAuth.ts`, shared with reconcile) and answers 401 otherwise. The
  middleware lets `/api/cron/*` through without a session.
- The route (`src/app/api/cron/backup/route.ts`, `maxDuration = 300`) calls `runBackup` (`src/lib/backup.ts`):
  for each table in `BACKUP_TABLES`, largest first, read every row with the service role (`select *`, ordered by the
  primary key, keyset pages of 1,000 — PostgREST's max-rows), write it as JSON Lines, gzip, put. **Reads only on
  the database.**
- Smaller pages where rows are heavy (2026-10-30, a `BACKUP_TABLES` entry's own `pageSize`): `workflow_runs` 100, `workflow_steps` 250 — a 1,000-row page of `workflow_runs` (big jsonb) hit the role's **statement timeout** (`skipped` that night), not the time box; the rows and their order are the same at any page size.
- Run it by hand (same thing the cron does):
  `curl -s -H "Authorization: Bearer $CRON_SECRET" https://www.realstagram.ai/api/cron/backup`
  → `{ date, tables, rows, bytes, gz_bytes, partial, skipped?, pruned }`. Running twice on one day overwrites that
  day's folder.

## Where it lands
The **private** bucket `realstagram-internal` (`R2_BACKUP_BUCKET`, default `realstagram-internal` — never `R2_BUCKET`,
which is public at storage.realstagram.ai). Same R2 key as the app.

```
backups/<YYYY-MM-DD>/auth_users.jsonl.gz   the auth users, first, application/gzip
backups/<YYYY-MM-DD>/<table>.jsonl.gz     one per table, application/gzip
backups/<YYYY-MM-DD>/manifest.json        written last, application/json
```
The date is the UTC day the run started. A `.jsonl.gz` gunzips to one `JSON.stringify(row)` per line (`\n`-joined,
no trailing newline, empty for an empty table), rows in primary-key order, columns in the table's order — values as
PostgREST returns them (timestamps as ISO strings, jsonb as JSON, numeric as numbers).

### The tables
`generations, bulk_items, workflow_steps, workflow_runs, carousel_slides, carousels, wardrobe_items, bulk_batches,
workflows, character_assets, api_tokens, profiles, characters, provider_keys, templates, workflow_presets,
credit_transactions, app_settings, credit_packs` — ordered by `id`, except `app_settings` (by `key`).
`_backup_profiles_pre_rescale` is skipped. **A new table must be added to `BACKUP_TABLES`** — nothing else is dumped.
Plus **`auth_users`**, dumped first (see "Auth users" below). Not covered: the rest of the `auth` schema
(identities, sessions, refresh tokens, password hashes — on purpose) and `storage`. The media themselves are in R2.
`provider_keys.key_ciphertext` (`atlas_keys` before phase-bs — PK1, 2026-10-30) and `api_tokens.token_hash` are in the dump as stored (encrypted / hashed) — the bucket
is private; keep downloaded files off shared places.

## The manifest
```json
{
  "date": "2026-10-12",
  "startedAt": "2026-10-12T03:30:00.412Z",
  "finishedAt": "2026-10-12T03:30:21.950Z",
  "partial": false,
  "skipped": [],
  "tables": [{ "name": "generations", "rows": 1234, "bytes": 5678901, "gz_bytes": 890123, "key": "backups/2026-10-12/generations.jsonl.gz" }]
}
```
`bytes` = the raw JSON Lines, `gz_bytes` = what is stored. `skipped` = `[{ name, reason }]`.

## The time box
No page is read after `maxDuration − 20 s` (the 20 s cover the put of the table in hand, the manifest and the
prune). A table that passes the deadline mid-dump is **not** written (never half a table), and every table after it
is skipped too; a read or write error skips only that table. Any skip → `partial: true` with the names, in the
manifest and in the answer; each table logs one line (`[backup] <table> rows=… bytes=… gz=… <ms>`), a skip logs
`[backup] <table> skipped: <reason>` (Vercel → the project's logs).

## The prune (14 days)
After a **complete** run only, every object under `backups/<date>/` whose date is more than 14 days before today is
deleted (today 2026-10-12 → `2026-09-28` stays, `2026-09-27` goes: today and the 14 days before are kept). It lists
`backups/` only and touches only dated folders there — never another prefix, never the public bucket
(`deleteKeys` refuses it: originals are sacred). A partial or failing night never prunes, so a run of bad nights
cannot empty the bucket of good dumps; the bucket just grows until a night completes.

## Auth users
`auth.users` is not a public table, so the run reads it through the admin API (`auth.admin.listUsers`, pages of 1,000)
and keeps ONLY `id, email, created_at, last_sign_in_at, email_confirmed_at, app_metadata, user_metadata` per user —
never tokens, never password hashes, never identities' provider tokens. It is the first object of the night
(`auth_users.jsonl.gz`), an `auth_users` entry in the manifest's `tables` and the answer's counts, with the same time
box and skip rules as a table. **Auth users are restored through the Supabase dashboard or `auth.admin.createUser`
with the same ids** (`id`, `email`, `email_confirm: true`, the two metadata objects; the user then sets a new password
or signs in by link). `restore-table.mts` refuses `auth_users` and says so. Re-creating a user fires
`on_auth_user_created`, which makes a fresh `profiles` row — restoring `profiles` next overwrites it with the dumped one.

## Restore one table
1. Download the file from the bucket (the Cloudflare dashboard › R2 › `realstagram-internal` › `backups/<date>/`,
   or any S3 client with the app's R2 key), e.g. `characters.jsonl.gz`. Read `manifest.json` first: `partial` and the
   row count.
2. Dry run (reads the file only, no database):
   `npx tsx scripts/restore-table.mts characters.jsonl.gz characters`
   → the row count, the first row's keys (names only) and the upsert it would do.
3. Upsert (Daniel's word; agents never run it):
   `npx tsx scripts/restore-table.mts characters.jsonl.gz characters --go`
   → pages of 500 with the service role (`NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` from the
   environment or `.env.local`), `onConflict` the table's primary key (`id`; `key` for `app_settings`). Rows in the file
   overwrite the rows with the same key; rows not in the file stay; nothing is deleted. To get back to the file
   exactly, delete the extra rows by hand first.
- Several tables: foreign keys refuse a row whose parent is missing (every `user_id` → `auth.users`). An order that
  satisfies every reference in `supabase/` (checked 2026-10-12): the auth users (above, same ids) → `profiles` → `templates` → `wardrobe_items` →
  `characters` → `character_assets` → `bulk_batches` → `provider_keys` (a dump from before phase-bs: `atlas_keys`) → `generations` → `bulk_items` → `carousels` →
  `carousel_slides` → `workflows` → `workflow_presets` → `workflow_runs` → `workflow_steps`; the rest any time.
  `workflow_runs.parent_run_id` points into its own table: a page that stops on it goes through on a second run
  (the upsert is idempotent — a re-run only rewrites the same rows).
- No trigger fires on the public tables (the only one in `supabase/` is `on_auth_user_created` on `auth.users`, which
  makes a fresh `profiles` row): upserting `credit_transactions` or `profiles` re-runs no credit logic, and restoring
  `profiles` after re-creating a user overwrites the fresh row with the dumped one.

## Code
`src/lib/backup.ts` (BACKUP_TABLES, dumpTable, dumpAuthUsers, gzip, backupManifest, prunePlan, runBackup) · `src/lib/r2.ts`
(R2_BACKUP_BUCKET, putBytesToBucket, listKeys, deleteKeys) · `src/lib/cronAuth.ts` · the route ·
`scripts/restore-table.mts` · `scripts/backup-golden.mts` (`npm run backup:golden`: the JSON Lines bytes for two
tables and the manifest pinned, the time box, the 14-day prune, the bearer, the table list and the cron).
