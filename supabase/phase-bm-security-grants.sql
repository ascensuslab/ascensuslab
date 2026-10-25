-- Phase BM — SECURITY GRANTS (2026-10-24, security audit S3 + S12 — opus5-changes/2026-10-24-security-audit/SUMMARY.md).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"; given 2026-10-24: "gogogogog do"). Not applied by an agent. ONE transaction. Idempotent: a
-- revoke of a privilege already gone and a policy rebuilt the same change nothing.
--
-- 1 · The credit functions. They are SECURITY DEFINER and were executable by anon and authenticated (PostgREST exposes
--     them at /rest/v1/rpc/<name> with the public anon key): refund_credits(any user, N) and deduct_credits(user, -N)
--     minted or drained any balance, and confirm_credit_payment(own pending txn) credited a purchase without paying.
--     The app calls only confirm_credit_payment, from the NOWPayments webhook with the SERVICE ROLE — unaffected
--     (service_role keeps its own grant; grant_credits and create_client were already closed this way).
-- 2 · saved_folders / saved_items: the app writes them with the service role only (src/lib/saved/store.ts, trash.ts), so
--     the authenticated role's INSERT / UPDATE / DELETE served nobody and let a session write past the app's rules
--     (depth ≤ 4, the system Trash folder). Reads (select-own RLS) stay.
-- 3 · The saved_folders insert / update policies compared `p.id = parent_id`: the bare parent_id bound to the subquery's
--     own `p`, so the check never looked at the new row's parent (it failed closed). Rebuilt with the table named.

begin;

revoke execute on function public.deduct_credits(uuid, integer) from public, anon, authenticated;
revoke execute on function public.refund_credits(uuid, integer) from public, anon, authenticated;
revoke execute on function public.confirm_credit_payment(uuid, text) from public, anon, authenticated;
grant execute on function public.deduct_credits(uuid, integer) to service_role;
grant execute on function public.refund_credits(uuid, integer) to service_role;
grant execute on function public.confirm_credit_payment(uuid, text) to service_role;

revoke insert, update, delete on public.saved_folders from anon, authenticated;
revoke insert, update, delete on public.saved_items from anon, authenticated;

drop policy if exists "own saved folders insert" on public.saved_folders;
create policy "own saved folders insert" on public.saved_folders for insert with check (
  auth.uid() = user_id
  and (saved_folders.parent_id is null or exists (
    select 1 from public.saved_folders p where p.id = saved_folders.parent_id and p.user_id = auth.uid()))
);
drop policy if exists "own saved folders update" on public.saved_folders;
create policy "own saved folders update" on public.saved_folders for update using (auth.uid() = user_id) with check (
  auth.uid() = user_id
  and (saved_folders.parent_id is null or exists (
    select 1 from public.saved_folders p where p.id = saved_folders.parent_id and p.user_id = auth.uid()))
);

commit;

-- Check (expect anon / authenticated false, service_role true; no write privilege for authenticated):
--   select p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') auth,
--          has_function_privilege('service_role', p.oid, 'EXECUTE') svc
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.prosecdef order by 1;
--   select has_table_privilege('authenticated', 'public.saved_folders', 'INSERT'), has_table_privilege('authenticated', 'public.saved_items', 'INSERT');
