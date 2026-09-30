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

import type { SupabaseClient } from "@supabase/supabase-js";
import type { WardrobeItem, WardrobeKind } from "@/lib/wardrobe";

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
