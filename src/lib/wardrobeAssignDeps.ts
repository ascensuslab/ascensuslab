// RD1p: the server-side Assign's database deps (wardrobeAssignServer.ts AssignDeps) on the service-role client — every read
// and write scoped to the account (user_id). Shared by POST /api/wardrobe/assign and POST /api/wardrobe/assign/undo.

import type { SupabaseClient } from "@supabase/supabase-js";
import { casRevertLinks, linksOf, readAccountCharacter, writeCharacterLinks } from "@/lib/wardrobeLinks";
import { pairsOfIndex } from "@/lib/wardrobeExtractedFrom";
import { readOutfitIndex } from "@/lib/wardrobeOutfitIndexServer";
import type { AssignDeps } from "@/lib/wardrobeAssignServer";

const chunk = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

export function assignDeps(admin: SupabaseClient, accountId: string, ownerIds: readonly string[], actor: string | null): AssignDeps {
  return {
    characters: async (ids) => {
      const found = await Promise.all([...new Set(ids)].map((id) => readAccountCharacter(admin, accountId, id)));
      return new Set(found.filter((c): c is NonNullable<typeof c> => !!c).map((c) => c.id.toLowerCase()));
    },
    items: async (ids) => {
      // RS1: the Raw sort's answer only (labels->sort), never the whole labels — an unassigned « product » is Clean
      const reads = await Promise.all(chunk([...new Set(ids)], 100).map((part) => admin.from("wardrobe_items").select("id, url, kind, raw_sort:labels->sort").eq("user_id", accountId).in("id", part)));
      const out: { id: string; url: string; kind: string; labels?: Record<string, unknown> }[] = [];
      for (const { data, error } of reads) {
        if (error) throw new Error(`wardrobe_items read: ${error.message}`);
        for (const r of (data ?? []) as { id: unknown; url: unknown; kind: unknown; raw_sort?: unknown }[]) {
          out.push({ id: String(r.id).toLowerCase(), url: String(r.url), kind: String(r.kind), ...(r.raw_sort ? { labels: { sort: r.raw_sort } } : {}) });
        }
      }
      return out;
    },
    linksOf: (ids) => linksOf(admin, accountId, ids),
    pairs: async () => pairsOfIndex(await readOutfitIndex(admin, accountId, ownerIds)),
    link: (ids, character, path) => writeCharacterLinks(admin, accountId, actor, { itemIds: [...ids], characterId: character, on: true, path }),
    revert: (groups) => casRevertLinks(admin, accountId, groups),
  };
}
