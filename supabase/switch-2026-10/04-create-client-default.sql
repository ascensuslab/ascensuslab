-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED on production (ufjvirqpzggpmxshkssd) 2026-10-30 ~23:08Z by Fable (Phase 2b's last piece): the default now reads
-- 'clients.ascensuslab.com'; a second run executed nothing.
-- switch-2026-10 · 04 · create_client's DEFAULT e-mail domain → the new one (Phase 2b's last piece, 2026-10-30 — docs/BRAND.md
-- "Switching in place"; follows 01-auth-client-domain.sql, which moved the stored e-mails).
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never runs a host switch.
--
-- What it does: phase-br gave create_client(p_username, p_password, p_credits default 20, p_email_domain default
-- 'clients.realstagram.ai') its default, so a bare `select create_client('alice', 'pw')` made an @clients.realstagram.ai account.
-- After Phase 2b the build signs users in as <name>@clients.ascensuslab.com, so the default must follow — or every new client
-- made with the bare call could not sign in. Postgres cannot ALTER a parameter default: this re-creates the function from its
-- own current definition (pg_get_functiondef) with only the default changed — the body stays byte for byte. Idempotent: when
-- the default already names the new domain nothing is executed. Rollback: the same block with the two literals swapped.
begin;

do $$
declare
  def text;
  old constant text := $o$DEFAULT 'clients.realstagram.ai'::text$o$;
  new constant text := $n$DEFAULT 'clients.ascensuslab.com'::text$n$;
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
