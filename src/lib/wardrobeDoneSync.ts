// DN1 (2026-12-12, Adam): "Done" in her Raw means an outfit was extracted from the picture. Two writes used to leave a raw
// in Done with no outfit: deleting its last extracted outfit (the raw stayed in Done), and an upload made with Done open
// (libraryModel.ts uploadViewOf now lands it in her Raw). This file keeps Done in step with the outfits:
//   · an outfit deleted (wardrobeServer.ts deleteWardrobeItem) → each raw it was made from that has NO other outfit left
//     goes back from Done (raw/done, or a folder under it) to her Raw, for every model that holds it there;
//   · an outfit put back from the Trash (trash/store.ts restoreTrash — the Undo too) → its raws go to Done again, for every
//     model that holds them in Raw (the Save to Library rule, wardrobeFromOutputs.ts rawDoneMovesEveryOf).
// Every move is a compare-and-set on the link's path (wardrobeLinks.ts casRevertLinks): a link moved meanwhile stays put.
// Never throws: a failure moves nothing and logs one warning (the delete / restore itself already happened).
// docs/changes/2026-12-12-dn1-done-needs-outfit.md
import type { SupabaseClient } from "@supabase/supabase-js";
import { storageBase } from "@/lib/brand";
import { RAW_DONE_PATH, isRawDonePath } from "@/lib/wardrobe";
import { rawDoneMovesEveryOf } from "@/lib/wardrobeFromOutputs";
import { casRevertLinks, linksOf, type LinkRef, type LinkRevert } from "@/lib/wardrobeLinks";
import { readOutfitIndex } from "@/lib/wardrobeOutfitIndexServer";
import { ownerIdsOf } from "@/lib/storageOwners";

const lc = (s: string): string => s.toLowerCase();
const uniq = (xs: readonly string[]): string[] => [...new Set(xs.map(lc))];

/** the raws a picture row was made from (its `made_from`; anything else → []) */
export function madeFromOf(row: unknown): string[] {
  const m = row && typeof row === "object" ? (row as { made_from?: unknown }).made_from : null;
  return Array.isArray(m) ? uniq(m.filter((x): x is string => typeof x === "string" && !!x)) : [];
}

/** Moves grouped per (model, path now) → casRevertLinks' groups (`to` = where it sits now, `from` = where it goes). Pure. */
function groupsOf(moves: readonly { id: string; character: string; at: string }[], dest: string): LinkRevert[] {
  const by = new Map<string, LinkRevert>();
  for (const m of moves) {
    const k = `${m.character}|${m.at}`;
    const g = by.get(k) ?? { character: m.character, to: m.at, from: dest, ids: [] };
    if (!g.ids.includes(m.id)) g.ids.push(m.id);
    by.set(k, g);
  }
  return [...by.values()];
}

/** DN1: the raws that leave Done — each of `raws` NOT in `stillPaired`, every link of it at Done (raw/done or under it) →
 *  her Raw. One move per (picture, model), in the raws' order. Pure. */
export function doneRevertsOf(
  raws: readonly string[],
  links: ReadonlyMap<string, readonly LinkRef[]>,
  stillPaired: ReadonlySet<string>,
): LinkRevert[] {
  const moves: { id: string; character: string; at: string }[] = [];
  for (const r of uniq(raws)) {
    if (stillPaired.has(r)) continue;
    for (const l of links.get(r) ?? []) if (isRawDonePath(l.path)) moves.push({ id: r, character: lc(l.character), at: l.path });
  }
  return groupsOf(moves, "raw");
}

/** DN1: the raws that go to Done again — every link of each at her Raw (or a folder under it, not Done) → Done. Pure. */
export function doneRedoesOf(raws: readonly string[], links: ReadonlyMap<string, readonly LinkRef[]>): LinkRevert[] {
  const moves = rawDoneMovesEveryOf(uniq(raws).map((id) => ({ id })), links);
  return groupsOf(moves.map((m) => ({ id: m.id, character: m.character, at: m.from })), RAW_DONE_PATH);
}

/** which of `raws` still have an outfit on the account: a copy's `made_from` holding it; while a Studio copy is not checked
 *  yet (its pairs come from its generations), the account's whole outfit index too */
async function stillPairedOf(admin: SupabaseClient, accountId: string, raws: readonly string[]): Promise<Set<string>> {
  const want = new Set(uniq(raws));
  const out = new Set<string>();
  const { data, error } = await admin.from("wardrobe_items").select("made_from").eq("user_id", accountId).overlaps("made_from", [...want]);
  if (error) throw new Error(`wardrobe_items read: ${error.message}`);
  for (const row of data ?? []) for (const r of madeFromOf(row)) if (want.has(r)) out.add(r);
  const { count, error: e2 } = await admin
    .from("wardrobe_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", accountId)
    .eq("made_from_checked", false)
    .like("url", `${storageBase()}/wardrobe/${accountId}/outfit/studio-%`);
  if (e2) throw new Error(`wardrobe_items read: ${e2.message}`);
  if (count) for (const p of (await readOutfitIndex(admin, accountId, await ownerIdsOf(admin, accountId))).pairs) if (want.has(lc(p.raw))) out.add(lc(p.raw));
  return out;
}

/** DN1: after outfits are deleted — their raws (`raws`, the deleted rows' made_from) with no outfit left leave Done.
 *  → how many (picture, model) links moved. Never throws. */
export async function revertDoneOfDeleted(admin: SupabaseClient, accountId: string, raws: readonly string[]): Promise<number> {
  if (!raws.length) return 0;
  try {
    const [links, paired] = await Promise.all([linksOf(admin, accountId, uniq(raws)), stillPairedOf(admin, accountId, raws)]);
    const groups = doneRevertsOf(raws, links, paired);
    return groups.length ? (await casRevertLinks(admin, accountId, groups)).size : 0;
  } catch (e) {
    console.warn("[done-sync] Done → Raw skipped:", e instanceof Error ? e.message : String(e));
    return 0;
  }
}

/** DN1: after outfits are put back — the raws they were made from go to Done again. → how many links moved. Never throws. */
export async function redoneOfRestored(admin: SupabaseClient, accountId: string, copyIds: readonly string[]): Promise<number> {
  if (!copyIds.length) return 0;
  try {
    const { data, error } = await admin.from("wardrobe_items").select("id, made_from").eq("user_id", accountId).in("id", uniq(copyIds));
    if (error) throw new Error(`wardrobe_items read: ${error.message}`);
    const raws = uniq((data ?? []).flatMap(madeFromOf));
    if (!raws.length) return 0;
    const groups = doneRedoesOf(raws, await linksOf(admin, accountId, raws));
    return groups.length ? (await casRevertLinks(admin, accountId, groups)).size : 0;
  } catch (e) {
    console.warn("[done-sync] Raw → Done skipped:", e instanceof Error ? e.message : String(e));
    return 0;
  }
}
