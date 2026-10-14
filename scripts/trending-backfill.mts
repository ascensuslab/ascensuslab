// The trending store's backfill (slice T1, 2026-10-14 — docs/TRENDING.md "Stored (T1)"). Run by FABLE from the shell —
// never by an agent, never from the app:
//   npm run trending:backfill                       triggers trending-reconcile { full: true } on the Trigger.dev
//                                                   environment whose TRIGGER_SECRET_KEY is set (prod key = prod). A
//                                                   re-run resumes from the unfinished walk's trending_sync.cursor.
//   npm run trending:backfill -- --status           no trigger: the last walks (trending_sync) and the copy counts
//   npm run trending:backfill -- --incremental [--max-items 50]
//                                                   the daily walk instead ({ full: false }), optionally bounded (the dev
//                                                   check of BRIEF §8, against `npm run trigger:dev`)
// Settings: the environment first; .env.local fills only what is missing (process.loadEnvFile never overrides). Needs
// TRIGGER_SECRET_KEY to trigger; NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY for --status. Values are never printed.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const maxAt = args.indexOf("--max-items");
const maxItems = maxAt >= 0 ? Number(args[maxAt + 1]) : undefined;

async function status() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("--status needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY");
  const { createClient } = await import("@supabase/supabase-js");
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await admin.from("trending_sync").select("id, kind, started_at, finished_at, items_seen, items_new, items_changed, copies_queued, error, cursor").order("started_at", { ascending: false }).limit(5);
  if (error) throw new Error(error.message);
  for (const r of data ?? []) {
    console.log(`${r.started_at} ${r.kind.padEnd(9)} ${r.finished_at ? "finished" : "OPEN    "} seen ${r.items_seen} new ${r.items_new} changed ${r.items_changed} copy tasks ${r.copies_queued}${r.cursor ? " (resumable)" : ""}${r.error ? ` — ${String(r.error).slice(0, 200)}` : ""}`);
  }
  for (const t of ["trending_items", "trending_highlights"] as const) {
    const counts: string[] = [];
    for (const s of ["pending", "done", "failed", "skipped"]) {
      const { count } = await admin.from(t).select("id", { count: "exact", head: true }).eq("copy_status", s);
      counts.push(`${s} ${count ?? 0}`);
    }
    console.log(`${t}: ${counts.join(" · ")}`);
  }
}

async function main() {
  if (flag("--status")) return status();
  if (!process.env.TRIGGER_SECRET_KEY) throw new Error("TRIGGER_SECRET_KEY is not set — the key of the Trigger.dev environment to run the walk on");
  const { tasks } = await import("@trigger.dev/sdk");
  const payload = { full: !flag("--incremental"), ...(Number.isInteger(maxItems) && maxItems! > 0 ? { maxItems } : {}) };
  const h = await tasks.trigger("trending-reconcile", payload);
  console.log(`trending-reconcile triggered ${JSON.stringify(payload)} — run ${h.id}. Follow it on Trigger.dev; \`npm run trending:backfill -- --status\` for the counts.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
