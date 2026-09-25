// Characters — SERVER ONLY reads on the service-role client (docs/CHARACTERS_BULK_WAN.md §3 +
// "Wardrobe (2026-09-25b)"), always scoped by user_id: getCharacterForUser (the ownership check
// /api/characters, startWanJob and the Bulk Wan routes use), listCharactersForUser, ownsCharacter
// (the light check: presign, the assets route, generate-wan), and characterPrefix — the R2 folder
// of a character's files and videos. A character comes with its assets grouped by role and its
// default outfit embedded (the wardrobe item characters.default_outfit_id names; null = none).
//
// Every read fails LOUD with a CharactersDbError: a missing table or column (Postgres 42P01 /
// 42703, PostgREST PGRST205 / PGRST204) says which migration is missing — "run
// supabase/phase-ad-wardrobe.sql" when the missing thing is wardrobe_items or
// characters.default_outfit_id, else "run supabase/phase-ab-characters.sql" — and the routes
// answer it as a 500. Any other database error carries its own message. "Not the user's" is
// never an error: it is null.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  emptyAssets,
  groupAssets,
  type Character,
  type CharacterAsset,
  type CharacterSettings,
  type CharacterWithAssets,
} from "@/lib/characters";
import type { WardrobeItem } from "@/lib/wardrobe";
import {
  WARDROBE_MIGRATION,
  getWardrobeItemForUser,
  listWardrobeItemsByIds,
} from "@/lib/wardrobeServer";

export const CHARACTERS_MIGRATION = "run supabase/phase-ab-characters.sql";
/** relation missing (Postgres / PostgREST), column missing (Postgres / PostgREST) */
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
export const isMissingRelation = (code: string | null | undefined): boolean => MISSING.has(code ?? "");
/** what phase-ad adds: the error names the table or the column */
const WARDROBE_PART = /wardrobe_items|default_outfit_id/;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A character or asset id as the routes take it: a UUID (lowercased, as Postgres stores it), else null. */
export const readUuid = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);

/** The columns of the contract's types, nothing more (asset rows also hold user_id). */
export const CHARACTER_COLS =
  "id, user_id, name, gender, template_id, notes, extra, settings, default_outfit_id, created_at, updated_at";
export const ASSET_COLS = "id, character_id, role, url, name, width, height, is_default, sort, created_at";

/** A database error the routes answer with a 500 (its message is what the user sees). */
export class CharactersDbError extends Error {}
export function charactersDbError(error: {
  code?: string | null;
  message: string;
  details?: string | null;
  hint?: string | null;
}): CharactersDbError {
  if (!isMissingRelation(error.code)) return new CharactersDbError(error.message);
  const said = `${error.message} ${error.details ?? ""} ${error.hint ?? ""}`;
  return new CharactersDbError(WARDROBE_PART.test(said) ? WARDROBE_MIGRATION : CHARACTERS_MIGRATION);
}

/** characters/{userId}/{characterId} — refs/ and videos/ live under it (and the wardrobe/ and
 *  backgrounds/ files of characters made before the wardrobe library). */
export const characterPrefix = (userId: string, id: string): string => `characters/${userId}/${id}`;

/** A stored settings object → only the known keys (the routes validate before writing). */
function readSettings(v: unknown): CharacterSettings {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const o = v as Record<string, unknown>;
  const out: CharacterSettings = {};
  if (typeof o.resolution === "string") out.resolution = o.resolution as CharacterSettings["resolution"];
  if (typeof o.ratio === "string") out.ratio = o.ratio as CharacterSettings["ratio"];
  if (typeof o.describe === "boolean") out.describe = o.describe;
  return out;
}

/** A characters row → the Character type (settings always an object, default_outfit_id a string or null). */
export function toCharacter(row: Record<string, unknown>): Character {
  return {
    ...(row as unknown as Character),
    settings: readSettings(row.settings),
    default_outfit_id: typeof row.default_outfit_id === "string" ? row.default_outfit_id : null,
  };
}

export function withAssets(
  row: Record<string, unknown>,
  assets: readonly CharacterAsset[],
  defaultOutfit: WardrobeItem | null = null,
): CharacterWithAssets {
  return { ...toCharacter(row), assets: assets.length ? groupAssets(assets) : emptyAssets(), default_outfit: defaultOutfit };
}

type Page<T> = PromiseLike<{ data: T[] | null; error: { code?: string | null; message: string } | null }>;
/** PostgREST clamps every read at max-rows (1 000 — see src/lib/pageAll.ts): drain the pages,
 *  failing loud on an error (pageAll drops errors). */
async function drain<T>(page: (from: number, to: number) => Page<T>, size = 1000, maxPages = 50): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await page(out.length, out.length + size - 1);
    if (error) throw charactersDbError(error);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

/** A wardrobe read for the characters, its errors as CharactersDbError (same messages). */
async function wardrobeRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (e) {
    throw new CharactersDbError(e instanceof Error ? e.message : String(e));
  }
}

/** The user's character with its assets (grouped by role, sorted) and its default outfit, or null
 *  when the id is not a UUID or not one of the user's characters. */
export async function getCharacterForUser(
  admin: SupabaseClient,
  userId: string,
  id: string,
): Promise<CharacterWithAssets | null> {
  const cid = readUuid(id);
  if (!cid) return null;
  const { data, error } = await admin
    .from("characters")
    .select(CHARACTER_COLS)
    .eq("id", cid)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw charactersDbError(error);
  if (!data) return null;
  const row = data as Record<string, unknown>;
  const assets = await drain<CharacterAsset>((from, to) =>
    admin
      .from("character_assets")
      .select(ASSET_COLS)
      .eq("character_id", cid)
      .eq("user_id", userId)
      .order("sort", { ascending: true })
      .order("created_at", { ascending: true })
      .range(from, to),
  );
  const outfitId = toCharacter(row).default_outfit_id;
  const outfit = outfitId ? await wardrobeRead(() => getWardrobeItemForUser(admin, userId, outfitId, "outfit")) : null;
  return withAssets(row, assets, outfit);
}

/** True when the id names one of the user's characters (one light read: no assets, no outfit). */
export async function ownsCharacter(admin: SupabaseClient, userId: string, id: string): Promise<boolean> {
  const cid = readUuid(id);
  if (!cid) return false;
  const { data, error } = await admin
    .from("characters")
    .select("id")
    .eq("id", cid)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw charactersDbError(error);
  return !!data;
}

/** The user's characters, newest first, each with its assets grouped by role and its default
 *  outfit (the outfits read in one batch). */
export async function listCharactersForUser(admin: SupabaseClient, userId: string): Promise<CharacterWithAssets[]> {
  const rows = await drain<Record<string, unknown>>((from, to) =>
    admin
      .from("characters")
      .select(CHARACTER_COLS)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(from, to),
  );
  if (!rows.length) return [];
  const assets = await drain<CharacterAsset>((from, to) =>
    admin
      .from("character_assets")
      .select(ASSET_COLS)
      .eq("user_id", userId)
      .order("sort", { ascending: true })
      .order("created_at", { ascending: true })
      .range(from, to),
  );
  const byCharacter = new Map<string, CharacterAsset[]>();
  for (const a of assets) {
    const list = byCharacter.get(a.character_id);
    if (list) list.push(a);
    else byCharacter.set(a.character_id, [a]);
  }
  const outfitIds = rows.map((r) => toCharacter(r).default_outfit_id).filter((x): x is string => !!x);
  const outfits = new Map<string, WardrobeItem>();
  if (outfitIds.length) {
    for (const item of await wardrobeRead(() => listWardrobeItemsByIds(admin, userId, outfitIds))) {
      if (item.kind === "outfit") outfits.set(item.id, item);
    }
  }
  return rows.map((row) => {
    const outfitId = toCharacter(row).default_outfit_id;
    return withAssets(row, byCharacter.get(String(row.id)) ?? [], (outfitId && outfits.get(outfitId)) || null);
  });
}
