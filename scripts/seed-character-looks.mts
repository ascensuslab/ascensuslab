// One-off (CSW6, 2026-12-01): writes her look (characters.settings.look — src/lib/characterSwap/look.ts SEED_LOOKS, the
// HEADER words of docs/character-swap/*.md) on the characters named Aria, Isa, Elena and Katzu, so the Character swap
// writes each of them with her own hair and figure instead of Aria's. A character matches when the first word of her
// name is one of the four (any case: "Aria v2" is Aria). Only `settings.look` changes; every other setting stays.
//   npx tsx scripts/seed-character-looks.mts                      dry run: lists what it would write, writes nothing
//   npx tsx scripts/seed-character-looks.mts --apply              writes it
//   … --user <uuid>     only that user's characters        … --force     also over a look already set
// Reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env.local (a name already in the environment wins).
// Values are never printed. No DDL: settings is an existing jsonb column.

import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { SEED_LOOKS, readStoredLook } from "@/lib/characterSwap/look";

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
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const force = args.includes("--force");
const ui = args.indexOf("--user");
const onlyUser = ui >= 0 ? args[ui + 1] : null;
if (ui >= 0 && !/^[0-9a-f-]{36}$/i.test(onlyUser ?? "")) {
  console.error("--user takes a user id (uuid).");
  process.exit(2);
}

type Row = { id: string; user_id: string; name: string; settings: unknown };
const seedOf = (name: string) => {
  const first = (name.trim().split(/\s+/)[0] ?? "").toLowerCase().replace(/[^a-z]/g, "");
  return (Object.keys(SEED_LOOKS) as (keyof typeof SEED_LOOKS)[]).find((k) => k === first) ?? null;
};

const db = createClient(url, key, { auth: { persistSession: false } });
let q = db.from("characters").select("id, user_id, name, settings").order("created_at");
if (onlyUser) q = q.eq("user_id", onlyUser);
const { data, error } = await q;
if (error) {
  console.error(`Read failed: ${error.message}`);
  process.exit(1);
}
let wrote = 0, skipped = 0;
for (const row of (data ?? []) as Row[]) {
  const seed = seedOf(row.name);
  if (!seed) continue;
  const settings = row.settings && typeof row.settings === "object" && !Array.isArray(row.settings) ? (row.settings as Record<string, unknown>) : {};
  const has = readStoredLook(settings.look);
  const who = `${row.name} (${row.id.slice(0, 8)}, user ${row.user_id.slice(0, 8)}) ← ${seed}`;
  if (has && !force) {
    console.log(`  keep   ${who}: she has a look already (--force to replace it)`);
    skipped++;
    continue;
  }
  if (!apply) {
    console.log(`  would  ${who}: ${Object.keys(SEED_LOOKS[seed]).join(", ")}`);
    continue;
  }
  const { error: e } = await db.from("characters").update({ settings: { ...settings, look: SEED_LOOKS[seed] } }).eq("id", row.id);
  if (e) {
    console.error(`  FAILED ${who}: ${e.message}`);
    process.exitCode = 1;
    continue;
  }
  console.log(`  wrote  ${who}`);
  wrote++;
}
console.log(apply ? `Wrote ${wrote} looks (${skipped} kept).` : `Dry run: nothing written (${skipped} kept). Add --apply to write.`);
