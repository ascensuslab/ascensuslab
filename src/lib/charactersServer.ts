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
// K2 (2026-11-06, phase-cf — opus5-changes/2026-11-06-krea2/PLAN.md decisions 7–8): her Krea 2 LoRA BY NAME — three nullable columns
// lora_name (one of the worker image's baked set, src/lib/krea2Loras.ts) · lora_strength (0–2, null = 1) · lora_trigger (null = the
// LoRA's own). The two character reads ask for them through withLora (the withAddedBy shape): before
// supabase/phase-cf-character-lora.sql runs, a 42703 / PGRST204 naming lora_* → the same read again WITHOUT them — the avatar and
// the agency names KEPT (the completeness review's hole: hanging them on the avatar tier would drop every thumbnail app-wide); the
// avatarMissing tier stays under it. readCharacterFields reads `lora` on a PATCH only (krea2Loras.readLora — a name not in the image
// is refused in words); updateCharacter writes the three columns. Owners only: the PATCH route and the MCP's character_update refuse
// a MEMBER sending `lora` (TEAM_COPY.loraOwnerOnly — the keys' rule).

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
  emptyAssets,
  groupAssets,
  readAssetRow,
  type Character,
  type CharacterAsset,
  type CharacterRole,
  type CharacterSettings,
  type CharacterWithAssets,
} from "@/lib/characters";
import { checkBodyLook, readBodyLook, type BodyLook } from "@/lib/bodyLook";
import { readLora, type LoraColumns } from "@/lib/krea2Loras";
import { isOwnStorageUrl } from "@/lib/media";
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
export const LORA_MIGRATION = "run supabase/phase-cf-character-lora.sql";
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
/** what phase-cf adds (K2): characters.lora_name / lora_strength / lora_trigger (Postgres "column characters.lora_name does not
 *  exist" · PostgREST "Could not find the 'lora_name' column of 'characters'…") */
const LORA_PART = /\blora_(name|strength|trigger)\b/;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A character or asset id as the routes take it: a UUID (lowercased, as Postgres stores it), else null. */
export const readUuid = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);

/** The columns of the contract's types, nothing more (asset rows also hold user_id). */
export const CHARACTER_COLS =
  "id, user_id, name, gender, template_id, notes, extra, settings, default_outfit_id, created_at, updated_at";
/** …with the display thumbnail (phase-af) and the agency names (phase-aq, U5); the reads fall back to CHARACTER_COLS
 *  without them. */
const CHARACTER_COLS_AVATAR = `${CHARACTER_COLS}, avatar_url, agency_names`;
/** K2 (phase-cf): her Krea 2 LoRA — the two character reads only (withLora); before phase-cf they go again without them */
export const LORA_COLS = "lora_name, lora_strength, lora_trigger";
const CHARACTER_COLS_LORA = `${CHARACTER_COLS_AVATAR}, ${LORA_COLS}`;
export const ASSET_COLS = "id, character_id, role, url, name, width, height, is_default, sort, created_at, for_use, label";
/** WD1 (phase-cd): + who added it — the character reads and the add's answer only (her references' lightbox) */
export const ASSET_COLS_BY = `${ASSET_COLS}, added_by`;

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
  if (LORA_PART.test(said)) return new CharactersDbError(LORA_MIGRATION);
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
/** WD1: a read of assets with who added them (ASSET_COLS_BY); before phase-cd, the same read without it */
async function withAddedBy<T>(read: (cols: string) => Promise<T>): Promise<T> {
  try {
    return await read(ASSET_COLS_BY);
  } catch (e) {
    if (!addedByMissing(e)) throw e;
    return read(ASSET_COLS); // before phase-cd: no added_by (no "Added by" shown)
  }
}
let addedByWarned = false;
/** K2: characters.lora_* (phase-cf) is not there yet */
const loraMissing = (e: unknown): boolean => e instanceof CharactersDbError && e.message === LORA_MIGRATION;
/** K2: a read of characters with her LoRA (CHARACTER_COLS_LORA); before phase-cf, the same read with CHARACTER_COLS_AVATAR —
 *  the thumbnail and the agency names kept (the avatarMissing tier stays the caller's, under this one) */
async function withLora<T>(read: (cols: string) => Promise<T>): Promise<T> {
  try {
    return await read(CHARACTER_COLS_LORA);
  } catch (e) {
    if (!loraMissing(e)) throw e;
    return read(CHARACTER_COLS_AVATAR); // before phase-cf: no LoRA (lora_name null — Krea 2 not offered)
  }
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
  const body = readBodyLook(o.body); // V1: her saved look (bodyLook.ts) — absent = picture only
  if (body) out.body = body;
  return out;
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

/** numeric as PostgREST answers it (a JSON number; a string only from a hand-made row) → a number, else null */
const numOrNull = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** A characters row → the Character type (settings always an object, default_outfit_id and
 *  avatar_url a string or null — a row read without the avatar column has none; K2: the three lora_* a value or null — a row
 *  read without them, before phase-cf, has none). */
export function toCharacter(row: Record<string, unknown>): Character {
  return {
    ...(row as unknown as Character),
    settings: readSettings(row.settings),
    default_outfit_id: typeof row.default_outfit_id === "string" ? row.default_outfit_id : null,
    avatar_url: typeof row.avatar_url === "string" && row.avatar_url ? row.avatar_url : null,
    lora_name: typeof row.lora_name === "string" && row.lora_name ? row.lora_name : null,
    lora_strength: numOrNull(row.lora_strength),
    lora_trigger: typeof row.lora_trigger === "string" && row.lora_trigger ? row.lora_trigger : null,
    // phase-aq (U5): absent = the column was not read (the fallback) — the callers then know no names
    ...(Array.isArray(row.agency_names)
      ? { agency_names: row.agency_names.filter((n): n is string => typeof n === "string") }
      : { agency_names: undefined }),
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
  try {
    data = await withLora(read); // K2: her LoRA; before phase-cf the read again without it (the thumbnail kept)
  } catch (e) {
    if (!avatarMissing(e)) throw e;
    data = await read(CHARACTER_COLS); // before phase-af: no thumbnail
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
  try {
    rows = await withLora(readAll); // K2: their LoRAs; before phase-cf the read again without them (thumbnails + agency names kept)
  } catch (e) {
    if (!avatarMissing(e)) throw e;
    rows = await readAll(CHARACTER_COLS); // before phase-af: no thumbnails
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

/** `lora` (K2): her three LoRA columns to write (readLora — all null = cleared); updateCharacter spreads them, never the key */
export type CharacterFields = { name?: string; gender?: WanGender; notes?: string; extra?: string; settings?: CharacterSettings; lora?: LoraColumns };

/** The body's character fields, checked; creating requires a name. Absent = unchanged (PATCH) or
 *  the column default (POST); a null notes / extra clears it; settings replaces the whole object. K2: `lora` ({ name, strength?,
 *  trigger? } | null — krea2Loras.readLora: a name not in the image → "That LoRA is not in the image.") on a PATCH only — a create
 *  never carries one (her LoRA is set on her page, by an owner; the caller refuses a member). */
export function readCharacterFields(body: Obj, creating: boolean): CharacterFields | { error: string } {
  const out: CharacterFields = {};
  if (!creating && body.lora !== undefined) {
    const lora = readLora(body.lora);
    if ("error" in lora) return { error: lora.error };
    out.lora = lora.lora;
  }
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
  // K2: her LoRA's three columns (phase-cf; before it the write is refused for the column → LORA_MIGRATION, a 500 in words)
  const { lora, ...plain } = write;
  const { data, error } = await admin
    .from("characters")
    .update({ ...plain, ...(lora ?? {}), ...outfit, ...avatar, ...agency, updated_at: new Date().toISOString() })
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
 *  answers it as a 400, the MCP as a refusal */
export class AssetRefusal extends Error {}
// One default per (character, role): the others are unset FIRST — the partial unique index
// character_assets_one_default refuses a second one (23505), which is also how two uploads racing for an
// empty role are settled (the loser is stored as a plain asset).
export const ASSET_NOT_IN_FOLDER =
  "The picture must be uploaded for this character first (its file belongs under the character's folder).";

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

/** Record a picture already on R2 as one of the character's assets (input already read). Not the user's
 *  character → 404 whatever the url says; then `urlError` (default: the character-folder rule) decides the
 *  url. The first asset of a role, or makeDefault, becomes the role's default. */
export async function addCharacterAsset(
  admin: SupabaseClient,
  userId: string,
  input: {
    characterId: string;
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
  },
  urlError: (url: unknown) => string | null = characterFolderUrlError(userId, input.characterId),
): Promise<{ ok: true; asset: CharacterAsset } | Refused> {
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
  const { data: others, error: othersErr } = await admin
    .from("character_assets")
    .select("id, is_default, sort")
    .eq("character_id", characterId)
    .eq("role", role)
    .eq("user_id", userId);
  if (othersErr) throw charactersDbError(othersErr);
  const list = (others ?? []) as { id: string; is_default: boolean; sort: number }[];
  const hasDefault = list.some((a) => a.is_default);
  const sort = list.length ? Math.max(...list.map((a) => Number(a.sort) || 0)) + 1 : 0;
  // WD1: who adds it (phase-cd) — the stamp and its column in the answer; refused for the column (not applied yet) → the same
  // insert again without it, once (nothing was written by the refused one)
  let stamp = typeof input.addedBy === "string" && input.addedBy ? input.addedBy : null;
  const insertOnce = (isDefault: boolean) =>
    admin
      .from("character_assets")
      .insert({
        character_id: characterId, user_id: userId, role, url, name, width, height, is_default: isDefault, sort,
        ...(input.forUse !== undefined ? { for_use: input.forUse } : {}),
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(stamp ? { added_by: stamp } : {}),
      })
      .select(stamp ? ASSET_COLS_BY : ASSET_COLS)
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

  // the first asset of a role, or makeDefault, becomes the default — the old one unset first (EX1: never an extra)
  let isDefault = !extra && (makeDefault || !hasDefault);
  if (isDefault && hasDefault) await unsetDefault(admin, characterId, role, userId);
  let { data, error } = await insert(isDefault);
  if (error?.code === "23505" && isDefault) {
    // another default landed in between (two uploads into an empty role): makeDefault takes
    // its place; otherwise this one is stored as a plain asset
    if (makeDefault) await unsetDefault(admin, characterId, role, userId);
    else isDefault = false;
    ({ data, error } = await insert(isDefault));
  }
  // EX1: an extra refused by the role check (23514) = phase-bp is not applied yet — answered in words, nothing written
  if (error?.code === "23514" && extra) return { ok: false, status: 409, error: EXTRAS_MIGRATION };
  if (error) throw charactersDbError(error);
  return { ok: true, asset: readAssetRow(data as unknown as CharacterAsset) };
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

/** One of the user's assets by id, or null (EX1: as the app reads it — readAssetRow). */
export async function getCharacterAssetForUser(admin: SupabaseClient, userId: string, id: string): Promise<CharacterAsset | null> {
  const { data, error } = await admin.from("character_assets").select(ASSET_COLS).eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw charactersDbError(error);
  return data ? readAssetRow(data as unknown as CharacterAsset) : null;
}

/** Make one of the user's assets its role's default (true only: another picture takes the ★ instead of
 *  clearing it) and/or give it a sort, a for_use, a label (E2; already read — readAssetUse). → the asset as it is
 *  now, or null when it is not the user's. */
export async function updateCharacterAsset(
  admin: SupabaseClient,
  userId: string,
  id: string,
  change: { isDefault?: true; sort?: number; forUse?: string; label?: string | null },
): Promise<CharacterAsset | null> {
  const a = await getCharacterAssetForUser(admin, userId, id);
  if (!a) return null;
  // EX1: an extra keeps a label and never takes the ★ (refused in words — the route answers 400, the MCP a refusal)
  if (a.role === EXTRA_ROLE && change.isDefault === true) throw new AssetRefusal(EXTRA_NO_DEFAULT);
  if (a.role === EXTRA_ROLE && change.label !== undefined && !change.label?.trim()) throw new AssetRefusal(EXTRA_NEEDS_LABEL);
  const patch: { is_default?: true; sort?: number; for_use?: string; label?: string | null } = {};
  if (change.isDefault === true && !a.is_default) patch.is_default = true;
  if (typeof change.sort === "number") patch.sort = change.sort;
  if (typeof change.forUse === "string") patch.for_use = change.forUse;
  if (change.label !== undefined) patch.label = change.label;
  if (!Object.keys(patch).length) return a;

  const update = () =>
    admin.from("character_assets").update(patch).eq("id", id).eq("user_id", userId).select(ASSET_COLS).maybeSingle();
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
 *  it is not the user's. */
export async function deleteCharacterAsset(
  admin: SupabaseClient,
  userId: string,
  id: string,
): Promise<{ gone: CharacterAsset; promoted: string | null } | null> {
  const { data, error } = await admin.from("character_assets").delete().eq("id", id).eq("user_id", userId).select(ASSET_COLS);
  if (error) throw charactersDbError(error);
  const stored = (data?.[0] ?? null) as unknown as CharacterAsset | null;
  if (!stored) return null;
  const gone = readAssetRow(stored);
  let promoted: string | null = null;
  // EX1: an extra holds no ★, so nothing passes on (readAssetRow: a legacy sheet row is an extra too)
  if (gone.is_default && gone.role !== EXTRA_ROLE) {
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
