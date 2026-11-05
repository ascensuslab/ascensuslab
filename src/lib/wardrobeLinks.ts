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

import type { SupabaseClient } from "@supabase/supabase-js";
import { LINK_IDS_MAX, LINKS_NOT_SET_UP, type WardrobeItem, type WardrobeItemLinks } from "@/lib/wardrobe";

export const LINKS_TABLE = "wardrobe_character_items";
/** = /api/characters' words for a character that is not the account's */
export const CHARACTER_NOT_FOUND = "character not found";
/** = /api/wardrobe's words for a picture that is not the account's */
export const ITEM_NOT_FOUND = "wardrobe item not found";
export const LINK_NO_BODY = "The request has no pictures.";
export const LINK_BAD_IDS = `item_ids must list 1 to ${LINK_IDS_MAX} picture ids.`;
export const LINK_BAD_ON = "on must be true (link) or false (unlink).";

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

/** A link write while the table is missing — POST /api/wardrobe/links answers it as a 503 with these words. */
export class LinksNotSetUp extends Error {
  constructor() {
    super(LINKS_NOT_SET_UP);
  }
}
const writeError = (what: string, e: NonNullable<DbError>): Error =>
  isMissingLinksTable(e) ? new LinksNotSetUp() : new Error(`${LINKS_TABLE} ${what}: ${e.message ?? "failed"}`);

const chunks = <T,>(xs: readonly T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
};

/** Rows → item id → character ids (each once, in the rows' order). */
function collect(rows: readonly Obj[], into: Map<string, string[]>): void {
  for (const r of rows) {
    if (typeof r.item_id !== "string" || typeof r.character_id !== "string") continue;
    const list = into.get(r.item_id) ?? [];
    if (!list.includes(r.character_id)) list.push(r.character_id);
    into.set(r.item_id, list);
  }
}

/** The account's links in ONE read (paged by 1 000): item id → its character ids, in the order linked. The table missing →
 *  an empty map (the links read as none until phase-ca runs). Any other database error throws (the route answers 500). */
export async function readAccountLinks(admin: SupabaseClient, accountId: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (let page = 0; page < 200; page++) {
    const from = page * PAGE;
    const { data, error } = await admin
      .from(LINKS_TABLE)
      .select("item_id, character_id")
      .eq("user_id", accountId)
      .order("added_at", { ascending: true })
      .order("item_id", { ascending: true })
      .order("character_id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) {
      if (isMissingLinksTable(error)) return new Map();
      throw new Error(`${LINKS_TABLE} read: ${error.message}`);
    }
    const rows = (data ?? []) as Obj[];
    collect(rows, out);
    if (rows.length < PAGE) break;
  }
  return out;
}

/** Every item with `characters`: the ids of the characters it is linked to ([] = none). */
export function withLinks<T extends WardrobeItem>(items: readonly T[], links: ReadonlyMap<string, readonly string[]>): (T & { characters: string[] })[] {
  return items.map((it) => ({ ...it, characters: [...(links.get(it.id) ?? [])] }));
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

/** A character's folder among items that carry their links: the ones linked to her + her default outfit (always counted
 *  as linked), in the list's own order. */
export function characterFolderItems<T extends Pick<WardrobeItem, "id" | "characters">>(items: readonly T[], c: AccountCharacter): T[] {
  return items.filter((it) => (it.characters ?? []).includes(c.id) || (!!c.default_outfit_id && it.id === c.default_outfit_id));
}

/** GET /api/wardrobe: the items with their links (one read of the table); `characterId` given → that character's folder
 *  only. null = the character is not the account's (the route's 404). */
export async function linkedList<T extends WardrobeItem>(
  admin: SupabaseClient,
  accountId: string,
  items: readonly T[],
  characterId?: string | null,
): Promise<(T & { characters: string[] })[] | null> {
  const [links, character] = await Promise.all([
    readAccountLinks(admin, accountId),
    characterId === undefined || characterId === null ? Promise.resolve(null) : readAccountCharacter(admin, accountId, characterId),
  ]);
  const all = withLinks(items, links);
  if (characterId === undefined || characterId === null) return all;
  return character ? characterFolderItems(all, character) : null;
}

export type LinkWrite = { itemIds: string[]; characterId: string; on: boolean };

/** POST /api/wardrobe/links' body → the write (the ids lowercased, each once), or the refusal: 400 with words for a body
 *  that is not one; 404 for a character / picture id that is not a UUID (the words of the routes that own them). */
export function readLinkBody(raw: unknown): { ok: LinkWrite } | { error: string; status: 400 | 404 } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: LINK_NO_BODY, status: 400 };
  const b = raw as Obj;
  if (!Array.isArray(b.item_ids) || b.item_ids.length === 0 || b.item_ids.length > LINK_IDS_MAX) return { error: LINK_BAD_IDS, status: 400 };
  if (typeof b.on !== "boolean") return { error: LINK_BAD_ON, status: 400 };
  const ids = b.item_ids.map(readId);
  if (ids.some((x) => x === null)) return { error: ITEM_NOT_FOUND, status: 404 };
  const characterId = readId(b.character_id);
  if (!characterId) return { error: CHARACTER_NOT_FOUND, status: 404 };
  return { ok: { itemIds: [...new Set(ids as string[])], characterId, on: b.on } };
}

/** Link / unlink (see the header). → { items } every asked picture's links after the write, or { notFound } (the words of
 *  the 404: the character, or a picture, is not the account's — nothing is written then). Throws LinksNotSetUp while the
 *  table is missing; any other database error throws with its words. `actorId` = the person (added_by). */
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
    const rows = ids.map((id) => ({ item_id: id, character_id: character.id, user_id: accountId, added_by: actorId }));
    for (const part of chunks(rows, ROWS_PER_WRITE)) {
      const { error } = await admin.from(LINKS_TABLE).upsert(part, { onConflict: "item_id,character_id", ignoreDuplicates: true });
      if (error) throw writeError("write", error);
    }
  } else {
    for (const part of chunks(ids, IDS_PER_READ)) {
      const { error } = await admin.from(LINKS_TABLE).delete().eq("user_id", accountId).eq("character_id", character.id).in("item_id", part);
      if (error) throw writeError("delete", error);
    }
  }

  // the answer: each asked picture's links as they stand now
  const now = new Map<string, string[]>();
  for (const part of chunks(ids, IDS_PER_READ)) {
    const { data, error } = await admin
      .from(LINKS_TABLE)
      .select("item_id, character_id")
      .eq("user_id", accountId)
      .in("item_id", part)
      .order("added_at", { ascending: true })
      .order("character_id", { ascending: true });
    if (error) throw writeError("read", error);
    collect((data ?? []) as Obj[], now);
  }
  return { items: ids.map((id) => ({ id, characters: now.get(id) ?? [] })) };
}
