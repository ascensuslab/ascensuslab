// Restore one table from a nightly backup (docs/BACKUP.md "Restore one table"; opus5-changes/2026-10-12-hairline/e0).
//   npx tsx scripts/restore-table.mts <file.jsonl.gz> <table>          dry run: reads the file only
//   npx tsx scripts/restore-table.mts <file.jsonl.gz> <table> --go     upserts every row
// The file is one backups/<date>/<table>.jsonl.gz downloaded from the private bucket. The dry run prints the row
// count, the first row's keys (names only — never a value) and the upsert it would do; it touches nothing.
// --go upserts in pages of 500 with the service role, on the table's primary key (BACKUP_TABLES: `id`, `key` for
// app_settings) — rows in the file overwrite the rows with the same key, rows not in the file are left alone
// (never a delete). Only a table in BACKUP_TABLES is accepted; `auth_users` is refused (docs/BACKUP.md "Auth users"). Agents never run --go (Daniel / Fable do, on
// Daniel's word).
// Settings: reads .env.local itself and takes ONLY NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (a name
// already in the environment wins) — and only for --go. Values are never printed.

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { AUTH_USERS, BACKUP_TABLES } from "@/lib/backup";

const PAGE = 500;
const DB_NAMES = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];

function loadDbEnv(text: string): void {
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || !DB_NAMES.includes(m[1]) || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

async function main(argv: string[]): Promise<number> {
  const go = argv.includes("--go");
  const pos = argv.filter((a) => a !== "--go");
  const [file, table] = pos;
  if (pos.length !== 2 || !file || !table || argv.some((a) => a.startsWith("--") && a !== "--go")) {
    console.error("usage: tsx scripts/restore-table.mts <file.jsonl.gz> <table> [--go]");
    return 2;
  }
  if (table === AUTH_USERS) {
    // never upserted from here: an auth user is created through the auth API, not written as a row
    console.error("auth users are restored through the Supabase dashboard or auth.admin.createUser with the same ids — see docs/BACKUP.md");
    return 2;
  }
  const spec = BACKUP_TABLES.find((t) => t.name === table);
  if (!spec) {
    console.error(`restore-table: ${table} is not a backed-up table (${BACKUP_TABLES.map((t) => t.name).join(", ")})`);
    return 2;
  }
  if (!existsSync(file)) {
    console.error(`restore-table: no file ${file}`);
    return 2;
  }

  const text = gunzipSync(readFileSync(file)).toString("utf8");
  const rows = text === "" ? [] : text.split("\n").filter((l) => l.trim() !== "").map((l, i) => {
    try {
      return JSON.parse(l) as Record<string, unknown>;
    } catch {
      throw new Error(`line ${i + 1} is not JSON`);
    }
  });
  const missingKey = rows.filter((r) => r[spec.key] === undefined || r[spec.key] === null).length;
  console.log(`file   ${file}`);
  console.log(`table  ${table} · ${rows.length} rows · on conflict (${spec.key})`);
  console.log(`keys   ${rows.length ? Object.keys(rows[0]).join(", ") : "(no rows)"}`);
  if (missingKey) {
    console.error(`restore-table: ${missingKey} rows have no ${spec.key} — refusing`);
    return 1;
  }
  if (!go) {
    console.log(`would  upsert ${rows.length} rows into public.${table} in ${Math.ceil(rows.length / PAGE)} pages of ≤ ${PAGE}, onConflict "${spec.key}" (rows with the same ${spec.key} are overwritten, nothing is deleted)`);
    console.log("dry run — nothing written. Add --go to upsert.");
    return 0;
  }

  const envFile = resolve(fileURLToPath(new URL("..", import.meta.url)), ".env.local");
  if (existsSync(envFile)) loadDbEnv(readFileSync(envFile, "utf8"));
  const absent = DB_NAMES.filter((n) => !process.env[n]);
  if (absent.length) {
    console.error(`restore-table: missing ${absent.join(", ")} (not in the environment nor in .env.local)`);
    return 2;
  }
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let done = 0;
  for (let i = 0; i < rows.length; i += PAGE) {
    const page = rows.slice(i, i + PAGE);
    const { error } = await admin.from(table).upsert(page, { onConflict: spec.key });
    if (error) {
      console.error(`restore-table: page ${i / PAGE + 1} failed after ${done} rows: ${error.message}`);
      return 1;
    }
    done += page.length;
    console.log(`upserted ${done} / ${rows.length}`);
  }
  console.log(`done — ${done} rows upserted into public.${table}`);
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e) => {
    console.error(`restore-table: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  },
);
