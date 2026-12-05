// TO1b (2026-12-05) — the one-off FULL re-read of every followed profile's library (/reels + /posts, to the end), so the
// library rows stored when the CRM's `updated_at` meant the mirroring time take the CRM's current version now (store.ts
// libraryCurrent: a library read with a new etag updates the row). 136 746 live library rows had no stats; the daily walk
// (≤ 20 pages a library, store.ts INCREMENTAL_PAGES) would reach the old pages only slowly. The same code as the daily
// walk (reconcile.ts walkLibrary { full: true } → store.upsertItems): KP1 kept — nothing hidden, deleted or nulled (a
// null stat keeps the number held, `media: []` keeps the media held). Writes only what a walk writes.
// Gentle with the CRM: one profile, one page at a time, a pause between pages; a 429 / 5xx / timeout is retried with a
// growing wait (a 503 = « try later », never read as an empty page); a refused key stops the run. One profile's failure
// never stops the run (named at the end; re-run it with --handle).
//
//   npm run trending:library-reread                         counts only: library rows without stats, per profile
//   npm run trending:library-reread -- --apply              every profile the CRM lists, read to the end and written
//   npm run trending:library-reread -- --handle chazcartii [--apply]
//   npm run trending:library-reread -- --after <handle> --apply   resume after a handle (profiles in handle order)
//   … --concurrency 4                                       4 profiles at a time (≤ 6; each row write is one round trip)
// Settings: .env.local (service role + TRENDING_API_URL / TRENDING_API_KEY). Values are never printed.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const argOf = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] ?? "").replace(/^@/, "").toLowerCase() : null;
};
const only = argOf("--handle");
const after = argOf("--after");
const concurrency = Number(argOf("--concurrency") ?? 1) || 1;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (.env.local)");
const { createClient } = await import("@supabase/supabase-js");
const admin = createClient(url, key, { auth: { persistSession: false } });
const { agencyGet } = await import("@/lib/trending/agency");
const { walkLibrary } = await import("@/lib/trending/reconcile");
const { readProfile } = await import("@/lib/trending/shape");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PAGE_PAUSE_MS = 400;
const WAITS_MS = [5_000, 15_000, 45_000, 120_000, 300_000, 600_000];

/** agencyGet with the waits: 404 → null (not followed); a refused key → thrown at once; anything else retried */
async function gentleGet(path: string): Promise<unknown | null> {
  for (let t = 0; ; t++) {
    try {
      const d = await agencyGet(path);
      await sleep(PAGE_PAUSE_MS);
      return d;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/refused our key/.test(msg) || t >= WAITS_MS.length) throw e;
      console.warn(`  wait ${WAITS_MS[t] / 1000} s (${msg.slice(0, 120)})`);
      await sleep(WAITS_MS[t]);
    }
  }
}

/** live library rows of one profile (or all) with no stats at all (raw.stats null) — a count the database may time out
 *  on (the whole table): retried, then « ? » (a count never stops the run) */
async function noStats(handle?: string): Promise<number | "?"> {
  for (let t = 0; t < 3; t++) {
    let q = admin.from("trending_items").select("id", { count: "exact", head: true }).eq("source", "profile").is("deleted_at", null).is("raw->stats", null);
    if (handle) q = q.eq("profile_handle", handle);
    const { count, error } = await q;
    if (!error) return count ?? 0;
    await sleep(10_000);
  }
  return "?";
}

const raw = (await gentleGet("/api/v1/profiles")) as { profiles?: unknown[] } | null;
let profiles = (Array.isArray(raw?.profiles) ? raw.profiles : []).map((r) => readProfile(r)).filter((p): p is NonNullable<typeof p> => p !== null);
if (!profiles.length) throw new Error("the CRM listed no profiles — nothing read (never treated as empty)");
profiles.sort((a, b) => a.handle.localeCompare(b.handle));
if (only) profiles = profiles.filter((p) => p.handle.toLowerCase() === only);
if (after) profiles = profiles.filter((p) => p.handle.toLowerCase() > after);

const before = await noStats();
console.log(`${profiles.length} profile(s) · live library rows without stats: ${before}${apply ? "" : " · dry run (counts only)"}`);
const t0 = Date.now();
let seen = 0;
let changed = 0;
let inserted = 0;
const failed: string[] = [];
let done = 0;
async function one(p: (typeof profiles)[number]): Promise<void> {
  const b = await noStats(p.handle);
  if (!apply) {
    if (b) console.log(`@${p.handle} ${p.network}: ${b} without stats`);
    return;
  }
  const c = { seen: 0, changed: 0, new: 0 };
  const errs: string[] = [];
  for (const lib of ["reels", "posts"] as const) {
    try {
      await walkLibrary(admin, p, lib, gentleGet, {
        full: true,
        onPage: (u) => {
          c.seen += u.seen;
          c.changed += u.changed;
          c.new += u.new;
        },
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/refused our key/.test(msg)) throw e;
      errs.push(`${lib}: ${msg.slice(0, 160)}`);
    }
  }
  seen += c.seen;
  changed += c.changed;
  inserted += c.new;
  if (errs.length) failed.push(`@${p.handle} (${errs.join(" · ")})`);
  const a = await noStats(p.handle);
  const min = ((Date.now() - t0) / 60_000).toFixed(1);
  console.log(`[${++done}/${profiles.length} ${min} min] @${p.handle}: read ${c.seen}, updated ${c.changed}, new ${c.new} · without stats ${b} → ${a}${errs.length ? ` · FAILED ${errs.join(" · ")}` : ""}`);
}
// --concurrency n: n profiles at a time (default 1). The time goes into the row writes (one round trip each), so the
// CRM still sees one page per worker now and then, never a burst.
let next = 0;
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, concurrency)) }, async () => {
  while (next < profiles.length) await one(profiles[next++]);
}));
const after2 = await noStats();
console.log(`done in ${((Date.now() - t0) / 60_000).toFixed(1)} min · read ${seen}, updated ${changed}, new ${inserted} · without stats ${before} → ${after2}`);
if (failed.length) console.log(`failed (re-run with --handle): ${failed.join(" ; ")}`);
