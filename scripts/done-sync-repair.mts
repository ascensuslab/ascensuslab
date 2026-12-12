// DN1 (2026-12-12, Adam): the one-time repair — every picture in a model's Done (raw/done, or a folder under it) with NO
// outfit extracted from it (the account's outfit index has no pair for it) goes back to her Raw. Only link paths change
// (compare-and-set, wardrobeLinks.ts casRevertLinks); nothing is deleted. Dry run by default.
//   npx tsx scripts/done-sync-repair.mts [--account <uuid>] [--apply]
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
if (existsSync(resolve(root, ".env.local"))) process.loadEnvFile(resolve(root, ".env.local"));
const apply = process.argv.includes("--apply");
const ai = process.argv.indexOf("--account");
const only = ai > 0 ? process.argv[ai + 1]?.toLowerCase() : null;

const { createClient } = await import("@supabase/supabase-js");
const { readOutfitIndex } = await import("@/lib/wardrobeOutfitIndexServer");
const { ownerIdsOf } = await import("@/lib/storageOwners");
const { casRevertLinks, linksOf } = await import("@/lib/wardrobeLinks");
const { doneRevertsOf } = await import("@/lib/wardrobeDoneSync");

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

// every Done link, per account
const byAccount = new Map<string, Set<string>>();
for (let from = 0; ; from += 1000) {
  const { data, error } = await admin.from("wardrobe_character_items").select("user_id, item_id, path").or("path.eq.raw/done,path.like.raw/done/%").order("item_id").range(from, from + 999);
  if (error) throw new Error(error.message);
  for (const r of data ?? []) {
    const acc = String(r.user_id).toLowerCase();
    if (only && acc !== only) continue;
    const s = byAccount.get(acc) ?? new Set<string>();
    s.add(String(r.item_id).toLowerCase());
    byAccount.set(acc, s);
  }
  if ((data ?? []).length < 1000) break;
}

let total = 0;
for (const [acc, done] of byAccount) {
  const idx = await readOutfitIndex(admin, acc, await ownerIdsOf(admin, acc));
  const paired = new Set(idx.pairs.map((p) => p.raw.toLowerCase()));
  const raws = [...done].filter((id) => !paired.has(id));
  const groups = doneRevertsOf(raws, await linksOf(admin, acc, raws), paired);
  const n = groups.reduce((a, g) => a + g.ids.length, 0);
  console.log(`account ${acc.slice(0, 8)} · in Done ${done.size} · without an outfit ${raws.length} · links to move ${n}`);
  for (const g of groups) console.log(`  ${g.character.slice(0, 8)} ${g.to} → ${g.from}: ${g.ids.map((x) => x.slice(0, 8)).join(" ")}`);
  if (apply && groups.length) {
    const moved = await casRevertLinks(admin, acc, groups);
    console.log(`  moved ${moved.size}`);
    total += moved.size;
  }
}
console.log(apply ? `applied: ${total} links moved` : "dry run (--apply to move)");
process.exit(0);
