// The trending MIRROR from the shell (slice SY1, 2026-10-31 — docs/TRENDING.md "The mirror (SY1)"; src/lib/trending/mirror.ts):
//   npm run trending:mirror -- --dry-run     the plan, HERE, against the live agency API (GETs only) and the database of
//                                            .env.local through the service role — READ-ONLY: the client is wrapped so any
//                                            insert / update / upsert / delete / rpc throws, and the mirror's dry run calls
//                                            none. Prints the planned actions per collection (counts; the libraries it would
//                                            take by handle). Writes nothing anywhere.
//   npm run trending:mirror -- --verify      read-only too: /api/v1/sync's list lengths beside our live counts (trends,
//                                            profiles, account types, model briefs) — "after one run your counts equal the
//                                            lists" (the agency's check).
//   npm run trending:mirror [-- --full]      triggers the Trigger.dev task trending-mirror on the environment whose
//                                            TRIGGER_SECRET_KEY is set (Fable, after the deploy + phase-bv) — the run itself
//                                            happens on the worker, never on this machine.
// Settings: the environment first; .env.local fills only what is missing (process.loadEnvFile never overrides). Values are
// never printed.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);

/** the service-role client, wrapped: every write method of every table, and rpc / channel / storage, throws */
async function readOnlyAdmin(): Promise<SupabaseClient> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (.env.local)");
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(url, key, { auth: { persistSession: false } });
  const WRITES = new Set(["insert", "update", "upsert", "delete"]);
  const refuse = (what: string) => () => {
    throw new Error(`read-only: ${what} refused (this script writes nothing)`);
  };
  return new Proxy(client, {
    get(target, prop, recv) {
      if (prop === "from") {
        return (table: string) =>
          new Proxy(target.from(table), {
            get(t, p, r) {
              if (typeof p === "string" && WRITES.has(p)) return refuse(`${p} on ${table}`);
              const v = Reflect.get(t, p, r);
              return typeof v === "function" ? v.bind(t) : v;
            },
          });
      }
      if (prop === "rpc" || prop === "channel" || prop === "storage" || prop === "schema") return refuse(String(prop));
      const v = Reflect.get(target, prop, recv);
      return typeof v === "function" ? v.bind(target) : v;
    },
  }) as SupabaseClient;
}

function needAgency() {
  if (!process.env.TRENDING_API_URL || !process.env.TRENDING_API_KEY) throw new Error("needs TRENDING_API_URL + TRENDING_API_KEY (.env.local)");
}

async function dryRun() {
  needAgency();
  const admin = await readOnlyAdmin();
  const { mirror } = await import("@/lib/trending/mirror");
  const { agencyGet } = await import("@/lib/trending/agency");
  let gets = 0;
  const r = await mirror(
    admin,
    { dryRun: true, full: flag("--full") },
    {
      get: (path) => (gets++, agencyGet(path)),
      log: (line) => console.log(line),
      ring: async () => {
        throw new Error("read-only: no ring in a dry run");
      },
      enqueue: async () => {
        throw new Error("read-only: nothing queued in a dry run");
      },
    },
  );
  console.log("\n— the plan (counts) —");
  console.log(
    JSON.stringify(
      {
        generated_at: r.generated_at,
        aborted: r.aborted,
        trends: r.trends && {
          listed: r.trends.listed,
          live_here: r.trends.live,
          to_fetch: r.trends.fetch,
          why: r.trends.fetch_why,
          in_the_list: r.trends.found_in_list,
          list_pages: r.trends.pages,
          by_id: r.trends.per_id,
          deferred: r.trends.deferred,
          unlisted_kept: r.trends.unlisted,
          to_recheck: r.trends.recheck,
          guard: r.trends.guard,
        },
        profiles: r.profiles && { listed: r.profiles.listed, in_sync: r.profiles.sync_listed, new: r.profiles.new, changed: r.profiles.changed, first_etag: r.profiles.first_etag, to_mark_dirty: r.profiles.dirty, unlisted_kept: r.profiles.unlisted, library_etag: r.profiles.library_etag, guard: r.profiles.guard },
        libraries: r.libraries && { dirty: r.libraries.dirty, to_refresh: r.libraries.picked.length },
        account_types: r.account_types && { listed: r.account_types.listed, in_sync: r.account_types.sync_listed, new: r.account_types.new, changed: r.account_types.changed, revived: r.account_types.revived, to_remove: r.account_types.to_remove, skipped: r.account_types.skipped, guard: r.account_types.guard },
        model_briefs: r.model_briefs && { listed: r.model_briefs.listed, in_sync: r.model_briefs.sync_listed, new: r.model_briefs.new, changed: r.model_briefs.changed, to_delete: r.model_briefs.to_delete, guard: r.model_briefs.guard },
        errors: r.errors,
        agency_gets: gets,
        ms: r.ms,
      },
      null,
      2,
    ),
  );
}

async function verify() {
  needAgency();
  const admin = await readOnlyAdmin();
  const { readSync, readLiveTrends, SYNC_PATH } = await import("@/lib/trending/mirror");
  const { agencyGet } = await import("@/lib/trending/agency");
  const sync = readSync(await agencyGet(SYNC_PATH));
  if ("error" in sync) throw new Error(sync.error);
  const count = async (table: string, live: "deleted_at" | "removed_at"): Promise<number | string> => {
    const { count: n, error } = await admin.from(table).select("*", { count: "exact" }).is(live, null).limit(1);
    return error ? `? (${error.message})` : (n ?? 0);
  };
  const rows: [string, number, number | string][] = [
    ["trends", sync.trending.length, (await readLiveTrends(admin)).length],
    ["profiles", sync.profiles.length, await count("trending_profiles", "removed_at")],
    ["account types", sync.account_types.length, await count("trending_account_types", "removed_at")],
    ["model briefs", sync.model_briefs.length, await count("trending_model_briefs", "deleted_at")],
  ];
  console.log(`/api/v1/sync generated_at ${sync.generated_at}`);
  for (const [what, theirs, ours] of rows) console.log(`${what.padEnd(14)} listed ${String(theirs).padStart(5)} · ours live ${String(ours).padStart(5)} · ${theirs === ours ? "EQUAL" : "differs"}`);
}

async function trigger() {
  if (!process.env.TRIGGER_SECRET_KEY) throw new Error("TRIGGER_SECRET_KEY is not set — the key of the Trigger.dev environment to run the mirror on (or --dry-run / --verify here)");
  const { tasks } = await import("@trigger.dev/sdk");
  const payload = { full: flag("--full") };
  const h = await tasks.trigger("trending-mirror", payload);
  console.log(`trending-mirror triggered ${JSON.stringify(payload)} — run ${h.id}. Follow it on Trigger.dev; \`npm run trending:mirror -- --verify\` for the counts.`);
}

async function main() {
  if (flag("--dry-run")) return dryRun();
  if (flag("--verify")) return verify();
  return trigger();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
