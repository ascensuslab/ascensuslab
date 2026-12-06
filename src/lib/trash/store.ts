// The Trash — the store (docs/TRASH.md). SERVER-ONLY. Every delete of a thing people make goes through `trashDelete`: the rows
// (and what the delete takes with them) are kept in trash_items until an OWNER deletes them for good (`purgeTrash`; the
// 30-day job is off since 2026-11-27). Files are never touched. The page's reads and restores are `listTrashPage` /
// `restoreTrash`; the Feed's own Trash (src/lib/saved/trash.ts — generations.trashed_at) is read and restored through its
// functions, so both live on one page.
// Until the migration is applied the rpc is missing: `trashDelete` answers null and the caller deletes as before.

import type { SupabaseClient } from "@supabase/supabase-js";
import { posterUrlOf } from "@/lib/poster";
import { TrashMissingError, dbTrash, listTrash, restoreRows } from "@/lib/saved/trash";
import { feedEntryId, generationOfEntry, rowsLeft, type TrashEntry, type TrashKind } from "@/lib/trash/model";
import { noteTrash, receiptOpen } from "@/lib/trash/receipt";
import { dropOutfitIndex } from "@/lib/wardrobePairsCache";

/** RD1p (the audit): the kinds whose delete or restore changes the Library's outfit data (a Studio copy or a raw gone or
 *  back, a model gone or back) — the account's cached outfit index (wardrobePairsCache.ts) is dropped after it. An
 *  unlink's own row (library_links) never drops it: links never change the pairs (the unlinked list is read fresh). */
const OUTFIT_KINDS: ReadonlySet<TrashKind> = new Set<TrashKind>(["library_picture", "character"]);

/** the tables a kind deletes from (the rpc takes only these) */
export const TRASH_TABLE: Record<TrashKind, string> = {
  library_picture: "wardrobe_items",
  library_links: "wardrobe_character_items",
  character: "characters",
  character_picture: "character_assets",
  saved_folder: "saved_folders",
  saved_items: "saved_items",
  template: "workflow_presets",
};

type PgErr = { code?: string | null; message?: string | null } | null;
/** the migration is not applied: the function (PGRST202 / 42883) or the table (42P01 / PGRST205) is not there */
const notApplied = (e: PgErr): boolean => ["PGRST202", "42883", "42P01", "PGRST205"].includes(e?.code ?? "");

/** Delete `ids` (the account's rows of `kind`) into the Trash → the deleted rows as they were (none of them the account's
 *  → []), or null when the Trash is not set up yet (nothing deleted — the caller deletes as before). `label` / `thumb`
 *  name the row on the page (absent: the row's own name / picture). */
export async function trashDelete<T = Record<string, unknown>>(
  admin: SupabaseClient,
  userId: string,
  kind: TrashKind,
  ids: readonly string[],
  named: { label?: string | null; thumb?: string | null } = {},
): Promise<T[] | null> {
  if (!ids.length) return [];
  const { data, error } = await admin.rpc("trash_delete", {
    p_user: userId,
    p_kind: kind,
    p_table: TRASH_TABLE[kind],
    p_ids: [...ids],
    p_label: named.label ?? null,
    p_thumb: named.thumb ?? null,
  });
  if (error) {
    if (notApplied(error)) return null;
    // the callers' own error mapping reads `code` (a refused delete keeps its Postgres code)
    throw Object.assign(new Error(`trash delete: ${error.message || error.code}`), { code: error.code });
  }
  const rows = (Array.isArray(data) ? data : []) as T[];
  if (rows.length && OUTFIT_KINDS.has(kind)) dropOutfitIndex(userId);
  if (rows.length && receiptOpen()) noteTrash(await trashRowOf(admin, userId, kind, rows[0]));
  return rows;
}

/** the Trash row a trash_delete just wrote: the newest of the kind whose first deleted row is `root` (a row's id is unique;
 *  the same row deleted again after a restore is a newer Trash row) */
async function trashRowOf(admin: SupabaseClient, userId: string, kind: TrashKind, root: unknown): Promise<string | null> {
  const id = root && typeof root === "object" ? (root as { id?: unknown }).id : null;
  if (id === null || id === undefined) return null;
  const { data, error } = await admin
    .from("trash_items")
    .select("id")
    .eq("user_id", userId)
    .eq("kind", kind)
    .eq("payload->tables->0->rows->0->>id", String(id))
    .order("deleted_at", { ascending: false })
    .limit(1);
  if (error) {
    console.error(`trash receipt: the row of ${kind} ${String(id)} not read back (no Undo offered): ${error.message}`);
    return null;
  }
  return (data as { id: string }[] | null)?.[0]?.id ?? null;
}

/** Delete these Trash rows for good — an OWNER's call (the route checks the role). The Feed's outputs (`g:` ids) are not
 *  Trash rows and stay until restored. → how many went. Files are never touched. */
export async function purgeTrash(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<number> {
  const own = ids.filter((x) => !generationOfEntry(x));
  if (!own.length) return 0;
  const { data, error } = await admin.from("trash_items").delete().eq("user_id", userId).in("id", own).select("id");
  if (error) throw new Error(`trash purge: ${error.message || error.code}`);
  return (data ?? []).length;
}

/** Keep rows the caller is about to delete itself (a table the rpc does not take — rows without an `id`, e.g. a picture's links
 *  to a character) as ONE Trash row: trash_restore puts them back like any other. Nothing here deletes. → true when kept,
 *  false when the Trash is not set up yet. Call it BEFORE the delete; a failure throws (the caller deletes nothing). */
export async function keepInTrash(
  admin: SupabaseClient,
  userId: string,
  kind: TrashKind,
  rows: readonly Record<string, unknown>[],
  named: { label: string; thumb?: string | null },
): Promise<boolean> {
  if (!rows.length) return true;
  const { data, error } = await admin.from("trash_items").insert({
    user_id: userId,
    kind,
    label: named.label.slice(0, 200),
    thumb: named.thumb ?? null,
    count: rows.length,
    payload: { v: 1, tables: [{ t: TRASH_TABLE[kind], rows }], nulls: [] },
  }).select("id");
  if (!error) {
    if (OUTFIT_KINDS.has(kind)) dropOutfitIndex(userId);
    noteTrash((data as { id: string }[] | null)?.[0]?.id);
    return true;
  }
  if (notApplied(error)) return false;
  throw new Error(`trash keep: ${error.message || error.code}`);
}

type TrashRowDb = { id: string; kind: TrashKind; label: string; thumb: string | null; count: number; deleted_at: string };

/** a Feed output's picture: its first output; a video → its poster */
const feedThumb = (urls: string[] | null): string | null => {
  const u = urls?.[0] ?? null;
  if (!u) return null;
  return /\.(mp4|mov|webm)(\?|$)/i.test(u) ? posterUrlOf(u) : u;
};

/** the page: the Trash's rows (newest first) + the Feed's outputs in Trash. `ready` false = the migration is not applied (only
 *  the Feed's show). */
export async function listTrashPage(admin: SupabaseClient, userId: string): Promise<{ entries: TrashEntry[]; ready: boolean }> {
  const [own, feed] = await Promise.all([
    admin.from("trash_items").select("id, kind, label, thumb, count, deleted_at").eq("user_id", userId).order("deleted_at", { ascending: false }).limit(1000),
    listTrash(dbTrash(admin), userId).catch((e) => {
      if (e instanceof TrashMissingError) return { rows: [], total: 0 };
      throw e;
    }),
  ]);
  if (own.error && !notApplied(own.error)) throw new Error(`trash read: ${own.error.message}`);
  const entries: TrashEntry[] = ((own.data ?? []) as TrashRowDb[]).map((r) => ({
    id: r.id,
    kind: r.kind,
    label: r.label,
    thumb: r.thumb,
    count: r.count,
    deleted_at: r.deleted_at,
  }));
  for (const g of feed.rows) {
    entries.push({
      id: feedEntryId(g.id),
      kind: "feed_output",
      label: g.model ?? g.mode ?? "",
      thumb: feedThumb(g.image_urls),
      count: 1,
      deleted_at: g.trashed_at ?? g.created_at,
    });
  }
  return { entries, ready: !own.error };
}

/** put these back (page ids: trash_items ids, `g:<generation>` for the Feed's) → how many came back, how many could not,
 *  how many rows stay in the Trash for a later restore (`left`, TR1b: what could not come back — its parent not there yet —
 *  is kept, never lost; 0 = every Trash row is gone), and the ids not found (not the account's, or already restored). */
export async function restoreTrash(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<{ restored: number; skipped: number; left: number; missing: string[]; kinds: TrashKind[] }> {
  const gens = ids.map(generationOfEntry).filter((x): x is string => !!x);
  const own = ids.filter((x) => !generationOfEntry(x));
  let restored = 0;
  let skipped = 0;
  let left = 0;
  const missing: string[] = [];
  const kinds = new Set<TrashKind>();
  if (gens.length) {
    const a = await restoreRows(dbTrash(admin), userId, gens);
    restored += a.restored + a.already;
    missing.push(...a.missing.map(feedEntryId));
  }
  // one at a time: each is its own transaction (a clash in one never stops the rest)
  for (const id of own) {
    const { data, error } = await admin.rpc("trash_restore", { p_user: userId, p_id: id });
    if (error) {
      if (notApplied(error)) {
        missing.push(id);
        continue;
      }
      throw new Error(`trash restore: ${error.message || error.code}`);
    }
    const a = data as { restored: number; skipped: number; kind: TrashKind; left?: unknown } | null;
    if (!a) {
      missing.push(id);
      continue;
    }
    restored += a.restored;
    skipped += a.skipped;
    // RD1p: a picture, a character or links back → the account's outfit index read again (wardrobePairsCache.ts)
    if (OUTFIT_KINDS.has(a.kind)) dropOutfitIndex(userId);
    left += rowsLeft(a.left);
    kinds.add(a.kind);
  }
  return { restored, skipped, left, missing, kinds: [...kinds] };
}
