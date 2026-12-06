// TO1 (2026-12-05) — the one-off backfill of the collab reels a followed profile shares with another one
// (store.ts sharedItemIds: one row per reel, owned by the profile that brought it first; the OTHER profile lists its id
// in trending_profiles.raw.lab_shared_items). The library walks record them from now on (upsertItems), but an
// incremental walk stops at the first known page, so the old shared reels (e.g. @harleyystein's 47, owned by @galgool_)
// need this one read of every library. Reads the CRM's /reels and /posts ids only; writes nothing but that raw key.
// Idempotent. Dry run by default (counts only).
//
//   npm run trending:shared-backfill                       every followed profile, counts only
//   npm run trending:shared-backfill -- --apply            … written
//   npm run trending:shared-backfill -- --handle harleyystein [--apply]
// Settings: .env.local (service role + the agency's API). Values are never printed.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
const apply = process.argv.includes("--apply");
const hi = process.argv.indexOf("--handle");
const only = hi > 0 ? (process.argv[hi + 1] ?? "").replace(/^@/, "").toLowerCase() : null;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (.env.local)");
const { createClient } = await import("@supabase/supabase-js");
const admin = createClient(url, key, { auth: { persistSession: false } });
const { agencyGet } = await import("@/lib/trending/agency");
const { sharedItemIds, withShared } = await import("@/lib/trending/store");

type Prof = { handle: string; network: string; raw: Record<string, unknown>; removed_at: string | null };
let q = admin.from("trending_profiles").select("handle, network, raw, removed_at");
if (only) q = q.eq("handle", only);
const { data: profs, error } = await q;
if (error || !profs) throw new Error(`trending_profiles: ${error?.message ?? "unreadable"}`);

/** every id of one CRM library (reels or posts) */
async function libraryIds(p: Prof, what: "reels" | "posts"): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | null = null;
  for (let n = 0; n < 200; n++) {
    const path = `/api/v1/profiles/${encodeURIComponent(p.handle)}/${what}?network=${p.network}&status=all&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    type Page = { items?: { id?: unknown }[]; next_cursor?: string | null };
    let d = null as Page | null;
    for (let t = 0; t < 3; t++) {
      try {
        d = (await agencyGet(path)) as Page | null;
        break;
      } catch (e) {
        if (t === 2) throw e;
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
    if (!d) return ids; // 404: not followed by the CRM any more
    for (const it of d.items ?? []) if (typeof it.id === "string") ids.push(it.id);
    cursor = d.next_cursor ?? null;
    if (!cursor) return ids;
  }
  return ids;
}

let profilesWithShared = 0;
let sharedTotal = 0;
let written = 0;
let failed = 0;
async function one(p: Prof): Promise<void> {
  try {
    const ids = [...(await libraryIds(p, "reels")), ...(await libraryIds(p, "posts"))];
    const shared: string[] = [];
    for (let k = 0; k < ids.length; k += 200) {
      const { data, error: e } = await admin.from("trending_items").select("id, profile_handle").in("id", ids.slice(k, k + 200));
      if (e) throw new Error(e.message);
      for (const r of (data ?? []) as { id: string; profile_handle: string | null }[]) {
        if (r.profile_handle && r.profile_handle.toLowerCase() !== p.handle.toLowerCase()) shared.push(r.id);
      }
    }
    if (!shared.length) return;
    profilesWithShared++;
    sharedTotal += shared.length;
    const raw = withShared(p.raw, shared);
    console.log(`@${p.handle} (${p.network}): ${shared.length} shared (${sharedItemIds(p.raw).length} already listed)${raw ? "" : " — nothing new"}`);
    if (apply && raw) {
      const { error: e } = await admin.from("trending_profiles").update({ raw }).eq("handle", p.handle).eq("network", p.network);
      if (e) throw new Error(e.message);
      written++;
    }
  } catch (e) {
    failed++;
    console.log(`@${p.handle} (${p.network}): FAILED ${e instanceof Error ? e.message : String(e)}`);
  }
}

const list = (profs as Prof[]).filter((p) => !p.removed_at || only);
for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(one));
console.log(`\n${list.length} profiles read · ${profilesWithShared} share reels (${sharedTotal} ids) · ${apply ? `${written} written` : "dry run (--apply writes)"} · ${failed} failed`);
process.exit(failed ? 1 : 0);
