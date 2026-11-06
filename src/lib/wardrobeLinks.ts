// The Library's character folders (LB3, 2026-11-05 — docs/LIBRARY.md "The tree, the characters' folders and the links (LB3)";
// Daniel: "most importantly, we have character linked clothing … by default there's a clothing directory that is linked to
// character, and then you can add from everything to those characters, and it also should display there"). SERVER ONLY (the
// service-role client; kept free of next/* so a golden drives it offline). The client-safe shapes and the fetcher live in
// src/lib/wardrobe.ts (WardrobeItem.characters, WardrobeItemLinks, linkWardrobeItems, LINKS_NOT_SET_UP).
//
//   wardrobe_character_items { item_id, character_id, user_id (the account), added_by (the person), added_at } — one row a
//   (picture, character) link (supabase/phase-ca-library-character-links.sql; service role only, RLS on with no policies; a
//   picture or a character removed → its links go). A link is a row BESIDE the picture: its path and its kind never change.
//   A character's ★ default outfit (characters.default_outfit_id) is in her folder without a row — read live, never copied.
//
//   readAccountLinks(admin, account)          ONE read of the account's links (paged by 1 000) → item id → character ids, in
//                                             the order linked; the table missing (phase-ca not applied — Postgres 42P01,
//                                             PostgREST PGRST205) → none (an empty map); any other error throws
//   withLinks(items, links)                   every item with `characters` (the linked ids; [] = none)
//   readAccountCharacter(admin, account, id)  the account's character { id, default_outfit_id } — null when the id is not a
//                                             UUID or not one of the account's
//   characterFolderItems(items, character)    her folder: the items linked to her + her default outfit, in the list's order
//   linkedList(admin, account, items, id?)    GET /api/wardrobe: the items with their links — `?character=<id>` → her folder
//                                             only; null = that character is not the account's (the route's 404)
//   readLinkBody(raw)                         POST /api/wardrobe/links' body { item_ids: 1…500 ids, character_id, on } → the
//                                             write, or the refusal (400 in words; 404 for an id that is not a UUID)
//   writeCharacterLinks(admin, account, actor, write)
//                                             the character and EVERY picture must be the account's (else { notFound }:
//                                             the route's 404); on → upsert (on conflict ignored), off → delete; → every
//                                             asked picture's links as they stand after the write. The table missing →
//                                             throws LinksNotSetUp (the route's 503 in words).
//
// LB5 (2026-11-06 — docs/LIBRARY.md "Flat (LB5)"; Daniel: "the characters. They should have folder for raw and clean … raw is
// completely raw and never displayed in characters … under clean we have then these personalities … different styles … Any member
// can add or delete folders from the clean. Also, you can add folders to the raw"): a link carries a PATH — the folder of hers it
// sits in: "raw" (what is added; the default — every link of before), "clean" (what her character page shows), or a folder under
// either ("clean/gym girl"). supabase/phase-cc-character-link-paths.sql adds the column (default 'raw', the check
// ^(raw|clean)(/[^/]+)*$); the key stays (item_id, character_id): a picture sits in ONE of her folders.
//   The column missing (phase-cc not applied — Postgres 42703, PostgREST PGRST204): a read → every link "raw"; a write to "raw"
//   → as LB3 (no path sent); a write to any other path → throws PathsNotSetUp (the route's 503 "…run phase-cc…").
//   readAccountLinks → item id → [{ character, path }] · withLinks → `characters` (as LB3) + `paths` (character id → path)
//   linkedList(…, characterId, path?)  ?character=<id>&path=<p> → her folder at that path, DEEP ("clean" = Clean and every folder
//                                      under it); no path = every link of hers + her default (LB3's answer)
//   writeCharacterLinks: on → upsert with the path, a link already there MOVES (on conflict update: path, added_by)
//   Her EMPTY folders are wardrobe_folders rows "character:<id>/raw|clean/<names>": createCharacterFolder (the character the
//   account's — else { notFound }; Raw / Clean themselves need no row) and deleteCharacterFolder (only while NO link of hers sits
//   at that path or under it; the rows for it and under it go — each by its exact path).

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  FOLDER_FIXED,
  FOLDER_NOT_EMPTY,
  LINK_DEFAULT_PATH,
  LINK_IDS_MAX,
  LINKS_NOT_SET_UP,
  PATHS_NOT_SET_UP,
  characterFolderPath,
  isLinkPathIn,
  normalizeFolder,
  normalizeLinkPath,
  readCharacterFolder,
  type WardrobeFolderRow,
  type WardrobeItem,
  type WardrobeItemLinks,
} from "@/lib/wardrobe";

export const LINKS_TABLE = "wardrobe_character_items";
/** = /api/characters' words for a character that is not the account's */
export const CHARACTER_NOT_FOUND = "character not found";
/** = /api/wardrobe's words for a picture that is not the account's */
export const ITEM_NOT_FOUND = "wardrobe item not found";
export const LINK_NO_BODY = "The request has no pictures.";
export const LINK_BAD_IDS = `item_ids must list 1 to ${LINK_IDS_MAX} picture ids.`;
export const LINK_BAD_ON = "on must be true (link) or false (unlink).";
/** LB5: a link's path that is not one (the body's `path`, the GET's `&path=`) */
export const LINK_BAD_PATH = "path must be raw or clean, then folder names (\"clean/gym\").";
/** LB5: a character's folder to make that is not one: Raw / Clean and one or more names under it */
export const CHARACTER_FOLDER_BAD = "A character's folder is Raw or Clean and a name under it.";

/** the columns a links read asks for (LB5: with the path; before phase-cc without it) — typed as plain strings: a conditional
 *  select string defeats supabase-js' select parser */
const LINK_COLS_PATH: string = "item_id, character_id, path";
const LINK_COLS: string = "item_id, character_id";
/** links read a page (PostgREST's max-rows) */
const PAGE = 1000;
/** ids an `in (…)` filter (a UUID is 36 characters: 100 stay well under the query string's limit) */
const IDS_PER_READ = 100;
/** rows an upsert */
const ROWS_PER_WRITE = 500;

type Obj = Record<string, unknown>;
type DbError = { code?: string | null; message?: string | null } | null | undefined;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** an id as the routes take it: a UUID, lowercased (as Postgres stores it), else null */
const readId = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);

/** wardrobe_character_items is not there (phase-ca not applied): Postgres 42P01, PostgREST PGRST205 / their words */
export function isMissingLinksTable(e: DbError): boolean {
  if (!e) return false;
  if (e.code === "42P01" || e.code === "PGRST205") return true;
  return /relation .*wardrobe_character_items.* does not exist|could not find the table .*wardrobe_character_items/i.test(e.message ?? "");
}

/** LB5: the links' `path` column is not there (phase-cc not applied): Postgres 42703 (a read), PostgREST PGRST204 (a write) —
 *  naming the column */
export function isMissingPathColumn(e: DbError): boolean {
  if (!e) return false;
  return (e.code === "42703" || e.code === "PGRST204") && /\bpath\b/.test(e.message ?? "");
}

/** A link write while the table is missing — POST /api/wardrobe/links answers it as a 503 with these words. */
export class LinksNotSetUp extends Error {
  constructor() {
    super(LINKS_NOT_SET_UP);
  }
}
/** LB5: a link write to a path other than "raw" while the path column is missing — the route's 503 with these words. */
export class PathsNotSetUp extends Error {
  constructor() {
    super(PATHS_NOT_SET_UP);
  }
}
const writeError = (what: string, e: NonNullable<DbError>): Error =>
  isMissingLinksTable(e) ? new LinksNotSetUp() : new Error(`${LINKS_TABLE} ${what}: ${e.message ?? "failed"}`);

const chunks = <T,>(xs: readonly T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
};

/** LB5: one link of a picture — the character and the folder of hers it sits in */
export type LinkRef = { character: string; path: string };

/** Rows → item id → its links (each character once, in the rows' order; a row without a path read → "raw"). */
function collect(rows: readonly Obj[], into: Map<string, LinkRef[]>): void {
  for (const r of rows) {
    if (typeof r.item_id !== "string" || typeof r.character_id !== "string") continue;
    const list = into.get(r.item_id) ?? [];
    if (!list.some((l) => l.character === r.character_id)) list.push({ character: r.character_id, path: normalizeLinkPath(r.path) ?? LINK_DEFAULT_PATH });
    into.set(r.item_id, list);
  }
}

/** The account's links in ONE read (paged by 1 000): item id → its links, in the order linked. The table missing → an empty
 *  map (the links read as none until phase-ca runs); LB5: the path column missing → read again without it (every link "raw").
 *  Any other database error throws (the route answers 500). */
export async function readAccountLinks(admin: SupabaseClient, accountId: string): Promise<Map<string, LinkRef[]>> {
  let withPath = true;
  for (;;) {
    const out = new Map<string, LinkRef[]>();
    let again = false;
    for (let page = 0; page < 200; page++) {
      const from = page * PAGE;
      const { data, error } = await admin
        .from(LINKS_TABLE)
        .select(withPath ? LINK_COLS_PATH : LINK_COLS)
        .eq("user_id", accountId)
        .order("added_at", { ascending: true })
        .order("item_id", { ascending: true })
        .order("character_id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) {
        if (isMissingLinksTable(error)) return new Map();
        if (withPath && isMissingPathColumn(error)) {
          withPath = false;
          again = true;
          break;
        }
        throw new Error(`${LINKS_TABLE} read: ${error.message}`);
      }
      const rows = (data ?? []) as unknown as Obj[];
      collect(rows, out);
      if (rows.length < PAGE) break;
    }
    if (!again) return out;
  }
}

/** Every item with `characters` (the ids of the characters it is linked to; [] = none) and LB5's `paths` (character id → the
 *  folder of hers it sits in). */
export function withLinks<T extends WardrobeItem>(
  items: readonly T[],
  links: ReadonlyMap<string, readonly LinkRef[]>,
): (T & { characters: string[]; paths: Record<string, string> })[] {
  return items.map((it) => {
    const ls = links.get(it.id) ?? [];
    return { ...it, characters: ls.map((l) => l.character), paths: Object.fromEntries(ls.map((l) => [l.character, l.path])) };
  });
}

export type AccountCharacter = { id: string; default_outfit_id: string | null };

/** The account's character — its id and its default outfit — or null (not a UUID, not one of the account's). */
export async function readAccountCharacter(admin: SupabaseClient, accountId: string, characterId: unknown): Promise<AccountCharacter | null> {
  const id = readId(characterId);
  if (!id) return null;
  const { data, error } = await admin.from("characters").select("id, default_outfit_id").eq("id", id).eq("user_id", accountId).maybeSingle();
  if (error) throw new Error(`characters read: ${error.message}`);
  if (!data) return null;
  const row = data as Obj;
  return { id: String(row.id), default_outfit_id: typeof row.default_outfit_id === "string" ? row.default_outfit_id : null };
}

/** A character's folder among items that carry their links: the ones linked to her + her default outfit (always counted as
 *  linked — at "clean" when it has no link), in the list's own order. LB5: `path` given → only the ones at that path of hers or
 *  under it ("clean" = Clean and every folder under it; "clean/gym" = that one); absent → every one of hers (LB3's answer). */
export function characterFolderItems<T extends Pick<WardrobeItem, "id" | "characters" | "paths">>(items: readonly T[], c: AccountCharacter, path?: string): T[] {
  return items.filter((it) => {
    const linked = (it.characters ?? []).includes(c.id);
    const at = linked ? (it.paths?.[c.id] ?? LINK_DEFAULT_PATH) : !!c.default_outfit_id && it.id === c.default_outfit_id ? "clean" : null;
    return at !== null && (path === undefined || isLinkPathIn(at, path));
  });
}

/** GET /api/wardrobe: the items with their links (one read of the table); `characterId` given → that character's folder only
 *  (LB5: at `path` and under it when given — a path already in its stored form). null = the character is not the account's
 *  (the route's 404). */
export async function linkedList<T extends WardrobeItem>(
  admin: SupabaseClient,
  accountId: string,
  items: readonly T[],
  characterId?: string | null,
  path?: string,
): Promise<(T & { characters: string[]; paths: Record<string, string> })[] | null> {
  const [links, character] = await Promise.all([
    readAccountLinks(admin, accountId),
    characterId === undefined || characterId === null ? Promise.resolve(null) : readAccountCharacter(admin, accountId, characterId),
  ]);
  const all = withLinks(items, links);
  if (characterId === undefined || characterId === null) return all;
  return character ? characterFolderItems(all, character, path) : null;
}

export type LinkWrite = { itemIds: string[]; characterId: string; on: boolean; path: string };

/** POST /api/wardrobe/links' body → the write (the ids lowercased, each once; LB5: the path in its stored form, "raw" when
 *  absent), or the refusal: 400 with words for a body that is not one; 404 for a character / picture id that is not a UUID
 *  (the words of the routes that own them). */
export function readLinkBody(raw: unknown): { ok: LinkWrite } | { error: string; status: 400 | 404 } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: LINK_NO_BODY, status: 400 };
  const b = raw as Obj;
  if (!Array.isArray(b.item_ids) || b.item_ids.length === 0 || b.item_ids.length > LINK_IDS_MAX) return { error: LINK_BAD_IDS, status: 400 };
  if (typeof b.on !== "boolean") return { error: LINK_BAD_ON, status: 400 };
  const path = b.path === undefined || b.path === null ? LINK_DEFAULT_PATH : normalizeLinkPath(b.path);
  if (!path) return { error: LINK_BAD_PATH, status: 400 };
  const ids = b.item_ids.map(readId);
  if (ids.some((x) => x === null)) return { error: ITEM_NOT_FOUND, status: 404 };
  const characterId = readId(b.character_id);
  if (!characterId) return { error: CHARACTER_NOT_FOUND, status: 404 };
  return { ok: { itemIds: [...new Set(ids as string[])], characterId, on: b.on, path } };
}

/** The asked pictures' links as they stand now (tolerant of the path column missing — every link "raw"). */
async function linksOf(admin: SupabaseClient, accountId: string, ids: readonly string[]): Promise<Map<string, LinkRef[]>> {
  let withPath = true;
  for (;;) {
    const now = new Map<string, LinkRef[]>();
    let again = false;
    for (const part of chunks(ids, IDS_PER_READ)) {
      const { data, error } = await admin
        .from(LINKS_TABLE)
        .select(withPath ? LINK_COLS_PATH : LINK_COLS)
        .eq("user_id", accountId)
        .in("item_id", part)
        .order("added_at", { ascending: true })
        .order("character_id", { ascending: true });
      if (error) {
        if (withPath && isMissingPathColumn(error)) {
          withPath = false;
          again = true;
          break;
        }
        throw writeError("read", error);
      }
      collect((data ?? []) as unknown as Obj[], now);
    }
    if (!again) return now;
  }
}

/** Link / unlink (see the header). → { items } every asked picture's links after the write, or { notFound } (the words of
 *  the 404: the character, or a picture, is not the account's — nothing is written then). Throws LinksNotSetUp while the
 *  table is missing, PathsNotSetUp for a path other than "raw" while the path column is missing; any other database error
 *  throws with its words. `actorId` = the person (added_by — LB5: the person who put it in THIS folder of hers). */
export async function writeCharacterLinks(
  admin: SupabaseClient,
  accountId: string,
  actorId: string | null,
  w: LinkWrite,
): Promise<{ items: WardrobeItemLinks[] } | { notFound: string }> {
  const character = await readAccountCharacter(admin, accountId, w.characterId);
  if (!character) return { notFound: CHARACTER_NOT_FOUND };
  const ids = [...new Set(w.itemIds.map((x) => x.toLowerCase()))];
  // every picture must be the account's — any other → nothing written
  const mine = new Set<string>();
  for (const part of chunks(ids, IDS_PER_READ)) {
    const { data, error } = await admin.from("wardrobe_items").select("id").eq("user_id", accountId).in("id", part);
    if (error) throw new Error(`wardrobe_items read: ${error.message}`);
    for (const r of (data ?? []) as Obj[]) if (typeof r.id === "string") mine.add(r.id.toLowerCase());
  }
  if (ids.some((id) => !mine.has(id))) return { notFound: ITEM_NOT_FOUND };

  if (w.on) {
    const path = normalizeLinkPath(w.path) ?? LINK_DEFAULT_PATH;
    const rows = ids.map((id) => ({ item_id: id, character_id: character.id, user_id: accountId, added_by: actorId, path }));
    for (const part of chunks(rows, ROWS_PER_WRITE)) {
      // LB5: a link already there MOVES to the path (on conflict update — the key stays (item, character))
      const { error } = await admin.from(LINKS_TABLE).upsert(part, { onConflict: "item_id,character_id" });
      if (!error) continue;
      if (!isMissingPathColumn(error)) throw writeError("write", error);
      // before phase-cc: "raw" is where every link sits — written as LB3 wrote it; any other folder of hers is refused in words
      if (path !== LINK_DEFAULT_PATH) throw new PathsNotSetUp();
      const plain = part.map((r) => ({ item_id: r.item_id, character_id: r.character_id, user_id: r.user_id, added_by: r.added_by }));
      const { error: e2 } = await admin.from(LINKS_TABLE).upsert(plain, { onConflict: "item_id,character_id", ignoreDuplicates: true });
      if (e2) throw writeError("write", e2);
    }
  } else {
    for (const part of chunks(ids, IDS_PER_READ)) {
      const { error } = await admin.from(LINKS_TABLE).delete().eq("user_id", accountId).eq("character_id", character.id).in("item_id", part);
      if (error) throw writeError("delete", error);
    }
  }

  // the answer: each asked picture's links as they stand now
  const now = await linksOf(admin, accountId, ids);
  return {
    items: ids.map((id) => {
      const ls = now.get(id) ?? [];
      return { id, characters: ls.map((l) => l.character), paths: Object.fromEntries(ls.map((l) => [l.character, l.path])) };
    }),
  };
}

// ── LB5: her folders that hold nothing yet — wardrobe_folders rows "character:<id>/raw|clean/<names>" ────────────────────────

/** A character's folder path from a body → { id, path } (the id lowercased; the path a folder UNDER her Raw / Clean) — her row
 *  and Raw / Clean themselves (they need no row, they are never deleted) and anything else → null. */
export function readCharacterSubfolder(raw: unknown): { id: string; path: string } | null {
  const c = readCharacterFolder(typeof raw === "string" ? raw : null);
  const id = c ? readId(c.id) : null;
  return c && id && !c.root && c.path.includes("/") ? { id, path: c.path } : null;
}

/** POST /api/wardrobe { createFolder: { path: "character:<id>/clean/<name>" } }: the row (kept when it exists), made_by 'user'.
 *  → { folder }, { notFound } (the character is not the account's — the route's 404), or { error } (400: not a folder under
 *  her Raw / Clean). Any member of the account. */
export async function createCharacterFolder(
  admin: SupabaseClient,
  accountId: string,
  raw: unknown,
): Promise<{ folder: WardrobeFolderRow } | { notFound: string } | { error: string }> {
  const f = readCharacterSubfolder(raw);
  if (!f) return { error: CHARACTER_FOLDER_BAD };
  const character = await readAccountCharacter(admin, accountId, f.id);
  if (!character) return { notFound: CHARACTER_NOT_FOUND };
  const path = characterFolderPath(character.id, f.path);
  const { error } = await admin.from("wardrobe_folders").upsert({ user_id: accountId, path, made_by: "user" }, { onConflict: "user_id,path", ignoreDuplicates: true });
  if (error) throw new Error(`wardrobe_folders write: ${error.message}`);
  const { data, error: e2 } = await admin.from("wardrobe_folders").select("path, made_by, created_at").eq("user_id", accountId).eq("path", path).maybeSingle();
  if (e2) throw new Error(`wardrobe_folders read: ${e2.message}`);
  const r = (data ?? {}) as Obj;
  return { folder: { path, made_by: r.made_by === "agent" ? "agent" : "user", created_at: String(r.created_at ?? new Date().toISOString()) } };
}

/** Her links' paths (paged) — tolerant of the path column missing (every link at "raw": none sits under a folder then). */
async function herLinkPaths(admin: SupabaseClient, accountId: string, characterId: string): Promise<string[]> {
  const out: string[] = [];
  for (let page = 0; page < 200; page++) {
    const from = page * PAGE;
    const { data, error } = await admin
      .from(LINKS_TABLE)
      .select("item_id, path")
      .eq("user_id", accountId)
      .eq("character_id", characterId)
      .order("item_id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) {
      if (isMissingLinksTable(error) || isMissingPathColumn(error)) return [];
      throw new Error(`${LINKS_TABLE} read: ${error.message}`);
    }
    const rows = (data ?? []) as unknown as Obj[];
    for (const r of rows) out.push(normalizeLinkPath(r.path) ?? LINK_DEFAULT_PATH);
    if (rows.length < PAGE) break;
  }
  return out;
}

/** DELETE /api/wardrobe { folder: "character:<id>/clean/<name>" } (LB4's rule for her folders): her row, Raw and Clean and any
 *  "character:" path that is not one of her folders → 400 FOLDER_FIXED; another account's character → 404; a link of hers at
 *  that path or under it → 409 FOLDER_NOT_EMPTY (nothing changes); else the wardrobe_folders rows for the path and every path
 *  under it go, each by its exact path → { removed }. Rows only — no picture, no link, no file. */
export async function deleteCharacterFolder(
  admin: SupabaseClient,
  accountId: string,
  raw: unknown,
): Promise<{ removed: number } | { error: string; status: 400 | 404 | 409 }> {
  const f = readCharacterSubfolder(typeof raw === "string" ? normalizeFolder(raw) : null);
  if (!f) return { error: FOLDER_FIXED, status: 400 };
  const character = await readAccountCharacter(admin, accountId, f.id);
  if (!character) return { error: CHARACTER_NOT_FOUND, status: 404 };
  if ((await herLinkPaths(admin, accountId, character.id)).some((p) => isLinkPathIn(p, f.path))) return { error: FOLDER_NOT_EMPTY, status: 409 };
  const path = characterFolderPath(character.id, f.path);
  const rows: string[] = [];
  for (let page = 0; page < 50; page++) {
    const from = page * PAGE;
    const { data, error } = await admin.from("wardrobe_folders").select("path").eq("user_id", accountId).order("path", { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(`wardrobe_folders read: ${error.message}`);
    const got = (data ?? []) as Obj[];
    for (const r of got) {
      const p = typeof r.path === "string" ? r.path : "";
      const n = normalizeFolder(p) ?? p;
      if (n === path || n.startsWith(`${path}/`)) rows.push(p);
    }
    if (got.length < PAGE) break;
  }
  let removed = 0;
  for (const p of rows) {
    const { data, error } = await admin.from("wardrobe_folders").delete().eq("user_id", accountId).eq("path", p).select("path");
    if (error) throw new Error(`wardrobe_folders delete: ${error.message}`);
    removed += data?.length ?? 0;
  }
  return { removed };
}
