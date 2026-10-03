// The wardrobe library — SERVER ONLY reads on the service-role client, always scoped by user_id
// (wardrobe_items has only a select-own RLS policy): getWardrobeItemForUser (how /api/wardrobe,
// /api/characters and /api/bulk/batch-wan check an id they were given), listWardrobeForUser,
// listWardrobeItemsByIds (the characters' default outfits, batched) and wardrobePrefix — the R2
// folder of the user's library uploads.
//
// Every read fails LOUD: a missing table or column (supabase/phase-ad-wardrobe.sql not run yet:
// Postgres 42P01 / 42703, PostgREST PGRST205 / PGRST204) throws WardrobeDbError whose message is
// "run supabase/phase-ad-wardrobe.sql" — the routes answer it as a 500. A 'misc' row the old kind
// check refuses (supabase/phase-aj-wardrobe-misc.sql not run yet: Postgres 23514 on
// wardrobe_items_kind_check) says "run supabase/phase-aj-wardrobe-misc.sql" the same way. Any other
// database error throws with its own message. "Not the user's" is never an error: it is null (or
// left out).
//
// The WRITES (2026-10-03, extracted from /api/wardrobe so the MCP manage tools — src/lib/mcp/tools/manage.ts
// — run the same code): nextWardrobeSort, the PATCH body readers (readWardrobeFolder / readWardrobeName /
// readWardrobeSort / readRenameFolder), updateWardrobeItem, renameWardrobeFolder, deleteWardrobeItem. The
// route's answers are unchanged; a DELETE removes the ROW only — the R2 file stays.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  WARDROBE_FOLDER_ERROR,
  WARDROBE_FOLDER_MAX,
  isWardrobeKind,
  normalizeFolder,
  type WardrobeItem,
  type WardrobeKind,
} from "@/lib/wardrobe";

export const WARDROBE_MIGRATION = "run supabase/phase-ad-wardrobe.sql";
/** the kind check before phase-aj still takes only outfit / background */
export const WARDROBE_MISC_MIGRATION = "run supabase/phase-aj-wardrobe-misc.sql";
/** relation missing (Postgres / PostgREST), column missing (Postgres / PostgREST) */
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
/** check_violation — on the kind check (phase-ad named it inline: <table>_<column>_check) */
const CHECK_VIOLATION = "23514";
const KIND_CHECK = "wardrobe_items_kind_check";

/** The columns of the WardrobeItem type. */
export const WARDROBE_COLS = "id, user_id, kind, folder, url, name, width, height, sort, created_at";

/** A database error the routes answer with a 500 (its message is what the user sees). */
export class WardrobeDbError extends Error {}
export function wardrobeDbError(error: { code?: string | null; message: string }): WardrobeDbError {
  if (MISSING.has(error.code ?? "")) return new WardrobeDbError(WARDROBE_MIGRATION);
  if (error.code === CHECK_VIOLATION && error.message.includes(KIND_CHECK)) return new WardrobeDbError(WARDROBE_MISC_MIGRATION);
  return new WardrobeDbError(error.message);
}

/** wardrobe/{userId} — the library's uploads live under it, in outfit/, background/ and misc/. */
export const wardrobePrefix = (userId: string): string => `wardrobe/${userId}`;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A wardrobe item id as the routes take it: a UUID (lowercased, as Postgres stores it), else null. */
export const readWardrobeId = (v: unknown): string | null =>
  typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null;

/** The user's item with this id — of this kind when `kind` is given — or null when the id is not
 *  a UUID, not one of the user's items, or of the other kind. */
export async function getWardrobeItemForUser(
  admin: SupabaseClient,
  userId: string,
  id: unknown,
  kind?: WardrobeKind,
): Promise<WardrobeItem | null> {
  const wid = readWardrobeId(id);
  if (!wid) return null;
  let q = admin.from("wardrobe_items").select(WARDROBE_COLS).eq("id", wid).eq("user_id", userId);
  if (kind) q = q.eq("kind", kind);
  const { data, error } = await q.maybeSingle();
  if (error) throw wardrobeDbError(error);
  return (data as WardrobeItem | null) ?? null;
}

type Page<T> = PromiseLike<{ data: T[] | null; error: { code?: string | null; message: string } | null }>;
/** PostgREST clamps every read at max-rows (1 000 — see src/lib/pageAll.ts): drain the pages,
 *  failing loud on an error. */
async function drain<T>(page: (from: number, to: number) => Page<T>, size = 1000, maxPages = 50): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await page(out.length, out.length + size - 1);
    if (error) throw wardrobeDbError(error);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

/** The user's library — one kind, or all of them — ordered by kind, folder, sort, then the older first. */
export async function listWardrobeForUser(
  admin: SupabaseClient,
  userId: string,
  kind?: WardrobeKind,
): Promise<WardrobeItem[]> {
  return drain<WardrobeItem>((from, to) => {
    let q = admin.from("wardrobe_items").select(WARDROBE_COLS).eq("user_id", userId);
    if (kind) q = q.eq("kind", kind);
    return q
      .order("kind", { ascending: true })
      .order("folder", { ascending: true })
      .order("sort", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
  });
}

/** The user's items among these ids (any kind; ids that are not UUIDs or not the user's are left
 *  out), read 100 ids at a time. No ids → no read. */
export async function listWardrobeItemsByIds(
  admin: SupabaseClient,
  userId: string,
  ids: readonly unknown[],
): Promise<WardrobeItem[]> {
  const wanted = [...new Set(ids.map(readWardrobeId).filter((x): x is string => !!x))];
  const out: WardrobeItem[] = [];
  for (let i = 0; i < wanted.length; i += 100) {
    const { data, error } = await admin
      .from("wardrobe_items")
      .select(WARDROBE_COLS)
      .eq("user_id", userId)
      .in("id", wanted.slice(i, i + 100));
    if (error) throw wardrobeDbError(error);
    out.push(...((data ?? []) as WardrobeItem[]));
  }
  return out;
}

// ── writes (the /api/wardrobe PATCH / DELETE cores; 2026-10-03) ─────────────────────────────────────
export const WARDROBE_BAD_KIND = "The kind must be outfit, background or misc.";
export const WARDROBE_BAD_NAME = "The name must be text.";
export const WARDROBE_BAD_SORT = "The sort must be a whole number.";
const BAD_RENAME = "renameFolder needs { kind, from, to }.";
const NO_FROM = "Pick a folder to rename (the top of the library has no name).";
const NO_TO = "The folder needs a new name.";
const INSIDE = "A folder can't move inside itself.";
const TOO_LONG = `That would make a folder path longer than ${WARDROBE_FOLDER_MAX} characters.`;
const MAX_NAME = 200;
const MAX_SORT = 2_147_483_647; // int

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** A folder field: absent → undefined; null / "" → the top; else the stored form — or invalid. */
export function readWardrobeFolder(v: unknown): { ok: true; folder?: string } | { ok: false } {
  if (v === undefined) return { ok: true };
  if (v === null) return { ok: true, folder: "" };
  const f = normalizeFolder(v);
  return f === null ? { ok: false } : { ok: true, folder: f };
}

/** A name field: absent → undefined; null → cleared; text → trimmed, ≤ 200 ("" clears). */
export function readWardrobeName(v: unknown): { ok: true; name?: string | null } | { ok: false } {
  if (v === undefined) return { ok: true };
  if (v === null) return { ok: true, name: null };
  if (typeof v !== "string") return { ok: false };
  return { ok: true, name: v.trim().slice(0, MAX_NAME) || null };
}

/** A sort field: absent or a whole number within int (false = invalid). */
export const readWardrobeSort = (v: unknown): boolean =>
  v === undefined || (typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= MAX_SORT);

/** The sort a picture gets as the last one in a folder: max + 1 (0 in an empty folder). */
export async function nextWardrobeSort(admin: SupabaseClient, userId: string, kind: WardrobeKind, folder: string): Promise<number> {
  const { data, error } = await admin
    .from("wardrobe_items")
    .select("sort")
    .eq("user_id", userId)
    .eq("kind", kind)
    .eq("folder", folder)
    .order("sort", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw wardrobeDbError(error);
  return data ? (Number((data as { sort: unknown }).sort) || 0) + 1 : 0;
}

/** Move / reorder / rename one of the user's items (fields already read: folder in its stored form, sort a
 *  whole number, name null = cleared). A new folder without a sort puts it last there. → the item as it is
 *  now (unchanged when nothing differs), or null when it is not the user's (or was removed in between). */
export async function updateWardrobeItem(
  admin: SupabaseClient,
  userId: string,
  id: string,
  change: { folder?: string; sort?: number; name?: string | null },
): Promise<WardrobeItem | null> {
  const item = await getWardrobeItemForUser(admin, userId, id);
  if (!item) return null;
  const patch: { folder?: string; sort?: number; name?: string | null } = {};
  if (change.folder !== undefined && change.folder !== item.folder) {
    patch.folder = change.folder;
    // moved without a sort: last in its new folder
    if (change.sort === undefined) patch.sort = await nextWardrobeSort(admin, userId, item.kind, change.folder);
  }
  if (typeof change.sort === "number") patch.sort = change.sort;
  if (change.name !== undefined) patch.name = change.name;
  if (!Object.keys(patch).length) return item;
  const { data, error } = await admin
    .from("wardrobe_items")
    .update(patch)
    .eq("id", id)
    .eq("user_id", userId)
    .select(WARDROBE_COLS)
    .maybeSingle();
  if (error) throw wardrobeDbError(error);
  return (data as WardrobeItem | null) ?? null; // null: removed in between
}

export type RenameFolder = { kind: WardrobeKind; from: string; to: string };

/** The renameFolder body → { kind, from, to } (stored forms), or the plain words refusing it. */
export function readRenameFolder(raw: unknown): RenameFolder | { error: string } {
  if (!isObj(raw)) return { error: BAD_RENAME };
  const kind = raw.kind;
  if (!isWardrobeKind(kind)) return { error: WARDROBE_BAD_KIND };
  const from = normalizeFolder(raw.from);
  if (!from) return { error: NO_FROM }; // invalid, or the top
  const to = normalizeFolder(raw.to);
  if (to === null) return { error: WARDROBE_FOLDER_ERROR };
  if (!to) return { error: NO_TO };
  if (to !== from && to.startsWith(`${from}/`)) return { error: INSIDE };
  return { kind, from, to };
}

/** Rename (or move) a folder of one kind: every picture in `from` or under it gets `to` in place of `from`
 *  at the start of its path (subfolders follow). Checked first, then one update per folder touched.
 *  → { moved } (rows), or { error } when a path would grow too long (nothing moved). */
export async function renameWardrobeFolder(
  admin: SupabaseClient,
  userId: string,
  { kind, from, to }: RenameFolder,
): Promise<{ moved: number } | { error: string }> {
  if (to === from) return { moved: 0 };
  const items = await listWardrobeForUser(admin, userId, kind);
  const touched = [...new Set(items.map((i) => i.folder).filter((f) => f === from || f.startsWith(`${from}/`)))];
  const moves = touched.map((f) => ({ from: f, to: to + f.slice(from.length) }));
  if (moves.some((m) => m.to.length > WARDROBE_FOLDER_MAX)) return { error: TOO_LONG };
  let moved = 0;
  for (const m of moves) {
    const { data, error } = await admin
      .from("wardrobe_items")
      .update({ folder: m.to })
      .eq("user_id", userId)
      .eq("kind", kind)
      .eq("folder", m.from)
      .select("id");
    if (error) throw wardrobeDbError(error);
    moved += data?.length ?? 0;
  }
  return { moved };
}

/** Delete one of the user's items: the ROW only — the R2 file stays (old batches and videos point at it);
 *  a character whose default outfit it was has none afterwards (default_outfit_id … on delete set null).
 *  → true when a row went, false when it is not the user's. */
export async function deleteWardrobeItem(admin: SupabaseClient, userId: string, id: string): Promise<boolean> {
  const { data, error } = await admin.from("wardrobe_items").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) throw wardrobeDbError(error);
  return !!data?.length;
}
