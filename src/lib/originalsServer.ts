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

import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_ORIGINALS, candidateIdsOfPath, chunksOf, idCandidatesOfStored, originKey, pathShapeOf, segId, storagePathOf } from "@/lib/originals";

const HOSTS = ["https://storage.ascensuslab.com/", "https://storage.realstagram.ai/"];
/** ids in one by-id read (a PostgREST `in` list rides in the URL) */
export const ID_CHUNK = 100;

type MediaRow = { id: string; media: { url?: string }[] | null };

/** the item's media on `path` → "<id>#<n>" (OG1c's check, unchanged) */
const hitsOn = (row: MediaRow, path: string): string[] => {
  const out: string[] = [];
  (row.media ?? []).forEach((m, n) => {
    if (typeof m?.url === "string" && storagePathOf(m.url) === path) out.push(originKey({ id: row.id, n }));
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
  await Promise.all(
    chunksOf(all, ID_CHUNK).map(async (part) => {
      const { data } = await admin.from("trending_items").select("id").in("id", part);
      for (const r of (data ?? []) as { id: string }[]) there.add(r.id);
    }),
  );
  return stored.map((s, i) => cands[i].find((id) => there.has(id) && segId(id) === s) ?? null);
}
