// The wardrobe library — SERVER ONLY reads on the service-role client, always scoped by user_id
// (wardrobe_items has only a select-own RLS policy): getWardrobeItemForUser (how /api/wardrobe,
// /api/characters checks an id it was given), listWardrobeForUser,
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
// route's answers are unchanged; a DELETE removes the ROW only — the R2 file stays. LB4 (2026-11-05): deleteWardrobeFolder —
// an EMPTY folder's wardrobe_folders rows (its own and those under it); a folder with a picture in it or under it is refused.
//
// LABELS (2026-10-03, supabase/phase-al-wardrobe-labels.sql; docs/MCP.md "Wardrobe labels"): every read returns
// `labels` (the agent's JSON description, {} = unlabelled) and `tags` (flat lowercase) through toWardrobeItem
// (absent → {} / []). setWardrobeLabels writes them (mode set | merge; readWardrobeLabels is the pure check +
// merge both MCP tools run first). listWardrobeForUser's optional filters: tags (ALL) / anyTags / category /
// quality / labelFolder / season in SQL (tags @> / &&, labels @> {…} — the GIN indexes); color / setting /
// unlabelled in memory (a substring of any element: "blue" finds "dark blue").
//
// LB5 (2026-11-06 — docs/LIBRARY.md "Flat (LB5)"): a character's folders ("character:<id>/…") are never a PICTURE's folder and
// never a folder the MCP renames — readWardrobeFolder refuses one as a picture's folder, readRenameFolder refuses one with
// FOLDER_FIXED, deleteWardrobeFolder leaves them to wardrobeLinks.deleteCharacterFolder (the route sends them there), and
// listWardrobeFolders hides their wardrobe_folders rows unless asked (`{ characters: true }` — the Library's GET): the MCP's
// list_wardrobe never sees them. readUploaders: who put each picture in (uploaded_by) for the Library's "Added by" line — its own
// read, tolerant of the column missing (before phase-by: none), so no other reader of WARDROBE_COLS ever depends on it.

import { pictureProblem, probePicture, type PictureFacts } from "@/lib/picturePreflight";
import { DERIVED_MODEL, descriptionOfLabels } from "@/lib/wardrobeDescribe";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  FOLDER_FIXED,
  FOLDER_NOT_EMPTY,
  WARDROBE_FOLDER_ERROR,
  WARDROBE_FOLDER_MAX,
  canDeleteFolder,
  isCharacterPath,
  isWardrobeKind,
  normalizeFolder,
  topKindOf,
  type WardrobeFolderRow,
  type WardrobeItem,
  type WardrobeKind,
} from "@/lib/wardrobe";

export const WARDROBE_MIGRATION = "run supabase/phase-ad-wardrobe.sql";
/** the kind check before phase-aj still takes only outfit / background */
export const WARDROBE_MISC_MIGRATION = "run supabase/phase-aj-wardrobe-misc.sql";
/** labels / tags / labelled_at (2026-10-03) */
export const WARDROBE_LABELS_MIGRATION = "run supabase/phase-al-wardrobe-labels.sql";
/** relation missing (Postgres / PostgREST), column missing (Postgres / PostgREST) */
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
/** check_violation — on the kind check (phase-ad named it inline: <table>_<column>_check) */
const CHECK_VIOLATION = "23514";
const KIND_CHECK = "wardrobe_items_kind_check";

/** The columns of the WardrobeItem type. */
/** phase-bb (2026-10-14): + description, description_model (the sheets' outfit name — wardrobeDescribe.ts displayNameOf) */
export const WARDROBE_COLS = "id, user_id, kind, folder, url, name, width, height, sort, created_at, labels, tags, made_by, description, description_model";
/** phase-ap: the Library's folders that exist without pictures */
export const LIBRARY_FOLDERS_MIGRATION = "run supabase/phase-ap-library-folders.sql";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** A wardrobe_items row → the WardrobeItem type, labels / tags read defensively (absent or malformed → {} / []). */
export function toWardrobeItem(row: unknown): WardrobeItem & { labels: Record<string, unknown>; tags: string[] } {
  const r = (isObj(row) ? row : {}) as Obj;
  return {
    ...(r as unknown as WardrobeItem),
    labels: isObj(r.labels) ? r.labels : {},
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === "string") : [],
    made_by: r.made_by === "agent" ? "agent" : "user",
  };
}

/** A database error the routes answer with a 500 (its message is what the user sees). */
export class WardrobeDbError extends Error {}
export function wardrobeDbError(error: { code?: string | null; message: string }): WardrobeDbError {
  if (MISSING.has(error.code ?? "")) {
    if (/made_by|wardrobe_folders/.test(error.message)) return new WardrobeDbError(LIBRARY_FOLDERS_MIGRATION);
    return new WardrobeDbError(/labels|tags|labelled_at/.test(error.message) ? WARDROBE_LABELS_MIGRATION : WARDROBE_MIGRATION);
  }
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
  return data ? toWardrobeItem(data) : null;
}

/** LB2 (2026-11-04): the user's item recorded for this exact URL (the oldest when there are several), or null — POST
 *  /api/wardrobe answers it instead of a second row (a reference picture used again files nothing twice). */
export async function findWardrobeItemByUrl(admin: SupabaseClient, userId: string, url: string): Promise<WardrobeItem | null> {
  const { data, error } = await admin
    .from("wardrobe_items")
    .select(WARDROBE_COLS)
    .eq("user_id", userId)
    .eq("url", url)
    .order("created_at", { ascending: true })
    .limit(1);
  if (error) throw wardrobeDbError(error);
  const row = Array.isArray(data) ? data[0] : null;
  return row ? toWardrobeItem(row) : null;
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

/** listWardrobeForUser's label filters (2026-10-03). Values are compared lowercased-trimmed; every filter given
 *  must hold. SQL: tags (ALL of them: tags @> …), anyTags (at least one: tags && …), category / quality /
 *  labelFolder (the label's own `folder` field, e.g. "gym" — NOT the library folder) / season (an element of
 *  labels.season) as one jsonb containment `labels @> {…}` (exact values). In memory: color / setting (a substring
 *  of any element of labels.colors / labels.settings) and unlabelled (labels = {}). */
export type WardrobeFilters = {
  tags?: readonly string[];
  anyTags?: readonly string[];
  category?: string;
  season?: string;
  setting?: string;
  color?: string;
  quality?: string;
  labelFolder?: string;
  unlabelled?: boolean;
};

/** A Postgres array literal with every element quoted — supabase-js joins an array with bare commas, so a tag
 *  holding a comma, a quote or a brace would break the filter. */
export const pgArray = (xs: readonly string[]): string => `{${xs.map((x) => `"${x.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;

const low = (v: string | undefined): string => (v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** The user's library — one kind, or all of them — ordered by kind, folder, sort, then the older first;
 *  narrowed by the label filters when given (see WardrobeFilters for which run in SQL). */
export async function listWardrobeForUser(
  admin: SupabaseClient,
  userId: string,
  kind?: WardrobeKind,
  filters: WardrobeFilters = {},
): Promise<WardrobeItem[]> {
  const all = normalizeTags(filters.tags ?? []);
  const any = normalizeTags(filters.anyTags ?? []);
  const contains: Obj = {};
  if (low(filters.category)) contains.category = low(filters.category);
  if (low(filters.quality)) contains.quality = low(filters.quality);
  if (low(filters.labelFolder)) contains.folder = low(filters.labelFolder);
  if (low(filters.season)) contains.season = [low(filters.season)];
  const rows = await drain<unknown>((from, to) => {
    let q = admin.from("wardrobe_items").select(WARDROBE_COLS).eq("user_id", userId);
    if (kind) q = q.eq("kind", kind);
    if (all.length) q = q.contains("tags", pgArray(all));
    if (any.length) q = q.overlaps("tags", pgArray(any));
    if (Object.keys(contains).length) q = q.contains("labels", contains);
    return q
      .order("kind", { ascending: true })
      .order("folder", { ascending: true })
      .order("sort", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
  });
  const color = low(filters.color);
  const setting = low(filters.setting);
  const inList = (v: unknown, needle: string) =>
    (Array.isArray(v) ? v : [v]).some((x) => typeof x === "string" && x.toLowerCase().includes(needle));
  return rows
    .map(toWardrobeItem)
    .filter(
      (i) =>
        (!color || inList(i.labels.colors, color)) &&
        (!setting || inList(i.labels.settings, setting)) &&
        (!filters.unlabelled || Object.keys(i.labels).length === 0),
    );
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
    out.push(...(data ?? []).map(toWardrobeItem));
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

/** A folder field: absent → undefined; null / "" → the top; else the stored form — or invalid. LB5: a character's folder
 *  ("character:…") is never a picture's folder (her folders are her links' paths) → invalid. */
export function readWardrobeFolder(v: unknown): { ok: true; folder?: string } | { ok: false } {
  if (v === undefined) return { ok: true };
  if (v === null) return { ok: true, folder: "" };
  const f = normalizeFolder(v);
  return f === null || isCharacterPath(f) ? { ok: false } : { ok: true, folder: f };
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
  const patch: { folder?: string; sort?: number; name?: string | null; kind?: WardrobeKind } = {};
  if (change.folder !== undefined && change.folder !== item.folder) {
    patch.folder = change.folder;
    // phase-ap (the Library, U5): the kinds are top-level folders — a picture moved under "outfits/…",
    // "backgrounds/…" or "props/…" takes that folder's kind (the old kind-scoped readers follow it); moved anywhere
    // else (a character's folder, an agent's) it keeps its kind
    const k = topKindOf(change.folder);
    if (k && k !== item.kind) patch.kind = k;
    // moved without a sort: last in its new folder
    if (change.sort === undefined) patch.sort = await nextWardrobeSort(admin, userId, patch.kind ?? item.kind, change.folder);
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
  return data ? toWardrobeItem(data) : null; // null: removed in between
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
  // LB5: a character's folders are her links' paths, never renamed as a picture folder
  if (isCharacterPath(from) || isCharacterPath(to)) return { error: FOLDER_FIXED };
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

/** A LIKE pattern for every path under `path` ("outfits/gym" → "outfits/gym/%"), its own % _ \ escaped. PostgREST reads a "*"
 *  in a like pattern as "%" too (it cannot be escaped): with one in the name the pattern matches MORE paths, never fewer. */
const likeUnder = (path: string): string => `${path.replace(/[\\%_]/g, (c) => `\\${c}`)}/%`;

/** LB4: does one of the account's pictures sit UNDER `path` (in a folder below it)? One row asked; a "*" in the name (likeUnder
 *  over-matches there) → every match read and compared exactly. */
async function picturesUnder(admin: SupabaseClient, userId: string, path: string): Promise<boolean> {
  const star = path.includes("*");
  const rows = await drain<unknown>(
    (from, to) =>
      admin
        .from("wardrobe_items")
        .select("folder")
        .eq("user_id", userId)
        .like("folder", likeUnder(path))
        .order("id", { ascending: true })
        .range(from, to),
    star ? 1000 : 1,
    star ? 50 : 1,
  );
  return rows.some((r) => isObj(r) && (normalizeFolder(r.folder) ?? String(r.folder)).startsWith(`${path}/`));
}

/** LB4 (2026-11-05 — docs/LIBRARY.md "Deleting a folder"; Daniel: "make sure i can delete a folder in the library, only if its
 *  empty tho"): delete one of the user's folders — only an EMPTY one. `raw` = the body's `folder`. Refused in words, nothing
 *  changed: not a folder path → 400 WARDROBE_FOLDER_ERROR; the top, a kind's top word, a character's virtual folder → 400
 *  FOLDER_FIXED (canDeleteFolder); a picture in it or under it (wardrobe_items, the service role) → 409 FOLDER_NOT_EMPTY. Else
 *  the wardrobe_folders rows for the path and for every path under it (all empty by that check) are deleted, each by its
 *  exact path → { removed } (rows; 0 = a folder that only ever existed as its pictures' paths — it is in no tree any more).
 *  Rows only: no picture, no file. */
export async function deleteWardrobeFolder(
  admin: SupabaseClient,
  userId: string,
  raw: unknown,
): Promise<{ removed: number } | { error: string; status: 400 | 409 }> {
  const path = normalizeFolder(raw);
  if (path === null) return { error: WARDROBE_FOLDER_ERROR, status: 400 };
  // LB5: a character's folder is wardrobeLinks.deleteCharacterFolder's (the route sends it there) — never deleted here
  if (!canDeleteFolder(path) || isCharacterPath(path)) return { error: FOLDER_FIXED, status: 400 };
  const [inIt, under] = await Promise.all([
    admin.from("wardrobe_items").select("id").eq("user_id", userId).eq("folder", path).limit(1),
    picturesUnder(admin, userId, path),
  ]);
  if (inIt.error) throw wardrobeDbError(inIt.error);
  if (inIt.data?.length || under) return { error: FOLDER_NOT_EMPTY, status: 409 };
  // the rows by their exact paths (never a LIKE delete: a "*" in a name would reach other folders' rows)
  const rows = (await listWardrobeFolders(admin, userId)).filter((r) => {
    const p = normalizeFolder(r.path) ?? r.path;
    return p === path || p.startsWith(`${path}/`);
  });
  let removed = 0;
  for (const r of rows) {
    const { data, error } = await admin.from("wardrobe_folders").delete().eq("user_id", userId).eq("path", r.path).select("path");
    if (error) throw wardrobeDbError(error);
    removed += data?.length ?? 0;
  }
  return { removed };
}

/** E3: a folder the AGENT puts a picture into (or moves one to) that did not exist — no picture in it or under it, no
 *  wardrobe_folders row — gets a row made_by 'agent' (the Library tree's sparkle). The three top words never get one; a
 *  folder that already exists is left as it is (never re-marked as the agent's). → true when a row was made. */
export async function ensureAgentFolder(admin: SupabaseClient, userId: string, path: string): Promise<boolean> {
  if (!path || (["outfits", "backgrounds", "props"] as readonly string[]).includes(path)) return false;
  const like = likeUnder(path);
  const [inIt, under, row] = await Promise.all([
    admin.from("wardrobe_items").select("id").eq("user_id", userId).eq("folder", path).limit(1),
    admin.from("wardrobe_items").select("id").eq("user_id", userId).like("folder", like).limit(1),
    admin.from("wardrobe_folders").select("path").eq("user_id", userId).eq("path", path).limit(1),
  ]);
  for (const r of [inIt, under, row]) if (r.error) throw wardrobeDbError(r.error);
  if (inIt.data?.length || under.data?.length || row.data?.length) return false;
  await createWardrobeFolder(admin, userId, path, "agent");
  return true;
}

// ── the Library upload's pre-flight (Hairline E3, 2026-10-12; src/lib/picturePreflight.ts) ───────────────────────────
/** A picture about to enter the Library (or a character's references): JPEG / PNG / WebP, ≥ 240 × 240 px — read from
 *  the file itself, never trusted from the caller. → its size, or the sentence refusing it (nothing is ever converted
 *  or upscaled). A file that could not be read at all → the sentence too (nothing is written on a guess). */
export async function checkLibraryPicture(
  url: string,
  probe: (url: string) => Promise<PictureFacts | null> = (u) => probePicture(u),
): Promise<{ ok: true; width: number; height: number } | { ok: false; error: string }> {
  let facts: PictureFacts | null;
  try {
    facts = await probe(url);
  } catch (e) {
    return { ok: false, error: `The picture could not be read to check it (${e instanceof Error ? e.message : String(e)}); try again.` };
  }
  const no = pictureProblem(facts);
  if (no || !facts || facts.width === null || facts.height === null) return { ok: false, error: no ?? "The picture could not be read." };
  return { ok: true, width: facts.width, height: facts.height };
}

/** LB2 follow-up (Fable, 2026-11-04 — "a random picture"): a REFERENCE (an input's picture under uploads/{account}/) is
 *  filed whatever its size or format — no pre-flight refusal. Its size is read from the file as the pre-flight reads it
 *  (one Range read); when the file gives none (AVIF / HEIC, a damaged head, a failed read) the browser's (`fallback`), else
 *  null. Never throws. */
export async function referencePictureSize(
  url: string,
  fallback: { width: number | null; height: number | null },
  probe: (url: string) => Promise<PictureFacts | null> = (u) => probePicture(u),
): Promise<{ width: number | null; height: number | null }> {
  let facts: PictureFacts | null = null;
  try {
    facts = await probe(url);
  } catch {
    facts = null;
  }
  const px = (v: number | null | undefined) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
  const w = px(facts?.width);
  const h = px(facts?.height);
  return w !== null && h !== null ? { width: w, height: h } : { width: fallback.width, height: fallback.height };
}

// ── the Library's folders (phase-ap, 2026-10-12 — Hairline U5) ───────────────────────────────────────────
/** The user's folders that exist without pictures (wardrobe_folders), in path order. LB5: a character's folders' rows
 *  ("character:<id>/clean/<name>" …) only with `{ characters: true }` (the Library's GET) — every other reader (the MCP's
 *  list_wardrobe, a folder delete) sees the picture folders alone, as before. */
export async function listWardrobeFolders(admin: SupabaseClient, userId: string, opts: { characters?: boolean } = {}): Promise<WardrobeFolderRow[]> {
  const rows = await drain<unknown>((from, to) =>
    admin
      .from("wardrobe_folders")
      .select("path, made_by, created_at")
      .eq("user_id", userId)
      .order("path", { ascending: true })
      .range(from, to),
  );
  return rows
    .filter(isObj)
    .map((r) => ({
      path: String(r.path),
      made_by: (r.made_by === "agent" ? "agent" : "user") as WardrobeFolderRow["made_by"],
      created_at: String(r.created_at),
    }))
    .filter((r) => opts.characters || !isCharacterPath(r.path));
}

/** LB5: who put each of the account's pictures in the Library — item id → uploaded_by (the person; null = not known), paged.
 *  Its OWN read (never part of WARDROBE_COLS): the column missing (phase-by not applied — Postgres 42703 / PostgREST PGRST204)
 *  → an empty map; any other error throws (the route answers 500). */
export async function readUploaders(admin: SupabaseClient, userId: string): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (let page = 0; page < 50; page++) {
    const from = page * 1000;
    const { data, error } = await admin
      .from("wardrobe_items")
      .select("id, uploaded_by")
      .eq("user_id", userId)
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) {
      if ((error.code === "42703" || error.code === "PGRST204") && /uploaded_by/.test(error.message ?? "")) return new Map();
      throw wardrobeDbError(error);
    }
    const rows = (data ?? []) as Obj[];
    for (const r of rows) if (typeof r.id === "string") out.set(r.id, typeof r.uploaded_by === "string" ? r.uploaded_by : null);
    if (rows.length < 1000) break;
  }
  return out;
}

/** Make a folder for the user (a path already in its stored form, not ""): kept as it is when it exists. */
export async function createWardrobeFolder(
  admin: SupabaseClient,
  userId: string,
  path: string,
  madeBy: WardrobeFolderRow["made_by"] = "user",
): Promise<WardrobeFolderRow> {
  const { error } = await admin
    .from("wardrobe_folders")
    .upsert({ user_id: userId, path, made_by: madeBy }, { onConflict: "user_id,path", ignoreDuplicates: true });
  if (error) throw wardrobeDbError(error);
  const { data, error: e2 } = await admin
    .from("wardrobe_folders")
    .select("path, made_by, created_at")
    .eq("user_id", userId)
    .eq("path", path)
    .maybeSingle();
  if (e2) throw wardrobeDbError(e2);
  const r = (data ?? {}) as Obj;
  return { path, made_by: r.made_by === "agent" ? "agent" : "user", created_at: String(r.created_at ?? new Date().toISOString()) };
}

// ── labels (2026-10-03; supabase/phase-al-wardrobe-labels.sql, docs/MCP.md "Wardrobe labels") ────────────────────
export const WARDROBE_MAX_TAGS = 40;
export const WARDROBE_MAX_TAG = 40;
export const WARDROBE_MAX_LABELS_BYTES = 8 * 1024;

/** Tags as stored: each trimmed, lowercased, inner spaces collapsed; empties dropped; deduplicated (first wins).
 *  Not-strings are dropped (the MCP's schema already refuses them). No caps here — readWardrobeLabels checks them. */
export function normalizeTags(raw: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const t of raw) {
    if (typeof t !== "string") continue;
    const v = t.trim().toLowerCase().replace(/\s+/g, " ");
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

export type WardrobeLabelInput = { labels?: Record<string, unknown>; tags?: readonly unknown[]; mode: "set" | "merge" };

/** The new { labels, tags } for one item, or the words refusing it — pure, so a batch checks every item before
 *  writing any. set: each field GIVEN replaces the stored one (an absent field is kept; {} / [] clear). merge:
 *  labels shallow-merged over the stored ones (a key set to null is removed), tags unioned (stored first).
 *  A `tags` list inside `labels` (the labelling run's shape) is lifted into the tags column — joined with any
 *  top-level tags — and not kept in labels, so tags live in one place. Caps: ≤ 40 tags of ≤ 40 characters
 *  (after normalising and merging), labels ≤ 8 KB as JSON. */
export function readWardrobeLabels(
  current: Pick<WardrobeItem, "labels" | "tags">,
  input: WardrobeLabelInput,
): { labels: Record<string, unknown>; tags: string[] } | { error: string } {
  if (input.labels !== undefined && !isObj(input.labels)) return { error: "labels must be an object." };
  if (input.tags !== undefined && (!Array.isArray(input.tags) || input.tags.some((t) => typeof t !== "string"))) {
    return { error: "tags must be a list of text." };
  }
  const given: Obj | undefined = input.labels ? { ...input.labels } : undefined;
  let tagsIn: unknown[] | undefined = input.tags ? [...input.tags] : undefined;
  if (given && "tags" in given) {
    const inner = given.tags;
    delete given.tags;
    if (inner !== null && (!Array.isArray(inner) || inner.some((t) => typeof t !== "string"))) {
      return { error: "labels.tags must be a list of text (or leave it out and pass tags)." };
    }
    if (Array.isArray(inner)) tagsIn = [...(tagsIn ?? []), ...inner];
  }
  if (input.labels === undefined && input.tags === undefined) return { error: "Nothing to label: give labels and/or tags." };

  let labels: Obj;
  if (!given) labels = { ...(current.labels ?? {}) };
  else if (input.mode === "set") labels = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined));
  else {
    labels = { ...(current.labels ?? {}) };
    for (const [k, v] of Object.entries(given)) {
      if (v === null) delete labels[k];
      else if (v !== undefined) labels[k] = v;
    }
  }

  const fresh = tagsIn === undefined ? undefined : normalizeTags(tagsIn);
  const had = normalizeTags(current.tags ?? []);
  const tags = fresh === undefined ? had : input.mode === "set" ? fresh : normalizeTags([...had, ...fresh]);
  const long = tags.filter((t) => t.length > WARDROBE_MAX_TAG);
  if (long.length) return { error: `A tag is at most ${WARDROBE_MAX_TAG} characters: ${long.map((t) => `"${t.slice(0, 50)}…"`).join(", ")}.` };
  if (tags.length > WARDROBE_MAX_TAGS) return { error: `At most ${WARDROBE_MAX_TAGS} tags per item (this would make ${tags.length}).` };
  const bytes = new TextEncoder().encode(JSON.stringify(labels)).length;
  if (bytes > WARDROBE_MAX_LABELS_BYTES) {
    return { error: `labels are at most ${WARDROBE_MAX_LABELS_BYTES / 1024} KB as JSON (this would be ${(bytes / 1024).toFixed(1)} KB) — keep them short.` };
  }
  return { labels, tags };
}

/** Write one item's labels / tags (the values readWardrobeLabels answered, or raw input checked here), stamping
 *  labelled_at. → the item as it is now, { error } when the input is refused (nothing written), or null when the
 *  id is not the user's. */
export async function setWardrobeLabels(
  admin: SupabaseClient,
  userId: string,
  id: string,
  input: WardrobeLabelInput,
): Promise<WardrobeItem | { error: string } | null> {
  const item = await getWardrobeItemForUser(admin, userId, id);
  if (!item) return null;
  const next = readWardrobeLabels(item, input);
  if ("error" in next) return next;
  return writeWardrobeLabels(admin, userId, item.id, next);
}

/** The write itself (values already checked): → the item now, or null when it was removed in between. */
export async function writeWardrobeLabels(
  admin: SupabaseClient,
  userId: string,
  id: string,
  next: { labels: Record<string, unknown>; tags: string[] },
): Promise<WardrobeItem | null> {
  const { data, error } = await admin
    .from("wardrobe_items")
    .update({ labels: next.labels, tags: next.tags, labelled_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .select(WARDROBE_COLS)
    .maybeSingle();
  if (error) throw wardrobeDbError(error);
  if (!data) return null;
  // phase-bb (H4 addendum): an outfit whose line came from its labels (or has none yet) follows the new labels — free;
  // a line written from the picture before AN1 (description_model = that model's id) is kept
  const item = toWardrobeItem(data);
  const line = item.kind === "outfit" ? descriptionOfLabels(item.labels) : null;
  if (line && (!item.description || item.description_model === DERIVED_MODEL) && line !== item.description) {
    const { error: dErr } = await admin
      .from("wardrobe_items")
      .update({ description: line, description_model: DERIVED_MODEL, described_at: new Date().toISOString(), description_cost_usd: 0 })
      .eq("id", id)
      .eq("user_id", userId);
    if (dErr) console.error(`wardrobe labels ${id}: the derived description was not written (${dErr.message})`);
    else return { ...item, description: line, description_model: DERIVED_MODEL };
  }
  return item;
}

/** The most used tags among these items, most first (ties by name): [{tag, count}] — the agent's vocabulary. */
export function tagCounts(items: readonly Pick<WardrobeItem, "tags">[], top = 50): { tag: string; count: number }[] {
  const n = new Map<string, number>();
  for (const i of items) for (const t of new Set(i.tags ?? [])) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, top)
    .map(([tag, count]) => ({ tag, count }));
}
