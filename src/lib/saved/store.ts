// Saved — the store (slice SV1, 2026-10-19; docs/SAVED.md). SERVER-ONLY. The routes (/api/saved/*) and the MCP tools
// (src/lib/mcp/tools/saved.ts) go through these functions; the rules are model.ts's (pure). The database is reached
// through `SavedDb` — `dbSaved(admin)` over phase-bg's two tables with the service role (every call scoped to the user
// in code), a memory one in the goldens.
//   tree            the folders nested, with their counts (own / subtree's distinct reels) + the header's meta
//   createFolder · renameFolder · moveFolder · deleteFolder (a folder holding saves: refused unless `force`; force
//                   deletes the POINTERS only — never a trending_items row, never a file)
//   saveItems       upsert one pointer per (folder, item) — a second save of the same reel in the same folder is a no-op;
//                   then CP1's askCopies for the reels (a library reel lands on our storage on demand) — after the
//                   answer, never blocking it
//   unsave · moveItems (a reel already in the target loses only its old pointer)
//   listSaved       the entries as TrendingItems from the store (stored.ts itemOut — Done per character, our copies,
//                   the chips come for free) + each save's character, note, saved_at, folder
//   resolveFolderRef  a folder id, or a path "Anna/walking reels" (created when missing, on request — the MCP)
//   savedCounts     per item, how many of the user's folders hold it (Trending's bookmark mark — one in(...) a page)
// A missing table (phase-bg not applied) → SavedMissingError; the routes answer 503 { setup: true } and the tab says
// "Saved is being set up".
// AR5 (2026-10-24, phase-bk): the owner's Trash is a SYSTEM folder (saved_folders.system = 'trash') whose pointers name
// generations (saved_items.generation_id, item_id null) — it lives in src/lib/saved/trash.ts. Here it is kept out of
// everything: `folders` reads the owner's own folders only (system is null — so Trash is never renamed, moved, nested,
// deleted, saved into or reached by a path), `saves` the reels' pointers only (item_id set). Before phase-bk there is no
// `system` column: the read falls back to every folder (there is no Trash folder then).

import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_DEPTH,
  SAVED_ERR,
  buildTree,
  createRule,
  filterEntries,
  findByPath,
  groupSaves,
  isUuid,
  moveFolderRule,
  pathOf,
  renameRule,
  sortEntries,
  splitPath,
  subtreeIds,
  treeMeta,
  type SaveRow,
  type SavedEntry,
  type SavedFilters,
  type SavedFolderNode,
  type SavedFolderRow,
} from "@/lib/saved/model";
import type { TrendingItem } from "@/lib/trending/types";
import { isMissingColumn } from "@/lib/saved/trashModel";

/** the tables are not there yet (phase-bg) */
export class SavedMissingError extends Error {
  constructor() {
    super(SAVED_ERR.missing);
    this.name = "SavedMissingError";
  }
}
/** a refusal in words (the route answers 400 / 404 / 409 with it; the MCP tool its text) */
export class SavedRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "SavedRefusal";
  }
}

/** what the store reaches the database through (the goldens pass a memory one) */
export interface SavedDb {
  folders(userId: string): Promise<SavedFolderRow[]>;
  insertFolder(userId: string, row: { parent_id: string | null; name: string }): Promise<SavedFolderRow>;
  updateFolder(userId: string, id: string, patch: { name?: string; parent_id?: string | null }): Promise<void>;
  /** deletes the folders (their pointers go with them — the FK cascades) */
  deleteFolders(userId: string, ids: readonly string[]): Promise<void>;
  /** the user's pointers: in these folders (absent = every folder), of these items (absent = every item) */
  saves(userId: string, q?: { folderIds?: readonly string[]; itemIds?: readonly string[] }): Promise<SaveRow[]>;
  /** insert, a (folder, item) already there left as it is → how many were new */
  insertSaves(userId: string, rows: readonly { folder_id: string; item_id: string; character_id: string | null; note: string | null }[]): Promise<number>;
  deleteSaves(userId: string, ids: readonly string[]): Promise<number>;
  moveSaves(userId: string, ids: readonly string[], to: string): Promise<void>;
  /** the ids the trending store holds (a save needs the row — the FK) */
  storedIds(ids: readonly string[]): Promise<Set<string>>;
  /** the items as the store answers them (deleted ones too — a saved reel stays visible), + the user's `copies` */
  items(userId: string, ids: readonly string[]): Promise<Map<string, TrendingItem>>;
  /** is this one of the user's characters */
  ownsCharacter(userId: string, id: string): Promise<boolean>;
  /** CP1: ask for the copies of these reels (after the answer; never throws) */
  ask(ids: readonly string[]): void;
}

// ── the reads ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type SavedTree = { folders: SavedFolderNode[]; reels: number; folder_count: number };

export async function tree(db: SavedDb, userId: string): Promise<SavedTree> {
  const [rows, saves] = await Promise.all([db.folders(userId), db.saves(userId)]);
  const m = treeMeta(saves, rows);
  return { folders: buildTree(rows, saves), reels: m.reels, folder_count: m.folders };
}

/** a folder of the user's by id — or the refusal */
async function folderOf(db: SavedDb, userId: string, id: string, rows?: SavedFolderRow[]): Promise<{ row: SavedFolderRow; rows: SavedFolderRow[] }> {
  const all = rows ?? (await db.folders(userId));
  const row = all.find((r) => r.id === id);
  if (!row) throw new SavedRefusal(SAVED_ERR.noFolder, 404);
  return { row, rows: all };
}

/** which of these folders already hold which of the items: folder id → how many of `itemIds` it holds (the picker's
 *  "Already here") */
export async function holding(db: SavedDb, userId: string, itemIds: readonly string[]): Promise<Record<string, number>> {
  if (!itemIds.length) return {};
  const saves = await db.saves(userId, { itemIds });
  const out: Record<string, number> = {};
  for (const s of saves) out[s.folder_id] = (out[s.folder_id] ?? 0) + 1;
  return out;
}

/** per item id, how many of the user's folders hold it (absent = none). The Trending answers' `saved` field. */
export async function savedCounts(db: SavedDb, userId: string, itemIds: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!itemIds.length) return out;
  for (const s of await db.saves(userId, { itemIds })) out.set(s.item_id, (out.get(s.item_id) ?? 0) + 1);
  return out;
}

export type ListAnswer = { folder: { id: string; path: string } | null; recursive: boolean; entries: SavedEntry[]; total: number };

/** a folder's reels (`recursive` = with its subfolders'); no folder = every save of the user's */
export async function listSaved(db: SavedDb, userId: string, folderId: string | null, opts: { recursive?: boolean; filters?: Partial<SavedFilters>; limit?: number } = {}): Promise<ListAnswer> {
  const rows = await db.folders(userId);
  let scope: string[] | undefined;
  if (folderId) {
    await folderOf(db, userId, folderId, rows);
    scope = opts.recursive ? subtreeIds(rows, folderId) : [folderId];
  }
  const saves = await db.saves(userId, scope ? { folderIds: scope } : undefined);
  const ids = [...new Set(saves.map((s) => s.item_id))];
  const items = ids.length ? await db.items(userId, ids) : new Map<string, TrendingItem>();
  const f = { type: opts.filters?.type ?? null, character: opts.filters?.character ?? null, q: opts.filters?.q ?? "" };
  const entries = sortEntries(filterEntries(groupSaves(saves, items, rows), f), opts.filters?.sort ?? "saved");
  const limit = opts.limit && opts.limit > 0 ? opts.limit : entries.length;
  const shown = entries.slice(0, limit);
  // CP1: the reels displayed ask for their copies (a library reel still lazy lands on our storage)
  db.ask(shown.map((e) => e.item.id));
  return { folder: folderId ? { id: folderId, path: pathOf(rows, folderId) } : null, recursive: !!opts.recursive, entries: shown, total: entries.length };
}

// ── the folders ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** a rule's refusal → its status: not found 404, a name clash 409, else 400 */
const statusOf = (why: string): number => (why === SAVED_ERR.noFolder ? 404 : why.startsWith("There is already") ? 409 : 400);

export async function createFolder(db: SavedDb, userId: string, name: string, parentId: string | null): Promise<{ id: string; path: string }> {
  const rows = await db.folders(userId);
  const why = createRule(rows, parentId, name);
  if (why) throw new SavedRefusal(why, statusOf(why));
  const row = await db.insertFolder(userId, { parent_id: parentId, name });
  return { id: row.id, path: pathOf([...rows, row], row.id) };
}

export async function renameFolder(db: SavedDb, userId: string, id: string, name: string): Promise<{ id: string; path: string }> {
  const rows = await db.folders(userId);
  const why = renameRule(rows, id, name);
  if (why) throw new SavedRefusal(why, statusOf(why));
  await db.updateFolder(userId, id, { name });
  return { id, path: pathOf(rows.map((r) => (r.id === id ? { ...r, name } : r)), id) };
}

export async function moveFolder(db: SavedDb, userId: string, id: string, parentId: string | null): Promise<{ id: string; path: string }> {
  const rows = await db.folders(userId);
  const why = moveFolderRule(rows, id, parentId);
  if (why) throw new SavedRefusal(why, statusOf(why));
  await db.updateFolder(userId, id, { parent_id: parentId });
  return { id, path: pathOf(rows.map((r) => (r.id === id ? { ...r, parent_id: parentId } : r)), id) };
}

/** the folder and its subfolders; holding saves → refused unless `force` (then only the pointers go) */
export async function deleteFolder(db: SavedDb, userId: string, id: string, force = false): Promise<{ folders: number; unsaved: number }> {
  const { rows } = await folderOf(db, userId, id);
  const ids = subtreeIds(rows, id);
  const saves = await db.saves(userId, { folderIds: ids });
  if (saves.length && !force) throw new SavedRefusal(SAVED_ERR.notEmpty(new Set(saves.map((s) => s.item_id)).size), 409);
  await db.deleteFolders(userId, ids);
  return { folders: ids.length, unsaved: saves.length };
}

/** a folder by id, or by its path ("Anna/walking reels", case aside) — `create` makes the missing folders of a path */
export async function resolveFolderRef(db: SavedDb, userId: string, ref: string, create = false): Promise<{ id: string; path: string; created: number }> {
  const t = ref.trim();
  let rows = await db.folders(userId);
  if (isUuid(t)) {
    const r = rows.find((x) => x.id === t.toLowerCase());
    if (!r) throw new SavedRefusal(SAVED_ERR.noFolder, 404);
    return { id: r.id, path: pathOf(rows, r.id), created: 0 };
  }
  const p = splitPath(t);
  if ("error" in p) throw new SavedRefusal(p.error);
  const found = findByPath(rows, p.names);
  if (found.id) return { id: found.id, path: pathOf(rows, found.id), created: 0 };
  if (!create) throw new SavedRefusal(SAVED_ERR.noFolder, 404);
  let parent = found.parent;
  let made = 0;
  for (const name of found.rest) {
    const why = createRule(rows, parent, name);
    if (why) throw new SavedRefusal(why, statusOf(why));
    const row = await db.insertFolder(userId, { parent_id: parent, name });
    rows = [...rows, row];
    parent = row.id;
    made++;
  }
  if (!parent) throw new SavedRefusal(SAVED_ERR.noName);
  return { id: parent, path: pathOf(rows, parent), created: made };
}

// ── the pointers ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type SaveAnswer = { folder: { id: string; path: string }; saved: number; already: number; missing: string[] };

/** one pointer per (folder, item): new ones are written, the ones already there are left as they are (no duplicate) */
export async function saveItems(db: SavedDb, userId: string, folderId: string, ids: readonly string[], characterId: string | null = null, note: string | null = null): Promise<SaveAnswer> {
  const { rows } = await folderOf(db, userId, folderId);
  if (characterId && !(await db.ownsCharacter(userId, characterId))) throw new SavedRefusal(SAVED_ERR.badCharacter);
  const want = [...new Set(ids)];
  const stored = await db.storedIds(want);
  const missing = want.filter((id) => !stored.has(id));
  const there = new Set((await db.saves(userId, { folderIds: [folderId], itemIds: want })).map((s) => s.item_id));
  const fresh = want.filter((id) => stored.has(id) && !there.has(id));
  const saved = fresh.length ? await db.insertSaves(userId, fresh.map((item_id) => ({ folder_id: folderId, item_id, character_id: characterId, note }))) : 0;
  // CP1: a saved reel lands on our storage on demand (a library reel is still lazy) — after the answer
  db.ask(want.filter((id) => stored.has(id)));
  return { folder: { id: folderId, path: pathOf(rows, folderId) }, saved, already: want.length - missing.length - saved, missing };
}

/** the pointers of these reels in one folder (null = in every folder) — never the reels themselves */
export async function unsave(db: SavedDb, userId: string, folderId: string | null, ids: readonly string[]): Promise<{ removed: number }> {
  if (folderId) await folderOf(db, userId, folderId);
  const saves = await db.saves(userId, { ...(folderId ? { folderIds: [folderId] } : {}), itemIds: ids });
  const removed = saves.length ? await db.deleteSaves(userId, saves.map((s) => s.id)) : 0;
  return { removed };
}

/** from one folder to another: a reel already in `to` keeps that pointer and loses the one in `from` */
export async function moveItems(db: SavedDb, userId: string, from: string, to: string, ids: readonly string[]): Promise<{ moved: number; already: number; folder: { id: string; path: string } }> {
  if (from === to) throw new SavedRefusal(SAVED_ERR.sameFolder);
  const rows = await db.folders(userId);
  await folderOf(db, userId, from, rows);
  await folderOf(db, userId, to, rows);
  const want = [...new Set(ids)];
  const [inFrom, inTo] = await Promise.all([db.saves(userId, { folderIds: [from], itemIds: want }), db.saves(userId, { folderIds: [to], itemIds: want })]);
  const there = new Set(inTo.map((s) => s.item_id));
  const drop = inFrom.filter((s) => there.has(s.item_id)).map((s) => s.id);
  const move = inFrom.filter((s) => !there.has(s.item_id)).map((s) => s.id);
  if (move.length) await db.moveSaves(userId, move, to);
  if (drop.length) await db.deleteSaves(userId, drop);
  return { moved: move.length, already: drop.length, folder: { id: to, path: pathOf(rows, to) } };
}

// ── the database (phase-bg, the service role; every call scoped to the user) ─────────────────────────────────────────
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
type PgErr = { code?: string | null; message: string } | null;
function check(e: PgErr, what: string): void {
  if (!e) return;
  if (MISSING.has(e.code ?? "")) throw new SavedMissingError();
  if (e.code === "23505") throw new SavedRefusal(SAVED_ERR.clash("that name"), 409);
  throw new Error(`saved ${what}: ${e.message || e.code || "no answer from the database"}`);
}
const SAVE_COLS = "id, folder_id, item_id, character_id, note, sort, created_at";
const FOLDER_COLS = "id, parent_id, name, sort, created_at, updated_at";
/** AR5: phase-bk's `system` column was missing at this time (ms) — the folder reads skip its filter for a minute (one
 *  refused read a minute per instance until the migration is applied; server-side, never in a browser) */
let noSystemColumnAt = 0;
const SYSTEM_RECHECK_MS = 60_000;
const chunks = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** work after the answer (next/server after() in a request; else in the background) — never throws */
function soon(work: () => Promise<unknown>): void {
  const run = () => work().catch((e) => console.warn(`saved: ${e instanceof Error ? e.message : String(e)}`));
  try {
    after(run);
  } catch {
    void run();
  }
}

export function dbSaved(admin: SupabaseClient): SavedDb {
  return {
    async folders(userId) {
      const out: SavedFolderRow[] = [];
      // AR5: the owner's own folders only (the system Trash stays out — see the header); before phase-bk, every folder
      let own = Date.now() - noSystemColumnAt > SYSTEM_RECHECK_MS;
      // PostgREST clamps a read at 1,000 rows: page through (a tree of > 20,000 folders is not a tree anyone keeps)
      for (let from = 0; from < 20_000; from += 1000) {
        const page = () => {
          const q = admin.from("saved_folders").select(FOLDER_COLS).eq("user_id", userId);
          return (own ? q.is("system", null) : q).order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + 999);
        };
        let { data, error } = await page();
        if (own && error && isMissingColumn(error)) {
          noSystemColumnAt = Date.now();
          own = false;
          ({ data, error } = await page());
        }
        check(error, "folders read");
        out.push(...((data ?? []) as SavedFolderRow[]));
        if ((data ?? []).length < 1000) break;
      }
      return out;
    },
    async insertFolder(userId, row) {
      const { data, error } = await admin.from("saved_folders").insert({ user_id: userId, parent_id: row.parent_id, name: row.name }).select(FOLDER_COLS).single();
      if (error?.code === "23505") throw new SavedRefusal(SAVED_ERR.clash(row.name), 409);
      check(error, "folder write");
      return data as SavedFolderRow;
    },
    async updateFolder(userId, id, patch) {
      const { error } = await admin.from("saved_folders").update({ ...patch, updated_at: new Date().toISOString() }).eq("user_id", userId).eq("id", id);
      if (error?.code === "23505") throw new SavedRefusal(SAVED_ERR.clash(patch.name ?? "that name"), 409);
      check(error, "folder write");
    },
    async deleteFolders(userId, ids) {
      for (const part of chunks(ids, 200)) {
        const { error } = await admin.from("saved_folders").delete().eq("user_id", userId).in("id", part);
        check(error, "folder delete");
      }
    },
    async saves(userId, q = {}) {
      const out: SaveRow[] = [];
      const run = async (folderIds?: readonly string[], itemIds?: readonly string[]) => {
        for (let from = 0; from < 50_000; from += 1000) {
          let r = admin.from("saved_items").select(SAVE_COLS).eq("user_id", userId);
          if (folderIds) r = r.in("folder_id", folderIds as string[]);
          if (itemIds) r = r.in("item_id", itemIds as string[]);
          const { data, error } = await r.order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, from + 999);
          check(error, "read");
          // AR5: the reels' pointers only — a Trash pointer (phase-bk) names a generation, its item_id is null
          out.push(...((data ?? []) as SaveRow[]).filter((r) => !!r.item_id));
          if ((data ?? []).length < 1000) break;
        }
      };
      if (q.folderIds && !q.folderIds.length) return [];
      if (q.itemIds && !q.itemIds.length) return [];
      // an in(...) list is kept short (the URL): items 100 at a time, folders whole (a subtree is small)
      if (q.itemIds) for (const part of chunks(q.itemIds, 100)) await run(q.folderIds, part);
      else await run(q.folderIds);
      return out;
    },
    async insertSaves(userId, rows) {
      let n = 0;
      for (const part of chunks(rows, 200)) {
        const { data, error } = await admin
          .from("saved_items")
          .upsert(part.map((r) => ({ user_id: userId, ...r })), { onConflict: "user_id,folder_id,item_id", ignoreDuplicates: true })
          .select("id");
        if (error?.code === "23503") throw new SavedRefusal("One of those reels is not in the trending store (yet) — nothing was saved for it.", 404);
        check(error, "write");
        n += (data ?? []).length;
      }
      return n;
    },
    async deleteSaves(userId, ids) {
      let n = 0;
      for (const part of chunks(ids, 200)) {
        const { data, error } = await admin.from("saved_items").delete().eq("user_id", userId).in("id", part as string[]).select("id");
        check(error, "delete");
        n += (data ?? []).length;
      }
      return n;
    },
    async moveSaves(userId, ids, to) {
      for (const part of chunks(ids, 200)) {
        const { error } = await admin.from("saved_items").update({ folder_id: to }).eq("user_id", userId).in("id", part as string[]);
        check(error, "move");
      }
    },
    async storedIds(ids) {
      const out = new Set<string>();
      for (const part of chunks(ids, 100)) {
        const { data, error } = await admin.from("trending_items").select("id").in("id", part as string[]);
        if (error) throw new Error(`trending store read: ${error.message}`);
        for (const r of (data ?? []) as { id: string }[]) out.add(r.id);
      }
      return out;
    },
    async items(userId, ids) {
      const { ITEM_READ_COLS, itemOut } = await import("@/lib/trending/stored");
      const { withCopies } = await import("@/lib/trending/copies");
      const got: TrendingItem[] = [];
      for (const part of chunks(ids, 100)) {
        // deleted ones too: the user saved it — the row and its files stay (originals are sacred)
        const { data, error } = await admin.from("trending_items").select(ITEM_READ_COLS).in("id", part as string[]).gt("media_count", 0);
        if (error) throw new Error(`trending store read: ${error.message}`);
        for (const r of (data ?? []) as Parameters<typeof itemOut>[0][]) {
          const it = itemOut(r);
          if (it) got.push(it);
        }
      }
      const withC = await withCopies(userId, got, admin);
      return new Map(withC.map((i) => [i.id, i]));
    },
    async ownsCharacter(userId, id) {
      const { data, error } = await admin.from("characters").select("id").eq("user_id", userId).eq("id", id).limit(1);
      if (error) throw new Error(`characters read: ${error.message}`);
      return (data ?? []).length > 0;
    },
    ask(ids) {
      if (!ids.length) return;
      soon(async () => {
        const { askCopies } = await import("@/lib/trending/store");
        await askCopies(admin, ids);
      });
    },
  };
}

/** the Trending answers' `saved` field (how many folders hold each item) — a failed read (no table yet) leaves it off */
export async function withSaved<T extends Pick<TrendingItem, "id">>(userId: string, items: T[], admin?: SupabaseClient): Promise<(T & { saved?: number })[]> {
  if (!items.length) return items;
  try {
    const db = dbSaved(admin ?? (await import("@/lib/supabase/server")).createAdminClient());
    const counts = await savedCounts(db, userId, [...new Set(items.map((i) => i.id))]);
    if (!counts.size) return items;
    return items.map((it) => (counts.has(it.id) ? { ...it, saved: counts.get(it.id) } : it));
  } catch (e) {
    if (!(e instanceof SavedMissingError)) console.warn(`saved marks not read: ${e instanceof Error ? e.message : String(e)}`);
    return items;
  }
}

/** the depth cap, re-exported for the tools' descriptions */
export { MAX_DEPTH };
