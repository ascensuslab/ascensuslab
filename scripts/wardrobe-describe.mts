// The wardrobe's descriptions backfill (slice H4 addendum, 2026-10-14 — docs/TRENDING.md "The hub (H2)", migration
// supabase/phase-bb-wardrobe-descriptions.sql). Run by FABLE from the shell — never by an agent beyond a brief's allowance,
// never from the app:
//   npm run wardrobe:describe                       every outfit with no description: LABELS FIRST (derived, free,
//                                                   instant), then one Claude Haiku 5.5 call for each one with no labels
//                                                   (it writes the labels too), 4 at a time; prints the counts + the cost
//   npm run wardrobe:describe -- --status           no writes: per account, how many are derived / described / missing
//                                                   (and how many of the missing have labels — free to derive)
//   npm run wardrobe:describe -- --user <uuid>      one account only
//   npm run wardrobe:describe -- --force            every outfit again (a derived line re-derived; a model line re-made)
//   npm run wardrobe:describe -- --derive-only      no model call: only the labelled ones
//   npm run wardrobe:describe -- --limit <n>        at most n MODEL calls (derived ones are not counted)
// Settings: the environment first; .env.local fills only what is missing (process.loadEnvFile never overrides). Needs
// NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (+ ANTHROPIC_API_KEY and the R2 keys for the model calls). Values
// are never printed.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const valueOf = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LANES = 4;

async function main() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY");
  const user = valueOf("--user");
  if (user !== undefined && !UUID_RE.test(user)) throw new Error("--user takes an account id (a uuid)");
  const limitRaw = valueOf("--limit");
  const limit = limitRaw === undefined ? Infinity : Number(limitRaw);
  if (!(limit >= 0)) throw new Error("--limit takes a number");
  const { createClient } = await import("@supabase/supabase-js");
  const { WARDROBE_COLS, toWardrobeItem } = await import("@/lib/wardrobeServer");
  const { DERIVED_MODEL, hasLabels, needsDescription } = await import("@/lib/wardrobeDescribe");
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  const rows: ReturnType<typeof toWardrobeItem>[] = [];
  for (let from = 0; ; from += 1000) {
    let q = admin.from("wardrobe_items").select(WARDROBE_COLS).eq("kind", "outfit").order("created_at", { ascending: true }).range(from, from + 999);
    if (user) q = q.eq("user_id", user);
    const { data, error } = await q;
    if (error) throw new Error(`the wardrobe could not be read (${error.message}) — is phase-bb applied?`);
    rows.push(...(data ?? []).map(toWardrobeItem));
    if ((data ?? []).length < 1000) break;
  }

  if (flag("--status")) {
    const by = new Map<string, { derived: number; described: number; missing: number; missingLabelled: number }>();
    for (const r of rows) {
      const c = by.get(r.user_id) ?? { derived: 0, described: 0, missing: 0, missingLabelled: 0 };
      if (!needsDescription(r)) {
        if (r.description_model === DERIVED_MODEL) c.derived++;
        else c.described++;
      } else {
        c.missing++;
        if (hasLabels(r)) c.missingLabelled++;
      }
      by.set(r.user_id, c);
    }
    for (const [u, c] of by) console.log(`${u}  outfits ${c.derived + c.described + c.missing} · derived ${c.derived} · described ${c.described} · missing ${c.missing} (${c.missingLabelled} with labels — free)`);
    if (!by.size) console.log("no outfits");
    return;
  }

  const { describeQuietly } = await import("@/lib/wardrobeDescribeServer");
  const force = flag("--force");
  const todo = rows.filter((r) => needsDescription(r, force));
  const free = todo.filter((r) => hasLabels(r));
  const paid = flag("--derive-only") ? [] : todo.filter((r) => !hasLabels(r)).slice(0, limit);
  const count = { derived: 0, described: 0, failed: 0, skipped: 0 };
  let cost = 0;
  const run = async (list: typeof rows) => {
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(LANES, list.length) }, async () => {
        while (next < list.length) {
          const r = list[next++]!;
          const out = await describeQuietly(admin, r, { force });
          count[out.status]++;
          cost += out.cost_usd;
          if (out.status === "described") console.log(`${r.id}  ${out.description}`);
        }
      }),
    );
  };
  await run(free);
  await run(paid);
  const left = todo.length - free.length - paid.length;
  console.log(`outfits ${rows.length} · to do ${todo.length}: derived ${count.derived} · described ${count.described} · failed ${count.failed} · skipped ${count.skipped}${left ? ` · not run ${left} (--limit / --derive-only)` : ""} · cost $${cost.toFixed(6)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
