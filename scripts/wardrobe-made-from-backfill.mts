// RD1l (2026-12-06, Adam: "a raw and its extracted outfit are LINKED and can be found at ANY time"; docs/LIBRARY.md "All
// outfits", docs/changes/2026-12-06-rd1-raw-done.md "RD1l"): the backfill of wardrobe_items.made_from for the outfits saved
// to the Library BEFORE the column existed. NOT RUN by an agent: run by Fable from the shell, after Daniel applied
// supabase/phase-rd1l-wardrobe-made-from.sql, never from the app:
//   npm run made-from:backfill                          DRY-RUN (the default): per account (its id's first 8
//                                                                characters), the Save to Library copies, how many are
//                                                                already checked, how many the derived pairs would fill and
//                                                                how many would be marked "searched, none found".
//                                                                Reads only: writes nothing.
//   npm run made-from:backfill -- --apply [--account <uuid>]
//                                                                fills them: each copy not checked yet gets EVERY raw of
//                                                                its derived pairs (RD1p — the SAME index the app reads,
//                                                                wardrobeExtractedFrom.ts buildOutfitIndex — every copy,
//                                                                every generation made by a run, no bound) with
//                                                                made_from_checked = true, written by the app's own writer
//                                                                (wardrobeOutfitIndexServer.ts writeMadeFrom: only where
//                                                                made_from_checked is still false, scoped to the account).
//                                                                Re-runnable: a checked copy is never touched.
// A copy whose raw is not found (its run or its raw picture gone) is marked checked with made_from '{}' ("searched, none
// found") — the derived chain would find none either, and the app then never scans the generations for it.
// Without the column it says so in one line and exits 0 having done nothing.
// Settings: the environment first; .env.local fills only what is missing (process.loadEnvFile never overrides). Needs
// NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (the service role — every read and write scoped to one account in
// code). Values are never printed; no URL is printed.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const valueOf = (name: string): string | undefined => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const account = valueOf("--account");
const short = (id: string) => id.slice(0, 8);

async function main() {
  if (account !== undefined && !UUID_RE.test(account)) throw new Error("--account takes an account id (a uuid)");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY");
  const { createClient } = await import("@supabase/supabase-js");
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const S = await import("@/lib/wardrobeOutfitIndexServer");
  const X = await import("@/lib/wardrobeExtractedFrom");
  const { ownerIdsOf } = await import("@/lib/storageOwners");

  const probe = await admin.from("wardrobe_items").select("made_from, made_from_checked").limit(1);
  if (probe.error) {
    if (S.isMissingMadeFrom(probe.error)) {
      console.log("wardrobe_items.made_from is not there yet (supabase/phase-rd1l-wardrobe-made-from.sql not applied) — nothing done.");
      return;
    }
    throw new Error(`wardrobe_items read: ${probe.error.message}`);
  }

  // the accounts that have Save to Library copies (or the one asked), by keyset over the copies' ids
  const accounts = new Set<string>();
  if (account) accounts.add(account.toLowerCase());
  else {
    let last: string | null = null;
    for (;;) {
      let q = admin.from("wardrobe_items").select("id, user_id").like("url", "%/outfit/studio-%");
      if (last) q = q.gt("id", last);
      const { data, error } = await q.order("id", { ascending: true }).limit(1000);
      if (error) throw new Error(`wardrobe_items read: ${error.message}`);
      const rows = (data ?? []) as { id: string; user_id: string }[];
      for (const r of rows) accounts.add(String(r.user_id).toLowerCase());
      if (rows.length < 1000) break;
      last = rows[rows.length - 1].id;
    }
  }

  let filledAll = 0;
  for (const acc of accounts) {
    const t0 = Date.now();
    const deps = S.outfitIndexDeps(admin, acc);
    const copies = await deps.copies();
    const own = copies.filter((c) => X.isOutfitCopyUrl(c.url, acc));
    const have = own.filter((c) => c.checked === true).length;
    const todoRows = own.filter((c) => c.checked !== true);
    // the index of the copies NOT checked yet, every one derived — the pairs as the derived chain finds them
    const idx = await X.buildOutfitIndex({ ...deps, copies: async () => todoRows.map((c) => ({ ...c, made_from: [], checked: false })), unlinked: undefined }, acc, await ownerIdsOf(admin, acc));
    const rawsOf = new Map<string, string[]>(todoRows.map((c) => [c.id.toLowerCase(), []]));
    for (const p of idx.pairs) rawsOf.get(p.clean)?.push(p.raw);
    const rows = [...rawsOf].map(([id, madeFrom]) => ({ id, madeFrom }));
    const found = rows.filter((r) => r.madeFrom.length).length;
    const line = `${short(acc)}: ${own.length} copies · ${have} checked · ${found} to fill (${rows.reduce((n, r) => n + r.madeFrom.length, 0)} raws) · ${rows.length - found} none found (${Date.now() - t0} ms)`;
    if (!apply) {
      console.log(`DRY  ${line}`);
      continue;
    }
    const n = await S.writeMadeFrom(admin, acc, rows);
    if (n === "missing") {
      console.log("wardrobe_items.made_from went missing — stopped.");
      return;
    }
    filledAll += n;
    console.log(`DONE ${line}`);
  }
  console.log(apply ? `checked ${filledAll} (only where made_from_checked was false)` : "dry-run: nothing written (add --apply)");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  },
);
