-- ROLLBACK for phase-cb-account-file-owners.sql (2026-11-05, OF1). Drops the own-file rule's allowlist. The code tolerates the
-- table's absence (src/lib/storageOwners.ts: the relation missing → the account's own id alone — the rule as it was before OF1:
-- inside the team the pictures and videos moved in from admin / daniel are refused again as "not one of your own files").
-- No file is touched. Idempotent.

begin;
drop table if exists public.account_file_owners;
commit;
