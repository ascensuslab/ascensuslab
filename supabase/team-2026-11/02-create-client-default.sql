-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-04 21:51:41Z by Fable (right after 01): the default reads 'ascensuslab.com'.
-- team-2026-11 · 02 · create_client's DEFAULT e-mail domain → ascensuslab.com (follows 01-login-domain.sql; the same re-create
-- from pg_get_functiondef as switch-2026-10/04, only the default changed; create_member takes the domain from the route —
-- the brand's — and needs nothing). Idempotent: nothing executed when the default already reads ascensuslab.com.
-- Rollback: the same block with the two literals swapped.
begin;

do $$
declare
  def text;
  old constant text := $o$DEFAULT 'clients.ascensuslab.com'::text$o$;
  new constant text := $n$DEFAULT 'ascensuslab.com'::text$n$;
begin
  select pg_get_functiondef(p.oid) into def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'create_client';
  if def is null then
    raise exception 'public.create_client not found';
  end if;
  if position(old in def) = 0 then
    raise notice 'create_client: default already %', new;
    return;
  end if;
  execute replace(def, old, new);
  raise notice 'create_client: default domain → clients.ascensuslab.com';
end $$;

commit;

-- Check: select pg_get_function_arguments(p.oid) from pg_proc p where p.proname = 'create_client';
--   → … p_email_domain text DEFAULT 'clients.ascensuslab.com'::text
