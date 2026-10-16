-- FOR DANIEL TO REVIEW AND RUN — phase-be (2026-10-16): the Trending list's index.
-- APPLIED by Fable on 2026-10-16 ~10:05 UTC (create index concurrently, outside a transaction) right after the page
-- timed out on production ("canceling statement due to statement timeout"): the trends list — `source <> 'profile'`,
-- deleted_at null, media_count > 0, newest first — had no index it could walk once the store held 37 794 rows
-- (96 followed profiles), so every page read scanned and sorted the whole table: 60 s for 48 rows, 46 s for the
-- count, against PostgREST's 8 s statement timeout. With the index: 0.6 s and 0.4 s (an Index Only Scan, limit 48).
-- Additive; safe to run twice. `concurrently` cannot run inside begin/commit — run it as one statement.
create index concurrently if not exists trending_items_trends_idx
  on public.trending_items (agency_created_at desc, id asc)
  where deleted_at is null and source <> 'profile' and media_count > 0;
