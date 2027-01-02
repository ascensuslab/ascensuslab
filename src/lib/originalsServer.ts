// OG1c (2026-12-03): the Trending originals behind the agency's own files on our storage (`trends/…` — an item's media is
// that file itself, its name the agency's, so no key says which item it is). Server only (the run route's stamp, before
// the run is written). Never throws: a failed look-up leaves the run without those originals (logged).
// OL1 (2026-12-14, docs/changes/2026-12-14-originals-lookup-ol1.md): the file's path names the few items it can belong to
// (lib/originals.ts candidateIdsOfPath), read by the primary key in ONE request (ID_CHUNK ids a part) — no more scan of
// every item's media for the URL (`media @>`, ~5.5 s a file on 218,760 items, the files in parallel). The check that
// decides is the same: an item's media[n] on the file's path → "<id>#<n>". A path of a layout the rule does not know is
// still looked up by its URL in the items' media, alone, with one warning naming the layout.
// `realIdsOfStored` (GET /api/originals): the ids behind stored ids (segId), the same way — the candidates by id, then
// segId; no LIKE (~32 s an id).
// OL2 (2026-12-14, docs/changes/2026-12-14-originals-lookup-ol2.md): `originalItems` is GET /api/originals' read. The
// stored ids' candidates are read BESIDE the items of the ids as sent (they waited for that read before), and only for
// the ids without a colon: every real id has one (all 218,760 on 2026-12-14) and segId writes none, so the candidates of
// an id with a colon never matched (`segId(candidate) === id` can't hold). The ids without one are still read as they
// are too (in the same round: the mock source's ids, `m-<hash>`, have none), and a candidate only answers for an id that
// read did not find — today's answer, in 2 rounds instead of up to 4 + the store's chunks one after the other.

import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_ORIGINALS, candidateIdsOfPath, chunksOf, idCandidatesOfStored, originKey, pathShapeOf, segId, storagePathOf } from "@/lib/originals";
import { parallel } from "@/lib/parallel";
import { timedPart, type Timings } from "@/lib/serverTiming";
import type { TrendingSource } from "@/lib/trending/source";
import type { TrendingItem } from "@/lib/trending/types";

const HOSTS = ["https://storage.ascensuslab.com/", "https://storage.realstagram.ai/"];
/** ids in one by-id read (a PostgREST `in` list rides in the URL) */
export const ID_CHUNK = 100;
/** OL2: how many of realIdsOfStored's reads run at once (GET /api/originals' 200 ids ≈ 4 reads: one round) */
export const ID_LANES = 4;

type MediaRow = { id: string; media: { url?: string }[] | null };

/** the item's media on `path` → "<id>#<n>" (OG1c's check). TD1b: the agency's Worker address of the same key
 *  (`/o/trends/…`) is that file too — an item can be stored on our file while its feed still names the Worker's */
const hitsOn = (row: MediaRow, path: string): string[] => {
  const out: string[] = [];
  (row.media ?? []).forEach((m, n) => {
    if (typeof m?.url === "string" && storagePathOf(m.url).replace(/^o\//, "") === path) out.push(originKey({ id: row.id, n }));
  });
  return out;
};

export async function originalsOfFiles(admin: SupabaseClient, urls: readonly string[]): Promise<string[]> {
  const paths = [...new Set(urls.map(storagePathOf))].slice(0, MAX_ORIGINALS);
  if (!paths.length) return [];
  /** each path's hits, filled as the reads answer; read back in the paths' order */
  const found = new Map<string, string[]>(paths.map((p) => [p, []]));
  const note = (row: MediaRow, path: string) => {
    for (const k of hitsOn(row, path)) if (!found.get(path)!.includes(k)) found.get(path)!.push(k);
  };
  try {
    // every candidate id once, with the paths it may hold
    const byId = new Map<string, string[]>();
    const unknown: string[] = [];
    for (const path of paths) {
      const ids = candidateIdsOfPath(path);
      if (!ids) unknown.push(path);
      else for (const id of ids) byId.set(id, [...(byId.get(id) ?? []), path]);
    }
    if (unknown.length) console.warn(`originals: ${unknown.length} agency file(s) of a layout the id rule does not know (${[...new Set(unknown.map(pathShapeOf))].join(", ")}) — looked up by URL`);
    await Promise.all([
      ...chunksOf([...byId.keys()], ID_CHUNK).map(async (part) => {
        const { data, error } = await admin.from("trending_items").select("id, media").in("id", part);
        if (error) throw new Error(error.message);
        for (const row of (data ?? []) as MediaRow[]) for (const path of byId.get(row.id) ?? []) note(row, path);
      }),
      // OG1c's look-up, for a layout the rule does not know (none on 2026-12-14)
      ...unknown.map(async (path) => {
        const or = HOSTS.map((h) => `media.cs.${JSON.stringify([{ url: h + path }])}`).join(",");
        const { data, error } = await admin.from("trending_items").select("id, media").or(or).limit(5);
        if (error) throw new Error(error.message);
        for (const row of (data ?? []) as MediaRow[]) note(row, path);
      }),
    ]);
  } catch (e) {
    console.warn(`originals: the agency files could not be looked up (${e instanceof Error ? e.message : String(e)})`);
  }
  return [...new Set(paths.flatMap((p) => found.get(p)!))];
}

/** the real item ids behind stored ids (`stored[i]` → its item's id, or null when none is): the candidates of each
 *  (idCandidatesOfStored) read by id in ID_CHUNK parts, the one whose segId is the stored id. A failed read → null for
 *  its ids (as a failed LIKE was). */
export async function realIdsOfStored(admin: SupabaseClient, stored: readonly string[]): Promise<(string | null)[]> {
  const cands = stored.map(idCandidatesOfStored);
  const all = [...new Set(cands.flat())];
  const there = new Set<string>();
  await parallel(chunksOf(all, ID_CHUNK), ID_LANES, async (part) => {
    try {
      const { data } = await admin.from("trending_items").select("id").in("id", part);
      for (const r of (data ?? []) as { id: string }[]) there.add(r.id);
    } catch {
      // a read that throws: null for its ids, as a failed one
    }
  });
  return stored.map((s, i) => cands[i].find((id) => there.has(id) && segId(id) === s) ?? null);
}

/** GET /api/originals' Server-Timing (measure only): gate (the session + the lock check) · direct (the items of the ids
 *  as sent) · cands (the stored ids' candidates, beside it) · more (the items behind the stored ids found) · json · bytes
 *  (the body's size, in the dur field) · n (the items answered) · rounds (DB rounds in a row after the gate: 1 or 2) */
export const ORIGINALS_TIMING_PARTS = ["gate", "direct", "cands", "more", "json", "bytes", "n", "rounds"] as const;
export type OriginalsPart = (typeof ORIGINALS_TIMING_PARTS)[number];

/** the stored ids worth a candidate read: no colon (a real id has one), an underscore (segId's mark), no `%` */
export const storedFormOf = (id: string): boolean => !id.includes(":") && id.includes("_") && !id.includes("%");

/** The items behind `ids` (GET /api/originals): the ids as sent (source.getMany) and, BESIDE that read, the real ids of
 *  the stored ones (storedFormOf → realIdsOfStored); then the items of the real ids whose stored id the first read did
 *  not find. The answer of OL1's route (the ids as sent, then the not-found stored ids' candidates, then their items),
 *  the same Map in the same order; a failed items read throws as before. */
export async function originalItems(source: Pick<TrendingSource, "getMany">, admin: SupabaseClient, ids: readonly string[], t?: Timings<OriginalsPart>): Promise<TrendingItem[]> {
  const stored = ids.filter(storedFormOf);
  const [got, real] = await Promise.all([
    timedPart(t, "direct", () => source.getMany([...ids])),
    stored.length ? timedPart(t, "cands", () => realIdsOfStored(admin, stored)) : Promise.resolve([] as (string | null)[]),
  ]);
  if (t) t.rounds = 1;
  const want = real.filter((r, i): r is string => !!r && !got.has(stored[i]));
  if (want.length) {
    const more = await timedPart(t, "more", () => source.getMany(want));
    for (const [id, it] of more) got.set(id, it);
    if (t) t.rounds = 2;
  }
  return [...got.values()];
}
