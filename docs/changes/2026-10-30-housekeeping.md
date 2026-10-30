# 2026-10-30 · HK1: PK1 F (the Atlas alias routes and the transitional view go) + the backup's page size

**Ask.** Daniel, 2026-10-30, picking the next slice: "Housekeeping slice". Two items: the transitional pieces PK1 left
behind (both the app and the worker have run PK1 in production since 2026-10-30 20:24Z), and the nightly backup that
skipped `workflow_runs` (`backups/2026-10-30/manifest.json`: "canceling statement due to statement timeout").

**Decision.**
- **PK1 F.** The Atlas-only alias routes `/api/account/atlas-key` and `/api/account/atlas-balance` are deleted. Nothing
  in the app called them: the client reads `/api/account/keys` and `/api/account/key-balances`. The comments that
  pointed at them now name the live routes. Data attributes and event names (`data-atlas-key-*`, `rs-atlas-key`) stay:
  they are UI hooks the goldens pin, not routes. The transitional view `atlas_keys` (phase-bs §4) is dropped by a new
  migration. Nothing in `src/`, `src/trigger/` or `scripts/` names it any more (the store reads `provider_keys`). The keys
  route's "run phase-bs first" hint no longer matches `atlas_keys`.
- **The backup.** A 1,000-row PostgREST page of `workflow_runs` (big jsonb: inputs / outputs / items) hit the role's
  statement timeout. The whole run took 48 s of its 280 s budget, so the page size was the problem, not the time box.
  `BACKUP_TABLES` entries can now carry their own `pageSize`, and `runBackup` passes `t.pageSize ?? opts.pageSize` to
  `dumpTable`. Two tables use it: `workflow_runs` 100 and `workflow_steps` 250 (the largest table, 72.7 MB that night).
  Every other table keeps 1,000. Keyset paging means the page size changes neither the rows nor their order.

**Files.**
- Deleted: `src/app/api/account/atlas-key/route.ts`, `src/app/api/account/atlas-balance/route.ts`.
- Comments only: `src/app/api/account/keys/route.ts` (plus the hint regex `/provider_keys/`),
  `src/app/api/account/key-balances/route.ts`, `src/components/playground/usePlaygroundData.ts`,
  `src/lib/atlasKeyStore.ts`, `src/lib/providerKeys.ts`.
- New: `supabase/phase-bt-drop-atlas-keys-view.sql`.
- The backup: `src/lib/backup.ts` (`BackupTable.pageSize?`, `PAGE_SIZES`, the pass-through, and the why in the header)
  and `scripts/backup-golden.mts` (G5, and section I: a table's own page size reaches the query and wins over the run's,
  the others keep the run's, the bytes stay the same, and the real list queries with limits 100 / 250 / 1000).
- Docs: `PROVIDER_KEYS.md` (Data: phase-bs applied on production, phase-bt drops the view; Routes: the aliases are gone),
  `ATLAS_KEYS.md` (the pointer), `MCP.md` (the balance core no longer lives in the alias route), `INSTANT.md` (the
  open follow-up names `/api/account/keys`), `BRAND.md` (the replay order: then `phase-bt`), `BACKUP.md` (one line on
  the smaller pages), `TO_IMPLEMENT.md` (PK1 F done; the provider in History, done by PV1 637b245). Dated lines stay
  unchanged as history: `WAN30_PORT.md`, `CHARACTERS_BULK_WAN.md`, the 2026-10-06 measurement in `INSTANT.md`, and the
  2026-09-26 body of `ATLAS_KEYS.md`.

**Gates.** tsc 0 · lint 0 errors (27 old warnings) · wan:golden 7/7 · keys:golden 108/108 · hardening:golden 70/70 ·
backup:golden 64 (+5: G5, I1–I4; I1 and I4 fail without the pass-through) · models:page 290 · mcp:manage 225 · build
clean (74 pages, 2 fewer; no Turbopack warnings block). No golden listed the deleted paths. No UI changed, so there was
no walk. Output: `opus5-changes/2026-10-30-housekeeping/NOTES.md`.

**Migration?** `supabase/phase-bt-drop-atlas-keys-view.sql` (`drop view if exists public.atlas_keys;` plus a PostgREST
reload, idempotent) is NOT applied. Fable applies it on production after the build without the alias routes is live,
following the house rule of a backup check first. It removes no row. No worker file changed: the Action deploys the app
only.
