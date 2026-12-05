// KP1 (Adam, 2026-12-05: "content we collected never disappears from our gallery by itself") — the one-off un-hide of
// what the store hid AUTOMATICALLY before KP1. Idempotent. Dry run by default (counts only); `--apply` writes.
//
//   npm run trending:unhide-kp1               the counts per category, nothing written
//   npm run trending:unhide-kp1 -- --apply    clears deleted_at / removed_at on the SAFE categories (B, E)
//   npm run trending:unhide-kp1 -- --all [--apply]   every category (see the flags below)
//
// The store keeps no reason with a hide, so a category is "safe" only when no user deletion can have produced it:
//   B  library items (source 'profile', deleted_at) of a LIVE profile — only the walk / mirror's "not seen in a refresh"
//      (the old deleteUnseenLibrary) hides those: the CRM has no per-item delete in a profile's library, and its
//      item.deleted is sent for Trend Hub cards (a library item it named is read back as soon as its library lists it).
//      → SAFE, cleared by --apply.
//   E  highlights (removed_at) of a LIVE profile — only the old "no longer listed" replacement hides those. → SAFE.
//   A  trends (source <> 'profile', deleted_at) — the CRM's item.deleted (a user deleting the card) OR the old "no longer
//      listed" hide (before 2026-11-19 the CRM's 300-reel cap also dropped cards and announced them as deleted): NOT
//      distinguishable → counted only, never cleared here.
//   C / D / F  library items, profiles, highlights of a REMOVED profile — the webhook's profile.deleted (a user removing
//      the profile) or the old "unlisted" removal, which the CRM only causes by that same user action → counted only.
//   Adam (owner, 2026-12-05) then decided to restore EVERYTHING in the Lab, A and C / D / F included:
//     --include-pre-cap-trends     also clears deleted_at on A (the trends hidden before 2026-11-19 — the cap era)
//     --include-removed-profiles   also clears removed_at on D (the profiles) + library_dirty_at (the CRM no longer follows
//                                  them: a dirty mark would make the hourly mirror ask for their library, get a 404 and
//                                  log an error every hour; nothing re-marks them — only CRM events do, for profiles it
//                                  follows), deleted_at on C (their library items), removed_at on F (their highlights)
//     --all                        both
//   The Lab itself has no delete for a trend, a profile or a highlight (only the CRM's item.deleted / profile.deleted
//   webhook hides them), so no row here can be a Lab user's own deletion — the "Lab-user deletions" count says so.
// Settings: .env.local (service role). Values are never printed.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
const apply = process.argv.includes("--apply");
const all_ = process.argv.includes("--all");
const withTrends = all_ || process.argv.includes("--include-pre-cap-trends");
const withRemoved = all_ || process.argv.includes("--include-removed-profiles");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (.env.local)");
const { createClient } = await import("@supabase/supabase-js");
const admin = createClient(url, key, { auth: { persistSession: false } });

type Row = Record<string, unknown>;
async function all(table: string, cols: string, filter: (q: ReturnType<ReturnType<typeof admin.from>["select"]>) => typeof q): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await filter(admin.from(table).select(cols)).order("id", { ascending: true }).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as Row[]));
    if ((data ?? []).length < 1000) return out;
  }
}

const profiles = (await admin.from("trending_profiles").select("handle, network, removed_at")).data as { handle: string; network: string; removed_at: string | null }[] | null;
if (!profiles) throw new Error("trending_profiles: unreadable");
const liveProfile = new Set(profiles.filter((p) => !p.removed_at).map((p) => `${p.network}:${p.handle}`));
const removedProfiles = profiles.filter((p) => p.removed_at);

// no index serves `deleted_at is not null` (the partial ones are for live rows; a filtered scan passes the 8 s statement
// timeout on ≈ 200 k rows): a keyset walk of the primary key, filtered here
async function hiddenItemsByKeyset(): Promise<Row[]> {
  const out: Row[] = [];
  let last = "";
  for (;;) {
    const { data, error } = await admin.from("trending_items").select("id, source, network, profile_handle, deleted_at, media_count").gt("id", last).order("id", { ascending: true }).limit(1000);
    if (error) throw new Error(`trending_items: ${error.message}`);
    const rows = (data ?? []) as Row[];
    for (const r of rows) if (r.deleted_at) out.push(r);
    if (rows.length < 1000) return out;
    last = String(rows[rows.length - 1].id);
  }
}
const hiddenItems = await hiddenItemsByKeyset();
const trends = hiddenItems.filter((r) => r.source !== "profile");
const library = hiddenItems.filter((r) => r.source === "profile");
const B = library.filter((r) => r.profile_handle && liveProfile.has(`${r.network}:${r.profile_handle}`));
const C = library.filter((r) => !B.includes(r));
const hiddenHl = await all("trending_highlights", "id, handle, network, removed_at", (q) => q.not("removed_at", "is", null));
const E = hiddenHl.filter((r) => liveProfile.has(`${r.network}:${r.handle}`));
const F = hiddenHl.filter((r) => !E.includes(r));
const CAP_END = "2026-11-19";

console.log(`A trends hidden (not distinguishable; --include-pre-cap-trends): ${trends.length} (before ${CAP_END}: ${trends.filter((r) => String(r.deleted_at) < CAP_END).length}, from ${CAP_END}: ${trends.filter((r) => String(r.deleted_at) >= CAP_END).length}; with media: ${trends.filter((r) => Number(r.media_count) > 0).length})`);
console.log(`B library items of a live profile (SAFE): ${B.length} (with media: ${B.filter((r) => Number(r.media_count) > 0).length})`);
console.log(`C library items of a removed profile (--include-removed-profiles): ${C.length}`);
console.log(`D profiles removed (--include-removed-profiles): ${removedProfiles.length}${removedProfiles.length ? ` — ${removedProfiles.map((p) => `${p.network}:${p.handle}`).slice(0, 20).join(", ")}` : ""}`);
console.log(`E highlights of a live profile (SAFE): ${E.length}`);
console.log(`F highlights of a removed profile (--include-removed-profiles): ${F.length}`);

console.log(`Lab-user deletions (left hidden): 0 — the Lab has no delete for trends, profiles or highlights`);
const scope = ["B", "E", ...(withTrends ? ["A"] : []), ...(withRemoved ? ["C", "D", "F"] : [])].join(" + ");
if (!apply) {
  console.log(`dry run — nothing written (--apply would clear ${scope})`);
  process.exit(0);
}
console.log(`applying: ${scope}`);
let items = 0;
let hls = 0;
let trendsCleared = 0;
let profilesCleared = 0;
// the profiles first: their library and highlights read as visible only under a live profile
if (withRemoved) {
  for (const p of removedProfiles) {
    const { data, error } = await admin
      .from("trending_profiles")
      .update({ removed_at: null, library_dirty_at: null })
      .eq("handle", p.handle)
      .eq("network", p.network)
      .not("removed_at", "is", null)
      .select("handle");
    if (error) throw new Error(`trending_profiles: ${error.message}`);
    profilesCleared += data?.length ?? 0;
  }
}
const ids = [...B, ...(withRemoved ? C : [])].map((r) => String(r.id));
for (let i = 0; i < ids.length; i += 200) {
  const { data, error } = await admin.from("trending_items").update({ deleted_at: null }).in("id", ids.slice(i, i + 200)).eq("source", "profile").not("deleted_at", "is", null).select("id");
  if (error) throw new Error(`trending_items: ${error.message}`);
  items += data?.length ?? 0;
}
const tids = withTrends ? trends.map((r) => String(r.id)) : [];
for (let i = 0; i < tids.length; i += 200) {
  const { data, error } = await admin.from("trending_items").update({ deleted_at: null }).in("id", tids.slice(i, i + 200)).neq("source", "profile").not("deleted_at", "is", null).select("id");
  if (error) throw new Error(`trending_items: ${error.message}`);
  trendsCleared += data?.length ?? 0;
}
const hids = [...E, ...(withRemoved ? F : [])].map((r) => String(r.id));
for (let i = 0; i < hids.length; i += 200) {
  const { data, error } = await admin.from("trending_highlights").update({ removed_at: null }).in("id", hids.slice(i, i + 200)).not("removed_at", "is", null).select("id");
  if (error) throw new Error(`trending_highlights: ${error.message}`);
  hls += data?.length ?? 0;
}
console.log(`applied — ${profilesCleared} profiles, ${items} library items, ${trendsCleared} trends and ${hls} highlights visible again`);
