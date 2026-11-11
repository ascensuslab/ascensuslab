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
// characters.default_outfit_id, "run supabase/phase-af-character-avatar.sql" when it is
// characters.avatar_url, else "run supabase/phase-ab-characters.sql" — and the routes answer it as
// a 500. The one exception: the READS of a character still work before phase-af (the avatar column
// is selected, and on "no such column" read again without it — avatar_url null); only a write of
// avatar_url fails with the phase-af text. Any other database error carries its own message. "Not the user's" is
// never an error: it is null.
//
// The WRITES (2026-10-03, extracted from /api/characters and /api/characters/assets so the MCP manage tools —
// src/lib/mcp/tools/manage.ts — run the same code): readCharacterFields, createCharacter, updateCharacter,
// deleteCharacter, addCharacterAsset, updateCharacterAsset, deleteCharacterAsset. The routes' answers are
// unchanged. Deleting is ROWS only: R2 files stay (a character's assets cascade, its videos keep their row with
// character_id null; a removed default picture passes the ★ to the next by sort).
// E2 (2026-10-12, phase-ar): every picture reads `for_use` + `label` (ASSET_COLS); addCharacterAsset /
// updateCharacterAsset write them (readAssetUse checks the shape; a model id is checked by the caller's `knownModel`,
// e.g. the catalog). A missing column says "run supabase/phase-ar-asset-for-use.sql".
// EX1 (2026-10-25, phase-bp): the four kinds face · body · expressions · extra. An extra REQUIRES a label and never holds
// a ★ (the writers refuse both: EXTRA_NEEDS_LABEL / EXTRA_NO_DEFAULT); every read goes through readAssetRow (a row still
// carrying an AR1 sheet role reads as an extra), and extrasApplied is the no-write probe of the role check.
// WD1 (2026-11-06, phase-cd — docs/TEAM.md "Who did it"): a reference carries who added it (`added_by`, the person — team.ts
// actorOf at the caller: the assets route's signed-in person, the MCP's token's person). addCharacterAsset stamps it; the two
// character reads (getCharacterForUser, listCharactersForUser) read it (ASSET_COLS_BY) for her references' lightbox ("Added by |
// daniel · 5 Nov", team mode only). Before supabase/phase-cd-character-assets-added-by.sql runs: the reads go again without the
// column (no `added_by` on the assets — the avatar idiom, phase-af) and the insert goes again without the stamp, once, with a
// server warning — nothing is refused. Every other asset read keeps ASSET_COLS (nothing else shows it).
// SL1 (2026-11-11, phase-cf — src/lib/characterSlots.ts; opus5-changes/2026-11-11-reference-slots/DECISIONS.md): her 18 reference
// slots. Every asset read the writers and the character reads make asks `slot` + `nobg_url` too (ASSET_COLS_SLOT), and the
// character reads `height_cm` + `turn` + `templates` (CHARACTER_COLS_SHEET); before supabase/phase-cf-character-asset-slots.sql
// runs each goes again without them (no picture is in a slot) — the phase-af idiom. The writers, through the same functions:
//   • addCharacterAsset with `slot` (addToSlot): the slot gives the kind, the ★ (01 / 08), the label (its name) and the use
//     ('any'); a filled slot → the picture goes to Extras as "{name} 2" (nextSlotLabel) unless `replace` — then it is stored,
//     the old ROW is deleted (its file stays) and the new one takes the slot (INT1: `replace` = an asset id replaces only that
//     picture — another in the slot by then is never deleted, the new one stays in Extras); a lost race for an empty slot (23505 on
//     character_assets_one_slot) → Extras under the next label. A slot is CLAIMED with no ★ first and 01 / 08 take their kind's
//     ★ after (crown), so a lost race never touches anyone's ★. `nobgUrl` = its no-background copy (the url's folder rule).
//   • updateCharacterAsset with `slot` (changeSlot): a number = Put in a slot (an empty one: it moves in; a filled one: the two
//     swap, the picture there becoming an extra under the slot's name); null = Move to Extras. The picture there leaves first,
//     once more on a 23505 (the ★ writers' idiom). A slotted picture's ★, use and label are the slot's: a change is refused.
//   • deleteCharacterAsset: a slotted picture passes no ★ on (removing 01 leaves the face ★ empty, never an old face's).
//   • 01 / 08 hold her main face / body: a picture of no slot is never made the ★ while they are filled.
// A slot or a copy before phase-cf is refused with SLOTS_MIGRATION (409, nothing written); slotsApplied is the no-write probe
// (GET /api/characters/roles).

import type { SupabaseClient } from "@supabase/supabase-js";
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
  type CharacterAsset,
  type CharacterRole,
  type CharacterSettings,
  type CharacterTurn,
  type CharacterWithAssets,
} from "@/lib/characters";
import { BODY_SLOT, FACE_SLOT, SLOT_COUNT, isSlot, nextSlotLabel, slotDef, slotIsDefault, slotRole, slotTitle } from "@/lib/characterSlots";
import { checkBodyLook, readBodyLook, type BodyLook } from "@/lib/bodyLook";
import { isOwnStorageUrl } from "@/lib/media";
import { probePicture, type PictureFacts } from "@/lib/picturePreflight";
import { isUnderStoragePrefix } from "@/lib/storagePath";
import { WAN_RATIOS, WAN_RESOLUTIONS } from "@/lib/wan/settings";
import type { WanGender } from "@/lib/wan/types";
import type { WardrobeItem } from "@/lib/wardrobe";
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
/** what phase-ad adds: the error names the table or the column */
const WARDROBE_PART = /wardrobe_items|default_outfit_id/;
/** what phase-af adds */
const AVATAR_PART = /avatar_url/;
/** what phase-aq adds (U5) */
const AGENCY_PART = /agency_names/;
/** what phase-ar adds */
const ASSET_USE_PART = /for_use|\blabel\b/;
/** what phase-cd adds (WD1): character_assets.added_by — the error names the table and the column (Postgres "column
 *  character_assets.added_by does not exist" · 'column "added_by" of relation "character_assets"…' · PostgREST "Could not find the
 *  'added_by' column of 'character_assets'…"); LB3's wardrobe_character_items.added_by is not this */
const ADDED_BY_PART = /character_assets.{0,40}added_by|added_by.{0,40}character_assets/;
const SLOTS_COLUMNS_MIGRATION = "run supabase/phase-cf-character-asset-slots.sql";
/** what phase-cf adds (SL1): character_assets.slot / nobg_url and characters.height_cm / turn / templates — named WITH their table
 *  (Postgres "column character_assets.slot does not exist" · 'column "slot" of relation "character_assets"…' · PostgREST "Could not
 *  find the 'slot' column of 'character_assets'…"), so a slot elsewhere, for_use / label (phase-ar) or added_by (phase-cd) is
 *  never this */
const SLOTS_PART =
  /\bcharacter_assets\.(?:slot|nobg_url)\b|"(?:slot|nobg_url)" of relation "character_assets"|'(?:slot|nobg_url)' column of 'character_assets'|\bcharacters\.(?:height_cm|turn|templates)\b|"(?:height_cm|turn|templates)" of relation "characters"|'(?:height_cm|turn|templates)' column of 'characters'/;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A character or asset id as the routes take it: a UUID (lowercased, as Postgres stores it), else null. */
export const readUuid = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);

/** The columns of the contract's types, nothing more (asset rows also hold user_id). */
export const CHARACTER_COLS =
  "id, user_id, name, gender, template_id, notes, extra, settings, default_outfit_id, created_at, updated_at";
/** …with the display thumbnail (phase-af) and the agency names (phase-aq, U5); the reads fall back to CHARACTER_COLS
 *  without them. */
const CHARACTER_COLS_AVATAR = `${CHARACTER_COLS}, avatar_url, agency_names`;
export const ASSET_COLS = "id, character_id, role, url, name, width, height, is_default, sort, created_at, for_use, label";
/** WD1 (phase-cd): + who added it — the character reads and the add's answer only (her references' lightbox) */
export const ASSET_COLS_BY = `${ASSET_COLS}, added_by`;
/** SL1 (phase-cf): a picture's slot and its no-background copy — asked beside ASSET_COLS / ASSET_COLS_BY by the character reads
 *  and the writers (withSlots: before phase-cf the same read goes again without them) */
export const ASSET_COLS_SLOT = "slot, nobg_url";
/** SL1 (phase-cf): her height, her turn, her templates — asked beside the character's columns (withSheet) */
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
/** The characters.avatar_url column (phase-af) — or agency_names (phase-aq, U5) — is not there yet: the reads fall
 *  back to the base columns. */
const avatarMissing = (e: unknown): boolean =>
  e instanceof CharactersDbError && (e.message === AVATAR_MIGRATION || e.message === AGENCY_MIGRATION);
/** WD1: character_assets.added_by (phase-cd) is not there yet — the reads go again without it */
const addedByMissing = (e: unknown): boolean => e instanceof CharactersDbError && e.message === ADDED_BY_MIGRATION;
/** SL1: the phase-cf columns are not there yet (character_assets.slot / nobg_url, characters.height_cm / turn / templates) */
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
/** SL1: an asset read with its slot + copy (phase-cf); before phase-cf, without them (every picture then reads unslotted) */
const withSlots = <T>(cols: string, read: (cols: string) => Promise<T>): Promise<T> => orWithout(cols, ASSET_COLS_SLOT, slotsMissing, read);
/** SL1: a characters read with her height, turn and templates (phase-cf); before phase-cf, without them (absent) */
const withSheet = <T>(cols: string, read: (cols: string) => Promise<T>): Promise<T> => orWithout(cols, CHARACTER_COLS_SHEET, slotsMissing, read);
/** WD1: a read of assets with who added them (ASSET_COLS_BY); before phase-cd, the same read without it. SL1: each with the slot
 *  columns (withSlots) — before phase-cf, again without them; the two fall back apart, whichever the database refuses */
async function withAddedBy<T>(read: (cols: string) => Promise<T>): Promise<T> {
  try {
    return await withSlots(ASSET_COLS_BY, read);
  } catch (e) {
    if (!addedByMissing(e)) throw e;
    return withSlots(ASSET_COLS, read); // before phase-cd: no added_by (no "Added by" shown)
  }
}
let addedByWarned = false;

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
  const body = readBodyLook(o.body); // V1: her saved look (bodyLook.ts) — absent = picture only
  if (body) out.body = body;
  return out;
}

// SL1 (phase-cf): her height, turn and templates as stored → their shapes (read-only for now: Fable records them), else null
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
  return isOwnStorageUrl(o.base) && wholePositive(o.frames) && wholePositive(o.width) && wholePositive(o.height)
    ? { base: o.base, frames: o.frames, width: o.width, height: o.height }
    : null;
}
/** the templates whose picture is on our storage (key → URL), else null */
function readTemplates(v: unknown): Record<string, string> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out = Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => isOwnStorageUrl(e[1])));
  return Object.keys(out).length ? out : null;
}

/** V1 (2026-10-14): the saved looks of these characters (characters.settings.body; null = none saved), the user's
 *  only — bodyLook.ts withSavedLooks' reader (the run route, MCP run_workflow). Unknown ids are left out. */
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
    // phase-aq (U5): absent = the column was not read (the fallback) — the callers then know no names
    ...(Array.isArray(row.agency_names)
      ? { agency_names: row.agency_names.filter((n): n is string => typeof n === "string") }
      : { agency_names: undefined }),
    // SL1 (phase-cf): read → its shape or null; not read (before phase-cf, or a read without them) → absent
    ...("height_cm" in row ? { height_cm: readHeightCm(row.height_cm) } : {}),
    ...("turn" in row ? { turn: readTurn(row.turn) } : {}),
    ...("templates" in row ? { templates: readTemplates(row.templates) } : {}),
  };
}

// ── agency names (phase-aq, 2026-10-12 — Hairline U5; docs/HAIRLINE_PLAN.md D14) ──────────────────────────
/** At most this many names on one character (the phase-aq check). */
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
/** The trigger's refusal (phase-aq): a name another of the user's characters carries — 23505 with this message. */
const AGENCY_CLASH = /agency name "(.*)" is on another character/;

function withAssets(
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

/** A read started ahead of when its result is needed (2026-09-26): marked handled now, so when an
 *  earlier step throws first — or the result goes unused — its own failure never becomes an
 *  unhandled rejection. Awaiting the returned promise still throws that failure. */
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
  // The assets read needs only the id and the user (character_assets carries user_id), so it runs
  // beside the character read (2026-09-26); its outcome is awaited after the character's, so the
  // errors surface in the same order as before, and it is simply dropped when the character is not
  // the user's.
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
  // SL1: each with her height / turn / templates (withSheet — before phase-cf, again without them)
  try {
    data = await withSheet(CHARACTER_COLS_AVATAR, read);
  } catch (e) {
    if (!avatarMissing(e)) throw e;
    data = await withSheet(CHARACTER_COLS, read); // before phase-af: no thumbnail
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

/** The user's characters, newest first, each with its assets grouped by role and its default
 *  outfit (the outfits read in one batch). */
export async function listCharactersForUser(admin: SupabaseClient, userId: string): Promise<CharacterWithAssets[]> {
  // The assets read is scoped by user_id alone (character_assets carries it), so it runs beside the
  // characters read instead of after it (2026-09-26). Awaited after the characters, so the errors
  // surface in the same order as before; with no characters its result is dropped, as before.
  const assetsRead = handled(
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
  let rows: Record<string, unknown>[];
  // SL1: each with her height / turn / templates (withSheet — before phase-cf, again without them)
  try {
    rows = await withSheet(CHARACTER_COLS_AVATAR, readAll);
  } catch (e) {
    if (!avatarMissing(e)) throw e;
    rows = await withSheet(CHARACTER_COLS, readAll); // before phase-af: no thumbnails
  }
  if (!rows.length) return [];
  // the outfits batch needs the rows; it starts now, beside the assets read still in flight
  const outfitIds = rows.map((r) => toCharacter(r).default_outfit_id).filter((x): x is string => !!x);
  const outfitsRead = handled(
    outfitIds.length ? wardrobeRead(() => listWardrobeItemsByIds(admin, userId, outfitIds)) : Promise.resolve([]),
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

// ── character writes (the /api/characters POST / PATCH / DELETE cores; 2026-10-03) ─────────────────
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
    // V1: the saved look — given = checked and kept whole; null = cleared (picture only); absent = the stored one stays
    // (updateCharacter keeps it: the video settings and the look are written by different writers)
    if (s.body !== undefined && s.body !== null) {
      const b = checkBodyLook(s.body);
      if (!b.ok) return { error: b.error };
      settings.body = b.look;
    }
    if (s.body === null) settings.body = null;
    out.settings = settings;
  }
  return out;
}

/** A new character for the user (fields already read, a name included) → it, with no pictures and no outfit. TM1:
 *  `createdBy` = the person who made it → characters.created_by (absent / null = not written — team.ts actorOf). */
export async function createCharacter(admin: SupabaseClient, userId: string, fields: CharacterFields, createdBy: string | null = null): Promise<CharacterWithAssets> {
  const { data, error } = await admin
    .from("characters")
    .insert({ user_id: userId, ...fields, ...(createdBy ? { created_by: createdBy } : {}) })
    .select(CHARACTER_COLS)
    .single();
  if (error) throw charactersDbError(error);
  return { ...toCharacter(data as Obj), assets: emptyAssets(), default_outfit: null };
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
  // U5 (phase-aq): already read (readAgencyNames); a name another character holds is refused by the trigger
  const agency: { agency_names?: string[] } = more.agencyNames !== undefined ? { agency_names: more.agencyNames } : {};
  const outfit: { default_outfit_id?: string | null } = {};
  if (more.defaultOutfitId === null) outfit.default_outfit_id = null;
  else if (more.defaultOutfitId !== undefined) {
    const item = await getWardrobeItemForUser(admin, userId, more.defaultOutfitId, "outfit");
    if (!item) return { ok: false, status: 400, error: NOT_AN_OUTFIT };
    outfit.default_outfit_id = item.id;
  }
  // V1: settings without a body keep the stored look (a writer of the video settings — the MCP's character_update,
  // an older client — never wipes it); `body: null` clears it
  let write: CharacterFields = fields;
  if (fields.settings && fields.settings.body === undefined) {
    const { data: cur, error: curErr } = await admin.from("characters").select("settings").eq("id", id).eq("user_id", userId).maybeSingle();
    if (curErr) throw charactersDbError(curErr);
    const stored = readSettings((cur as { settings?: unknown } | null)?.settings).body;
    if (stored) write = { ...fields, settings: { ...fields.settings, body: stored } };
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
  // 23505 from the phase-aq trigger: one agency name → at most one character (D14)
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
  return { ok: true, character };
}

/** Delete one of the user's characters: ROWS only — its assets cascade, its videos keep their row with
 *  character_id null, every R2 file stays. → true when it went, false when it is not the user's. */
export async function deleteCharacter(admin: SupabaseClient, userId: string, id: string): Promise<boolean> {
  const { data, error } = await admin.from("characters").delete().eq("id", id).eq("user_id", userId).select("id");
  if (error) throw charactersDbError(error);
  return !!data?.length;
}

// ── asset writes (the /api/characters/assets POST / PATCH / DELETE cores; 2026-10-03) ──────────────
/** EX1: a change the asset writers refuse in words the user reads (an extra's ★, an extra without a label) — the route
 *  answers it as a 400, the MCP as a refusal. SL1: `status` 409 = a slot or a copy before phase-cf (SLOTS_MIGRATION), or a
 *  slot that kept changing while a picture moved into it. */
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
// SL1: the slot writers' own words (the shared ones — a slot's ★ / use / name, the migration — live in characters.ts)
export const COPY_NOT_IN_FOLDER =
  "The no-background copy must be uploaded for this character first (its file belongs under the character's folder).";
export const SLOT_NUMBER = `The slot must be a whole number from 1 to ${SLOT_COUNT}.`;
export const SLOT_REPLACE_ALONE = "replace goes with a slot: it replaces the picture in that slot.";
export const SLOT_MOVE_ALONE = "A slot change goes alone: send the slot by itself (null = Move to Extras).";
export const COPY_NOT_A_PICTURE = "The no-background copy is not a picture we can read: it must be a PNG.";
const FORMAT_NAMES: Record<string, string> = { jpeg: "JPEG", png: "PNG", webp: "WebP", gif: "GIF", avif: "AVIF", heic: "HEIC" };

/** SL1: the no-background copy's pre-flight, read from the file as the url's is (picturePreflight's probe — one Range read; the
 *  goldens' setPictureProbe): a picture the file says is a PNG (the copy keeps the transparency; the page offers it as "Download
 *  no background · PNG"), with its size in its header. No size rule beyond that: the copy is trimmed to her
 *  (scripts/references/import-sets.mts — so never the original's size) and never reaches a model (jobs send the original).
 *  Asked after every cheaper refusal. → the words, null = it passes. */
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

/** E2: a picture's `for_use` / `label` as the writers take them. for_use: 'any' · 'video' · 'image' · a model id
 *  (`knownModel` decides an id: the catalog's ids and their family prefixes, the GPU workers' — the caller's; absent =
 *  the shape alone); "" or null = 'any'. label: 1–80 characters on one line, "" or null = none. Absent = unchanged. */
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
async function unsetDefault(admin: SupabaseClient, characterId: string, role: CharacterRole, userId: string) {
  const { error } = await admin
    .from("character_assets")
    .update({ is_default: false })
    .eq("character_id", characterId)
    .eq("role", role)
    .eq("user_id", userId)
    .eq("is_default", true);
  if (error) throw charactersDbError(error);
}

/** The route's URL rule for a picture: ours AND under ${R2_PUBLIC}/characters/{owner}/{character}/ — parsed (H1, S7:
 *  lib/storagePath; "…/<me>/<character>/%2e%2e/…" no longer passes a raw prefix compare). `owner` (OF1, 2026-11-05): the
 *  account's id, or its owner-id set (storageOwners — a moved character's pictures keep their former account's id). */
export const characterFolderUrlError = (owner: string | readonly string[], characterId: string) => (url: unknown): string | null =>
  isOwnStorageUrl(url) && (typeof owner === "string" ? [owner] : owner).some((o) => isUnderStoragePrefix(url, characterPrefix(o, characterId).split("/")))
    ? null
    : ASSET_NOT_IN_FOLDER;

/** What addCharacterAsset takes (already read by the caller). */
export type NewAssetInput = {
  characterId: string;
  /** SL1: with a slot, the slot's (slotRole) — another is refused */
  role: CharacterRole;
  url: unknown;
  name: string | null;
  width: number | null;
  height: number | null;
  makeDefault: boolean;
  /** E2: already read (readAssetUse); absent = 'any' / none */
  forUse?: string;
  label?: string | null;
  /** WD1 (phase-cd): the person who adds it → character_assets.added_by (team.ts actorOf at the caller); absent / null = not
   *  written */
  addedBy?: string | null;
  /** SL1 (phase-cf): the slot it goes into, 1–18 — its kind, ★, label and use then follow the slot (characterSlots.ts); a filled
   *  slot → Extras as "{name} 2", unless `replace` */
  slot?: number | null;
  /** SL1: with `slot`, a filled slot is replaced: the new picture takes it, the old ROW is deleted (its file stays). INT1 (the
   *  review): `true` = whoever holds the slot then (the MCP); an asset id = only that picture — the one the person saw (the
   *  page) — so another in the slot by then (put there from another seat, or by a Put in a slot a second earlier) is never
   *  deleted: the new picture stays in Extras under its label (`placed: "extras"`); an empty slot it simply takes */
  replace?: boolean | string;
  /** SL1: its no-background copy (`copyUrlError` decides it — the url's folder rule by default — then copyPictureError reads
   *  the file: a PNG); null / absent = none */
  nobgUrl?: string | null;
};
/** SL1: an add's answer — `placed` (a slot add only): in its slot, or in Extras (the slot was filled, or taken in between);
 *  `replaced` = the asset id that left the slot (replace) */
export type AddedAsset = { ok: true; asset: CharacterAsset; placed?: "slot" | "extras"; replaced?: string };

/** Record a picture already on R2 as one of the character's assets (input already read). Not the user's
 *  character → 404 whatever the url says; then `urlError` (default: the character-folder rule) decides the
 *  url. The first asset of a role, or makeDefault, becomes the role's default. SL1: a `slot` (or `replace`) takes the slot
 *  path (addToSlot); `nobgUrl` is decided by `copyUrlError` (default: the same rule as the url), then by its file
 *  (copyPictureError: a PNG). */
export async function addCharacterAsset(
  admin: SupabaseClient,
  userId: string,
  input: NewAssetInput,
  urlError: (url: unknown) => string | null = characterFolderUrlError(userId, input.characterId),
  copyUrlError: (url: unknown) => string | null = urlError,
): Promise<AddedAsset | Refused> {
  // SL1: a picture for a slot takes its own path; the add below is EX1's (a picture of no slot)
  if (input.slot != null || input.replace === true || typeof input.replace === "string") return addToSlot(admin, userId, input, urlError, copyUrlError);
  const { characterId, role, name, width, height } = input;
  // EX1: an extra needs its label and never takes the ★ (the first extra is a plain picture too)
  const extra = role === EXTRA_ROLE;
  if (extra && !input.label?.trim()) return { ok: false, status: 400, error: EXTRA_NEEDS_LABEL };
  if (extra && input.makeDefault) return { ok: false, status: 400, error: EXTRA_NO_DEFAULT };
  const makeDefault = !extra && input.makeDefault;
  if (!(await ownsCharacter(admin, userId, characterId))) return { ok: false, status: 404, error: "character not found" };
  const url = input.url;
  const urlBad = urlError(url);
  if (urlBad) return { ok: false, status: 400, error: urlBad };
  // SL1: its no-background copy, when given — under her folder, and only once phase-cf is there
  const nobgUrl = typeof input.nobgUrl === "string" ? input.nobgUrl : undefined;
  if (nobgUrl !== undefined && copyUrlError(nobgUrl)) return { ok: false, status: 400, error: COPY_NOT_IN_FOLDER };
  const her = await herRows(admin, userId, characterId);
  if (nobgUrl !== undefined && !her.slots) return { ok: false, status: 409, error: SLOTS_MIGRATION };
  // SL1: 01 / 08 hold her main face / body — a picture of no slot never takes their ★
  const held = makeDefault ? starSlotOf(role) : null;
  if (held && her.rows.some((r) => r.slot === held.slot)) return { ok: false, status: 400, error: SLOT_HOLDS_STAR[held.role] };
  // SL1: the copy read from its file (a PNG) — the last refusal, after every cheaper one
  const copyBad = nobgUrl !== undefined ? await copyPictureError(nobgUrl) : null;
  if (copyBad) return { ok: false, status: 400, error: copyBad };
  return storeAsset(admin, userId, { characterId, role, url, name, width, height, makeDefault, forUse: input.forUse, label: input.label, addedBy: input.addedBy, slot: null, nobgUrl }, her);
}

/** SL1: her pictures as the add and the slot moves read them — one read: each role's ★ and order (EX1's rule), the slots, every
 *  label (nextSlotLabel's "taken") */
type HerRow = { id: string; role: string; label: string | null; is_default: boolean; sort: number; created_at?: string; slot?: number | null };
type Her = { rows: HerRow[]; slots: boolean };
const HER_COLS = "id, role, label, is_default, sort, created_at";
/** SL1: every picture of hers (light columns), and whether the slot column is there (`slots` false: before phase-cf — read again
 *  without it) */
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
/** SL1: the labels her pictures hold (the slotted ones hold their slot's name), but for `except` */
const labelsOf = (rows: readonly HerRow[], ...except: string[]): string[] =>
  rows.filter((r) => !except.includes(r.id)).map((r) => r.label?.trim() ?? "").filter(Boolean);
/** SL1: the sort that puts a picture at the end of her extras — storeAsset's rule for a new one (the highest extra's + 1), for a
 *  picture that leaves its slot (its old sort came from another list: a face's, or its upload's place) */
const endOfExtras = (rows: readonly HerRow[], ...except: string[]): number => {
  const sorts = rows.filter((r) => r.role === EXTRA_ROLE && !except.includes(r.id)).map((r) => Number(r.sort) || 0);
  return sorts.length ? Math.max(...sorts) + 1 : 0;
};
/** SL1: the order her pictures were stored in (created_at, then id) — one total order every writer works out the same */
const byStored = (a: HerRow, b: HerRow): number =>
  (a.created_at ?? "") < (b.created_at ?? "") ? -1 : (a.created_at ?? "") > (b.created_at ?? "") ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
/** SL1: the slot that holds a kind's ★ — 01 the face's, 08 the body's; the other kinds have none */
const starSlotOf = (role: string): { role: "face" | "body"; slot: number } | null =>
  role === "face" ? { role, slot: FACE_SLOT } : role === "body" ? { role, slot: BODY_SLOT } : null;
/** SL1: the id of her picture in slot n, else null */
async function slotHolder(admin: SupabaseClient, userId: string, characterId: string, n: number): Promise<string | null> {
  const { data, error } = await admin.from("character_assets").select("id").eq("character_id", characterId).eq("user_id", userId).eq("slot", n).limit(1);
  if (error) throw charactersDbError(error);
  return ((data ?? []) as { id: string }[])[0]?.id ?? null;
}

/** What storeAsset writes — checked and placed by its caller. */
type StoreFields = {
  characterId: string;
  role: CharacterRole;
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
/** SL1: the slot was filled in between (character_assets_one_slot) — nothing written; addToSlot sends the picture to Extras */
type SlotTaken = { ok: false; status: 409; error: string; taken: true };

/** The one insert of a reference (EX1's ★ rule, WD1's stamp, SL1's slot and copy), `f` already checked and placed and `her`
 *  read: the first picture of a role, or makeDefault, becomes the role's ★ — the old one unset first (EX1: never an extra). */
async function storeAsset(admin: SupabaseClient, userId: string, f: StoreFields, her: Her): Promise<{ ok: true; asset: CharacterAsset } | Refused | SlotTaken> {
  const { characterId, role, url, name, width, height } = f;
  const extra = role === EXTRA_ROLE;
  const makeDefault = !extra && f.makeDefault;
  const list = her.rows.filter((a) => a.role === role);
  const hasDefault = list.some((a) => a.is_default);
  const sort = list.length ? Math.max(...list.map((a) => Number(a.sort) || 0)) + 1 : 0;
  // WD1: who adds it (phase-cd) — the stamp and its column in the answer; refused for the column (not applied yet) → the same
  // insert again without it, once (nothing was written by the refused one)
  let stamp = typeof f.addedBy === "string" && f.addedBy ? f.addedBy : null;
  // SL1: the answer carries the slot and the copy once phase-cf is there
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
  // the first asset of a role, or makeDefault, becomes the default — the old one unset first (EX1: never an extra). SL1: a slot
  // is CLAIMED first, with no ★ (so a race for it is settled by character_assets_one_slot alone, no ★ touched); 01 / 08 then
  // take their kind's ★ (crown)
  let isDefault = !extra && f.slot === null && (makeDefault || !hasDefault);
  if (isDefault && hasDefault) await unsetDefault(admin, characterId, role, userId);
  let { data, error } = await insert(isDefault);
  // SL1: the slot was taken in between — with no ★ asked, character_assets_one_slot is the only unique index a slot insert meets
  if (error?.code === "23505" && f.slot !== null) return { ok: false, status: 409, error: `${slotTitle(f.slot)} was filled in between.`, taken: true };
  if (error?.code === "23505" && isDefault) {
    // another default landed in between (two uploads into an empty role): makeDefault takes
    // its place; otherwise this one is stored as a plain asset
    if (makeDefault) await unsetDefault(admin, characterId, role, userId);
    else isDefault = false;
    ({ data, error } = await insert(isDefault));
  }
  // EX1: an extra refused by the role check (23514) = phase-bp is not applied yet — answered in words, nothing written
  if (error?.code === "23514" && extra) return { ok: false, status: 409, error: EXTRAS_MIGRATION };
  if (error) {
    const failure = charactersDbError(error);
    if (slotsMissing(failure)) return { ok: false, status: 409, error: SLOTS_MIGRATION }; // SL1: before phase-cf — nothing written
    throw failure;
  }
  const asset = readAssetRow(data as unknown as CharacterAsset);
  // SL1: 01 / 08, claimed — now its kind's ★ (INT1: the answer keeps who added it)
  if (f.slot !== null && slotIsDefault(f.slot)) {
    const crowned = await crown(admin, userId, asset, `${ASSET_COLS}${slotCols}`);
    return { ok: true, asset: crowned ? withStamp(asset, crowned) : asset };
  }
  return { ok: true, asset };
}

/** INT1 (SL1's review): a later write's answer for a picture just stored — crown's, placeInSlot's, settleLabel's (each asks
 *  ASSET_COLS + the slot columns, never added_by) — keeps who added it from the insert's answer (WD1: the add answers with
 *  added_by; it never changes after the insert) */
const withStamp = (stored: CharacterAsset, now: CharacterAsset): CharacterAsset =>
  stored.added_by === undefined || now.added_by !== undefined ? now : { ...now, added_by: stored.added_by };

/** SL1: 01's / 08's picture takes its kind's ★ — the old one unset first, once more on a race (EX1's idiom). → the row now,
 *  null = it is gone */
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

/** SL1: an add for slot n that asks a kind, a ★, a use or a label the slot does not give → the words (nothing written) */
function slotAskError(n: number, input: Pick<NewAssetInput, "role" | "makeDefault" | "forUse" | "label">): string | null {
  const kind = slotRole(n);
  if (input.role !== kind) return `The kind follows the slot (${slotTitle(n)} is ${kind}): leave role out.`;
  if (input.makeDefault && !slotIsDefault(n)) return SLOT_NO_DEFAULT;
  if (input.forUse !== undefined && input.forUse !== FOR_USE_ANY) return SLOT_NO_USE;
  const label = input.label?.trim();
  if (label && label !== slotDef(n)?.name) return SLOT_NO_LABEL;
  return null;
}

/** SL1: addCharacterAsset with a slot (CHANGES §2, §5; DECISIONS.md 2, 3). The slot gives the kind, the ★ (01 / 08), the label
 *  (its name) and the use ('any'). An empty slot: it goes in (a lost race → Extras under the next label). A filled slot: it is
 *  stored in Extras as "{name} 2" (nextSlotLabel — the slot's own picture holds the name), and nothing is replaced by a name;
 *  with `replace` the old ROW is then deleted (its file stays) and the new picture takes the slot — INT1: a `replace` that names
 *  a picture deletes only that one (another holding the slot by then: nothing deleted, the new one stays in Extras). */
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
  if (!her.slots) return { ok: false, status: 409, error: SLOTS_MIGRATION }; // before phase-cf: nothing uploaded is recorded
  // the copy read from its file (a PNG) — the last refusal, after every cheaper one
  const copyBad = nobgUrl !== undefined ? await copyPictureError(nobgUrl) : null;
  if (copyBad) return { ok: false, status: 400, error: copyBad };
  const base = { characterId, url, name, width, height, addedBy: input.addedBy, nobgUrl, forUse: FOR_USE_ANY };
  const inSlot: StoreFields = { ...base, role: slotRole(def.n), label: def.name, makeDefault: slotIsDefault(def.n), slot: def.n };
  const asExtra = (rows: readonly HerRow[]): StoreFields =>
    ({ ...base, role: EXTRA_ROLE, label: nextSlotLabel(def.name, labelsOf(rows)), makeDefault: false, slot: null });
  // a picture that stays in Extras: its label made unique against adds for the same slot at the same time (settleLabel); the
  // answer keeps who added it (INT1: withStamp)
  const settle = async (a: CharacterAsset) => withStamp(a, await settleLabel(admin, userId, characterId, a, def.name));
  const occupant = her.rows.find((r) => r.slot === def.n) ?? null;
  if (!occupant) {
    const got = await storeAsset(admin, userId, inSlot, her);
    if (got.ok) return { ...got, placed: "slot" };
    if (!("taken" in got)) return got;
    // CHANGES §5: two uploads raced for the empty slot and this one lost — to Extras, under the next label
    const now = await herRows(admin, userId, characterId);
    const ex = await storeAsset(admin, userId, asExtra(now.rows), now);
    return ex.ok ? { ok: true, asset: await settle(ex.asset), placed: "extras" } : ex;
  }
  const stored = await storeAsset(admin, userId, asExtra(her.rows), her);
  if (!stored.ok) return stored;
  // INT1 (the review): a replace that names a picture replaces only it — the slot holding another by now (put there from another
  // seat, or by this page's own Put in a slot a second earlier) deletes nothing: the new picture stays in Extras, under its label
  const only = typeof input.replace === "string" ? input.replace.toLowerCase() : null;
  if (!input.replace || (only !== null && occupant.id !== only)) return { ok: true, asset: await settle(stored.asset), placed: "extras" };
  // replace (DECISIONS.md 3): the new picture is stored (above), then the old ROW goes — its file stays, it passes no ★ on —
  // and the new one takes the slot (a slot filled again in between: it stays in Extras, under its label). The delete asks the
  // slot too: a picture that left the slot in between (moved to Extras by someone else) is never deleted — `replaced` then
  // only when a row went.
  const { data: gone, error } = await admin.from("character_assets").delete().eq("id", occupant.id).eq("user_id", userId).eq("slot", def.n).select("id");
  if (error) throw charactersDbError(error);
  const replaced = ((gone ?? []) as { id: string }[]).length ? { replaced: occupant.id } : {};
  const moved = await placeInSlot(admin, userId, stored.asset, def.n);
  return moved && moved !== "taken"
    ? { ok: true, asset: withStamp(stored.asset, moved), placed: "slot", ...replaced }
    : { ok: true, asset: await settle(stored.asset), placed: "extras", ...replaced };
}

/** SL1: the label of a picture a slot add left in Extras (`name` = the slot's), made unique among her pictures. Two adds for one
 *  slot at once (the page records three files at a time — 01.png and 1.jpg in one drop on a filled 01) read the same labels and
 *  both store "{name} 2": each reads her pictures again; the first stored (created_at, then id) keeps the label and the later ones
 *  take the next free ones in that order ("… 3", "… 4") — every writer works the same order out of its read, so they agree; one
 *  more round catches a read that came too early. Best effort: nothing in the database keeps labels unique. → the row as it is
 *  now. */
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

/** SL1: one of her pictures IN NO SLOT takes slot n — it must be empty (character_assets_one_slot refuses a second): the slot's
 *  kind, name and use, CLAIMED with no ★ (so a race is settled by the slot's index alone), then 01 / 08 take their kind's ★
 *  (crown). → the row as it is now; null = it is gone, or it went into a slot in between (it is never pulled from one — slot to
 *  slot is refused); "taken" = another picture took the slot in between (nothing written). */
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

/** SL1: the picture in slot `from` leaves it for Extras (Move to Extras; the picture a swap displaces): an extra labelled `label`
 *  at the end of her extras (`sort` — endOfExtras), no ★ (removing 01's or 08's leaves that ★ empty), its use stays 'any'. Only
 *  while it is still in `from`: one that left in between is never pulled from where it went. → the row as it is now; null = it
 *  is gone or no longer in `from` (nothing written). */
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

/** SL1: updateCharacterAsset's slot change (CHANGES §3, §4) on `a`, read with its slot. `to` a slot = Put in a slot: an empty
 *  one, it moves in; a filled one, the two swap — the picture there leaves FIRST (the unique index), as an extra under the slot's
 *  name, which the mover now holds, so "{name} 2" or the label the mover frees; a slot taken again in between → once more, then
 *  refused. `to` null = Move to Extras: an extra under the slot's name ("{name} 2" … when another picture holds it). A picture
 *  that leaves a slot goes to the end of her extras. Each write asks the slot it was read in: a picture moved by someone else in
 *  between is left where it went, and the answer is the row as it is now. */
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

/** EX1: an `extra` picture can be stored — supabase/phase-bp-extras.sql is applied (AR1's probe, the role changed). A
 *  no-write probe: an insert of an `extra` picture for a character id that does not exist — Postgres checks the row's
 *  CHECK constraints before its foreign keys, so a role the check refuses answers 23514 (not applied) and an accepted one
 *  the foreign key's 23503 (applied); either way nothing is written (a row that somehow went in is deleted at once).
 *  Once true, it stays true for the process; a "not yet" is asked again after a minute. */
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

/** SL1: the phase-cf columns are there — supabase/phase-cf-character-asset-slots.sql is applied. A no-write probe (a read of
 *  the slot columns, one row at most: Postgres answers 42703 while they are missing). Once true, it stays true for the process;
 *  a "not yet" is asked again after a minute (extrasApplied's rule). */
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

/** One of the user's assets by id (SL1: with its slot + copy — `slots` false: read before phase-cf, without them), or null. */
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

/** One of the user's assets by id, or null (EX1: as the app reads it — readAssetRow; SL1: with its slot + copy once phase-cf
 *  is there). */
export async function getCharacterAssetForUser(admin: SupabaseClient, userId: string, id: string): Promise<CharacterAsset | null> {
  return (await assetOf(admin, userId, id)).asset;
}

/** Make one of the user's assets its role's default (true only: another picture takes the ★ instead of
 *  clearing it) and/or give it a sort, a for_use, a label (E2; already read — readAssetUse). → the asset as it is
 *  now, or null when it is not the user's.
 *  SL1 (phase-cf): `slot` — a number = Put in a slot, null = Move to Extras (changeSlot; it goes alone); `nobgUrl` = its
 *  no-background copy (null clears it; `copyUrlError(characterId)` decides it — her folder by default — then its file:
 *  copyPictureError, a PNG). A slotted picture's ★, use and label are the slot's: a change of them is refused in words
 *  (AssetRefusal); a slot or a copy before phase-cf → 409. */
export async function updateCharacterAsset(
  admin: SupabaseClient,
  userId: string,
  id: string,
  change: { isDefault?: true; sort?: number; forUse?: string; label?: string | null; slot?: number | null; nobgUrl?: string | null },
  copyUrlError: (characterId: string) => (url: unknown) => string | null = (cid) => characterFolderUrlError(userId, cid),
): Promise<CharacterAsset | null> {
  const { asset: a, slots } = await assetOf(admin, userId, id);
  if (!a) return null;
  // SL1: a slot or a copy needs phase-cf (refused in words, nothing written)
  if ((change.slot !== undefined || change.nobgUrl !== undefined) && !slots) throw new AssetRefusal(SLOTS_MIGRATION, 409);
  if (change.slot !== undefined) {
    const others = [change.isDefault, change.sort, change.forUse, change.label, change.nobgUrl].some((v) => v !== undefined);
    if (others) throw new AssetRefusal(SLOT_MOVE_ALONE);
    if (change.slot !== null && !isSlot(change.slot)) throw new AssetRefusal(SLOT_NUMBER);
    return changeSlot(admin, userId, a, change.slot);
  }
  // SL1: a slotted picture's ★, use and name are its slot's (CHANGES §4: "Make it the main one", "Use it for" and "Name" are gone)
  const slotted = slotOfAsset(a);
  if (slotted !== null) {
    if (change.isDefault === true && !slotIsDefault(slotted)) throw new AssetRefusal(SLOT_NO_DEFAULT);
    if (change.forUse !== undefined && change.forUse !== FOR_USE_ANY) throw new AssetRefusal(SLOT_NO_USE);
    if (change.label !== undefined && change.label !== slotDef(slotted)?.name) throw new AssetRefusal(SLOT_NO_LABEL);
  }
  // EX1: an extra keeps a label and never takes the ★ (refused in words — the route answers 400, the MCP a refusal)
  if (a.role === EXTRA_ROLE && change.isDefault === true) throw new AssetRefusal(EXTRA_NO_DEFAULT);
  if (a.role === EXTRA_ROLE && change.label !== undefined && !change.label?.trim()) throw new AssetRefusal(EXTRA_NEEDS_LABEL);
  // SL1: 01 / 08 hold her main face / body — a picture of no slot never takes their ★
  const held = change.isDefault === true && slotted === null && !a.is_default && slots ? starSlotOf(a.role) : null;
  if (held && (await slotHolder(admin, userId, a.character_id, held.slot))) throw new AssetRefusal(SLOT_HOLDS_STAR[held.role]);
  if (typeof change.nobgUrl === "string" && copyUrlError(a.character_id)(change.nobgUrl)) throw new AssetRefusal(COPY_NOT_IN_FOLDER);
  // SL1: the copy read from its file (a PNG) — the last refusal, after every cheaper one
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

/** Delete one of the user's assets: the ROW only — the R2 file stays. A removed default passes to the next
 *  by sort (`promoted` = its id; null when none is left or another default was set meanwhile). → null when
 *  it is not the user's. SL1: a slotted picture passes nothing on (removing 01 / 08 leaves that ★ empty — never an old
 *  face's or body's). */
export async function deleteCharacterAsset(
  admin: SupabaseClient,
  userId: string,
  id: string,
): Promise<{ gone: CharacterAsset; promoted: string | null } | null> {
  // SL1: the answer with its slot (before phase-cf the delete is asked again without it — the refused one deleted nothing)
  const data = await withSlots(ASSET_COLS, async (cols) => {
    const { data: rows, error } = await admin.from("character_assets").delete().eq("id", id).eq("user_id", userId).select(cols);
    if (error) throw charactersDbError(error);
    return rows;
  });
  const stored = (data?.[0] ?? null) as unknown as CharacterAsset | null;
  if (!stored) return null;
  const gone = readAssetRow(stored);
  let promoted: string | null = null;
  // EX1: an extra holds no ★, so nothing passes on (readAssetRow: a legacy sheet row is an extra too). SL1: nor does a slot's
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
