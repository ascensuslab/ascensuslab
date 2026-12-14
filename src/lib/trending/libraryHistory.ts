// Trending — the ↗ / ↘ multiplier of followed profiles' reels, asked by reel id, across profiles (SV2, 2026-12-14: the
// Saved tab). SERVER-ONLY. The number is the Trending Hub's: each reel's over ITS profile's whole library
// (stored.ts readLibraryRows — the rows a profile's page reads, the shared ones included; libraryViral.ts
// libraryMultipliersRaw), rounded to 0.1 as its badge. The Hub's All content takes the same number from the CRM.
// Only the reels of `source: "profile"` that carry no multiplier are asked for (the mirror's own is kept).
// What is read for a list of ids:
//   1 the ids' rows (light: the owner, views, posted_at), 100 at a time
//   2 for each owner not kept yet: its library's light rows, 1 000 at a time; and, beside them, ONE read of the profiles
//     (who is followed, the ids each shares)
// A library is kept HISTORY_TTL_MS per server instance, as a promise: pages asked at the same moment share one read. At
// most HISTORY_PARALLEL libraries are read at once. One that fails (or takes over HISTORY_WAIT_MS) leaves only its own reels without a number and is read
// again the next time. A profile no longer followed has no library in the Hub: no number.
// `npm run saved:golden` (sv2).

import type { SupabaseClient } from "@supabase/supabase-js";
import { profileKey } from "@/lib/trending/feed";
import { libraryMultipliersRaw, roundViral, sampleOfRow, type ReelSample } from "@/lib/trending/libraryViral";
import { SHARED_ITEMS_KEY } from "@/lib/trending/store";
import { readLibraryRows } from "@/lib/trending/stored";

export const HISTORY_TTL_MS = 10 * 60_000;
export const HISTORY_PARALLEL = 16;
/** a library read that has not answered by then counts as failed: the list never hangs on it */
export const HISTORY_WAIT_MS = 8_000;
const HISTORY_MAX = 600;

/** a reel as the median reads it (never `raw` whole) */
const SAMPLE_COLS = "id, agency_created_at, views:raw->stats->views, posted_at:raw->stats->posted_at";
type SampleRow = { id: string; agency_created_at: string | null; views?: unknown; posted_at?: unknown };
type OwnerRow = SampleRow & { network: string; profile_handle: string | null; viral?: unknown };
const sampleOf = (r: SampleRow): ReelSample => sampleOfRow({ id: r.id, agency_created_at: r.agency_created_at, stats: { views: r.views, posted_at: r.posted_at } });

type Library = { samples: ReelSample[]; mult: Map<string, number | null> };
const kept = new Map<string, { at: number; library: Promise<Library> }>();
/** for the goldens */
export const resetLibraryHistory = (): void => kept.clear();

let running = 0;
const waiting: (() => void)[] = [];
/** at most HISTORY_PARALLEL at once, the whole instance over; a slot passes straight to the next in line */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= HISTORY_PARALLEL) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

async function within<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error(`no answer in ${HISTORY_WAIT_MS / 1000} s`)), HISTORY_WAIT_MS)))]);
  } finally {
    clearTimeout(timer);
  }
}

const parts = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** the followed profiles of these handles → the ids each shares (a `raw` as sharedItemIds reads it), by profileKey */
async function followedOf(admin: SupabaseClient, handles: readonly string[]): Promise<Map<string, Record<string, unknown>>> {
  const pages = await Promise.all(
    parts(handles, 100).map(async (part) => {
      const { data, error } = await admin.from("trending_profiles").select(`handle, network, shared:raw->${SHARED_ITEMS_KEY}`).in("handle", part).is("removed_at", null);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as { handle: string; network: string; shared?: unknown }[];
    }),
  );
  return new Map(pages.flat().map((p) => [profileKey(p.network, p.handle), { [SHARED_ITEMS_KEY]: p.shared }]));
}

/** id → its multiplier (rounded; null = the Hub shows none) for the reels of `ids` whose number the Hub computes */
export async function libraryViralOf(admin: SupabaseClient, ids: readonly string[], now: number = Date.now()): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  const pages = await Promise.all(
    parts([...new Set(ids)], 100).map((part) =>
      inTurn(async () => {
        const { data, error } = await admin
          .from("trending_items")
          .select(`${SAMPLE_COLS}, network, profile_handle, viral:raw->stats->viral_multiplier`)
          .in("id", part)
          .eq("source", "profile")
          .eq("type", "reel");
        if (error) throw new Error(error.message);
        return (data ?? []) as unknown as OwnerRow[];
      }),
    ),
  );
  const byOwner = new Map<string, { handle: string; network: string; reels: ReelSample[] }>();
  for (const r of pages.flat()) {
    const reel = sampleOf(r);
    if (!r.profile_handle || typeof r.viral === "number" || reel.views === null) continue;
    const k = profileKey(r.network, r.profile_handle);
    const o = byOwner.get(k) ?? { handle: r.profile_handle, network: r.network, reels: [] };
    o.reels.push(reel);
    byOwner.set(k, o);
  }

  const missing = [...byOwner].filter(([k]) => !(kept.has(k) && now - kept.get(k)!.at < HISTORY_TTL_MS));
  if (missing.length) {
    const followed = followedOf(admin, [...new Set(missing.map(([, o]) => o.handle))]);
    followed.catch(() => {}); // each library awaits it and says so
    if (kept.size + missing.length > HISTORY_MAX) for (const k of [...kept.keys()].slice(0, HISTORY_MAX / 2)) kept.delete(k);
    for (const [k, o] of missing) {
      const read = async (): Promise<Library> => {
        const rows = await readLibraryRows<SampleRow>(admin, { handle: o.handle, network: o.network, raw: async () => (await followed).get(k) }, "reel", SAMPLE_COLS);
        const samples = (await followed).has(k) ? rows.map(sampleOf) : [];
        return { samples, mult: libraryMultipliersRaw(samples, samples, now) };
      };
      const library = inTurn(() => within(read()));
      kept.set(k, { at: now, library });
      // a failed read is never kept
      library.catch(() => {
        if (kept.get(k)?.library === library) kept.delete(k);
      });
    }
  }

  let failed = 0;
  let why = "";
  await Promise.all(
    [...byOwner].map(async ([k, o]) => {
      const entry = kept.get(k);
      if (!entry) return;
      try {
        const { samples, mult } = await entry.library;
        // a reel the library no longer lists (deleted from the Hub, still saved): the same rule over what it lists
        const gone = o.reels.filter((r) => !mult.has(r.id));
        const extra = gone.length ? libraryMultipliersRaw(gone, samples, now) : null;
        for (const r of o.reels) out.set(r.id, roundViral(mult.get(r.id) ?? extra?.get(r.id) ?? null));
      } catch (e) {
        failed++;
        why = e instanceof Error ? e.message : String(e);
      }
    }),
  );
  if (failed) console.warn(`trending: the library of ${failed} of ${byOwner.size} profiles not read (their reels without a multiplier): ${why}`);
  return out;
}
