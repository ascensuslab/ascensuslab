// Trending — the ↗ / ↘ multiplier of followed profiles' reels, asked by reel id, across profiles (SV2, 2026-12-14: the
// Saved tab). SERVER-ONLY. The number is the Trending Hub's: each reel's over ITS profile's whole library
// (stored.ts readLibraryRows — the rows a profile's page reads, the shared ones included; libraryViral.ts
// libraryMultipliersRaw), rounded to 0.1 as its badge. The Hub's All content takes the same number from the CRM.
// Only the reels of `source: "profile"` that carry no multiplier are asked for (the mirror's own is kept).
// What is read for a list of ids:
//   1 the ids' rows (light: the owner, the stats), 100 at a time — or nothing: Saved's rank hands in the rows it just read
//   2 for each owner not kept yet: its library's light rows, 1 000 at a time; and, beside them, ONE read of the profiles
//     (who is followed, the ids each shares)
// A library is kept HISTORY_TTL_MS per server instance, as a promise: pages asked at the same moment share one read. At
// most HISTORY_PARALLEL libraries are read at once. One that fails (or takes over HISTORY_WAIT_MS) leaves only its own reels without a number and is read
// again the next time. A profile no longer followed has no library in the Hub: no number.
// SV3 (2026-12-14): why it took 4-7 s cold on www — a row of a library costs the database far more than it weighs: its
// `raw` (kilobytes, compressed, out of line) is unpacked once per `raw->…` asked, and views + posted_at asked twice, over
// every reel of ~90 profiles. So: one value out of `raw` a row (its stats); the owners' rows read once; and a library read by
// one instance is shared with the others (`sharedLibraries`: the platform's data cache, as models/pickerSpecs.ts): read
// again after SHARED_FRESH_S, meanwhile the last one answers (never one older than SHARED_MAX_MS). It holds the numbers the
// medians come from (a reel's own views are always the row's, read now).
// `npm run saved:golden` (sv2).

import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { profileKey } from "@/lib/trending/feed";
import { libraryMultipliersRaw, roundViral, sampleOfRow, type ReelSample } from "@/lib/trending/libraryViral";
import { SHARED_ITEMS_KEY } from "@/lib/trending/store";
import { readLibraryRows } from "@/lib/trending/stored";

export const HISTORY_TTL_MS = 10 * 60_000;
export const HISTORY_PARALLEL = 16;
/** a library read that has not answered by then counts as failed: the list never hangs on it */
export const HISTORY_WAIT_MS = 8_000;
const HISTORY_MAX = 600;
/** the copy the instances share: read again (after the answer) once older than this… */
export const SHARED_FRESH_S = 30 * 60;
/** …and never answered past this age: the library is then read first */
export const SHARED_MAX_MS = 24 * 60 * 60_000;

/** a reel as the median reads it (one value out of `raw`, never `raw` whole) */
const SAMPLE_COLS = "id, agency_created_at, stats:raw->stats";
type SampleRow = { id: string; agency_created_at: string | null; stats?: unknown };
/** a reel asked for, as its owner is found and its number computed */
export type OwnerRow = SampleRow & { type?: string; source?: string; network: string; profile_handle: string | null };
const ownViral = (r: OwnerRow): unknown => (r.stats as { viral_multiplier?: unknown } | null | undefined)?.viral_multiplier;

/** a library as it is kept and shared: each reel's views and date (a reel without views counts in no median), and when it
 *  was read */
export type KeptLibrary = { at: number; reels: [views: number, postedAt: string | null][] };
const samplesOf = (l: KeptLibrary): ReelSample[] => l.reels.map(([views, postedAt], i) => ({ id: String(i), views, postedAt }));
/** a library through a store the instances share: its copy, else `read()` */
export type SharedStore = (key: string, read: () => Promise<KeptLibrary>) => Promise<KeptLibrary>;
/** the platform's data cache. Off the app (a script, a golden) there is none: the read itself */
export const sharedLibraries: SharedStore = async (key, read) => {
  let ran: Promise<KeptLibrary> | null = null;
  const once = () => (ran ??= read());
  try {
    const got = await unstable_cache(once, ["trending-library", "v1", key], { revalidate: SHARED_FRESH_S })();
    return Date.now() - got.at < SHARED_MAX_MS ? got : await once();
  } catch {
    return once(); // a read that failed says so; no shared cache here → the read
  }
};

const kept = new Map<string, { at: number; library: Promise<ReelSample[]> }>();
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

/** id → its multiplier (rounded; null = the Hub shows none) for the reels of `ids` whose number the Hub computes. `rows` =
 *  those reels' own rows when the caller holds them (nothing read for them here); `shared` = the instances' common store */
export async function libraryViralOf(
  admin: SupabaseClient,
  ids: readonly string[],
  opts: { now?: number; rows?: readonly OwnerRow[]; shared?: SharedStore } = {},
): Promise<Map<string, number | null>> {
  const now = opts.now ?? Date.now();
  const out = new Map<string, number | null>();
  const asked = new Set(ids);
  const rows =
    opts.rows?.filter((r) => asked.has(r.id) && r.source === "profile" && r.type === "reel") ??
    (
      await Promise.all(
        parts([...asked], 100).map((part) =>
          inTurn(async () => {
            const { data, error } = await admin.from("trending_items").select(`${SAMPLE_COLS}, network, profile_handle`).in("id", part).eq("source", "profile").eq("type", "reel");
            if (error) throw new Error(error.message);
            return (data ?? []) as unknown as OwnerRow[];
          }),
        ),
      )
    ).flat();
  const byOwner = new Map<string, { handle: string; network: string; reels: ReelSample[] }>();
  for (const r of rows) {
    const reel = sampleOfRow(r);
    if (!r.profile_handle || typeof ownViral(r) === "number" || reel.views === null) continue;
    const k = profileKey(r.network, r.profile_handle);
    const o = byOwner.get(k) ?? { handle: r.profile_handle, network: r.network, reels: [] };
    o.reels.push(reel);
    byOwner.set(k, o);
  }

  const missing = [...byOwner].filter(([k]) => !(kept.has(k) && now - kept.get(k)!.at < HISTORY_TTL_MS));
  if (missing.length) {
    // asked once, by the first library that is really read
    let profiles: ReturnType<typeof followedOf> | null = null;
    const followed = () => (profiles ??= followedOf(admin, [...new Set(missing.map(([, o]) => o.handle))]));
    if (kept.size + missing.length > HISTORY_MAX) for (const k of [...kept.keys()].slice(0, HISTORY_MAX / 2)) kept.delete(k);
    for (const [k, o] of missing) {
      const read = async (): Promise<KeptLibrary> => {
        const who = followed();
        who.catch(() => {}); // awaited below, which says so
        const lib = await readLibraryRows<SampleRow>(admin, { handle: o.handle, network: o.network, raw: async () => (await who).get(k) }, "reel", SAMPLE_COLS);
        const reels = (await who).has(k) ? lib.map(sampleOfRow) : [];
        return { at: Date.now(), reels: reels.flatMap((r): KeptLibrary["reels"] => (r.views === null ? [] : [[r.views, r.postedAt]])) };
      };
      const turn = () => inTurn(() => within(read()));
      const library = (opts.shared ? opts.shared(k, turn) : turn()).then(samplesOf);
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
        // each reel over its library, whether the Hub still lists it or not (deleted from the Hub, still saved)
        for (const [id, m] of libraryMultipliersRaw(o.reels, await entry.library, now)) out.set(id, roundViral(m));
      } catch (e) {
        failed++;
        why = e instanceof Error ? e.message : String(e);
      }
    }),
  );
  if (failed) console.warn(`trending: the library of ${failed} of ${byOwner.size} profiles not read (their reels without a multiplier): ${why}`);
  return out;
}
