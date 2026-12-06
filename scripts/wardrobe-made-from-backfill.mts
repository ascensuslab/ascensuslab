// RD1l (2026-12-06, Adam: "a raw and its extracted outfit are LINKED and can be found at ANY time"; docs/LIBRARY.md "All
// outfits", docs/changes/2026-12-06-rd1-raw-done.md "RD1l"): the backfill of wardrobe_items.made_from for the outfits saved
// to the Library BEFORE the column existed. NOT RUN by an agent: run by Fable from the shell, after Daniel applied
// supabase/phase-rd1l-wardrobe-made-from.sql, never from the app:
//   npm run made-from:backfill                          DRY-RUN (the default): per account (its id's first 8
//                                                                characters), the Save to Library copies, how many already
//                                                                have made_from, and how many the derived pairs would fill.
//                                                                Reads only: writes nothing.
//   npm run made-from:backfill -- --apply [--account <uuid>]
//                                                                fills them: each copy without made_from gets the FIRST raw
//                                                                of its derived pairs (the SAME index the app reads,
//                                                                wardrobeExtractedFrom.ts buildOutfitIndex — every copy,
//                                                                every generation made by a run, no bound), written by the
//                                                                app's own writer (wardrobeOutfitIndexServer.ts
//                                                                writeMadeFrom: only where made_from is still null, scoped to
//                                                                the account). Re-runnable: a filled copy is never touched.
// A copy whose raw is not found (its run or its raw picture gone) stays null and keeps the app's derived fallback.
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

  const probe = await admin.from("wardrobe_items").select("made_from").limit(1);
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
    const have = own.filter((c) => typeof c.made_from === "string").length;
    // the index WITHOUT made_from (every copy derived) — the pairs as the derived chain finds them
    const idx = await X.buildOutfitIndex({ ...deps, copies: async () => own.map((c) => ({ ...c, made_from: null })), unlinked: undefined }, acc, await ownerIdsOf(admin, acc));
    const todo = new Set(own.filter((c) => c.made_from == null).map((c) => c.id.toLowerCase()));
    const rows: { id: string; madeFrom: string }[] = [];
    for (const p of idx.pairs) if (todo.has(p.clean) && !rows.some((r) => r.id === p.clean)) rows.push({ id: p.clean, madeFrom: p.raw });
    const line = `${short(acc)}: ${own.length} copies · ${have} with made_from · ${rows.length} to fill · ${todo.size - rows.length} not found (${Date.now() - t0} ms)`;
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
  console.log(apply ? `filled ${filledAll} (only where made_from was null)` : "dry-run: nothing written (add --apply)");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  },
);
