// OG1c (2026-12-03): the Trending originals behind the agency's own files on our storage (`trends/…` — an item's media is
// that file itself, its name the agency's, so no key says which item it is). Looked up by the file's path in the items'
// media (trending_items.media[n].url), either storage host. Server only (the run route's stamp). Never throws: a failed
// look-up leaves the run without those originals (logged).

import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_ORIGINALS, originKey, storagePathOf } from "@/lib/originals";

const HOSTS = ["https://storage.ascensuslab.com/", "https://storage.realstagram.ai/"];

export async function originalsOfFiles(admin: SupabaseClient, urls: readonly string[]): Promise<string[]> {
  const paths = [...new Set(urls.map(storagePathOf))].slice(0, MAX_ORIGINALS);
  if (!paths.length) return [];
  const out = new Set<string>();
  try {
    await Promise.all(
      paths.map(async (path) => {
        const or = HOSTS.map((h) => `media.cs.${JSON.stringify([{ url: h + path }])}`).join(",");
        const { data, error } = await admin.from("trending_items").select("id, media").or(or).limit(5);
        if (error) throw new Error(error.message);
        for (const row of (data ?? []) as { id: string; media: { url?: string }[] | null }[]) {
          (row.media ?? []).forEach((m, n) => {
            if (typeof m?.url === "string" && storagePathOf(m.url) === path) out.add(originKey({ id: row.id, n }));
          });
        }
      }),
    );
  } catch (e) {
    console.warn(`originals: the agency files could not be looked up (${e instanceof Error ? e.message : String(e)})`);
  }
  return [...out];
}
