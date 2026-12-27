// SR1 (2026-12-27, Adam: "see if content was added in Saved, if the managers do their job"): how many reels each character
// has left to remake in Saved — GET /api/agency/saved-reels, read by the agency's CRM. SERVER-ONLY, READ ONLY (selects: it
// never goes through listSaved, which asks for copies). No rule of its own, each one is the Saved page's:
//   her reels   the trees whose top folder is hers (madeOutputs.herFolders), the entries groupSaves makes of their saves —
//               a reel in two of her folders is one —, videos only (entryKindOf). Our outputs, uploads (UA1: Imported) and
//               free folders are not in it.
//   remade      the page's Remade filter with her: marked Done (the item's own status, or for her: marks.doneForItems) or a finished output made for
//               her (madeServer.readMadeOf, the ✦ badge's count). `left` = the others.
//   added       the first save of the reel in her folders: saved again in a second one, it was not added again.
// A read that fails THROWS: a reel "not read" is never answered as left, nor a folder as empty.
import type { SupabaseClient } from "@supabase/supabase-js";
import { herFolders } from "@/lib/madeOutputs";
import { entryKindOf, groupSaves, type SaveRow, type SavedFolderRow } from "@/lib/saved/model";
import type { SavedDb } from "@/lib/saved/store";
import type { MadeById } from "@/lib/trending/made";
import type { TrendingItem } from "@/lib/trending/types";

export const ADDED_DAYS = 7;
/** dbSaved.saves stops there: past it the answer would be partial */
export const SAVES_MAX = 50_000;

export type CharacterSaved = {
  id: string;
  name: string;
  /** her reels in Saved, remade ones included */
  total: number;
  /** not remade for her yet */
  left: number;
  /** added to her folders in the last 7 days (remade since or not) */
  added_7d: number;
  /** the last one added, and by whom (null = nobody recorded) */
  last_at: string | null;
  last_by: string | null;
};

export type SavedReelsData = {
  characters: readonly { id: string; name: string }[];
  folders: readonly SavedFolderRow[];
  saves: readonly SaveRow[];
  items: ReadonlyMap<string, TrendingItem>;
  /** an item → the characters it is marked Done for */
  done: ReadonlyMap<string, readonly string[]>;
  made: MadeById;
  /** a person's id → the name shown */
  people: Readonly<Record<string, string>>;
};

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Pure. */
export function countSavedReels(d: SavedReelsData, now: number): CharacterSaved[] {
  const since = now - ADDED_DAYS * 86_400_000;
  return d.characters.map((c) => {
    const hers = herFolders(d.folders, c.id);
    const reels = groupSaves(d.saves.filter((s) => hers.has(s.folder_id)), d.items, d.folders).filter((e) => entryKindOf(e) === "video");
    let left = 0;
    let added = 0;
    let last: { at: string; by: string | null } | null = null;
    for (const e of reels) {
      const remade = e.item.status === "done" || [...(d.done.get(e.item.id) ?? []), ...(d.made[e.item.id] ?? [])].some((id) => same(id, c.id));
      if (!remade) left++;
      const first = e.saves[e.saves.length - 1]; // groupSaves: the newest first
      const at = Date.parse(first.saved_at);
      if (at > since) added++;
      if (!last || at > Date.parse(last.at)) last = { at: first.saved_at, by: first.saved_by ?? null };
    }
    return { id: c.id, name: c.name, total: reels.length, left, added_7d: added, last_at: last?.at ?? null, last_by: last?.by ? (d.people[last.by] ?? null) : null };
  });
}

/** The account's characters, in their list's order. Throws rather than answer a partial count. */
export async function savedReelsOf(admin: SupabaseClient, account: string, db: Pick<SavedDb, "folders" | "saves" | "items">, now = Date.now()): Promise<CharacterSaved[]> {
  const [{ dbMarks, doneForItems }, { madeContextOf, readMadeOf }, { getSource }, { readPeople }] = await Promise.all([
    import("@/lib/trending/marks"),
    import("@/lib/trending/madeServer"),
    import("@/lib/trending/source"),
    import("@/lib/teamStore"),
  ]);
  const marks = dbMarks(admin);
  const uses = madeContextOf(admin, account);
  uses.catch(() => undefined); // awaited below: a failure before that is not an unhandled one
  const [characters, folders, saves, people] = await Promise.all([marks.characters(account), db.folders(account), db.saves(account), readPeople(admin, account)]);
  if (saves.length >= SAVES_MAX) throw new Error(`saved reels: over ${SAVES_MAX} saves`);
  const hers = new Set(characters.flatMap((c) => [...herFolders(folders, c.id)]));
  const mine = saves.filter((s) => s.item_id && hers.has(s.folder_id));
  const ids = [...new Set(mine.map((s) => s.item_id!))];
  const items = ids.length ? await db.items(account, ids) : new Map<string, TrendingItem>();
  const list = [...items.values()];
  const [done, made] = await Promise.all([doneForItems(marks, account, list), readMadeOf(admin, getSource(account), account, list, uses)]);
  return countSavedReels({ characters, folders, saves: mine, items, done, made, people }, now);
}
