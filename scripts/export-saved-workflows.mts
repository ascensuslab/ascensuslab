// Copies every saved workflow (the `workflows` table, built-ins and archived rows included) to one JSON file per
// row under exports/workflows/<date>/, so the definitions stay readable as files now that the editor is gone.
// The table itself is kept and is in the nightly backup (src/lib/backup.ts).
//   npx tsx scripts/export-saved-workflows.mts
// Reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.local (a name already in the environment
// wins). Values are never printed. Read-only.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const NAMES = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || !NAMES.includes(m[1]) || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(2);
}

const db = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await db
  .from("workflows")
  .select("id, user_id, slug, name, version, definition, created_by, created_at, updated_at, archived_at")
  .order("created_at");
if (error) {
  console.error(`Read failed: ${error.message}`);
  process.exit(1);
}

const dir = join("exports", "workflows", new Date().toISOString().slice(0, 10));
mkdirSync(dir, { recursive: true });
for (const row of data ?? []) {
  const owner = row.user_id ? String(row.user_id).slice(0, 8) : "builtin";
  const file = join(dir, `${owner}-${row.slug}-${String(row.id).slice(0, 8)}.json`);
  writeFileSync(file, JSON.stringify(row, null, 2) + "\n");
}
console.log(`Wrote ${data?.length ?? 0} workflows to ${dir}/`);
