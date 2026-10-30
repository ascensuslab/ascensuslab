#!/usr/bin/env python3
"""Schema fingerprint of a Supabase project through the Management API (read-only; no data, no secret values).

  SUPABASE_ACCESS_TOKEN=… python3 scripts/schema-fingerprint.py <project ref> > out.txt

Run it on two projects and diff the two files: the gate after replaying supabase/*.sql on a fresh project
(docs/BRAND.md "Making a copy", step 3). supabase/REFERENCE_SCHEMA_FINGERPRINT_realstagram_c717f79.txt is
Realstagram's on 2026-10-30.
"""
import json, os, sys, urllib.request

ref = sys.argv[1] if len(sys.argv) > 1 else sys.exit("usage: schema-fingerprint.py <project ref>")
tok = os.environ.get("SUPABASE_ACCESS_TOKEN") or sys.exit("SUPABASE_ACCESS_TOKEN is not set")

def q(sql):
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{ref}/database/query",
                                 data=json.dumps({"query": sql}).encode(),
                                 headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req) as r:
        return json.load(r)

SECTIONS = [
    ("extensions", "select extname, extversion from pg_extension order by 1"),
    ("enums", "select t.typname, string_agg(e.enumlabel, ',' order by e.enumsortorder) as labels from pg_type t join pg_enum e on e.enumtypid = t.oid where t.typnamespace = 'public'::regnamespace group by 1 order by 1"),
    ("columns", "select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by table_name, ordinal_position"),
    ("constraints", "select conrelid::regclass::text as rel, conname, pg_get_constraintdef(oid) as def from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2"),
    ("indexes", "select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2"),
    ("rls", "select relname, relrowsecurity, relforcerowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1"),
    ("policies", "select tablename, policyname, cmd, roles::text, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2"),
    ("grants", "select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs from information_schema.role_table_grants where table_schema = 'public' group by 1, 2 order by 1, 2"),
    ("views", "select table_name, view_definition from information_schema.views where table_schema = 'public' order by 1"),
    ("functions", "select p.oid::regprocedure::text as sig, pg_get_functiondef(p.oid) as def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind in ('f','p') order by 1"),
    ("triggers", "select tgrelid::regclass::text as rel, tgname, pg_get_triggerdef(oid) as def from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace in ('public'::regnamespace, 'auth'::regnamespace)) order by 1, 2"),
    ("realtime publication", "select schemaname, tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1, 2"),
    ("cron jobs", "select jobname, schedule, active, command from cron.job order by 1"),
    ("vault secret names", "select name from vault.secrets order by 1"),
]

for title, sql in SECTIONS:
    try:
        rows = q(sql)
    except Exception as e:  # a missing extension (cron, vault) on a fresh project is a finding, not a crash
        rows = [{"error": str(e)[:200]}]
    print(f"\n## {title} ({len(rows)})")
    for r in rows:
        print(" | ".join("" if v is None else str(v).replace("\n", "\n    ") for v in r.values()))
