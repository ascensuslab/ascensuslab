// Characters — SERVER ONLY, on the service-role client, always scoped by user_id. Reads (getCharacterForUser,
// listCharactersForUser, ownsCharacter) and writes (create/update/delete for characters and their assets), shared by
// the /api/characters routes and the MCP manage tools. "Not the user's" is never an error: it is null / 404.
//
// Every DB failure is a CharactersDbError; a missing table or column says which supabase/*.sql migration to run.
// Optional columns (avatar_url, agency_names, added_by, the slot columns) fall back: the read goes again without them.
// Deleting removes ROWS only — R2 files stay.
//
// Reference slots (characterSlots.ts): 18 slots; a slot gives its kind, ★ (01 face, 08 body), label and use. A slot is
// CLAIMED with no ★ first and 01 / 08 take their ★ after (crown), so a lost race (23505 on character_assets_one_slot)
// never touches anyone's ★; the loser goes to Extras under the next free label. An extra requires a label and never
// holds a ★. CA1 (2026-12-13): a CANDID PHOTO (role `candid`) is a row of character_assets too — no label needed, never a
// ★, never in a slot; the reads hand them apart (`candids`), and copyIntoHerFolder brings one of the account's own
// pictures (a generation) into her folder, byte for byte, to be one.

import type { SupabaseClient } from "@supabase/supabase-js";
import { timedPart, type Timings } from "@/lib/serverTiming";
import {
  ASSET_LABEL_MAX,
  CHARACTER_NAME_MAX,
  FOR_USE_ANY,
  FOR_USE_KINDS,
  FOR_USE_RE,
  EXTRA_NEEDS_LABEL,
  EXTRA_NO_DEFAULT,
  EXTRA_ROLE,
  EXTRAS_MIGRATION,
  CANDID_NO_DEFAULT,
  CANDID_NO_SLOT,
  CANDID_ROLE,
  CANDIDS_MIGRATION,
  candidRowsOf,
  isCandidRole,
  SLOT_HOLDS_STAR,
  SLOT_NO_DEFAULT,
  SLOT_NO_LABEL,
  SLOT_NO_USE,
  SLOTS_MIGRATION,
  emptyAssets,
  groupAssets,
  readAssetRow,
  slotOfAsset,
  type Character,
  type AssetRole,
  type CharacterAsset,
  type CharacterSettings,
  type CharacterTurn,
  type CharacterTurnVideo,
  type CharacterWithAssets,
} from "@/lib/characters";
import { BODY_SLOT, FACE_SLOT, SLOT_COUNT, isSlot, nextSlotLabel, slotDef, slotIsDefault, slotRole, slotTitle } from "@/lib/characterSlots";
import { checkBodyLook, readBodyLook, type BodyLook } from "@/lib/bodyLook";
import { checkLook, readStoredLook } from "@/lib/characterSwap/look";
import { checkKrea2Config, readKrea2Config } from "@/lib/krea2/loras";
import { MARKETS, isMarket, marketOf } from "@/lib/markets";
import { isOwnStorageUrl } from "@/lib/media";
import { probePicture, sniffPicture, type PictureFacts } from "@/lib/picturePreflight";
import { OWN_STORAGE_ROOTS, isOwnStorageFile, isUnderStoragePrefix, storageKeySegments } from "@/lib/storagePath";
import { createHash } from "node:crypto";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanGender } from "@/lib/wan/types";
import type { WardrobeItem } from "@/lib/wardrobe";
import { trashDelete, untrashOne } from "@/lib/trash/store";
import { characterFolder, dbSaved, renameCharacterFolder } from "@/lib/saved/store";
import {
  WARDROBE_MIGRATION,
  getWardrobeItemForUser,
  listWardrobeItemsByIds,
} from "@/lib/wardrobeServer";

export const CHARACTERS_MIGRATION = "run supabase/phase-ab-characters.sql";
const AVATAR_MIGRATION = "run supabase/phase-af-character-avatar.sql";
const ASSET_USE_MIGRATION = "run supabase/phase-ar-asset-for-use.sql";
const AGENCY_MIGRATION = "run supabase/phase-aq-character-agency-names.sql";
const ADDED_BY_MIGRATION = "run supabase/phase-cd-character-assets-added-by.sql";
/** relation missing (Postgres / PostgREST), column missing (Postgres / PostgREST) */
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
export const isMissingRelation = (code: string | null | undefined): boolean => MISSING.has(code ?? "");
/** the error names the table or the column */
const WARDROBE_PART = /wardrobe_items|default_outfit_id/;
const AVATAR_PART = /avatar_url/;
const AGENCY_PART = /agency_names/;
const ASSET_USE_PART = /for_use|\blabel\b/;
/** character_assets.added_by, named with its table (wardrobe_character_items.added_by is a different column) */
const ADDED_BY_PART = /character_assets.{0,40}added_by|added_by.{0,40}character_assets/;
const SLOTS_COLUMNS_MIGRATION = "run supabase/phase-cf-character-asset-slots.sql";
/** the slot columns, named WITH their table, so an unrelated "slot" / for_use / label / added_by error never matches */
const SLOTS_PART =
  /\bcharacter_assets\.(?:slot|nobg_url)\b|"(?:slot|nobg_url)" of relation "character_assets"|'(?:slot|nobg_url)' column of 'character_assets'|\bcharacters\.(?:height_cm|turn|templates)\b|"(?:height_cm|turn|templates)" of relation "characters"|'(?:height_cm|turn|templates)' column of 'characters'/;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A character or asset id as the routes take it: a UUID (lowercased, as Postgres stores it), else null. */
export const readUuid = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);

/** The columns of the contract's types, nothing more (asset rows also hold user_id). */
export const CHARACTER_COLS =
  "id, user_id, name, gender, template_id, notes, extra, settings, default_outfit_id, created_at, updated_at";
/** …with the display thumbnail and the agency names; the reads fall back to CHARACTER_COLS without them. */
const CHARACTER_COLS_AVATAR = `${CHARACTER_COLS}, avatar_url, agency_names`;
export const ASSET_COLS = "id, character_id, role, url, name, width, height, is_default, sort, created_at, for_use, label";
/** + who added it — the character reads and the add's answer only */
export const ASSET_COLS_BY = `${ASSET_COLS}, added_by`;
/** a picture's slot and its no-background copy (withSlots falls back without them) */
export const ASSET_COLS_SLOT = "slot, nobg_url";
/** her height, turn and templates (withSheet) */
const CHARACTER_COLS_SHEET = "height_cm, turn, templates";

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
  if (ADDED_BY_PART.test(said)) return new CharactersDbError(ADDED_BY_MIGRATION);
  if (SLOTS_PART.test(said)) return new CharactersDbError(SLOTS_COLUMNS_MIGRATION);
  if (AVATAR_PART.test(said)) return new CharactersDbError(AVATAR_MIGRATION);
  if (AGENCY_PART.test(said)) return new CharactersDbError(AGENCY_MIGRATION);
  if (ASSET_USE_PART.test(said)) return new CharactersDbError(ASSET_USE_MIGRATION);
  return new CharactersDbError(WARDROBE_PART.test(said) ? WARDROBE_MIGRATION : CHARACTERS_MIGRATION);
}
/** avatar_url or agency_names is missing: the reads fall back to the base columns. */
const avatarMissing = (e: unknown): boolean =>
  e instanceof CharactersDbError && (e.message === AVATAR_MIGRATION || e.message === AGENCY_MIGRATION);
/** character_assets.added_by is missing — the reads go again without it */
const addedByMissing = (e: unknown): boolean => e instanceof CharactersDbError && e.message === ADDED_BY_MIGRATION;
/** the slot columns are missing */
const slotsMissing = (e: unknown): boolean => e instanceof CharactersDbError && e.message === SLOTS_COLUMNS_MIGRATION;
/** A read that asks `more` columns beside `cols`; when the database answers that they are not there yet (`missing`), the same
 *  read again without them (the statement failed whole: nothing was read, written or deleted by it). */
async function orWithout<T>(cols: string, more: string, missing: (e: unknown) => boolean, read: (cols: string) => Promise<T>): Promise<T> {
  try {
    return await read(`${cols}, ${more}`);
  } catch (e) {
    if (!missing(e)) throw e;
    return read(cols);
  }
}
/** an asset read with its slot + copy; without them when the columns are missing (every picture then reads unslotted) */
const withSlots = <T>(cols: string, read: (cols: string) => Promise<T>): Promise<T> => orWithout(cols, ASSET_COLS_SLOT, slotsMissing, read);
/** a characters read with her height, turn and templates; without them when the columns are missing */
const withSheet = <T>(cols: string, read: (cols: string) => Promise<T>): Promise<T> => orWithout(cols, CHARACTER_COLS_SHEET, slotsMissing, read);
/** a read of assets with who added them and the slot columns; each falls back separately, whichever the database refuses */
async function withAddedBy<T>(read: (cols: string) => Promise<T>): Promise<T> {
  try {
    return await withSlots(ASSET_COLS_BY, read);
  } catch (e) {
    if (!addedByMissing(e)) throw e;
    return withSlots(ASSET_COLS, read); // no added_by (no "Added by" shown)
  }
}
let addedByWarned = false;

/** characters/{userId}/{characterId} — refs/ and videos/ live under it (and the wardrobe/ and backgrounds/ files of
 *  older characters). */
export const characterPrefix = (userId: string, id: string): string => `characters/${userId}/${id}`;

/** the settings keys the routes read and write (readSettings); any other stored key is kept by a write (SH1) */
const SETTINGS_KEYS: ReadonlySet<string> = new Set(["resolution", "ratio", "describe", "body", "look", "ct_model", "krea2", "card_cover", "market"]);

/** A stored settings object → only the known keys (the routes validate before writing). */
function readSettings(v: unknown): CharacterSettings {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const o = v as Record<string, unknown>;
  const out: CharacterSettings = {};
  if (typeof o.resolution === "string") out.resolution = o.resolution as CharacterSettings["resolution"];
  if (typeof o.ratio === "string") out.ratio = o.ratio as CharacterSettings["ratio"];
  if (typeof o.describe === "boolean") out.describe = o.describe;
  const body = readBodyLook(o.body); // her saved look (bodyLook.ts) — absent = picture only
  if (body) out.body = body;
  const look = readStoredLook(o.look); // CSW6: her words in the Character swap prompt — absent = no look words
  if (look) out.look = look;
  if (typeof o.ct_model === "string" && o.ct_model.trim()) out.ct_model = o.ct_model; // CT1: her Content Tracker model
  const krea2 = readKrea2Config(o.krea2); // K2: her Krea 2 trigger + dynamic HF LoRA chain
  if (krea2) out.krea2 = krea2;
  if (isOwnStorageUrl(o.card_cover)) out.card_cover = o.card_cover; // her card's picture on the grid (display only)
  const market = marketOf(o); // MK1: her market (her flag)
  if (market) out.market = market;
  return out;
}

// her height, turn and templates as stored → their shapes, else null (read-only)
const HEIGHT_CM_MIN = 100;
const HEIGHT_CM_MAX = 220;
const wholePositive = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0;
function readHeightCm(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= HEIGHT_CM_MIN && v <= HEIGHT_CM_MAX ? v : null;
}
/** a turn on our storage with its frame count and size, else null */
function readTurn(v: unknown): CharacterTurn | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!(isOwnStorageUrl(o.base) && wholePositive(o.frames) && wholePositive(o.width) && wholePositive(o.height))) return null;
  const videos = readTurnVideos(o.videos);
  return { base: o.base, frames: o.frames, width: o.width, height: o.height, ...(videos.length ? { videos } : {}) };
}
/** her turn's videos (VID1): each on our storage with a label; a poster, and its H.264 copy (VID2), kept only when on our
 *  storage too */
export function readTurnVideos(v: unknown): CharacterTurnVideo[] {
  if (!Array.isArray(v)) return [];
  const out: CharacterTurnVideo[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object" || Array.isArray(x)) continue;
    const o = x as Record<string, unknown>;
    const label = typeof o.label === "string" ? o.label.trim().slice(0, 80) : "";
    if (!isOwnStorageUrl(o.url) || !label) continue;
    out.push({ url: o.url, ...(isOwnStorageUrl(o.poster) ? { poster: o.poster } : {}), label, ...(isOwnStorageUrl(o.h264) ? { h264: o.h264 } : {}) });
  }
  return out.slice(0, 8);
}
/** the templates whose picture is on our storage (key → URL), else null */
function readTemplates(v: unknown): Record<string, string> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out = Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => isOwnStorageUrl(e[1])));
  return Object.keys(out).length ? out : null;
}

/** The saved looks of these characters (characters.settings.body; null = none saved), the user's only. Unknown ids are
 *  left out. */
export async function readBodyLooks(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Map<string, BodyLook | null>> {
  const want = [...new Set(ids.map((x) => readUuid(x)).filter((x): x is string => !!x))];
  const out = new Map<string, BodyLook | null>();
  if (!want.length) return out;
  const { data, error } = await admin.from("characters").select("id, settings").eq("user_id", userId).in("id", want);
  if (error) throw charactersDbError(error);
  for (const r of (data ?? []) as { id: string; settings: unknown }[]) {
    const s = r.settings && typeof r.settings === "object" && !Array.isArray(r.settings) ? (r.settings as Record<string, unknown>) : {};
    out.set(String(r.id).toLowerCase(), readBodyLook(s.body));
  }
  return out;
}

/** A characters row → the Character type (settings always an object, default_outfit_id and
 *  avatar_url a string or null — a row read without the avatar column has none). */
export function toCharacter(row: Record<string, unknown>): Character {
  return {
    ...(row as unknown as Character),
    settings: readSettings(row.settings),
    default_outfit_id: typeof row.default_outfit_id === "string" ? row.default_outfit_id : null,
    avatar_url: typeof row.avatar_url === "string" && row.avatar_url ? row.avatar_url : null,
    // absent = the column was not read (the fallback) — the callers then know no names
    ...(Array.isArray(row.agency_names)
      ? { agency_names: row.agency_names.filter((n): n is string => typeof n === "string") }
      : { agency_names: undefined }),
    // read → its shape or null; not read → absent
    ...("height_cm" in row ? { height_cm: readHeightCm(row.height_cm) } : {}),
    ...("turn" in row ? { turn: readTurn(row.turn) } : {}),
    ...("templates" in row ? { templates: readTemplates(row.templates) } : {}),
  };
}

// ── agency names ──
/** At most this many names on one character (the DB check). */
export const AGENCY_NAMES_MAX = 50;
export const AGENCY_NAME_MAX = 80;
/** The PATCH body's agency_names → the list as stored (trimmed, blanks dropped, a case-insensitive repeat dropped —
 *  the first spelling kept; the trigger does the same), or why not. Absent → undefined (unchanged). */
export function readAgencyNames(v: unknown): { names?: string[] } | { error: string } {
  if (v === undefined) return {};
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) return { error: "agency_names must be a list of names." };
  const out: string[] = [];
  for (const raw of v as string[]) {
    const n = raw.trim();
    if (!n) continue;
    if (n.length > AGENCY_NAME_MAX || /[\r\n]/.test(n)) return { error: `An agency name is one line of at most ${AGENCY_NAME_MAX} characters.` };
    if (!out.some((x) => x.toLowerCase() === n.toLowerCase())) out.push(n);
  }
  if (out.length > AGENCY_NAMES_MAX) return { error: `A character carries at most ${AGENCY_NAMES_MAX} agency names.` };
  return { names: out };
}
/** The DB trigger's refusal: a name another of the user's characters carries — 23505 with this message. */
const AGENCY_CLASH = /agency name "(.*)" is on another character/;

function withAssets(
  row: Record<string, unknown>,
  assets: readonly CharacterAsset[],
  defaultOutfit: WardrobeItem | null = null,
): CharacterWithAssets {
  return {
    ...toCharacter(row),
    assets: assets.length ? groupAssets(assets) : emptyAssets(),
    candids: candidRowsOf(assets),
    default_outfit: defaultOutfit,
  };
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

/** A read started ahead of when its result is needed: marked handled now, so when an earlier step throws first — or
 *  the result goes unused — its own failure never becomes an unhandled rejection. Awaiting it still throws. */
function handled<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {});
  return p;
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
  // The assets read needs only the user id (character_assets carries user_id), so it runs beside the character read; it is
  // awaited after, so errors surface in a stable order, and dropped when the character is not the user's.
  const assetsRead = handled(
    withAddedBy((cols) =>
      drain<CharacterAsset>((from, to) =>
        admin
          .from("character_assets")
          .select(cols)
          .eq("character_id", cid)
          .eq("user_id", userId)
          .order("sort", { ascending: true })
          .order("created_at", { ascending: true })
          .range(from, to) as unknown as Page<CharacterAsset>,
      ),
    ),
  );
  const read = async (cols: string) => {
    const { data, error } = await admin.from("characters").select(cols).eq("id", cid).eq("user_id", userId).maybeSingle();
    if (error) throw charactersDbError(error);
    return data as Record<string, unknown> | null;
  };
  let data: Record<string, unknown> | null;
  try {
    data = await withSheet(CHARACTER_COLS_AVATAR, read);
  } catch (e) {
    if (!avatarMissing(e)) throw e;
    data = await withSheet(CHARACTER_COLS, read); // no thumbnail column
  }
  if (!data) return null;
  const row = data as Record<string, unknown>;
  const outfitId = toCharacter(row).default_outfit_id;
  const outfitRead = handled(
    outfitId ? wardrobeRead(() => getWardrobeItemForUser(admin, userId, outfitId, "outfit")) : Promise.resolve(null),
  );
  const assets = await assetsRead;
  const outfit = await outfitRead;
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

/** settings.retired = true: hidden from the lists (listCharactersForUser), kept for history */
export const isRetired = (settings: unknown): boolean => !!settings && typeof settings === "object" && (settings as Record<string, unknown>).retired === true;

/** CH4 (2026-12-14): GET /api/characters' Server-Timing parts, in this order (ms; `bytes` = the body's size): the
 *  session check, the characters read, the assets read (beside it), the outfits batch (after it), the whole list read */
export const CHARACTERS_TIMING_PARTS = ["auth", "rows", "assets", "outfits", "list", "json", "bytes"] as const;
export type CharactersTimingPart = (typeof CHARACTERS_TIMING_PARTS)[number];

/** The user's characters, newest first, each with its assets grouped by role and its default
 *  outfit (the outfits read in one batch). `t` (CH4) keeps each read's time (measure only). */
export async function listCharactersForUser(admin: SupabaseClient, userId: string, t?: Timings<CharactersTimingPart>): Promise<CharacterWithAssets[]> {
  // The assets read is scoped by user_id alone, so it runs beside the characters read; awaited after, so errors surface
  // in a stable order; with no characters its result is dropped.
  const assetsRead = handled(
    timedPart(t, "assets", () =>
      withAddedBy((cols) =>
        drain<CharacterAsset>((from, to) =>
          admin
            .from("character_assets")
            .select(cols)
            .eq("user_id", userId)
            .order("sort", { ascending: true })
            .order("created_at", { ascending: true })
            .range(from, to) as unknown as Page<CharacterAsset>,
        ),
      ),
    ),
  );
  const readAll = (cols: string) =>
    drain<Record<string, unknown>>((from, to) =>
      admin
        .from("characters")
        .select(cols)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .range(from, to) as unknown as Page<Record<string, unknown>>,
    );
  let rows = await timedPart(t, "rows", async () => {
    try {
      return await withSheet(CHARACTER_COLS_AVATAR, readAll);
    } catch (e) {
      if (!avatarMissing(e)) throw e;
      return withSheet(CHARACTER_COLS, readAll); // no thumbnail column
    }
  });
  // a retired character (settings.retired = true, Bartolic 2026-12-01: the two old Arias) leaves every list and picker;
  // her pictures, her history and a read by her id stay, and clearing the flag brings her back
  rows = rows.filter((r) => !isRetired(r.settings));
  if (!rows.length) return [];
  // the outfits batch needs the rows; it starts now, beside the assets read still in flight
  const outfitIds = rows.map((r) => toCharacter(r).default_outfit_id).filter((x): x is string => !!x);
  const outfitsRead = handled(
    timedPart(t, "outfits", () => (outfitIds.length ? wardrobeRead(() => listWardrobeItemsByIds(admin, userId, outfitIds)) : Promise.resolve([]))),
  );
  const assets = await assetsRead;
  const byCharacter = new Map<string, CharacterAsset[]>();
  for (const a of assets) {
    const list = byCharacter.get(a.character_id);
    if (list) list.push(a);
    else byCharacter.set(a.character_id, [a]);
  }
  const outfits = new Map<string, WardrobeItem>();
  for (const item of await outfitsRead) {
    if (item.kind === "outfit") outfits.set(item.id, item);
  }
  return rows.map((row) => {
    const outfitId = toCharacter(row).default_outfit_id;
    return withAssets(row, byCharacter.get(String(row.id)) ?? [], (outfitId && outfits.get(outfitId)) || null);
  });
}

// ── character writes ──
const MAX_TEXT = 10_000; // the notes for Gemini, the extra instruction (= the Wan job's text limit)
export const NOT_AN_OUTFIT = "That outfit is not in your wardrobe.";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export type CharacterFields = { name?: string; gender?: WanGender; notes?: string; extra?: string; settings?: CharacterSettings };

/** The body's character fields, checked; creating requires a name. Absent = unchanged (PATCH) or
 *  the column default (POST); a null notes / extra clears it; settings replaces the whole object. */
export function readCharacterFields(body: Obj, creating: boolean): CharacterFields | { error: string } {
  const out: CharacterFields = {};
  if (body.name !== undefined || creating) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > CHARACTER_NAME_MAX) return { error: `The name must be 1 to ${CHARACTER_NAME_MAX} characters.` };
    out.name = name;
  }
  if (body.gender !== undefined) {
    if (body.gender !== "woman" && body.gender !== "man") return { error: "The gender must be woman or man." };
    out.gender = body.gender;
  }
  for (const [key, what] of [
    ["notes", "The notes"],
    ["extra", "The extra instruction"],
  ] as const) {
    const v = body[key];
    if (v === undefined) continue;
    if (v !== null && typeof v !== "string") return { error: `${what} must be text.` };
    if (typeof v === "string" && v.length > MAX_TEXT) return { error: `${what} is too long (at most ${MAX_TEXT} characters).` };
    out[key] = v ?? "";
  }
  if (body.settings !== undefined) {
    const s = body.settings ?? {};
    if (!isObj(s)) return { error: "The settings must be an object." };
    const settings: CharacterSettings = {};
    if (s.resolution !== undefined && s.resolution !== null) {
      if (!(WAN_RESOLUTIONS as readonly unknown[]).includes(s.resolution)) {
        return { error: `The resolution must be one of ${WAN_RESOLUTIONS.join(", ")}.` };
      }
      settings.resolution = s.resolution as CharacterSettings["resolution"];
    }
    if (s.ratio !== undefined && s.ratio !== null) {
      if (!(WAN_RATIOS as readonly unknown[]).includes(s.ratio)) return { error: `The ratio must be one of ${WAN_RATIOS.join(", ")}.` };
      settings.ratio = s.ratio as CharacterSettings["ratio"];
    }
    if (s.describe !== undefined && s.describe !== null) {
      if (typeof s.describe !== "boolean") return { error: "describe must be true or false." };
      settings.describe = s.describe;
    }
    // the saved look — given = checked and kept whole; null = cleared; absent = the stored one stays
    // (the video settings and the look are written by different writers)
    if (s.body !== undefined && s.body !== null) {
      const b = checkBodyLook(s.body);
      if (!b.ok) return { error: b.error };
      settings.body = b.look;
    }
    if (s.body === null) settings.body = null;
    // CSW6: her look (the Character swap prompt's words) — the same rule: given = checked; null = cleared; absent = kept
    if (s.look !== undefined && s.look !== null) {
      const l = checkLook(s.look);
      if (!l.ok) return { error: l.error };
      settings.look = l.look;
    }
    if (s.look === null) settings.look = null;
    // K2: her Krea 2 LoRA chain + trigger — given = checked; null = cleared; absent = kept
    if (s.krea2 !== undefined && s.krea2 !== null) {
      const k = checkKrea2Config(s.krea2);
      if (!k.ok) return { error: k.error };
      settings.krea2 = k.config;
    }
    if (s.krea2 === null) settings.krea2 = null;
    // MK1: her market — given = one of the markets; null = cleared; absent = kept
    if (s.market !== undefined && s.market !== null) {
      if (!isMarket(s.market)) return { error: `The market must be one of ${MARKETS.map((m) => m.key).join(", ")}.` };
      settings.market = s.market;
    }
    if (s.market === null) settings.market = null;
    out.settings = settings;
  }
  return out;
}

/** A new character for the user (fields already read, a name included) → it, with no pictures and no outfit.
 *  `createdBy` = the person who made it → characters.created_by (absent / null = not written). */
export async function createCharacter(admin: SupabaseClient, userId: string, fields: CharacterFields, createdBy: string | null = null): Promise<CharacterWithAssets> {
  const { data, error } = await admin
    .from("characters")
    .insert({ user_id: userId, ...fields, ...(createdBy ? { created_by: createdBy } : {}) })
    .select(CHARACTER_COLS)
    .single();
  if (error) throw charactersDbError(error);
  const character = toCharacter(data as Obj);
  // CF1: her folder in Saved, linked to her
  await herFolder("made", () => characterFolder(dbSaved(admin, { by: createdBy }), userId, character));
  return { ...character, assets: emptyAssets(), candids: [], default_outfit: null };
}

/** CF1 (docs/SAVED.md "Her folder"): her Saved folder kept with her — never fails the character's own write (a folder
 *  that could not be made now is made by the Studio's next Save of her outputs) */
async function herFolder(what: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (e) {
    console.error(`[characters] her Saved folder not ${what}:`, e instanceof Error ? e.message : e);
  }
}

type Refused = { ok: false; status: 400 | 404 | 409; error: string };

/** Change one of the user's characters (updated_at = now()). `fields` already read; `avatarUrl` already
 *  checked by the caller (absent = unchanged, null = none); `defaultOutfitId`: absent = unchanged, null =
 *  none, else it must be one of the user's wardrobe OUTFITS (anything else → 400 NOT_AN_OUTFIT).
 *  → the character as it is now, or 404 when it is not the user's (or was deleted in between). */
export async function updateCharacter(
  admin: SupabaseClient,
  userId: string,
  id: string,
  fields: CharacterFields,
  more: { avatarUrl?: string | null; defaultOutfitId?: unknown; agencyNames?: string[] } = {},
): Promise<{ ok: true; character: CharacterWithAssets } | Refused> {
  const avatar: { avatar_url?: string | null } = more.avatarUrl !== undefined ? { avatar_url: more.avatarUrl } : {};
  // already read (readAgencyNames); a name another character holds is refused by the trigger
  const agency: { agency_names?: string[] } = more.agencyNames !== undefined ? { agency_names: more.agencyNames } : {};
  const outfit: { default_outfit_id?: string | null } = {};
  if (more.defaultOutfitId === null) outfit.default_outfit_id = null;
  else if (more.defaultOutfitId !== undefined) {
    const item = await getWardrobeItemForUser(admin, userId, more.defaultOutfitId, "outfit");
    if (!item) return { ok: false, status: 400, error: NOT_AN_OUTFIT };
    outfit.default_outfit_id = item.id;
  }
  // settings without a body keep the stored look (a writer of the video settings never wipes it); `body: null` clears it.
  // CSW6: the same for `look` (her words in the Character swap prompt — the character page's Her look writes it)
  let write: CharacterFields = fields;
  // CT1: `ct_model` too (written only by POST /api/ct-export/model — a settings writer here never wipes it)
  // K2: `krea2` too (written by the character page's Krea 2 LoRAs section)
  // `card_cover` too (her grid card's picture — written only by scripts/character-covers.mts; no route takes it)
  // MK1: `market` too (written by her page's Market row)
  if (fields.settings && (fields.settings.body === undefined || fields.settings.look === undefined || fields.settings.ct_model === undefined || fields.settings.krea2 === undefined || fields.settings.card_cover === undefined || fields.settings.market === undefined)) {
    const { data: cur, error: curErr } = await admin.from("characters").select("settings").eq("id", id).eq("user_id", userId).maybeSingle();
    if (curErr) throw charactersDbError(curErr);
    const stored = readSettings((cur as { settings?: unknown } | null)?.settings);
    const keep = {
      ...(fields.settings.body === undefined && stored.body ? { body: stored.body } : {}),
      ...(fields.settings.look === undefined && stored.look ? { look: stored.look } : {}),
      ...(fields.settings.ct_model === undefined && stored.ct_model ? { ct_model: stored.ct_model } : {}),
      ...(fields.settings.krea2 === undefined && stored.krea2 ? { krea2: stored.krea2 } : {}),
      ...(fields.settings.card_cover === undefined && stored.card_cover ? { card_cover: stored.card_cover } : {}),
      ...(fields.settings.market === undefined && stored.market ? { market: stored.market } : {}),
    };
    // SH1: every stored key this route does not write — sheet_builds (lib/sheetBuilds.ts), retired, native_export … —
    // stays as stored (readSettings leaves them out, so the browser's settings never carry them)
    const raw = (cur as { settings?: unknown } | null)?.settings;
    const others = raw && typeof raw === "object" && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([k]) => !SETTINGS_KEYS.has(k))) : {};
    if (Object.keys(keep).length || Object.keys(others).length) write = { ...fields, settings: { ...others, ...fields.settings, ...keep } as CharacterSettings };
  }
  const { data, error } = await admin
    .from("characters")
    .update({ ...write, ...outfit, ...avatar, ...agency, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  // 23503: the outfit was removed between the check and the write
  if (error?.code === "23503" && outfit.default_outfit_id) return { ok: false, status: 400, error: NOT_AN_OUTFIT };
  // 23505 from the agency-names trigger: one agency name → at most one character
  const clash = error?.code === "23505" ? AGENCY_CLASH.exec(error.message) : null;
  if (clash) {
    const other = await admin.from("characters").select("name").eq("user_id", userId).eq("id", readUuid(error?.details ?? "") ?? "").maybeSingle();
    const who = typeof (other.data as { name?: unknown } | null)?.name === "string" ? (other.data as { name: string }).name : "another character";
    const said = more.agencyNames?.find((n) => n.toLowerCase() === clash[1]) ?? clash[1];
    return { ok: false, status: 400, error: `${said} is on ${who}: remove it there first.` };
  }
  if (error) throw charactersDbError(error);
  if (!data) return { ok: false, status: 404, error: "character not found" };
  const character = await getCharacterForUser(admin, userId, id);
  if (!character) return { ok: false, status: 404, error: "character not found" }; // deleted in between
  // CF1: renamed → her Saved folder follows her name
  if (fields.name !== undefined) await herFolder("renamed", () => renameCharacterFolder(dbSaved(admin), userId, character));
  return { ok: true, character };
}

/** Delete one of the user's characters into the Trash (src/lib/trash/store.ts — restorable until an owner deletes it for good): ROWS only — its
 *  assets, links and marks are kept with it, its videos keep their row with character_id null until it is restored, every
 *  R2 file stays. → true when it went, false when it is not the user's. */
export async function deleteCharacter(admin: SupabaseClient, userId: string, id: string): Promise<boolean> {
  const trashed = await trashDelete(admin, userId, "character", [id]);
  if (trashed) return trashed.length > 0;
  // the Trash is not set up yet: the plain delete
  const { data, error } = await admin.from("characters").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) throw charactersDbError(error);
  return !!data?.length;
}

// ── asset writes ──
/** A change the asset writers refuse in words the user reads — the route answers 400, the MCP a refusal. `status` 409 =
 *  the slot columns are missing, or a slot kept changing while a picture moved into it. */
export class AssetRefusal extends Error {
  constructor(message: string, readonly status: 400 | 409 = 400) {
    super(message);
  }
}
// One default per (character, role): the others are unset FIRST — the partial unique index
// character_assets_one_default refuses a second one (23505), which is also how two uploads racing for an
// empty role are settled (the loser is stored as a plain asset).
export const ASSET_NOT_IN_FOLDER =
  "The picture must be uploaded for this character first (its file belongs under the character's folder).";
// the slot writers' own words (the shared ones live in characters.ts)
export const COPY_NOT_IN_FOLDER =
  "The no-background copy must be uploaded for this character first (its file belongs under the character's folder).";
export const SLOT_NUMBER = `The slot must be a whole number from 1 to ${SLOT_COUNT}.`;
export const SLOT_REPLACE_ALONE = "replace goes with a slot: it replaces the picture in that slot.";
export const SLOT_MOVE_ALONE = "A slot change goes alone: send the slot by itself (null = Move to Extras).";
export const COPY_NOT_A_PICTURE = "The no-background copy is not a picture we can read: it must be a PNG.";
const FORMAT_NAMES: Record<string, string> = { jpeg: "JPEG", png: "PNG", webp: "WebP", gif: "GIF", avif: "AVIF", heic: "HEIC" };

/** The no-background copy's pre-flight, read from the file (one Range read): it must be a PNG (the copy keeps the
 *  transparency). No size rule: the copy is trimmed and never reaches a model (jobs send the original). Asked after every
 *  cheaper refusal. → the words, null = it passes. */
export async function copyPictureError(
  url: string,
  probe: (url: string) => Promise<PictureFacts | null> = (u) => probePicture(u),
): Promise<string | null> {
  let facts: PictureFacts | null;
  try {
    facts = await probe(url);
  } catch (e) {
    return `The no-background copy could not be read to check it (${e instanceof Error ? e.message : String(e)}); try again.`;
  }
  if (!facts?.format) return COPY_NOT_A_PICTURE;
  if (facts.format !== "png") return `The no-background copy is ${FORMAT_NAMES[facts.format] ?? facts.format}; it must be a PNG (the copy keeps the transparency). Nothing was converted.`;
  if (!facts.width || !facts.height) return "The no-background copy's size could not be read from the file (a damaged PNG?).";
  return null;
}

/** A picture's `for_use` / `label` as the writers take them. for_use: 'any' · 'video' · 'image' · a model id
 *  (`knownModel` decides an id; absent = the shape alone); "" or null = 'any'. label: 1–80 characters on one line, "" or
 *  null = none. Absent = unchanged. */
export function readAssetUse(
  body: { for_use?: unknown; label?: unknown },
  knownModel?: (id: string) => boolean,
): { forUse?: string; label?: string | null } | { error: string } {
  const out: { forUse?: string; label?: string | null } = {};
  if (body.for_use !== undefined) {
    const v = body.for_use === null ? "" : body.for_use;
    if (typeof v !== "string") return { error: "for_use must be any, video, image or a model id." };
    const t = v.trim();
    const lower = t.toLowerCase();
    if (!t || lower === FOR_USE_ANY) out.forUse = FOR_USE_ANY;
    else if ((FOR_USE_KINDS as readonly string[]).includes(lower)) out.forUse = lower;
    else if (!FOR_USE_RE.test(t)) return { error: "for_use must be any, video, image or a model id (letters, digits, . _ / -; at most 200)." };
    else if (knownModel && !knownModel(t)) {
      return { error: `for_use: "${t}" is not a model id (list_models gives them; a family such as alibaba/wan-3.0-prime is fine) — or use any, video, image.` };
    } else out.forUse = t;
  }
  if (body.label !== undefined) {
    const v = body.label === null ? "" : body.label;
    if (typeof v !== "string") return { error: "label must be text." };
    const t = v.trim();
    if (t.length > ASSET_LABEL_MAX || /[\r\n]/.test(t)) return { error: `label must be one line of at most ${ASSET_LABEL_MAX} characters.` };
    out.label = t || null;
  }
  return out;
}

/** Unset the role's current default (every one, to be safe) so another can take its place. */
async function unsetDefault(admin: SupabaseClient, characterId: string, role: AssetRole, userId: string) {
  const { error } = await admin
    .from("character_assets")
    .update({ is_default: false })
    .eq("character_id", characterId)
    .eq("role", role)
    .eq("user_id", userId)
    .eq("is_default", true);
  if (error) throw charactersDbError(error);
}

/** The URL rule for a picture: ours AND under ${R2_PUBLIC}/characters/{owner}/{character}/ — parsed, so "%2e%2e" can't
 *  escape the prefix. `owner`: the account's id, or its owner-id set (a moved character's pictures keep their former
 *  account's id). */
export const characterFolderUrlError = (owner: string | readonly string[], characterId: string) => (url: unknown): string | null =>
  isOwnStorageUrl(url) && (typeof owner === "string" ? [owner] : owner).some((o) => isUnderStoragePrefix(url, characterPrefix(o, characterId).split("/")))
    ? null
    : ASSET_NOT_IN_FOLDER;

// ── CA1: a picture of ours → one of her candid photos ──
/** the picture kinds a candid photo may be (the file's stored type) → its extension */
const CANDID_TYPES: Readonly<Record<string, string>> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const COPY_FROM_NOT_OURS = "That picture is not one of this account's files on our storage.";
export const COPY_FROM_GONE = "That picture is no longer on our storage.";
export const COPY_FROM_NOT_PICTURE = "Only a JPEG, PNG or WebP picture can be one of her candid photos.";
/** where a copied candid photo goes: characters/{account}/{character}/candids/<hash of the source key + its version>.<ext>
 *  — the same file twice → the same key (copied once). Pure. */
export const candidCopyKey = (userId: string, characterId: string, srcKey: string, version: string, ext: string): string =>
  `${characterPrefix(userId, characterId)}/candids/${createHash("sha256").update(`${srcKey}#${version}`).digest("hex").slice(0, 32)}.${ext}`;

/** CA1: one of the account's own pictures on our storage (a generation of ours — characters/…, generations/…, uploads/…;
 *  never a shared Trending copy: that is not her) copied into her folder byte for byte (S3 CopyObject: no re-encode, the
 *  source stays where it is, `ifMatch` its ETag so the bytes copied are the ones read) → the copy's URL, or why not in
 *  words. The caller has checked she is the account's. */
export async function copyIntoHerFolder(userId: string, ownerIds: readonly string[], characterId: string, src: unknown): Promise<{ url: string } | { error: string }> {
  const segs = storageKeySegments(src);
  if (!segs || !OWN_STORAGE_ROOTS.has(segs[0]) || !isOwnStorageFile(src, ownerIds)) return { error: COPY_FROM_NOT_OURS };
  const srcKey = segs.join("/");
  // the storage client loads only here (every characters route imports this file; only this add copies)
  const { R2_PUBLIC, copyInR2, headR2 } = await import("@/lib/r2");
  const head = await headR2(srcKey);
  if (!head) return { error: COPY_FROM_GONE };
  const type = (head.contentType ?? "").split(";")[0].trim().toLowerCase();
  const ext = CANDID_TYPES[type];
  if (!ext) return { error: COPY_FROM_NOT_PICTURE };
  const version = head.etag ?? `${head.size ?? 0}-${head.lastModified ?? 0}`;
  const key = candidCopyKey(userId, characterId, srcKey, version, ext);
  if (key === srcKey || (await headR2(key))) return { url: `${R2_PUBLIC()}/${key}` };
  return copyInR2(srcKey, key, { contentType: type, ifMatch: head.etag });
}

const hash20 = (v: string | Buffer): string => createHash("sha256").update(v).digest("hex").slice(0, 20);
/** CA2: where a Content Tracker photo goes: …/candids/ct-<hash of its id>-<hash of its bytes>.<ext> — the same photo twice → the
 *  same key; its file changed over there → another. Pure. */
export const candidCtKey = (userId: string, characterId: string, ctId: string, bytes: Buffer, ext: string): string =>
  `${characterPrefix(userId, characterId)}/candids/ct-${hash20(ctId)}-${hash20(bytes)}.${ext}`;

/** CA2: a Content Tracker photo's original, as read, into her folder byte for byte (there already → not written again) →
 *  its URL, or why not in words. The type is the bytes' own, never the name's or the sender's. The caller has checked she
 *  is the account's. */
export async function putIntoHerFolder(userId: string, characterId: string, ctId: string, bytes: Buffer): Promise<{ url: string } | { error: string }> {
  const type = `image/${sniffPicture(bytes).format}`;
  const ext = CANDID_TYPES[type];
  if (!ext) return { error: COPY_FROM_NOT_PICTURE };
  const { R2_PUBLIC, headR2, putBytesToR2 } = await import("@/lib/r2");
  const key = candidCtKey(userId, characterId, ctId, bytes, ext);
  if (await headR2(key)) return { url: `${R2_PUBLIC()}/${key}` };
  return { url: (await putBytesToR2(key, bytes, type)).url };
}

/** What addCharacterAsset takes (already read by the caller). */
export type NewAssetInput = {
  characterId: string;
  /** with a slot, the slot's (slotRole) — another is refused; `candid` = a candid photo (no slot, no ★, no label needed) */
  role: AssetRole;
  url: unknown;
  name: string | null;
  width: number | null;
  height: number | null;
  makeDefault: boolean;
  /** already read (readAssetUse); absent = 'any' / none */
  forUse?: string;
  label?: string | null;
  /** the person who adds it → character_assets.added_by; absent / null = not written */
  addedBy?: string | null;
  /** the slot it goes into, 1–18 — its kind, ★, label and use then follow the slot; a filled slot → Extras as "{name} 2",
   *  unless `replace` */
  slot?: number | null;
  /** with `slot`, a filled slot is replaced: the new picture takes it, the old ROW is deleted (its file stays). `true` =
   *  whoever holds the slot then; an asset id = only that picture, so another put in the slot meanwhile is never deleted —
   *  the new picture then stays in Extras (`placed: "extras"`) */
  replace?: boolean | string;
  /** its no-background copy (`copyUrlError` decides the url, then copyPictureError reads the file: a PNG); null / absent = none */
  nobgUrl?: string | null;
};
/** an add's answer — `placed` (slot adds only): in its slot, or in Extras; `replaced` = the asset id that left the slot */
export type AddedAsset = { ok: true; asset: CharacterAsset; placed?: "slot" | "extras"; replaced?: string };

/** Record a picture already on R2 as one of the character's assets (input already read). Not the user's character → 404
 *  whatever the url says; then `urlError` (default: the character-folder rule) decides the url. The first asset of a role,
 *  or makeDefault, becomes the role's default. A `slot` (or `replace`) takes addToSlot. */
export async function addCharacterAsset(
  admin: SupabaseClient,
  userId: string,
  input: NewAssetInput,
  urlError: (url: unknown) => string | null = characterFolderUrlError(userId, input.characterId),
  copyUrlError: (url: unknown) => string | null = urlError,
): Promise<AddedAsset | Refused> {
  // a candid photo is in no slot and never the ★
  const candid = isCandidRole(input.role);
  if (candid && (input.slot != null || input.replace !== undefined)) return { ok: false, status: 400, error: CANDID_NO_SLOT };
  if (candid && input.makeDefault) return { ok: false, status: 400, error: CANDID_NO_DEFAULT };
  // a picture for a slot takes its own path; below is the add of a picture in no slot
  if (input.slot != null || input.replace === true || typeof input.replace === "string") return addToSlot(admin, userId, input, urlError, copyUrlError);
  const { characterId, role, name, width, height } = input;
  // an extra needs its label and never takes the ★ (the first extra is a plain picture too)
  const extra = role === EXTRA_ROLE;
  if (extra && !input.label?.trim()) return { ok: false, status: 400, error: EXTRA_NEEDS_LABEL };
  if (extra && input.makeDefault) return { ok: false, status: 400, error: EXTRA_NO_DEFAULT };
  const makeDefault = !extra && !candid && input.makeDefault;
  if (!(await ownsCharacter(admin, userId, characterId))) return { ok: false, status: 404, error: "character not found" };
  const url = input.url;
  const urlBad = urlError(url);
  if (urlBad) return { ok: false, status: 400, error: urlBad };
  // its no-background copy, when given — under her folder, and only once the slot columns exist
  const nobgUrl = typeof input.nobgUrl === "string" ? input.nobgUrl : undefined;
  if (nobgUrl !== undefined && copyUrlError(nobgUrl)) return { ok: false, status: 400, error: COPY_NOT_IN_FOLDER };
  const her = await herRows(admin, userId, characterId);
  if (nobgUrl !== undefined && !her.slots) return { ok: false, status: 409, error: SLOTS_MIGRATION };
  // 01 / 08 hold her main face / body — a picture of no slot never takes their ★
  const held = makeDefault ? starSlotOf(role) : null;
  if (held && her.rows.some((r) => r.slot === held.slot)) return { ok: false, status: 400, error: SLOT_HOLDS_STAR[held.role] };
  // the same candid photo twice (an add from her generations asked again: its copy has the same key) → the one she has
  if (candid) {
    const had = her.rows.find((r) => isCandidRole(r.role) && r.url === url);
    if (had) {
      const { asset } = await assetOf(admin, userId, had.id);
      if (asset) return { ok: true, asset };
    }
  }
  // the copy read from its file (a PNG) — the last refusal, after every cheaper one
  const copyBad = nobgUrl !== undefined ? await copyPictureError(nobgUrl) : null;
  if (copyBad) return { ok: false, status: 400, error: copyBad };
  return storeAsset(admin, userId, { characterId, role, url, name, width, height, makeDefault, forUse: input.forUse, label: input.label, addedBy: input.addedBy, slot: null, nobgUrl }, her);
}

/** her pictures as the add and the slot moves read them — one read: each role's ★ and order, the slots, every label */
type HerRow = { id: string; role: string; url?: string; label: string | null; is_default: boolean; sort: number; created_at?: string; slot?: number | null };
type Her = { rows: HerRow[]; slots: boolean };
const HER_COLS = "id, role, url, label, is_default, sort, created_at";
/** every picture of hers (light columns), and whether the slot column exists (`slots` false — read again without it) */
async function herRows(admin: SupabaseClient, userId: string, characterId: string): Promise<Her> {
  const read = async (cols: string) => {
    const { data, error } = await admin.from("character_assets").select(cols).eq("character_id", characterId).eq("user_id", userId);
    if (error) throw charactersDbError(error);
    return (data ?? []) as unknown as HerRow[];
  };
  try {
    return { rows: await read(`${HER_COLS}, slot`), slots: true };
  } catch (e) {
    if (!slotsMissing(e)) throw e;
    return { rows: await read(HER_COLS), slots: false };
  }
}
/** the labels her pictures hold (the slotted ones hold their slot's name), but for `except` */
const labelsOf = (rows: readonly HerRow[], ...except: string[]): string[] =>
  rows.filter((r) => !except.includes(r.id)).map((r) => r.label?.trim() ?? "").filter(Boolean);
/** the sort that puts a picture at the end of her extras (the highest extra's + 1) */
const endOfExtras = (rows: readonly HerRow[], ...except: string[]): number => {
  const sorts = rows.filter((r) => r.role === EXTRA_ROLE && !except.includes(r.id)).map((r) => Number(r.sort) || 0);
  return sorts.length ? Math.max(...sorts) + 1 : 0;
};
/** the order her pictures were stored in (created_at, then id) — one total order every writer works out the same */
const byStored = (a: HerRow, b: HerRow): number =>
  (a.created_at ?? "") < (b.created_at ?? "") ? -1 : (a.created_at ?? "") > (b.created_at ?? "") ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
/** the slot that holds a kind's ★ — 01 the face's, 08 the body's; the other kinds have none */
const starSlotOf = (role: string): { role: "face" | "body"; slot: number } | null =>
  role === "face" ? { role, slot: FACE_SLOT } : role === "body" ? { role, slot: BODY_SLOT } : null;
/** the id of her picture in slot n, else null */
async function slotHolder(admin: SupabaseClient, userId: string, characterId: string, n: number): Promise<string | null> {
  const { data, error } = await admin.from("character_assets").select("id").eq("character_id", characterId).eq("user_id", userId).eq("slot", n).limit(1);
  if (error) throw charactersDbError(error);
  return ((data ?? []) as { id: string }[])[0]?.id ?? null;
}

/** What storeAsset writes — checked and placed by its caller. */
type StoreFields = {
  characterId: string;
  role: AssetRole;
  url: unknown;
  name: string | null;
  width: number | null;
  height: number | null;
  makeDefault: boolean;
  forUse?: string;
  label?: string | null;
  addedBy?: string | null;
  slot: number | null;
  nobgUrl?: string;
};
/** the slot was filled in between (character_assets_one_slot) — nothing written; addToSlot sends the picture to Extras */
type SlotTaken = { ok: false; status: 409; error: string; taken: true };

/** The one insert of a reference, `f` already checked and placed and `her` read: the first picture of a role, or
 *  makeDefault, becomes the role's ★ — the old one unset first (never an extra). */
async function storeAsset(admin: SupabaseClient, userId: string, f: StoreFields, her: Her): Promise<{ ok: true; asset: CharacterAsset } | Refused | SlotTaken> {
  const { characterId, role, url, name, width, height } = f;
  const extra = role === EXTRA_ROLE;
  // a candid photo never takes the ★ (as an extra)
  const candid = isCandidRole(role);
  const makeDefault = !extra && !candid && f.makeDefault;
  const list = her.rows.filter((a) => a.role === role);
  const hasDefault = list.some((a) => a.is_default);
  const sort = list.length ? Math.max(...list.map((a) => Number(a.sort) || 0)) + 1 : 0;
  // who adds it — refused for a missing column → the same insert again without it, once (the refused one wrote nothing)
  let stamp = typeof f.addedBy === "string" && f.addedBy ? f.addedBy : null;
  // the answer carries the slot and the copy when the columns exist
  const slotCols = her.slots ? `, ${ASSET_COLS_SLOT}` : "";
  const insertOnce = (isDefault: boolean) =>
    admin
      .from("character_assets")
      .insert({
        character_id: characterId, user_id: userId, role, url, name, width, height, is_default: isDefault, sort,
        ...(f.forUse !== undefined ? { for_use: f.forUse } : {}),
        ...(f.label !== undefined ? { label: f.label } : {}),
        ...(f.slot !== null ? { slot: f.slot } : {}),
        ...(f.nobgUrl !== undefined ? { nobg_url: f.nobgUrl } : {}),
        ...(stamp ? { added_by: stamp } : {}),
      })
      .select(`${stamp ? ASSET_COLS_BY : ASSET_COLS}${slotCols}`)
      .single();
  const insert = async (isDefault: boolean) => {
    const res = await insertOnce(isDefault);
    if (!stamp || !res.error || !isMissingRelation(res.error.code) || !ADDED_BY_PART.test(`${res.error.message} ${res.error.details ?? ""} ${res.error.hint ?? ""}`)) return res;
    if (!addedByWarned) {
      addedByWarned = true;
      console.warn(`characters: character_assets.added_by is missing — ${ADDED_BY_MIGRATION} (the picture is added without who added it)`);
    }
    stamp = null;
    return insertOnce(isDefault);
  };
  // the first asset of a role, or makeDefault, becomes the default — the old one unset first (never an extra). A slot is
  // CLAIMED first with no ★ (so a race for it is settled by character_assets_one_slot alone); 01 / 08 then take their ★ (crown)
  let isDefault = !extra && !candid && f.slot === null && (makeDefault || !hasDefault);
  if (isDefault && hasDefault) await unsetDefault(admin, characterId, role, userId);
  let { data, error } = await insert(isDefault);
  // the slot was taken in between — with no ★ asked, character_assets_one_slot is the only unique index a slot insert meets
  if (error?.code === "23505" && f.slot !== null) return { ok: false, status: 409, error: `${slotTitle(f.slot)} was filled in between.`, taken: true };
  if (error?.code === "23505" && isDefault) {
    // another default landed in between (two uploads into an empty role): makeDefault takes
    // its place; otherwise this one is stored as a plain asset
    if (makeDefault) await unsetDefault(admin, characterId, role, userId);
    else isDefault = false;
    ({ data, error } = await insert(isDefault));
  }
  // an extra (a candid photo) refused by the role check (23514) = its migration is missing — answered in words, nothing written
  if (error?.code === "23514" && extra) return { ok: false, status: 409, error: EXTRAS_MIGRATION };
  if (error?.code === "23514" && candid) return { ok: false, status: 409, error: CANDIDS_MIGRATION };
  if (error) {
    const failure = charactersDbError(error);
    if (slotsMissing(failure)) return { ok: false, status: 409, error: SLOTS_MIGRATION }; // slot columns missing — nothing written
    throw failure;
  }
  const asset = readAssetRow(data as unknown as CharacterAsset);
  // 01 / 08, claimed — now its kind's ★ (the answer keeps who added it)
  if (f.slot !== null && slotIsDefault(f.slot)) {
    const crowned = await crown(admin, userId, asset, `${ASSET_COLS}${slotCols}`);
    return { ok: true, asset: crowned ? withStamp(asset, crowned) : asset };
  }
  return { ok: true, asset };
}

/** A later write's answer for a picture just stored (crown, placeInSlot, settleLabel never read added_by) keeps who added
 *  it from the insert's answer; added_by never changes after the insert */
const withStamp = (stored: CharacterAsset, now: CharacterAsset): CharacterAsset =>
  stored.added_by === undefined || now.added_by !== undefined ? now : { ...now, added_by: stored.added_by };

/** 01's / 08's picture takes its kind's ★ — the old one unset first, once more on a race. → the row now, null = it is gone */
async function crown(admin: SupabaseClient, userId: string, a: Pick<CharacterAsset, "id" | "character_id" | "role">, cols: string): Promise<CharacterAsset | null> {
  const update = () => admin.from("character_assets").update({ is_default: true }).eq("id", a.id).eq("user_id", userId).select(cols).maybeSingle();
  await unsetDefault(admin, a.character_id, a.role, userId);
  let res = await update();
  if (res.error?.code === "23505") {
    // a ★ was set in between: unset it again, once
    await unsetDefault(admin, a.character_id, a.role, userId);
    res = await update();
  }
  if (res.error) throw charactersDbError(res.error);
  return res.data ? readAssetRow(res.data as unknown as CharacterAsset) : null;
}

/** an add for slot n that asks a kind, a ★, a use or a label the slot does not give → the words (nothing written) */
function slotAskError(n: number, input: Pick<NewAssetInput, "role" | "makeDefault" | "forUse" | "label">): string | null {
  const kind = slotRole(n);
  if (input.role !== kind) return `The kind follows the slot (${slotTitle(n)} is ${kind}): leave role out.`;
  if (input.makeDefault && !slotIsDefault(n)) return SLOT_NO_DEFAULT;
  if (input.forUse !== undefined && input.forUse !== FOR_USE_ANY) return SLOT_NO_USE;
  const label = input.label?.trim();
  if (label && label !== slotDef(n)?.name) return SLOT_NO_LABEL;
  return null;
}

/** addCharacterAsset with a slot. The slot gives the kind, the ★ (01 / 08), the label (its name) and the use ('any'). An
 *  empty slot: it goes in (a lost race → Extras under the next label). A filled slot: stored in Extras as "{name} 2"; with
 *  `replace` the old ROW is then deleted (its file stays) and the new picture takes the slot — a `replace` that names a
 *  picture deletes only that one. */
async function addToSlot(
  admin: SupabaseClient,
  userId: string,
  input: NewAssetInput,
  urlError: (url: unknown) => string | null,
  copyUrlError: (url: unknown) => string | null,
): Promise<AddedAsset | Refused> {
  const { characterId, name, width, height } = input;
  const def = typeof input.slot === "number" ? slotDef(input.slot) : null;
  if (!def) return { ok: false, status: 400, error: input.slot == null ? SLOT_REPLACE_ALONE : SLOT_NUMBER };
  const asked = slotAskError(def.n, input);
  if (asked) return { ok: false, status: 400, error: asked };
  if (!(await ownsCharacter(admin, userId, characterId))) return { ok: false, status: 404, error: "character not found" };
  const url = input.url;
  const urlBad = urlError(url);
  if (urlBad) return { ok: false, status: 400, error: urlBad };
  const nobgUrl = typeof input.nobgUrl === "string" ? input.nobgUrl : undefined;
  if (nobgUrl !== undefined && copyUrlError(nobgUrl)) return { ok: false, status: 400, error: COPY_NOT_IN_FOLDER };
  const her = await herRows(admin, userId, characterId);
  if (!her.slots) return { ok: false, status: 409, error: SLOTS_MIGRATION }; // slot columns missing: nothing uploaded is recorded
  // the copy read from its file (a PNG) — the last refusal, after every cheaper one
  const copyBad = nobgUrl !== undefined ? await copyPictureError(nobgUrl) : null;
  if (copyBad) return { ok: false, status: 400, error: copyBad };
  const base = { characterId, url, name, width, height, addedBy: input.addedBy, nobgUrl, forUse: FOR_USE_ANY };
  const inSlot: StoreFields = { ...base, role: slotRole(def.n), label: def.name, makeDefault: slotIsDefault(def.n), slot: def.n };
  const asExtra = (rows: readonly HerRow[]): StoreFields =>
    ({ ...base, role: EXTRA_ROLE, label: nextSlotLabel(def.name, labelsOf(rows)), makeDefault: false, slot: null });
  // a picture that stays in Extras: its label made unique against concurrent adds for the same slot (settleLabel); the
  // answer keeps who added it (withStamp)
  const settle = async (a: CharacterAsset) => withStamp(a, await settleLabel(admin, userId, characterId, a, def.name));
  const occupant = her.rows.find((r) => r.slot === def.n) ?? null;
  if (!occupant) {
    const got = await storeAsset(admin, userId, inSlot, her);
    if (got.ok) return { ...got, placed: "slot" };
    if (!("taken" in got)) return got;
    // two uploads raced for the empty slot and this one lost — to Extras, under the next label
    const now = await herRows(admin, userId, characterId);
    const ex = await storeAsset(admin, userId, asExtra(now.rows), now);
    return ex.ok ? { ok: true, asset: await settle(ex.asset), placed: "extras" } : ex;
  }
  const stored = await storeAsset(admin, userId, asExtra(her.rows), her);
  if (!stored.ok) return stored;
  // a replace that names a picture replaces only it — if the slot holds another by now, nothing is deleted and the new
  // picture stays in Extras
  const only = typeof input.replace === "string" ? input.replace.toLowerCase() : null;
  if (!input.replace || (only !== null && occupant.id !== only)) return { ok: true, asset: await settle(stored.asset), placed: "extras" };
  // the new picture is stored (above), then the old ROW goes — its file stays, it passes no ★ on — and the new one takes the
  // slot (a slot filled again in between: it stays in Extras). The delete asks the slot too, so a picture that left the slot
  // in between is never deleted; `replaced` only when a row went.
  // The old picture goes to the Trash (restorable until an owner deletes it for good) — only while it still sits in the slot.
  const gone = await replacedOut(admin, userId, occupant.id, def.n);
  const replaced = gone ? { replaced: occupant.id } : {};
  const moved = await placeInSlot(admin, userId, stored.asset, def.n);
  return moved && moved !== "taken"
    ? { ok: true, asset: withStamp(stored.asset, moved), placed: "slot", ...replaced }
    : { ok: true, asset: await settle(stored.asset), placed: "extras", ...replaced };
}

/** The label of a picture a slot add left in Extras (`name` = the slot's), made unique among her pictures. Concurrent adds
 *  for one slot read the same labels and both store "{name} 2": each reads again; the first stored (created_at, then id)
 *  keeps the label and later ones take the next free ones in that order — every writer derives the same order, so they
 *  agree; one more round catches a read that came too early. Best effort: nothing in the DB keeps labels unique. → the row
 *  as it is now. */
async function settleLabel(admin: SupabaseClient, userId: string, characterId: string, asset: CharacterAsset, name: string): Promise<CharacterAsset> {
  const key = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
  let mine = asset;
  for (let round = 0; round < 2; round++) {
    const held = key(mine.label);
    if (!held) return mine;
    const rows = (await herRows(admin, userId, characterId)).rows;
    const holders = rows.filter((r) => key(r.label) === held).sort(byStored);
    const rank = holders.findIndex((r) => r.id === mine.id);
    if (rank <= 0) return mine; // the first to hold it (or no longer seen)
    // the rank-th free label after the one they share (the first holder keeps it)
    const taken = new Set([...rows.filter((r) => key(r.label) !== held).map((r) => key(r.label)), held]);
    const free: string[] = [];
    for (let i = 1; free.length < rank; i++) {
      const label = i === 1 ? name : `${name} ${i}`;
      if (!taken.has(key(label))) free.push(label);
    }
    const { data, error } = await admin
      .from("character_assets")
      .update({ label: free[rank - 1] })
      .eq("id", mine.id)
      .eq("user_id", userId)
      .is("slot", null)
      .eq("label", mine.label ?? "")
      .select(`${ASSET_COLS}, ${ASSET_COLS_SLOT}`)
      .maybeSingle();
    if (error) throw charactersDbError(error);
    if (!data) return (await assetOf(admin, userId, mine.id)).asset ?? mine; // moved or renamed in between: as it is now
    mine = readAssetRow(data as unknown as CharacterAsset);
  }
  return mine;
}

/** A slot's picture replaced by a new one: the old ROW goes to the Trash (restorable until an owner deletes it for good; the Trash not set up yet —
 *  the plain delete) — only while it still sits in slot `n` (a picture that left the slot in between is never deleted).
 *  → whether it went. */
async function replacedOut(admin: SupabaseClient, userId: string, id: string, n: number): Promise<boolean> {
  const { data: still, error: readErr } = await admin.from("character_assets").select("id").eq("id", id).eq("user_id", userId).eq("slot", n).limit(1);
  if (readErr) throw charactersDbError(readErr);
  if (!still?.length) return false;
  const trashed = await trashDelete<Record<string, unknown> & { slot?: unknown }>(admin, userId, "character_picture", [id]);
  if (trashed) {
    if (!trashed.length) return false;
    // trash_delete takes the row by id alone, and answers it as it was when the delete held it: it left slot `n` between
    // the read above and the delete (moved to Extras, or another slot) → it is put back as it was, nothing went (TR1's
    // Trash had lost this guard, which the plain delete below keeps in its own statement)
    if (trashed[0]?.slot === n) return true;
    // only the Trash row this delete just wrote, holding this row as answered (untrashOne) — never one from before
    const back = await untrashOne(admin, userId, "character_picture", trashed[0]).catch((e) => {
      console.error(`slot replace: ${id} left slot ${n} before its delete and could not be put back from the Trash: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    });
    if (back) return false;
    // not put back: it is gone from her pictures (in the Trash, restorable there) — the page is told so
    console.error(`slot replace: ${id} left slot ${n} before its delete; it stays in the Trash (restorable there)`);
    return true;
  }
  const { data: gone, error } = await admin.from("character_assets").delete().eq("id", id).eq("user_id", userId).eq("slot", n).select("id");
  if (error) throw charactersDbError(error);
  return !!gone?.length;
}

/** One of her pictures IN NO SLOT takes slot n — it must be empty (character_assets_one_slot refuses a second): the slot's
 *  kind, name and use, CLAIMED with no ★ (so a race is settled by the slot's index alone), then 01 / 08 take their ★
 *  (crown). → the row now; null = it is gone, or went into a slot in between (slot to slot is refused); "taken" = another
 *  picture took the slot in between (nothing written). */
async function placeInSlot(admin: SupabaseClient, userId: string, a: Pick<CharacterAsset, "id" | "character_id">, n: number): Promise<CharacterAsset | null | "taken"> {
  const cols = `${ASSET_COLS}, ${ASSET_COLS_SLOT}`;
  const { data, error } = await admin
    .from("character_assets")
    .update({ slot: n, role: slotRole(n), label: slotDef(n)?.name ?? null, for_use: FOR_USE_ANY, is_default: false })
    .eq("id", a.id)
    .eq("user_id", userId)
    .is("slot", null)
    .select(cols)
    .maybeSingle();
  if (error?.code === "23505") return "taken"; // no ★ asked: the slot's index is the only one this update can meet
  if (error) throw charactersDbError(error);
  if (!data) return null;
  const placed = readAssetRow(data as unknown as CharacterAsset);
  return slotIsDefault(n) ? ((await crown(admin, userId, placed, cols)) ?? placed) : placed;
}

/** The picture in slot `from` leaves it for Extras: an extra labelled `label` at the end of her extras, no ★ (removing
 *  01's or 08's leaves that ★ empty), use 'any'. Only while it is still in `from`. → the row now; null = it is gone or no
 *  longer in `from` (nothing written). */
async function unslot(admin: SupabaseClient, userId: string, id: string, from: number, label: string, sort: number): Promise<CharacterAsset | null> {
  const { data, error } = await admin
    .from("character_assets")
    .update({ slot: null, role: EXTRA_ROLE, label, is_default: false, sort })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("slot", from)
    .select(`${ASSET_COLS}, ${ASSET_COLS_SLOT}`)
    .maybeSingle();
  if (error) throw charactersDbError(error);
  return data ? readAssetRow(data as unknown as CharacterAsset) : null;
}

/** updateCharacterAsset's slot change on `a`, read with its slot. `to` a slot = Put in a slot: an empty one, it moves in; a
 *  filled one, the two swap — the picture there leaves FIRST (the unique index), as an extra under the slot's name; a slot
 *  taken again in between → once more, then refused. `to` null = Move to Extras under the slot's name ("{name} 2" … when
 *  taken). Each write asks the slot it was read in: a picture moved by someone else in between is left where it went. */
async function changeSlot(admin: SupabaseClient, userId: string, a: CharacterAsset, to: number | null): Promise<CharacterAsset | null> {
  const from = slotOfAsset(a);
  if (to === from) return a; // nothing to change
  const her = await herRows(admin, userId, a.character_id);
  if (to === null) {
    if (from === null) return a;
    const name = slotDef(from)?.name ?? "";
    const out = await unslot(admin, userId, a.id, from, nextSlotLabel(name, labelsOf(her.rows, a.id)), endOfExtras(her.rows, a.id));
    return out ?? (await assetOf(admin, userId, a.id)).asset; // it left `from` in between: as it is now (null = gone)
  }
  const def = slotDef(to);
  if (!def) throw new AssetRefusal(SLOT_NUMBER);
  if (from !== null) throw new AssetRefusal(`It is in ${slotTitle(from)} already: move it to Extras first, then put it in ${def.nn}.`);
  let rows = her.rows;
  for (let attempt = 0; ; attempt++) {
    const occupant = rows.find((r) => r.slot === to && r.id !== a.id) ?? null;
    const left = occupant
      ? await unslot(admin, userId, occupant.id, to, nextSlotLabel(def.name, [...labelsOf(rows, occupant.id, a.id), def.name]), endOfExtras(rows, occupant.id, a.id))
      : null;
    const moved = await placeInSlot(admin, userId, a, to);
    if (moved === null) {
      // the mover is gone or went into a slot in between: it stays as it is now, and the picture it pushed out goes back
      if (left) await placeInSlot(admin, userId, left, to);
      return (await assetOf(admin, userId, a.id)).asset;
    }
    if (moved !== "taken") return moved;
    if (attempt >= 1) throw new AssetRefusal(`${slotTitle(to)} was filled again while this moved: it stays in Extras — try again.`, 409);
    rows = (await herRows(admin, userId, a.character_id)).rows;
  }
}

/** Whether an `extra` picture can be stored (the extras migration is applied). A no-write probe: an insert of an `extra`
 *  for a character id that does not exist — Postgres checks CHECK constraints before foreign keys, so 23514 = not applied,
 *  23503 = applied; nothing is written (a row that somehow went in is deleted at once). Once true it stays true for the
 *  process; a "not yet" is asked again after a minute. */
let extrasReady: { ok: boolean; at: number } | null = null;
const NO_CHARACTER_ID = "00000000-0000-0000-0000-000000000000";
export async function extrasApplied(admin: SupabaseClient, userId: string, now = Date.now()): Promise<boolean> {
  if (extrasReady && (extrasReady.ok || now - extrasReady.at < 60_000)) return extrasReady.ok;
  const { data, error } = await admin
    .from("character_assets")
    .insert({ character_id: NO_CHARACTER_ID, user_id: userId, role: EXTRA_ROLE, url: "about:blank", is_default: false, sort: 0, label: "probe" })
    .select("id");
  if (data?.length) await admin.from("character_assets").delete().in("id", (data as { id: string }[]).map((r) => r.id));
  if (error && error.code !== "23514" && error.code !== "23503") throw charactersDbError(error);
  const ok = !error || error.code === "23503";
  extrasReady = { ok, at: now };
  return ok;
}

/** CA1: whether a `candid` photo can be stored (supabase/2026-12-13-candid-photos.sql is applied) — extrasApplied's
 *  no-write probe with the kind `candid` (23514 = not yet, 23503 = applied). Cached the same way. */
let candidsReady: { ok: boolean; at: number } | null = null;
export async function candidsApplied(admin: SupabaseClient, userId: string, now = Date.now()): Promise<boolean> {
  if (candidsReady && (candidsReady.ok || now - candidsReady.at < 60_000)) return candidsReady.ok;
  const { data, error } = await admin
    .from("character_assets")
    .insert({ character_id: NO_CHARACTER_ID, user_id: userId, role: CANDID_ROLE, url: "about:blank", is_default: false, sort: 0 })
    .select("id");
  if (data?.length) await admin.from("character_assets").delete().in("id", (data as { id: string }[]).map((r) => r.id));
  if (error && error.code !== "23514" && error.code !== "23503") throw charactersDbError(error);
  const ok = !error || error.code === "23503";
  candidsReady = { ok, at: now };
  return ok;
}

/** Whether the slot columns exist. A no-write probe (a read of the slot columns, one row at most: 42703 while missing).
 *  Cached like extrasApplied. */
let slotsReady: { ok: boolean; at: number } | null = null;
export async function slotsApplied(admin: SupabaseClient, userId: string, now = Date.now()): Promise<boolean> {
  if (slotsReady && (slotsReady.ok || now - slotsReady.at < 60_000)) return slotsReady.ok;
  const { error } = await admin.from("character_assets").select(`id, ${ASSET_COLS_SLOT}`).eq("user_id", userId).limit(1);
  let ok = true;
  if (error) {
    const failure = charactersDbError(error);
    if (!slotsMissing(failure)) throw failure;
    ok = false;
  }
  slotsReady = { ok, at: now };
  return ok;
}

/** One of the user's assets by id (with its slot + copy; `slots` false = read without them), or null. */
async function assetOf(admin: SupabaseClient, userId: string, id: string): Promise<{ asset: CharacterAsset | null; slots: boolean }> {
  const read = async (cols: string) => {
    const { data, error } = await admin.from("character_assets").select(cols).eq("id", id).eq("user_id", userId).maybeSingle();
    if (error) throw charactersDbError(error);
    return data ? readAssetRow(data as unknown as CharacterAsset) : null;
  };
  try {
    return { asset: await read(`${ASSET_COLS}, ${ASSET_COLS_SLOT}`), slots: true };
  } catch (e) {
    if (!slotsMissing(e)) throw e;
    return { asset: await read(ASSET_COLS), slots: false };
  }
}

/** One of the user's assets by id, or null (as the app reads it — readAssetRow; with its slot + copy when present). */
export async function getCharacterAssetForUser(admin: SupabaseClient, userId: string, id: string): Promise<CharacterAsset | null> {
  return (await assetOf(admin, userId, id)).asset;
}

/** Make one of the user's assets its role's default (true only: another picture takes the ★ instead of clearing it)
 *  and/or give it a sort, a for_use, a label (already read — readAssetUse). → the asset as it is now, or null when it is
 *  not the user's. `slot`: a number = Put in a slot, null = Move to Extras (changeSlot; it goes alone); `nobgUrl` = its
 *  no-background copy (null clears it; checked by `copyUrlError`, then copyPictureError). A slotted picture's ★, use and
 *  label are the slot's: a change of them is refused (AssetRefusal); a slot or copy without the slot columns → 409. */
export async function updateCharacterAsset(
  admin: SupabaseClient,
  userId: string,
  id: string,
  change: { isDefault?: true; sort?: number; forUse?: string; label?: string | null; slot?: number | null; nobgUrl?: string | null },
  copyUrlError: (characterId: string) => (url: unknown) => string | null = (cid) => characterFolderUrlError(userId, cid),
): Promise<CharacterAsset | null> {
  const { asset: a, slots } = await assetOf(admin, userId, id);
  if (!a) return null;
  // a candid photo stays one: no slot, no ★, no no-background copy (its label and sort may change)
  if (isCandidRole(a.role) && change.slot !== undefined) throw new AssetRefusal(CANDID_NO_SLOT);
  if (isCandidRole(a.role) && change.isDefault === true) throw new AssetRefusal(CANDID_NO_DEFAULT);
  // a slot or a copy needs the slot columns (refused in words, nothing written)
  if ((change.slot !== undefined || change.nobgUrl !== undefined) && !slots) throw new AssetRefusal(SLOTS_MIGRATION, 409);
  if (change.slot !== undefined) {
    const others = [change.isDefault, change.sort, change.forUse, change.label, change.nobgUrl].some((v) => v !== undefined);
    if (others) throw new AssetRefusal(SLOT_MOVE_ALONE);
    if (change.slot !== null && !isSlot(change.slot)) throw new AssetRefusal(SLOT_NUMBER);
    return changeSlot(admin, userId, a, change.slot);
  }
  // a slotted picture's ★, use and name are its slot's
  const slotted = slotOfAsset(a);
  if (slotted !== null) {
    if (change.isDefault === true && !slotIsDefault(slotted)) throw new AssetRefusal(SLOT_NO_DEFAULT);
    if (change.forUse !== undefined && change.forUse !== FOR_USE_ANY) throw new AssetRefusal(SLOT_NO_USE);
    if (change.label !== undefined && change.label !== slotDef(slotted)?.name) throw new AssetRefusal(SLOT_NO_LABEL);
  }
  // an extra keeps a label and never takes the ★
  if (a.role === EXTRA_ROLE && change.isDefault === true) throw new AssetRefusal(EXTRA_NO_DEFAULT);
  if (a.role === EXTRA_ROLE && change.label !== undefined && !change.label?.trim()) throw new AssetRefusal(EXTRA_NEEDS_LABEL);
  // 01 / 08 hold her main face / body — a picture of no slot never takes their ★
  const held = change.isDefault === true && slotted === null && !a.is_default && slots ? starSlotOf(a.role) : null;
  if (held && (await slotHolder(admin, userId, a.character_id, held.slot))) throw new AssetRefusal(SLOT_HOLDS_STAR[held.role]);
  if (typeof change.nobgUrl === "string" && copyUrlError(a.character_id)(change.nobgUrl)) throw new AssetRefusal(COPY_NOT_IN_FOLDER);
  // the copy read from its file (a PNG) — the last refusal, after every cheaper one
  const copyBad = typeof change.nobgUrl === "string" ? await copyPictureError(change.nobgUrl) : null;
  if (copyBad) throw new AssetRefusal(copyBad);
  const patch: { is_default?: true; sort?: number; for_use?: string; label?: string | null; nobg_url?: string | null } = {};
  if (change.isDefault === true && !a.is_default) patch.is_default = true;
  if (typeof change.sort === "number") patch.sort = change.sort;
  if (typeof change.forUse === "string") patch.for_use = change.forUse;
  if (change.label !== undefined) patch.label = change.label;
  if (change.nobgUrl !== undefined) patch.nobg_url = change.nobgUrl;
  if (!Object.keys(patch).length) return a;

  const update = () =>
    admin.from("character_assets").update(patch).eq("id", id).eq("user_id", userId).select(slots ? `${ASSET_COLS}, ${ASSET_COLS_SLOT}` : ASSET_COLS).maybeSingle();
  if (patch.is_default) await unsetDefault(admin, a.character_id, a.role, userId);
  let res = await update();
  if (res.error?.code === "23505" && patch.is_default) {
    // a default was set in between: unset it again, once
    await unsetDefault(admin, a.character_id, a.role, userId);
    res = await update();
  }
  if (res.error) throw charactersDbError(res.error);
  return res.data ? readAssetRow(res.data as unknown as CharacterAsset) : null; // null: removed in between
}

/** Delete one of the user's assets: the ROW only — the R2 file stays. A removed default passes to the next by sort
 *  (`promoted` = its id; null when none is left or another default was set meanwhile). → null when it is not the user's.
 *  A slotted picture passes nothing on (removing 01 / 08 leaves that ★ empty). */
export async function deleteCharacterAsset(
  admin: SupabaseClient,
  userId: string,
  id: string,
): Promise<{ gone: CharacterAsset; promoted: string | null } | null> {
  // into the Trash (the whole row comes back); the Trash not set up yet: the plain delete, the answer with its slot (without
  // the slot columns the delete is asked again without it — the refused one deleted nothing)
  const data =
    (await trashDelete(admin, userId, "character_picture", [id]).catch((e) => {
      throw charactersDbError(e);
    })) ??
    (await withSlots(ASSET_COLS, async (cols) => {
      const { data: rows, error } = await admin.from("character_assets").delete().eq("id", id).eq("user_id", userId).select(cols);
      if (error) throw charactersDbError(error);
      return rows;
    }));
  const stored = (data?.[0] ?? null) as unknown as CharacterAsset | null;
  if (!stored) return null;
  const gone = readAssetRow(stored);
  let promoted: string | null = null;
  // an extra holds no ★, so nothing passes on (a legacy sheet row reads as an extra too); nor does a slot's
  if (gone.is_default && gone.role !== EXTRA_ROLE && slotOfAsset(gone) === null) {
    // the next by sort becomes the role's default
    const { data: next, error: nextErr } = await admin
      .from("character_assets")
      .select("id")
      .eq("character_id", gone.character_id)
      .eq("role", gone.role)
      .eq("user_id", userId)
      .order("sort", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextErr) throw charactersDbError(nextErr);
    if (next) {
      const nextId = (next as { id: string }).id;
      const { error: promoteErr } = await admin
        .from("character_assets")
        .update({ is_default: true })
        .eq("id", nextId)
        .eq("user_id", userId);
      // 23505: another default was set meanwhile — that one stands
      if (promoteErr && promoteErr.code !== "23505") throw charactersDbError(promoteErr);
      if (!promoteErr) promoted = nextId;
    }
  }
  return { gone, promoted };
}
