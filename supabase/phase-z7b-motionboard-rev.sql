-- Phase Z7b — MotionBoard concurrency + cheap listing.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor (after z7).
--
-- rev: optimistic concurrency. Every writer (board autosave, batch import)
-- bumps it and only writes when it matches what it read — so an idle board
-- tab can never clobber a batch import with its stale doc (it gets a 409 and
-- reloads instead). card_count: denormalized so the board switcher and the
-- send-to-board picker never ship whole jsonb docs just to count cards.
alter table public.motion_boards add column if not exists rev bigint not null default 0;
alter table public.motion_boards add column if not exists card_count int not null default 0;
