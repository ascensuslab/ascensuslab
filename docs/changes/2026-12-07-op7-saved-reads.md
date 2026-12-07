# OP7 · Saved reads less: the tree and a list page in one database call (2026-12-07)

Overnight slice C of the 12-07 audit (brief `audit-1207/overnight-brief.md` section C2, finding CT-1 + CT-8), on
Bartolic's overnight word of 12-07 15:32Z ("u can merge and apply anything in supabase or github … dont ask").

## Sized first (production, read-only, 12-07)

`select user_id, count(*), count(distinct generation_id) from saved_items group by 1`: the team account holds **2,493
saves** (35 outputs), the next account 2. For that account every tree read and every page of 60 read all 2,493 pointer
rows with every column (the SV2a `file` jsonb included: **1.2 MB**, three sequential pages of 1,000) plus the outputs'
visibility, only to count per folder or to cut 60. Live, signed in as admin: `GET /api/saved/folders` 0.51–0.70 s,
`GET /api/saved/items?limit=60` 0.77–1.13 s. The tree is read on every Feed mount, Saved, the Studio's saved tag and each
Save picker open — twice there (`readHolding` read a whole tree and threw it away).

## What changed

1. **One SQL function** `public.saved_shown_targets(p_user, p_folders)` (`supabase/2026-12-07-op7-saved-shown-targets.sql`):
   per own folder, the targets it shows — reels / pictures always, outputs while their row is the account's, not archived,
   not in Trash — with the newest save time. The rule is `store.ts` inOwn + visibleOutputs + shownSaves + `targetOf`,
   unchanged. One jsonb value (PostgREST's 1,000-row cap never cuts it). 21 ms on production, 200 kB instead of 1.2 MB.
   STABLE, security invoker, execute for `service_role` only (revoked from public / anon / authenticated, as OP4 did).
2. **`tree()`** reads the folders and the shown targets at once and builds the same tree (`buildTree` / `treeMeta`
   untouched). **`listSaved`**, windowed case (sort "saved", no filter — every Saved tab read): the order and totals from
   the shown targets, then only **the page's** pointers (their notes, characters, files, savers), items and rows. Other
   sorts and filters read everything as before.
3. **Feature-detected**: the function missing (PGRST202 / 42883) → the old reads, asked again after 5 minutes. A memory
   db without it does the same. What is deployed works before and after the SQL.
4. **The Save picker asks the holding alone** (`GET /api/saved/folders?…&only=holding` → `{ holding }`): one tree per
   picker open instead of two.
5. **CT-8**: a move updates only pointers still in `from` (`.eq("folder_id", from)`) and answers the rows it changed —
   two moves of the same saves at once no longer both say "moved".

## Proof

- `scripts/saved-shown-parity.mts` (read-only, new): for EVERY account with saves, plain and team columns, the tree
  (every folder's counts) and All saved pages 1–3 plus three folders alone and with subfolders, whole answers compared
  old vs new: **accounts 2 · differences 0**. Timed from the cloud container (US → eu-central-1; the server is closer):
  tree 1.3–2.1 s → 0.42 s, All saved page 1 1.6–1.7 s → 0.66 s.
- `saved:golden` 299 → 310 checks, section (y): the same tree and ten pages (All saved windows, a folder, with
  subfolders, the last window) both ways over the memory db, Trash / archived outputs left out, what each path reads
  (tree = the function only; a page = the function + its own pointers + its rows; a filter = everything), the fallback,
  `shownTargetsOf` on bad shapes, CT-8's race, the picker's `only=holding`. Fixture change: section (j)'s fake admin
  gained `rpc` (the real client has it).
- Nothing paid is touched.

## SQL applied

`supabase/2026-12-07-op7-saved-shown-targets.sql` applied 12-07 ≈ 15:55Z through the Management API (backup 12-07
01:22:45Z COMPLETED, PITR off); verified: execute anon false, authenticated false, service_role true.

## Not done

Paging the list with the item reads in the database: the trending items of a page are still read by id (60) — the
order needs no item, so that is already the minimum. WS-7 (Unassigned from Trash rows): `extracted-from?pairs=1` is
0.25 s warm on production now, under the brief's 300 ms bar — left.

## Also in this PR (C1, records only)

The three waiting SQL files were checked on production and recorded in their headers; see
`docs/changes/2026-12-07-op7-c1-sql-records.md`: `made_from` found applied and backfilled (0 differences to the derived
pairs), `perf-indexes-2026-12-06.sql` all ten valid (review header + APPLIED line), AB1 part 1 applied (303 rows, the ids
for the undo kept), part 2 left for Daniel.
