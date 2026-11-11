// Her avatar on the server (UI4, 2026-11-11 — opus5-changes/2026-11-11-reference-slots/DECISIONS.md 6). SERVER ONLY: the
// service-role client, every read scoped to the user. For the reads that select `characters` rows themselves rather than the
// whole character (src/lib/search/server.ts readCharacters → ⌘K and History's names; src/lib/reviews/store.ts namesFor → the
// Reviews board and a review's page). The rule is lib/characters characterAvatar's: slot 01's ORIGINAL (`url`, never the
// no-background copy), else her thumbnail (`avatar_url`), else null. A face with no slot (from before the slots) is no avatar.
// A failed read (before phase-cf there is no slot column) answers no faces, so every avatar is `avatar_url`.
import type { SupabaseClient } from "@supabase/supabase-js";
import { FACE_SLOT } from "@/lib/characterSlots";

/** ids per read (an `in` list in the URL) */
const IDS_PER_READ = 100;

/** Each character's slot-01 picture: character id → its original's URL. One row per character at most (the unique index
 *  character_assets_one_slot); the first is kept all the same. */
export async function slotFaces(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const faces = new Map<string, string>();
  const list = [...new Set(ids)];
  for (let i = 0; i < list.length; i += IDS_PER_READ) {
    try {
      const { data, error } = await admin
        .from("character_assets")
        .select("character_id, url")
        .eq("user_id", userId)
        .eq("slot", FACE_SLOT)
        .in("character_id", list.slice(i, i + IDS_PER_READ))
        .limit(1000);
      if (error || !Array.isArray(data)) continue;
      for (const a of data as { character_id?: unknown; url?: unknown }[]) {
        if (typeof a.character_id === "string" && typeof a.url === "string" && a.url && !faces.has(a.character_id)) faces.set(a.character_id, a.url);
      }
    } catch {
      // none for these ids
    }
  }
  return faces;
}

/** Her avatar from her 01 (slotFaces) and her row's avatar_url, in characterAvatar's order. */
export const avatarOf = (face: string | null | undefined, avatarUrl: unknown): string | null =>
  face || (typeof avatarUrl === "string" && avatarUrl ? avatarUrl : null);
