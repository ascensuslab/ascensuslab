// SP1 (2026-12-17 — the owner's "Split new and existing tries"; docs/changes/2026-12-17-split-n-rows-sp1.md): the model
// runs that made N > 1 pictures BEFORE SP1 are one generations row holding all N files, so Select, Save, Trash and the
// Saved tags act on all N at once. This splits each into a row per picture, exactly as a new run's settle does
// (lib/models/splitRun.ts splitRowsOf): the lead keeps output_0 (its params.run.outputs keeps all N), picture k gets a
// sibling row with a fixed id. A save on the row (a saved_items pointer, media_index -1 = "every picture") is copied onto
// every sibling, so each picture stays saved in the same folder. No file is copied, moved or deleted.
// Run by Fable from the shell, never from the app:
//   npx tsx scripts/ops/split-n-rows.mts            DRY-RUN (the default): the rows to split (id's first 8, account's
//                                                   first 8, pictures, day, saves) and the totals. Reads only.
//   npx tsx scripts/ops/split-n-rows.mts --apply    writes, row by row: the siblings (insert, a row already there is
//                                                   left as it is), their saves (the same), then the lead. Re-runnable:
//                                                   a split lead holds one file and is never read again.
// Order: siblings and saves BEFORE the lead, so a write that fails leaves the lead holding every picture (re-run to
// finish it). Settings: the environment first; .env.local fills only what is missing. Needs NEXT_PUBLIC_SUPABASE_URL +
// SUPABASE_SERVICE_ROLE_KEY. Values are never printed.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { outputsOfRow, readSplit, splitRowsOf, type SplitRow } from "../../src/lib/models/splitRun";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "../..");
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
const apply = process.argv.includes("--apply");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in the env");
  process.exit(2);
}
const db = createClient(url, key, { auth: { persistSession: false } });
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const short = (id: unknown) => String(id ?? "").slice(0, 8);

// 1 · the candidates: finished model runs whose row holds more than one file (a light read of every model row, then the
// candidates whole)
const ids: string[] = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.from("generations").select("id, image_urls, status").eq("mode", "model").order("id").range(from, from + 999);
  if (error) throw new Error(`model rows: ${error.message}`);
  const page = (data ?? []) as { id: string; image_urls: string[] | null; status: string }[];
  for (const r of page) if (r.status === "completed" && (r.image_urls ?? []).length > 1) ids.push(r.id);
  if (page.length < 1000) break;
}
const rows: SplitRow[] = [];
for (let i = 0; i < ids.length; i += 50) {
  const { data, error } = await db.from("generations").select("*").in("id", ids.slice(i, i + 50));
  if (error) throw new Error(`whole rows: ${error.message}`);
  rows.push(...((data ?? []) as SplitRow[]));
}
rows.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

// 2 · each row's plan + its saves
type Plan = { row: SplitRow; lead: { image_urls: string[]; params: Obj }; siblings: Obj[]; saves: Obj[] };
const plans: Plan[] = [];
let skipped = 0;
for (const row of rows) {
  if (readSplit(row.params) || !isObj(row.params) || !isObj(row.params.run)) {
    skipped++;
    continue;
  }
  const outputs = outputsOfRow(row);
  const plan = splitRowsOf(row, row.params, outputs, String(row.completed_at ?? row.created_at));
  if (!plan) {
    skipped++;
    continue;
  }
  const { data, error } = await db.from("saved_items").select("*").eq("user_id", String(row.user_id)).eq("generation_id", row.id);
  if (error) throw new Error(`saves of ${short(row.id)}: ${error.message}`);
  const saves = (data ?? []) as Obj[];
  plans.push({ row, ...plan, saves });
}

const files = plans.reduce((n, p) => n + 1 + p.siblings.length, 0);
const siblingSaves = plans.reduce((n, p) => n + p.saves.length * p.siblings.length, 0);
console.log(`${apply ? "APPLY" : "DRY-RUN"}: ${plans.length} rows to split (${files} pictures → ${plans.reduce((n, p) => n + p.siblings.length, 0)} new rows), ${plans.reduce((n, p) => n + p.saves.length, 0)} saves on them → ${siblingSaves} saves copied onto the new rows${skipped ? `, ${skipped} skipped (already split / not a model run)` : ""}`);
for (const p of plans) {
  const odd = p.saves.filter((s) => s.media_index !== -1 || s.file != null).length;
  console.log(`  ${short(p.row.id)}  account ${short(p.row.user_id)}  ${1 + p.siblings.length} pictures  ${String(p.row.created_at).slice(0, 10)}  saves ${p.saves.length}${odd ? ` (${odd} not "every picture": copied as every picture)` : ""}${p.row.trashed_at ? "  in Trash" : ""}`);
}
if (!apply) {
  console.log("dry-run: nothing written. --apply to split.");
  process.exit(0);
}

// 3 · the writes, row by row: siblings, their saves, then the lead (only while it still holds these files)
let done = 0, failed = 0;
for (const p of plans) {
  try {
    const { error: sErr } = await db.from("generations").upsert(p.siblings, { onConflict: "id", ignoreDuplicates: true });
    if (sErr) throw new Error(`siblings: ${sErr.message}`);
    const copies = p.saves.flatMap((s) =>
      p.siblings.map((g) => ({
        user_id: s.user_id,
        folder_id: s.folder_id,
        item_id: null,
        character_id: s.character_id,
        note: s.note,
        sort: s.sort,
        created_at: s.created_at,
        generation_id: g.id,
        media_index: -1,
        saved_by: s.saved_by,
        file: null,
      })),
    );
    if (copies.length) {
      const { error: cErr } = await db.from("saved_items").upsert(copies, { onConflict: "user_id,folder_id,generation_id", ignoreDuplicates: true });
      if (cErr) throw new Error(`saves: ${cErr.message}`);
    }
    // the lead: re-read, still these files and not split → keeps the first
    const { data: now, error: rErr } = await db.from("generations").select("image_urls, params, status").eq("id", p.row.id).maybeSingle();
    if (rErr || !now) throw new Error(`re-read: ${rErr?.message ?? "gone"}`);
    const same = JSON.stringify(now.image_urls) === JSON.stringify(p.row.image_urls) && now.status === "completed" && !readSplit(now.params);
    if (!same) throw new Error("the row changed since it was read — left as it is (re-run)");
    const { error: lErr } = await db.from("generations").update(p.lead).eq("id", p.row.id).eq("status", "completed");
    if (lErr) throw new Error(`lead: ${lErr.message}`);
    done++;
  } catch (e) {
    failed++;
    console.error(`  ${short(p.row.id)} FAILED: ${e instanceof Error ? e.message : String(e)}`);
  }
}
console.log(`split ${done} rows${failed ? `, ${failed} failed (re-run to finish them)` : ""}`);
process.exit(failed ? 1 : 0);
