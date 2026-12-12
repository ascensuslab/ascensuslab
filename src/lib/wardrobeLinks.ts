// The Library's character folders (docs/LIBRARY.md). SERVER ONLY (the service-role client; kept free of next/* so a
// golden drives it offline). The client-safe shapes and the fetcher live in src/lib/wardrobe.ts.
//
// wardrobe_character_items { item_id, character_id, user_id (the account), added_by (the person), added_at, path } — one
// row per (picture, character) link; service role only (RLS on, no policies); a picture or a character removed → its
// links go. A link is a row BESIDE the picture: the picture's own folder and kind never change. A character's ★ default
// outfit is in her folder without a row — read live, never copied.
//
// A link's `path` is the folder of hers it sits in: "raw" (what is added; the default), "clean" (what her character page
// shows), or a folder under either ("clean/gym girl"); DB check ^(raw|clean)(/[^/]+)*$. The key stays (item_id,
// character_id): a picture sits in ONE of her folders, and a link written to another path MOVES.
// Missing migrations: the table missing → reads see no links, writes throw LinksNotSetUp (503); the path column missing →
// reads see every link at "raw", a write to "raw" works without the column, any other path throws PathsNotSetUp (503).
// Her EMPTY folders are wardrobe_folders rows "character:<id>/raw|clean/<names>" (createCharacterFolder /
// deleteCharacterFolder — only while NO link of hers sits at that path or under it).

import type { SupabaseClient } from "@supabase/supabase-js";
import { keepInTrash } from "@/lib/trash/store";
import { linksTrashLabel } from "@/lib/trash/model";
import {
  FOLDER_FIXED,
  FOLDER_NOT_EMPTY,
  LINK_DEFAULT_PATH,
  LINK_IDS_MAX,
  LINKS_NOT_SET_UP,
  PATHS_NOT_SET_UP,
  characterFolderPath,
  isInLinkView,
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
/** a link's path that is not one (the body's `path`, the GET's `&path=`) */
export const LINK_BAD_PATH = "path must be raw or clean, then folder names (\"clean/gym\").";
/** a character's folder to make that is not one: Raw / Clean and one or more names under it */
export const CHARACTER_FOLDER_BAD = "A character's folder is Raw or Clean and a name under it.";

/** the columns a links read asks for (with the path; without it when the column is missing) — typed as plain strings: a
 *  conditional select string defeats supabase-js' select parser */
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

/** wardrobe_character_items is missing: Postgres 42P01, PostgREST PGRST205 / their words */
export function isMissingLinksTable(e: DbError): boolean {
  if (!e) return false;
  if (e.code === "42P01" || e.code === "PGRST205") return true;
  return /relation .*wardrobe_character_items.* does not exist|could not find the table .*wardrobe_character_items/i.test(e.message ?? "");
}

/** the links' `path` column is missing: Postgres 42703 (a read), PostgREST PGRST204 (a write) — naming the column */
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
/** a link write to a path other than "raw" while the path column is missing — the route's 503 with these words. */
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

/** one link of a picture — the character and the folder of hers it sits in */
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

/** The account's links in ONE read (paged by 1 000): item id → its links, in the order linked. The table missing → an
 *  empty map; the path column missing → read again without it (every link "raw"). Any other database error throws. */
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

/** Every item with `characters` (the ids of the characters it is linked to; [] = none) and `paths` (character id → the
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

export type AccountCharacter = { id: string; name: string; default_outfit_id: string | null };

/** The account's character — its id and its default outfit — or null (not a UUID, not one of the account's). */
export async function readAccountCharacter(admin: SupabaseClient, accountId: string, characterId: unknown): Promise<AccountCharacter | null> {
  const id = readId(characterId);
  if (!id) return null;
  const { data, error } = await admin.from("characters").select("id, name, default_outfit_id").eq("id", id).eq("user_id", accountId).maybeSingle();
  if (error) throw new Error(`characters read: ${error.message}`);
  if (!data) return null;
  const row = data as Obj;
  return { id: String(row.id), name: typeof row.name === "string" ? row.name : "", default_outfit_id: typeof row.default_outfit_id === "string" ? row.default_outfit_id : null };
}

/** A character's folder among items that carry their links: the ones linked to her + her default outfit (always counted
 *  as linked — at "clean" when it has no link), in the list's own order. `path` given → only the ones at that path of
 *  hers or under it ("clean" = Clean and every folder under it); absent → every one of hers. */
export function characterFolderItems<T extends Pick<WardrobeItem, "id" | "characters" | "paths">>(items: readonly T[], c: AccountCharacter, path?: string): T[] {
  return items.filter((it) => {
    const linked = (it.characters ?? []).includes(c.id);
    const at = linked ? (it.paths?.[c.id] ?? LINK_DEFAULT_PATH) : !!c.default_outfit_id && it.id === c.default_outfit_id ? "clean" : null;
    // RD1: her Raw's Done folder stays out of the Raw view (isInLinkView)
    return at !== null && (path === undefined || isInLinkView(at, path));
  });
}

/** the reads a list's links need: the account's links (one read of the table) and, when one is asked, the character
 *  (null = not the account's). SP-W5 10: started on their own, so the Library's read sends them with its other reads. */
export type ListLinkReads = { links: Map<string, LinkRef[]>; character: AccountCharacter | null };
export async function readListLinks(admin: SupabaseClient, accountId: string, characterId?: string | null): Promise<ListLinkReads> {
  const [links, character] = await Promise.all([
    readAccountLinks(admin, accountId),
    characterId === undefined || characterId === null ? Promise.resolve(null) : readAccountCharacter(admin, accountId, characterId),
  ]);
  return { links, character };
}

/** the items with their links, from reads already made; `characterId` given → that character's folder only (at `path`
 *  and under it when given — a path already in its stored form). null = the character is not the account's. Pure. */
export function linkedOf<T extends WardrobeItem>(
  items: readonly T[],
  reads: ListLinkReads,
  characterId?: string | null,
  path?: string,
): (T & { characters: string[]; paths: Record<string, string> })[] | null {
  const all = withLinks(items, reads.links);
  if (characterId === undefined || characterId === null) return all;
  return reads.character ? characterFolderItems(all, reads.character, path) : null;
}

/** GET /api/wardrobe: the items with their links (one read of the table); `characterId` given → that character's folder
 *  only (at `path` and under it when given — a path already in its stored form). null = the character is not the
 *  account's (the route's 404). */
export async function linkedList<T extends WardrobeItem>(
  admin: SupabaseClient,
  accountId: string,
  items: readonly T[],
  characterId?: string | null,
  path?: string,
): Promise<(T & { characters: string[]; paths: Record<string, string> })[] | null> {
  return linkedOf(items, await readListLinks(admin, accountId, characterId), characterId, path);
}

export type LinkWrite = { itemIds: string[]; characterId: string; on: boolean; path: string };

/** POST /api/wardrobe/links' body → the write (the ids lowercased, each once; the path in its stored form, "raw" when
 *  absent), or the refusal: 400 with words for a body that is not one; 404 for a character / picture id that is not a
 *  UUID. */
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

/** The asked pictures' links as they stand now (tolerant of the path column missing — every link "raw"). RD1: exported —
 *  the Studio's Save to Library reads where its raws sit before moving them to Done. */
export async function linksOf(admin: SupabaseClient, accountId: string, ids: readonly string[]): Promise<Map<string, LinkRef[]>> {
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

/** An unlink's rows, kept in the Trash as one row ("3 pictures removed from Anna"; the first picture shows) before they go. */
async function trashLinks(admin: SupabaseClient, accountId: string, character: AccountCharacter, ids: readonly string[]): Promise<void> {
  const rows: Record<string, unknown>[] = [];
  for (const part of chunks(ids, IDS_PER_READ)) {
    const { data, error } = await admin.from(LINKS_TABLE).select("*").eq("user_id", accountId).eq("character_id", character.id).in("item_id", part);
    if (error) throw writeError("read", error);
    rows.push(...((data ?? []) as Record<string, unknown>[]));
  }
  if (!rows.length) return;
  const { data: first } = await admin.from("wardrobe_items").select("url, name").eq("id", String(rows[0].item_id)).maybeSingle();
  const n = rows.length;
  const pic = first as { url?: string; name?: string | null } | null;
  // RD5a: one picture → its name (« grey-hoodie · removed from Anna »), so the Trash's text list says which one
  await keepInTrash(admin, accountId, "library_links", rows, {
    label: linksTrashLabel(n, pic?.name ?? null, character.name),
    thumb: pic?.url ?? null,
  });
}

/** Link / unlink. → { items } every asked picture's links after the write, or { notFound } (the character, or a picture,
 *  is not the account's — nothing is written then). Throws LinksNotSetUp while the table is missing, PathsNotSetUp for a
 *  path other than "raw" while the path column is missing; any other database error throws with its words. `actorId` =
 *  the person (added_by — the person who put it in THIS folder of hers). */
export async function writeCharacterLinks(
  admin: SupabaseClient,
  accountId: string,
  actorId: string | null,
  w: LinkWrite,
): Promise<{ items: WardrobeItemLinks[] } | { notFound: string }> {
  const ids = [...new Set(w.itemIds.map((x) => x.toLowerCase()))];
  // the character and the pictures read at once (RD1c — one round trip, not two); both checked before anything is written
  const [character, mineRead] = await Promise.all([
    readAccountCharacter(admin, accountId, w.characterId),
    Promise.all(chunks(ids, IDS_PER_READ).map((part) => admin.from("wardrobe_items").select("id").eq("user_id", accountId).in("id", part))),
  ]);
  if (!character) return { notFound: CHARACTER_NOT_FOUND };
  // every picture must be the account's — any other → nothing written
  const mine = new Set<string>();
  for (const { data, error } of mineRead) {
    if (error) throw new Error(`wardrobe_items read: ${error.message}`);
    for (const r of (data ?? []) as Obj[]) if (typeof r.id === "string") mine.add(r.id.toLowerCase());
  }
  if (ids.some((id) => !mine.has(id))) return { notFound: ITEM_NOT_FOUND };

  // RD1p: a link write never drops the account's outfit index (wardrobePairsCache.ts): it holds the pairs only, which a
  // link never changes; the statuses and the unlinked pictures are read fresh by their readers
  if (w.on) {
    const path = normalizeLinkPath(w.path) ?? LINK_DEFAULT_PATH;
    const rows = ids.map((id) => ({ item_id: id, character_id: character.id, user_id: accountId, added_by: actorId, path }));
    for (const part of chunks(rows, ROWS_PER_WRITE)) {
      // a link already there MOVES to the path (on conflict update — the key stays (item, character))
      const { error } = await admin.from(LINKS_TABLE).upsert(part, { onConflict: "item_id,character_id" });
      if (!error) continue;
      if (!isMissingPathColumn(error)) throw writeError("write", error);
      // no path column: "raw" is where every link sits — written without the column; any other folder is refused in words
      if (path !== LINK_DEFAULT_PATH) throw new PathsNotSetUp();
      const plain = part.map((r) => ({ item_id: r.item_id, character_id: r.character_id, user_id: r.user_id, added_by: r.added_by }));
      const { error: e2 } = await admin.from(LINKS_TABLE).upsert(plain, { onConflict: "item_id,character_id", ignoreDuplicates: true });
      if (e2) throw writeError("write", e2);
    }
  } else {
    // the links go to the Trash first (restorable until an owner deletes it for good — docs/TRASH.md), then they are deleted
    await trashLinks(admin, accountId, character, ids);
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

/** RD1p: one revert group of an assign's Undo — these pictures' links to `character` go back to `from` (null: removed)
 *  ONLY where they still sit at `to` (what the assign wrote). */
export type LinkRevert = { character: string; to: string; from: string | null; ids: string[] };

/** RD1p (the audit): the INTERNAL revert path of an assign's Undo — compare-and-set per link, in the database itself (the
 *  update / delete is filtered on `path = to`, so a link changed since the assign is left as it is), scoped to the
 *  account. A link removed here is NOT kept in the Trash (no `library_links` row: an Undo is no unlink, and it must not
 *  show in All outfits' "lost its last link"). → the (picture|model) keys reverted ("<id>|<character>", lowercased).
 *  Throws PathsNotSetUp while the path column is missing; any other database error throws with its words. */
export async function casRevertLinks(admin: SupabaseClient, accountId: string, groups: readonly LinkRevert[]): Promise<Set<string>> {
  const done = new Set<string>();
  for (const g of groups) {
    const character = readId(g.character);
    const to = normalizeLinkPath(g.to);
    const from = g.from === null ? null : normalizeLinkPath(g.from);
    if (!character || !to || (g.from !== null && !from)) continue;
    const ids = [...new Set(g.ids.map(readId).filter((x): x is string => !!x))];
    for (const part of chunks(ids, IDS_PER_READ)) {
      const base = from === null ? admin.from(LINKS_TABLE).delete() : admin.from(LINKS_TABLE).update({ path: from });
      const { data, error } = await base.eq("user_id", accountId).eq("character_id", character).in("item_id", part).eq("path", to).select("item_id");
      if (error) {
        if (isMissingPathColumn(error)) throw new PathsNotSetUp();
        throw writeError(from === null ? "delete" : "write", error);
      }
      for (const r of (data ?? []) as Obj[]) if (typeof r.item_id === "string") done.add(`${r.item_id.toLowerCase()}|${character}`);
    }
  }
  return done;
}

// ── her folders that hold nothing yet — wardrobe_folders rows "character:<id>/raw|clean/<names>" ──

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

/** DELETE /api/wardrobe { folder: "character:<id>/clean/<name>" }: her row, Raw and Clean and any "character:" path that
 *  is not one of her folders → 400 FOLDER_FIXED; another account's character → 404; a link of hers at that path or under
 *  it → 409 FOLDER_NOT_EMPTY (nothing changes); else the wardrobe_folders rows for the path and every path under it go,
 *  each by its exact path → { removed }. Rows only — no picture, no link, no file. */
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
