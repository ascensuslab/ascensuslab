// OP7 (2026-12-07): read-only parity of the Saved reads — for EVERY account with saves, the tree (every folder's counts)
// and the first pages of All saved and of up to three folders (alone and with their subfolders: ids in order, totals) read
// the old way (every pointer + the outputs' visibility) and the new way (supabase saved_shown_targets). Writes nothing
// (db.ask is a no-op here). Run: npx tsx scripts/saved-shown-parity.mts  → "differences 0" or each one.
// Needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (the environment, else .env.local). Prints no value.
import { existsSync } from "node:fs";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const { createClient } = await import("@supabase/supabase-js");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const S = await import("@/lib/saved/store");
const { flatTree } = await import("@/lib/saved/model");

const users = new Set<string>();
for (let from = 0; ; from += 1000) {
  const { data, error } = await admin.from("saved_items").select("user_id").order("id").range(from, from + 999);
  if (error) throw new Error(error.message);
  for (const r of data ?? []) users.add(r.user_id as string);
  if ((data ?? []).length < 1000) break;
}
let diffs = 0;
const same = (what: string, a: unknown, b: unknown) => {
  const x = JSON.stringify(a), y = JSON.stringify(b);
  if (x !== y) {
    diffs++;
    console.log(`DIFF ${what}\n  old ${x.slice(0, 300)}\n  new ${y.slice(0, 300)}`);
  }
};
for (const u of users) {
  for (const team of [{}, { columns: true }]) {
    const base = S.dbSaved(admin, team);
    const fresh = { ...base, ask: () => {} };
    const old: typeof fresh = { ...fresh, shownTargets: undefined };
    const t0 = Date.now(); const to = await S.tree(old, u); const t1 = Date.now(); const tn = await S.tree(fresh, u); const t2 = Date.now();
    same(`${u.slice(0, 8)} tree`, to, tn);
    console.log(`${u.slice(0, 8)}${"columns" in team ? " (team cols)" : ""}: ${flatTree(to.folders).length} folders · tree old ${t1 - t0} ms new ${t2 - t1} ms`);
    const folders = flatTree(tn.folders).filter((n) => n.total > 0).slice(0, 3);
    const scopes: [string | null, boolean][] = [[null, false], ...folders.flatMap((f) => [[f.id, false], [f.id, true]] as [string, boolean][])];
    for (const [fid, rec] of scopes)
      for (const offset of fid ? [0] : [0, 60, 120]) {
        const a = Date.now(); const lo = await S.listSaved(old, u, fid, { recursive: rec, offset, limit: 60 }); const b = Date.now();
        const ln = await S.listSaved(fresh, u, fid, { recursive: rec, offset, limit: 60 }); const c = Date.now();
        same(`${u.slice(0, 8)} list ${fid?.slice(0, 8) ?? "all"}${rec ? " +sub" : ""} @${offset}`, lo, ln);
        if (!fid && !offset) console.log(`  All saved page 1: old ${b - a} ms new ${c - b} ms (${ln.total} total)`);
      }
  }
}
console.log(`accounts ${users.size} · differences ${diffs}`);
process.exit(diffs ? 1 : 0);
