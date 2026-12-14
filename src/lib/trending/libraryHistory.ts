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
// SV4 (2026-12-14): opening Saved prepares every library its reels need (`warmLibraries`), after the answer: at most
// WARM_PARALLEL at once, behind any request someone waits for. A read asked for by both is one read (`kept`), and the wait of
// a visitor brings it to the front. `npm run saved:golden` (sv2), `npm run saved-rank:golden` (d).

import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { profileKey } from "@/lib/trending/feed";
import { libraryMultipliersRaw, needsLibrary, roundViral, sampleOfRow, type ReelSample } from "@/lib/trending/libraryViral";
import { SHARED_ITEMS_KEY } from "@/lib/trending/store";
import { readLibraryRows } from "@/lib/trending/stored";

export const HISTORY_TTL_MS = 10 * 60_000;
export const HISTORY_PARALLEL = 16;
/** …and what nobody waits for (the warm-up, a copy read again) starts only while fewer than this run */
export const WARM_PARALLEL = 5;
/** a library read that has not answered by then counts as failed: the list never hangs on it */
export const HISTORY_WAIT_MS = 8_000;
const HISTORY_MAX = 600;
/** the copy the instances share: read again (after the answer) once older than this. SV4: 2 h, was 30 min: every opening of
 *  Saved now asks for every library, and a median counts only reels over 24 h old, which hardly move in 2 h… */
export const SHARED_FRESH_S = 2 * 60 * 60;
/** …and never answered past this age: the library is then read first. SV4: 7 days, was 24 h (the first Trending of a quiet
 *  day waited for everything): a reel's median is the 12 reels posted BEFORE it, so a week changes only the newest ones', and
 *  the opening that finds an old copy has it read again at once */
export const SHARED_MAX_MS = 7 * 24 * 60 * 60_000;

/** a reel as the median reads it (one value out of `raw`, never `raw` whole) */
const SAMPLE_COLS = "id, agency_created_at, stats:raw->stats";
type SampleRow = { id: string; agency_created_at: string | null; stats?: unknown };
/** a reel asked for, as its owner is found and its number computed */
export type OwnerRow = SampleRow & { type?: string; source?: string; network: string; profile_handle: string | null };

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

/** a read's place in the line: `urgent` = someone waits for it; `answered` = its library is here (what still runs is a copy
 *  read again) */
type Job = { urgent: boolean; answered?: boolean };
const kept = new Map<string, { at: number; library: Promise<ReelSample[]>; job: Job }>();
/** for the goldens */
export const resetLibraryHistory = (): void => kept.clear();

let running = 0;
const waiting: { job: Job; go: () => void }[] = [];
/** the free slots to the next in line: what someone waits for first; the rest only while under WARM_PARALLEL run */
function pump(): void {
  while (waiting.length && running < HISTORY_PARALLEL) {
    const first = waiting.findIndex((w) => w.job.urgent);
    if (first < 0 && running >= WARM_PARALLEL) return;
    running++;
    waiting.splice(Math.max(first, 0), 1)[0].go();
  }
}
/** at most HISTORY_PARALLEL at once, the whole instance over */
async function inTurn<T>(job: Job, work: () => Promise<T>): Promise<T> {
  await new Promise<void>((go) => {
    waiting.push({ job, go });
    pump();
  });
  try {
    return await work();
  } finally {
    running--;
    pump();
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

type Owner = { handle: string; network: string };
/** the libraries of these owners (by profileKey) in `kept`, the ones not there yet asked for. `urgent` = the caller waits:
 *  a read already in line for the warm-up comes to the front */
function keepLibraries(admin: SupabaseClient, owners: ReadonlyMap<string, Owner>, o: { now: number; shared?: SharedStore; urgent: boolean }): void {
  const missing: [string, Owner][] = [];
  for (const [k, owner] of owners) {
    const entry = kept.get(k);
    if (!entry || o.now - entry.at >= HISTORY_TTL_MS) missing.push([k, owner]);
    else if (o.urgent && !entry.job.answered) entry.job.urgent = true;
  }
  pump();
  if (!missing.length) return;
  // asked once, by the first library that is really read
  let profiles: ReturnType<typeof followedOf> | null = null;
  const followed = () => (profiles ??= followedOf(admin, [...new Set(missing.map(([, x]) => x.handle))]));
  if (kept.size + missing.length > HISTORY_MAX) for (const k of [...kept.keys()].slice(0, HISTORY_MAX / 2)) kept.delete(k);
  for (const [k, owner] of missing) {
    const read = async (): Promise<KeptLibrary> => {
      const who = followed();
      who.catch(() => {}); // awaited below, which says so
      const lib = await readLibraryRows<SampleRow>(admin, { ...owner, raw: async () => (await who).get(k) }, "reel", SAMPLE_COLS);
      const reels = (await who).has(k) ? lib.map(sampleOfRow) : [];
      return { at: Date.now(), reels: reels.flatMap((r): KeptLibrary["reels"] => (r.views === null ? [] : [[r.views, r.postedAt]])) };
    };
    const job: Job = { urgent: o.urgent };
    const turn = async () => {
      const lib = await inTurn(job, () => within(read()));
      entry.library = Promise.resolve(samplesOf(lib)); // (an old copy was answered meanwhile: the new one from now on)
      return lib;
    };
    const library = (o.shared ? o.shared(k, turn) : turn()).then((lib) => {
      Object.assign(job, { urgent: false, answered: true });
      return samplesOf(lib);
    });
    const entry = { at: o.now, library, job };
    kept.set(k, entry);
    // a failed read is never kept
    library.catch(() => {
      if (kept.get(k) === entry) kept.delete(k);
    });
  }
}

/** SV4: the libraries of every followed profile among these reels, prepared for the next one who asks (the Trending sorts):
 *  nobody waits for it. Owners from plain columns (nothing out of `raw`); a library kept here or fresh in the shared store
 *  costs no database read. → how many, and how many were not read (asked again by the next one) */
export async function warmLibraries(admin: SupabaseClient, ids: readonly string[], opts: { now?: number; shared?: SharedStore } = {}): Promise<{ libraries: number; failed: number }> {
  const owners = new Map<string, Owner>();
  await Promise.all(
    parts([...new Set(ids)], 150).map((part) =>
      inTurn({ urgent: false }, async () => {
        const { data, error } = await admin.from("trending_items").select("network, profile_handle").in("id", part).eq("source", "profile").eq("type", "reel");
        if (error) throw new Error(error.message);
        for (const r of (data ?? []) as { network: string; profile_handle: string | null }[]) if (r.profile_handle) owners.set(profileKey(r.network, r.profile_handle), { handle: r.profile_handle, network: r.network });
      }),
    ),
  );
  keepLibraries(admin, owners, { now: opts.now ?? Date.now(), shared: opts.shared, urgent: false });
  const ends = await Promise.allSettled([...owners.keys()].map((k) => kept.get(k)?.library));
  return { libraries: owners.size, failed: ends.filter((e) => e.status === "rejected").length };
}

/** id → its multiplier (rounded; null = the Hub shows none) for the reels of `ids` whose number the Hub computes. `rows` =
 *  those reels' own rows when the caller holds them (nothing read for them here); `shared` = the instances' common store.
 *  A reel that needs its library (needsLibrary) and is absent from the answer = that library could not be read */
export async function libraryViralOf(
  admin: SupabaseClient,
  ids: readonly string[],
  opts: { now?: number; rows?: readonly OwnerRow[]; shared?: SharedStore } = {},
): Promise<Map<string, number | null>> {
  const now = opts.now ?? Date.now();
  const out = new Map<string, number | null>();
  const asked = new Set(ids);
  const rows =
    opts.rows?.filter((r) => asked.has(r.id)) ??
    (
      await Promise.all(
        parts([...asked], 100).map((part) =>
          inTurn({ urgent: true }, async () => {
            const { data, error } = await admin.from("trending_items").select(`${SAMPLE_COLS}, type, source, network, profile_handle`).in("id", part).eq("source", "profile").eq("type", "reel");
            if (error) throw new Error(error.message);
            return (data ?? []) as unknown as OwnerRow[];
          }),
        ),
      )
    ).flat();
  const byOwner = new Map<string, { handle: string; network: string; reels: ReelSample[] }>();
  for (const r of rows) {
    if (!r.profile_handle || !needsLibrary(r)) continue;
    const k = profileKey(r.network, r.profile_handle);
    const o = byOwner.get(k) ?? { handle: r.profile_handle, network: r.network, reels: [] };
    o.reels.push(sampleOfRow(r));
    byOwner.set(k, o);
  }

  keepLibraries(admin, byOwner, { now, shared: opts.shared, urgent: true });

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
