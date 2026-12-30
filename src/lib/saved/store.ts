// Saved — the store (docs/SAVED.md). SERVER-ONLY. The routes (/api/saved/*)
// go through these functions; the rules are model.ts's (pure). The database is reached
// through `SavedDb` — `dbSaved(admin)` with the service role (every call scoped to the user in code), a memory one in
// the goldens.
//   tree            the folders nested, with their counts (own / subtree's distinct targets) + the header's meta
//   createFolder · renameFolder · moveFolder · deleteFolder (a folder holding saves: refused unless `force`; force
//                   deletes the POINTERS only — never a trending_items row, never a file)
//   emptyFolder     EF1: every save in a folder and its subfolders leaves Saved (one Trash row); the folders stay
//   saveItems       upsert one pointer per (folder, item) — a second save of the same reel in the same folder is a no-op;
//                   then askCopies for the reels (a library reel lands on our storage on demand) — after the answer
//   unsave · moveItems (a reel already in the target loses only its old pointer)
//   listSaved       the entries as TrendingItems from the store (stored.ts itemOut) + each save's character, note,
//                   saved_at, folder; a page (offset / limit) — see the function. SV3: under a Trending Hub sort the
//                   order is made from light columns (rankSaved), then that page alone is read whole; savedPage reads
//                   the next ones by their ids. SV2: a followed profile's reel carries the
//                   ↗ multiplier the Trending Hub computes for it (db.viral → lib/trending/libraryHistory.ts)
//   resolveFolderRef  a folder id, or a path "Anna/walking reels" (created when missing, on request — the MCP)
//   savedCounts     per item, how many of the user's folders hold it (Trending's bookmark mark — one in(...) a page)
// A missing table → SavedMissingError; the routes answer 503 { setup: true } and the tab says "Saved is being set up".
// The owner's Trash is a SYSTEM folder (saved_folders.system = 'trash') whose pointers name generations — it lives in
// trash.ts. Here it is kept out of everything: `folders` reads the owner's own folders only (system is null — so Trash
// is never renamed, moved, nested, deleted, saved into or reached by a path). Without the `system` column the read falls
// back to every folder (there is no Trash folder then).
// A pointer may name one of the user's OWN outputs (generation_id). `saves` answers both kinds (the Trash's pointers too —
// every reader keeps to the user's own folders); `saveOutputs` validates through `ownRows` (an id not the user's →
// missing; the pointer's character = the row's own). An output in Trash (generations.trashed_at) or archived is left out
// of every folder and every count, its pointer kept. `savedCounts` stays reels (Trending's bookmark).
// A reel / post pointer may name ONE PICTURE of a post (saved_items.media_index; 0-based, -1 = the whole post). The
// bodies' `ids` take `<id>#<n>` (1-based — model.readPictureRef); `saveItems` checks the picture is there; `unsave` /
// `moveItems` / `holding` act on the EXACT pointer (a whole post never stands for one of its pictures, nor the reverse).
// Without the media_index column (`picturesReady`, one probe per instance, re-asked after a minute) every pointer reads
// as a whole one and a write naming a picture → SavedMissingError (503 { setup: true }).
// SV2a (2026-12-05 — Daniel: "store the file itself"): a picture pointer keeps its OWN stored copy of the picture
// (saved_items.file, supabase/2026-12-05-saved-picture-file.sql). A picture pointer newly written by saveItems is pinned
// AFTER the answer (`db.pin` → `pinPictures`: a remote file through copy.ts's copyMany —
// HEAD-and-reuse under a key named by the source's address — then `file` set only where it is null).
// SV2c (2026-12-05): a source already on OUR storage no longer passes through unless it is this user's own pin — the
// agency's `trends/…` keys are named by position and re-written / purged by its CRM, so the save takes its OWN copy
// (copyStoredPicture: server-side CopyObject under the pin key, hashed with the source's ETag).
// `moveItems` carries a file onto the pointer it keeps. Without the column (`fileReady` — the same probe as the
// pictures') nothing reads, writes or copies a file: every read and write is today's.

import { after } from "next/server";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MAX_DEPTH,
  SAVED_ERR,
  buildTree,
  readPictureRef,
  refOf,
  targetOf,
  createRule,
  filterEntries,
  findByPath,
  filterOutputs,
  groupOutputs,
  groupSaves,
  isRankSort,
  isUuid,
  entryIdOf,
  pictureRef,
  savedFileOf,
  savedFileKind,
  leanMedia,
  moveFolderRule,
  loopsAbove,
  pathOf,
  renameRule,
  rowCharacterOf,
  characterFolderPlan,
  renamedFolderOf,
  savedOrder,
  savedOutputOrder,
  sortEntries,
  sortOutputs,
  splitPath,
  subtreeIds,
  treeMeta,
  windowedList,
  type SaveRow,
  type SavedEntry,
  type SavedFilters,
  type SavedSort,
  type SavedFolderNode,
  type SavedFolderRow,
  type SavedOutput,
  type SavedRank,
  type SavedRankSort,
  type SavedFile,
} from "@/lib/saved/model";
import { isOwnStorageUrl } from "@/lib/media";
import { mediaType, typeOfExt } from "@/lib/mediaTypes";
import { posterKeyOf, posterUrlOf } from "@/lib/poster";
import { storageBase } from "@/lib/brand";
import { SHARED_STORAGE_ROOT, SHARED_STORAGE_ROOT_2, storageKeySegments } from "@/lib/storagePath";
import type { R2Head } from "@/lib/r2";
import type { TrendingItem } from "@/lib/trending/types";
import { isMissingColumn } from "@/lib/saved/trashModel";
import { EDIT_MODE } from "@/lib/editedMediaModel";
import { addToNote, joinNotes } from "@/lib/saved/note";
import { UPLOAD_MODEL, uploadClassOfAs, type UploadSets } from "@/lib/saved/upload";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { trashDelete } from "@/lib/trash/store";
import { entriesWithViral } from "@/lib/saved/viral";
import { needsLibrary } from "@/lib/trending/libraryViral";
import { readStats } from "@/lib/trending/shape";

/** one of the user's generations rows as the Saved store reads it (the Feed's columns + trashed_at) */
export type OwnRow = GenRow & { trashed_at: string | null };
/** a pointer to write — exactly one of item_id / generation_id; `media_index` = a post's picture (0-based;
 *  absent / -1 = the whole post) */
export type NewSave = { folder_id: string; item_id?: string | null; generation_id?: string | null; media_index?: number; character_id: string | null; note: string | null };

/** the tables are not there yet — or the pictures' column (its own words) */
export class SavedMissingError extends Error {
  constructor(message: string = SAVED_ERR.missing) {
    super(message);
    this.name = "SavedMissingError";
  }
}
/** a refusal in words (the route answers 400 / 404 / 409 with it; the MCP tool its text) */
export class SavedRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "SavedRefusal";
  }
}

/** what the store reaches the database through (the goldens pass a memory one) */
export interface SavedDb {
  folders(userId: string): Promise<SavedFolderRow[]>;
  insertFolder(userId: string, row: { parent_id: string | null; name: string; character_id?: string }): Promise<SavedFolderRow>;
  /** `character_id: null` unlinks a character's folder (SV3a, A8: hers moved under another once she is gone) */
  updateFolder(userId: string, id: string, patch: { name?: string; parent_id?: string | null; character_id?: string | null }): Promise<void>;
  /** deletes the folders (their pointers go with them — the FK cascades). `trash` (a user's delete): the subtree goes to the
   *  Trash as one row (src/lib/trash/store.ts — `top` is the folder deleted, `label` its path) */
  deleteFolders(userId: string, ids: readonly string[], trash?: { top: string; label: string }): Promise<void>;
  /** the user's pointers — BOTH kinds (the Trash's too): in these folders (absent = every folder), of these reels
  *  and / or these generations (both absent = every pointer; one given = that kind only; both = the union). `itemIds`
  *  are posts / reels — every pointer of them comes, each with its media_index (-1 = the whole post) */
  saves(userId: string, q?: { folderIds?: readonly string[]; itemIds?: readonly string[]; generationIds?: readonly string[] }): Promise<SaveRow[]>;
  /** insert, a (folder, reel[, picture]) / (folder, generation) already there left as it is → how many were new (a
  *  picture without the media_index column → SavedMissingError, nothing written) */
  insertSaves(userId: string, rows: readonly NewSave[]): Promise<number>;
  /** `trash` (a user's remove): the pointers go to the Trash as one row named `label` */
  deleteSaves(userId: string, ids: readonly string[], trash?: { label: string }): Promise<number>;
  /** CT-8: only the pointers still in `from` move (a move of the same saves at the same time takes each once) → how many moved */
  moveSaves(userId: string, ids: readonly string[], to: string, from: string): Promise<number>;
  /** SN1: these saves' note, written over (null = none) → how many rows took it (0 = no such save of theirs) */
  setNote(userId: string, ids: readonly string[], note: string | null): Promise<number>;
  /** SN1: these saves' notes (only the ones that are theirs) */
  notesOf(userId: string, ids: readonly string[]): Promise<{ id: string; note: string | null }[]>;
  /** the ids the trending store holds (a save needs the row — the FK) */
  storedIds(ids: readonly string[]): Promise<Set<string>>;
  /** the items as the store answers them (deleted ones too — a saved reel stays visible), + the user's `copies` */
  items(userId: string, ids: readonly string[]): Promise<Map<string, TrendingItem>>;
  /** SV2: the multiplier the Trending Hub computes for those of these reels that belong to a followed profile and carry
   *  none (lib/trending/libraryHistory.ts), rounded as its badge. A reel whose number can't be read is absent; a db
   *  without it (a memory one) = none */
  viral?(ids: readonly string[], rows?: readonly RankRow[]): Promise<ReadonlyMap<string, number | null>>;
  /** SV4: the libraries those multipliers come from, read ahead for these reels (libraryHistory.warmLibraries); absent = none */
  warmViral?(ids: readonly string[]): Promise<unknown>;
  /** SV3: what a Trending Hub sort ranks these reels / posts by, and nothing else of them (`text` = with the author and
   *  the caption, for a search); `rows` above = these same rows, not read a second time. Absent (a memory db) = the whole
   *  items are read to rank them, as before SV3 */
  rankRows?(ids: readonly string[], text?: boolean): Promise<RankRow[]>;
  /** is this one of the user's characters */
  ownsCharacter(userId: string, id: string): Promise<boolean>;
  /** the user's generations rows among the ids (archived ones left out), with their trashed_at; `lean` = the id
   *  and trashed_at only (the counts) */
  ownRows(userId: string, ids: readonly string[], lean?: boolean): Promise<OwnRow[]>;
  /** the user's characters' names (id → name — the outputs' search) */
  characterNames(userId: string): Promise<Map<string, string>>;
  /** SS3: the user's generations rows (archived ones left out) holding these files → file URL → row id (a URL no
   *  row of theirs holds is absent) */
  rowIdsOfUrls(userId: string, urls: readonly string[]): Promise<Map<string, string>>;
  /** SL6 + UA1: the user's uploaded files' rows (lib/saved/upload isUploadRow) that do not count as Generated — still
   *  Imported, or counted as Originals (params.saved_as) — the tree counts them apart; absent (a memory db) = none counted */
  uploadSets?(userId: string): Promise<UploadSets>;
  /** SL6: the Trending items each row was made from (its run's params.originals, "<item id>#<n>" → the item id); a row
   *  with none is absent. Absent (a memory db) = none known */
  sourcesOfRows?(userId: string, rowIds: readonly string[]): Promise<Map<string, string[]>>;
  /** is saved_items.media_index there (a pointer may name a picture) */
  picturesReady(): Promise<boolean>;
  /** SV2a: is saved_items.file there (a picture pointer may keep its own stored file) */
  fileReady(): Promise<boolean>;
  /** SV2a: set a pointer's file — only where it has none (never cleared, never replaced); the pointer by id, or by
   *  (folder, post, picture). Own-storage files only (another → nothing written). → how many rows took it (0 without
   *  the column) */
  setFile(userId: string, at: { id: string } | { folder_id: string; item_id: string; media_index: number }, file: SavedFile): Promise<number>;
  /** SV2c: the ONE sanctioned replacement of a file (the backfill's --repin-shared): pointer `id`, still holding exactly
   *  `from` (its url) and `from` a SHARED object (isSharedSavedFile), takes `to` — own storage and not shared. Anything
   *  else writes nothing. → how many rows took it (0 without the column) */
  replaceSharedFile(userId: string, id: string, from: SavedFile, to: SavedFile): Promise<number>;
  /** SV2a: pin these newly saved pictures (copy each to our storage, then setFile) — after the answer; never throws */
  pin(userId: string, pins: readonly PicturePin[]): void;
  /** ask for the copies of these reels (after the answer; never throws) */
  ask(ids: readonly string[]): void;
  /** OP7: the targets the user's OWN folders show (`folderIds` absent = every folder), one per (folder, target) with its
   *  newest save as `created_at` — the rule of inOwn + visibleOutputs + shownSaves, read in ONE database call
   *  (supabase/2026-12-07-op7-saved-shown-targets.sql). null = not available (the function not there, or a memory db
   *  without it): the callers read the pointers as before. */
  shownTargets?(userId: string, folderIds?: readonly string[]): Promise<ShownTarget[] | null>;
}
/** SV3: a stored reel / post as its rank reads it: one value out of `raw` (its stats), the rest plain columns */
export type RankRow = { id: string; type: string; source: string; network: string; profile_handle: string | null; agency_created_at: string; media_count: number; stats: unknown; author_handle?: string; caption?: string | null };
/** …as an item for the model's own rules (groupSaves, filterEntries, sortEntries): nothing a tile draws */
export const rankItem = (r: RankRow): TrendingItem => {
  const stats = readStats(r.stats);
  return {
    id: r.id,
    type: r.type,
    author_handle: r.author_handle ?? "",
    caption: r.caption ?? null,
    created_at: r.agency_created_at,
    media: new Array(r.media_count).fill({}),
    ...(stats ? { stats } : {}),
  } as unknown as TrendingItem;
};
/** OP7: one target a folder shows (see SavedDb.shownTargets) — enough of a SaveRow for the tree's counts and the "saved"
 *  order (targetOf, savedOrder, savedOutputOrder, buildTree, treeMeta) */
export type ShownTarget = Pick<SaveRow, "folder_id" | "item_id" | "generation_id" | "media_index" | "created_at">;
/** a ShownTarget as a SaveRow for the pure orders (the fields they do not read left empty) */
const asSaveRow = (t: ShownTarget): SaveRow => ({ id: "", character_id: null, note: null, sort: 0, ...t });

// ── the reads ──
/** SL6: `uploads` = how many of `outputs` are uploaded files (absent = not counted) */
/** UA1: `imported` = how many of `outputs` are uploads still Imported, `up_originals` = uploads counted as Originals */
export type SavedTree = { folders: SavedFolderNode[]; reels: number; outputs: number; imported?: number; up_originals?: number; folder_count: number };

/** a body's ids (a reel / post id, or `<id>#<n>`) → the targets, deduped in order (`ref` = the address as the app
 *  shows it; index 0-based, -1 = the bare id). An id that does not read is dropped (the routes / the tools refused it). */
type Target = { id: string; index: number; ref: string };
function targetsOf(ids: readonly string[]): Target[] {
  const out = new Map<string, Target>();
  for (const raw of ids) {
    const t = readPictureRef(raw);
    if (!t) continue;
    const ref = refOf(t.id, t.index);
    if (!out.has(ref)) out.set(ref, { ...t, ref });
  }
  return [...out.values()];
}
/** the exact pointer a target names (an item pointer's key: its post + its picture — -1 the whole post) */
const pointerKey = (itemId: string, index: number) => `${itemId}|${index}`;
const pointerOf = (s: Pick<SaveRow, "item_id" | "media_index">) => (s.item_id ? pointerKey(s.item_id, s.media_index ?? -1) : null);
/** a picture named without the media_index column → refused in the pictures' words (nothing read or written for it) */
async function needPictures(db: SavedDb, targets: readonly Target[]): Promise<void> {
  if (targets.some((t) => t.index >= 0) && !(await db.picturesReady())) throw new SavedMissingError(SAVED_ERR.picturesMissing);
}

/** the pointers in the user's OWN folders (`rows` — the system Trash is never among them) */
const inOwn = (saves: readonly SaveRow[], rows: readonly SavedFolderRow[]): SaveRow[] => {
  const own = new Set(rows.map((r) => r.id));
  return saves.filter((s) => own.has(s.folder_id));
};
/** the generation ids these pointers name that a folder shows — the user's, not archived, not in Trash */
async function visibleOutputs(db: SavedDb, userId: string, saves: readonly SaveRow[]): Promise<Set<string>> {
  const ids = [...new Set(saves.map((s) => (s.item_id ? null : s.generation_id)).filter((x): x is string => !!x))];
  if (!ids.length) return new Set();
  return new Set((await db.ownRows(userId, ids, true)).filter((r) => !r.trashed_at).map((r) => r.id));
}
/** the pointers a folder shows (a reel's always — the list leaves out one the store lost; an output's while its row
 *  is visible) */
const shownSaves = (saves: readonly SaveRow[], live: ReadonlySet<string>): SaveRow[] => saves.filter((s) => !!s.item_id || (!!s.generation_id && live.has(s.generation_id)));
/** the pointers the user's own folders show, the old way (every pointer, then the outputs' visibility) */
async function readShown(db: SavedDb, userId: string, rows: readonly SavedFolderRow[]): Promise<SaveRow[]> {
  const own = inOwn(await db.saves(userId), rows);
  return shownSaves(own, await visibleOutputs(db, userId, own));
}
/** OP7: the shown targets kept to `rows` (the folders read with them — a folder made in between waits for the next read) */
const inOwnTargets = (shown: readonly ShownTarget[], rows: readonly SavedFolderRow[]): SaveRow[] => {
  const own = new Set(rows.map((r) => r.id));
  return shown.filter((t) => own.has(t.folder_id)).map(asSaveRow);
};

export async function tree(db: SavedDb, userId: string): Promise<SavedTree> {
  // OP7: the shown targets in one read when the database has the function; else every pointer + the outputs' visibility
  // SL6 + UA1: the uploads' rows beside them (a failed read counts none — the tree never breaks on it)
  const [rows, shown, uploads] = await Promise.all([
    db.folders(userId),
    db.shownTargets ? db.shownTargets(userId) : Promise.resolve(null),
    db.uploadSets ? db.uploadSets(userId).catch(() => null) : Promise.resolve(null),
  ]);
  // SV3a (A8): a folder linked to a character no longer there is drawn as a plain folder (read only when a link exists)
  const namesRead = rows.some((r) => r.character_id) ? db.characterNames(userId) : Promise.resolve(new Map<string, string>());
  const [saves, names] = await Promise.all([shown ? Promise.resolve(inOwnTargets(shown, rows)) : readShown(db, userId, rows), namesRead]);
  const m = treeMeta(saves, rows);
  const among = (set: ReadonlySet<string>) => new Set(saves.filter((s) => !s.item_id && s.generation_id && set.has(s.generation_id)).map((s) => s.generation_id)).size;
  const up = uploads ? { imported: among(uploads.imported), up_originals: among(uploads.original) } : {};
  return { folders: buildTree(rows, saves, new Set(names.keys()), uploads ?? undefined), reels: m.reels, outputs: m.outputs, ...up, folder_count: m.folders };
}

/** a folder of the user's by id — or the refusal (SavedRefusal 404); `rows` = every folder of theirs */
export async function folderOf(db: SavedDb, userId: string, id: string, rows?: SavedFolderRow[]): Promise<{ row: SavedFolderRow; rows: SavedFolderRow[] }> {
  const all = rows ?? (await db.folders(userId));
  const row = all.find((r) => r.id === id);
  if (!row) throw new SavedRefusal(SAVED_ERR.noFolder, 404);
  return { row, rows: all };
}

/** which of these folders already hold which of the targets: folder id → how many of `itemIds` + `generationIds` it
 *  holds (the picker's "Already here"; both kinds, the user's own folders). `itemIds` may name pictures
 *  (`<id>#<n>`) — each counts its EXACT pointer (a folder holding the whole post does not hold its picture, nor the reverse) */
export async function holding(db: SavedDb, userId: string, itemIds: readonly string[], generationIds: readonly string[] = []): Promise<Record<string, number>> {
  const targets = targetsOf(itemIds);
  if (!targets.length && !generationIds.length) return {};
  const posts = [...new Set(targets.map((t) => t.id))];
  const want = new Set(targets.map((t) => pointerKey(t.id, t.index)));
  const [rows, saves] = await Promise.all([
    db.folders(userId),
    db.saves(userId, { ...(posts.length ? { itemIds: posts } : {}), ...(generationIds.length ? { generationIds } : {}) }),
  ]);
  const out: Record<string, number> = {};
  for (const s of inOwn(saves, rows)) {
    const k = pointerOf(s);
    if (k && !want.has(k)) continue;
    out[s.folder_id] = (out[s.folder_id] ?? 0) + 1;
  }
  return out;
}

/** per item id, how many of the user's folders hold it (absent = none). The Trending answers' `saved` field. The
*  post or any picture of it — distinct folders (a folder holding the post and its picture counts once) */
export async function savedCounts(db: SavedDb, userId: string, itemIds: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!itemIds.length) return out;
  const folders = new Map<string, Set<string>>();
  for (const s of await db.saves(userId, { itemIds })) if (s.item_id) folders.set(s.item_id, (folders.get(s.item_id) ?? new Set()).add(s.folder_id));
  for (const [id, f] of folders) out.set(id, f.size);
  return out;
}

/** `outputs` = the folder's own outputs (not in Trash), each with its saves in scope; one page — `offset` / `limit`
*  as cut (each list `[offset, offset + limit)`), `entry_total` / `output_total` each list's whole size (`total` their
*  sum), `has_more` = either list goes on past the page */
export type ListAnswer = {
  folder: { id: string; path: string } | null;
  recursive: boolean;
  entries: SavedEntry[];
  outputs: SavedOutput[];
  total: number;
  offset: number;
  limit: number;
  has_more: boolean;
  entry_total: number;
  output_total: number;
  /** SV3: the whole order (asked for with `order`) */
  order?: SavedRank;
};

/** SV2: the multipliers of these reels — never an error: the list is answered without them */
const NO_VIRAL: ReadonlyMap<string, number | null> = new Map();
async function viralOf(db: SavedDb, ids: readonly string[], rows?: readonly RankRow[]): Promise<ReadonlyMap<string, number | null>> {
  if (!db.viral || !ids.length) return NO_VIRAL;
  try {
    return await db.viral(ids, rows);
  } catch (e) {
    console.warn(`saved: the multipliers were not read: ${e instanceof Error ? e.message : String(e)}`);
    return NO_VIRAL;
  }
}

/** a folder's reels and outputs (`recursive` = with its subfolders'); no folder = every save of the user's.
*  A PAGE — `offset` (default 0) and `limit` (absent = every one) cut BOTH lists `[offset, offset + limit)` after the
*  filter and the sort (their order is stable: the sort, then the id). What is read:
*    cheap  (model.windowedList — sort "saved", no Type / Character / search) the order is the pointers' own
*           (savedOrder / savedOutputOrder), so the page is taken from them and ONLY its items (db.items) and its rows
*           (db.ownRows; the outputs' visibility through the lean read first) are read — ≤ limit of each.
*    full   (any other sort, any filter — they need the items' / rows' own fields) every item and row is read, then
*           filtered, sorted and cut.
*  SV2: the followed profiles' reels get their multiplier (viralOf): the page's, read beside its items; before the order
*  under the two Trending sorts, which rank on it.
*    ranked (SV3 — the Trending Hub's four sorts, with or without a Type / Character / search) the order comes from light
*           columns (rankSaved), then the page alone is read whole. `order` = the whole order in the answer too, and the
*           multipliers Most viewed / Most liked don't rank on left out (the reader asks for them after: viralNumbers);
*           `now` = Trending now's clock.
*  The answer's entries carry lean media (model.leanMedia). */
export async function listSaved(
  db: SavedDb,
  userId: string,
  folderId: string | null,
  opts: { recursive?: boolean; filters?: Partial<SavedFilters>; offset?: number; limit?: number; order?: boolean; now?: number } = {},
): Promise<ListAnswer> {
  // the folders and the pointers in one go when the scope is known without the tree (All saved, a folder alone);
  // a folder with its subfolders needs the tree first. The folder is checked after (another user's → the refusal).
  const sub = !!folderId && !!opts.recursive;
  const f = { type: opts.filters?.type ?? null, character: opts.filters?.character ?? null, q: opts.filters?.q ?? "" };
  const sort = opts.filters?.sort ?? "saved";
  if (isRankSort(sort) && db.rankRows) return listRanked(db, userId, folderId, { ...opts, filters: { ...f, sort } });
  // OP7: a windowed page reads the shown targets (one call) for its order and totals, then the pointers of its page only
  const lean = windowedList(f, sort) && !!db.shownTargets;
  // the scope is known without the folders except for a folder with its subfolders: then its reads wait for them
  const known = sub ? null : folderId ? [folderId] : undefined;
  const [rows, early, shownEarly] = await Promise.all([
    db.folders(userId),
    sub || lean ? Promise.resolve(null) : db.saves(userId, known ? { folderIds: known } : undefined),
    lean && !sub ? db.shownTargets!(userId, known ?? undefined) : Promise.resolve(null),
  ]);
  if (folderId) await folderOf(db, userId, folderId, rows);
  const scope = folderId ? (sub ? subtreeIds(rows, folderId) : [folderId]) : undefined;
  const shown = lean ? (sub ? await db.shownTargets!(userId, scope) : shownEarly) : null;
  if (shown) return windowFromTargets(db, userId, folderId, rows, scope, inOwnTargets(shown, rows), { sort, offset: opts.offset, limit: opts.limit, recursive: !!opts.recursive });
  const saves = inOwn(early ?? (await db.saves(userId, scope ? { folderIds: scope } : undefined)), rows);
  const offset = Number.isSafeInteger(opts.offset) && opts.offset! > 0 ? opts.offset! : 0;
  const lim = opts.limit && opts.limit > 0 ? opts.limit : Infinity;
  const cut = <T,>(xs: readonly T[]): T[] => xs.slice(offset, offset + lim);
  let entries: SavedEntry[];
  let outputs: SavedOutput[];
  let entryTotal: number;
  let outputTotal: number;
  if (windowedList(f, sort)) {
    const order = savedOrder(saves);
    const page = cut(order);
    const keys = new Set(page.map((t) => t.key));
    const ids = [...new Set(page.map((t) => t.id))];
    const [items, live, mult] = await Promise.all([ids.length ? db.items(userId, ids) : Promise.resolve(new Map<string, TrendingItem>()), visibleOutputs(db, userId, saves), viralOf(db, ids)]);
    const outOrder = savedOutputOrder(saves, live);
    const outPage = cut(outOrder);
    const outKeys = new Set(outPage);
    const own = outPage.length ? await db.ownRows(userId, outPage) : [];
    entries = entriesWithViral(sortEntries(groupSaves(saves.filter((s) => keys.has(targetOf(s) ?? "")), items, rows), sort), mult);
    outputs = sortOutputs(groupOutputs(saves.filter((s) => !s.item_id && !!s.generation_id && outKeys.has(s.generation_id)), new Map(own.map((r) => [r.id, r])), rows), sort);
    entryTotal = order.length;
    outputTotal = outOrder.length;
  } else {
    const ids = [...new Set(saves.map((s) => s.item_id).filter((x): x is string => !!x))];
    const genIds = [...new Set(saves.map((s) => (s.item_id ? null : s.generation_id)).filter((x): x is string => !!x))];
    const [items, own] = await Promise.all([
      ids.length ? db.items(userId, ids) : Promise.resolve(new Map<string, TrendingItem>()),
      genIds.length ? db.ownRows(userId, genIds) : Promise.resolve([] as OwnRow[]),
    ]);
    const fill = async (es: readonly SavedEntry[]) => entriesWithViral(es, await viralOf(db, [...new Set(es.map((e) => e.item.id))]));
    const byViral = sort === "trending" || sort === "trending_now";
    const passing = filterEntries(groupSaves(saves, items, rows), f);
    const all = sortEntries(byViral ? await fill(passing) : passing, sort);
    const grouped = groupOutputs(saves, new Map(own.map((r) => [r.id, r])), rows);
    const names = f.q.trim() && grouped.length ? await db.characterNames(userId) : new Map<string, string>();
    const allOut = sortOutputs(filterOutputs(grouped, f, names), sort);
    entries = byViral ? cut(all) : await fill(cut(all));
    outputs = cut(allOut);
    entryTotal = all.length;
    outputTotal = allOut.length;
  }
  const most = Math.max(entryTotal, outputTotal);
  // the reels displayed ask for their copies (a library reel still lazy lands on our storage); once per post
  db.ask([...new Set(entries.map((e) => e.item.id))]);
  return {
    folder: folderId ? { id: folderId, path: pathOf(rows, folderId) } : null,
    recursive: !!opts.recursive,
    entries: leanEntries(entries),
    outputs,
    total: entryTotal + outputTotal,
    offset,
    limit: Number.isFinite(lim) ? lim : Math.max(0, most - offset),
    has_more: offset + lim < most,
    entry_total: entryTotal,
    output_total: outputTotal,
  };
}

/** what a page shows, its targets known (OP7, SV3): their pointers in scope (notes, characters, files, savers), their
 *  items and their rows — read together, nothing else. In no order of its own. `viral` = with the multipliers (SV2) */
async function readPage(
  db: SavedDb,
  userId: string,
  rows: readonly SavedFolderRow[] | Promise<readonly SavedFolderRow[]>,
  scope: readonly string[] | undefined,
  page: readonly { key: string; id: string }[],
  outPage: readonly string[],
  viral: boolean,
): Promise<{ entries: SavedEntry[]; outputs: SavedOutput[] }> {
  const keys = new Set(page.map((t) => t.key));
  const outKeys = new Set(outPage);
  const ids = [...new Set(page.map((t) => t.id))];
  const [folders, items, pointers, own, mult] = await Promise.all([
    rows,
    ids.length ? db.items(userId, ids) : Promise.resolve(new Map<string, TrendingItem>()),
    ids.length || outPage.length ? db.saves(userId, { ...(scope ? { folderIds: scope } : {}), itemIds: ids, generationIds: outPage }) : Promise.resolve([] as SaveRow[]),
    outPage.length ? db.ownRows(userId, outPage) : Promise.resolve([] as OwnRow[]),
    viral ? viralOf(db, ids) : NO_VIRAL,
  ]);
  const saves = inOwn(pointers, folders);
  return {
    entries: entriesWithViral(groupSaves(saves.filter((s) => keys.has(targetOf(s) ?? "")), items, folders), mult),
    outputs: groupOutputs(saves.filter((s) => !s.item_id && !!s.generation_id && outKeys.has(s.generation_id)), new Map(own.map((r) => [r.id, r])), folders),
  };
}
/** the page's entries / outputs in the order their ids were asked; one that is gone meanwhile is left out */
const inOrder = <T,>(xs: readonly T[], idOf: (x: T) => string, ids: readonly string[]): T[] => {
  const by = new Map(xs.map((x) => [idOf(x), x]));
  return ids.map((id) => by.get(id)).filter((x): x is T => x !== undefined);
};
const targetsOfEntries = (ids: readonly string[]) => targetsOf(ids).map((t) => ({ id: t.id, key: targetOf({ item_id: t.id, generation_id: null, media_index: t.index })! }));
const leanEntries = (es: readonly SavedEntry[]): SavedEntry[] => es.map((e) => ({ ...e, item: leanMedia(e.item) }));

// ── SV3 (2026-12-14): the Trending Hub's sorts over the whole list, from light columns ──
/** the whole order of a scope under one of the Hub's four sorts, Type / Character / search applied: the entries and the
 *  outputs as ids, and the multiplier of each reel ranked on (`mult`; only the two Trending sorts read it). The rules are
 *  the model's own (groupSaves, filterEntries, sortEntries…) over light items, so the order is the one the browser gives
 *  the same list. What is read: the targets the folders show (one call), then each reel's RankRow; a Character or a
 *  search needs the saves' characters and notes and the outputs' rows too. `partial` (SV4) = a reel ranked without the
 *  number it should have (its library, or all of them, not read). */
async function rankSaved(
  db: SavedDb,
  userId: string,
  folderId: string | null,
  o: { recursive: boolean; filters: Pick<SavedFilters, "type" | "character" | "q"> & { sort: SavedRankSort }; now?: number },
): Promise<{ rows: SavedFolderRow[]; scope: string[] | undefined; entries: SavedEntry[]; outputs: string[]; mult: ReadonlyMap<string, number | null>; partial: boolean }> {
  const f = o.filters;
  const sub = !!folderId && o.recursive;
  const text = !!f.q.trim();
  const deep = text || !!f.character;
  const read = async (folderIds: string[] | undefined): Promise<{ shown: ShownTarget[] } | { saves: SaveRow[] }> => {
    const shown = deep || !db.shownTargets ? null : await db.shownTargets(userId, folderIds);
    return shown ? { shown } : { saves: await db.saves(userId, folderIds ? { folderIds } : undefined) };
  };
  const [rows, early] = await Promise.all([db.folders(userId), sub ? null : read(folderId ? [folderId] : undefined)]);
  if (folderId) await folderOf(db, userId, folderId, rows);
  const scope = folderId ? (sub ? subtreeIds(rows, folderId) : [folderId]) : undefined;
  const got = early ?? (await read(scope));
  const light = "shown" in got;
  let saves = light ? inOwnTargets(got.shown, rows) : inOwn(got.saves, rows);

  const reels = async (): Promise<{ entries: SavedEntry[]; mult: ReadonlyMap<string, number | null>; partial: boolean }> => {
    const ids = f.type === "output" ? [] : [...new Set(saves.map((s) => s.item_id).filter((x): x is string => !!x))];
    if (!ids.length) return { entries: [], mult: NO_VIRAL, partial: false };
    const rank = await db.rankRows!(ids, text);
    const items = new Map(rank.map((r) => [r.id, rankItem(r)]));
    // a picture its post has no more stays only with its own stored file: those few pointers are read
    const lost = light ? [...new Set(saves.filter((s) => s.item_id && s.media_index >= (items.get(s.item_id)?.media.length ?? Infinity)).map((s) => s.item_id!))] : [];
    if (lost.length) {
      const whole = inOwn(await db.saves(userId, { ...(scope ? { folderIds: scope } : {}), itemIds: lost }), rows);
      saves = [...saves.filter((s) => !s.item_id || !lost.includes(s.item_id)), ...whole];
    }
    const passing = filterEntries(groupSaves(saves, items, rows), f);
    const byViral = f.sort === "trending" || f.sort === "trending_now";
    const asked = new Set(passing.map((e) => e.item.id));
    const ranked = rank.filter((r) => asked.has(r.id));
    const mult = byViral ? await viralOf(db, [...asked], ranked) : NO_VIRAL;
    const partial = byViral && !!db.viral && ranked.some((r) => needsLibrary(r) && !mult.has(r.id));
    return { entries: sortEntries(entriesWithViral(passing, mult), f.sort, o.now), mult, partial };
  };
  const outs = async (): Promise<string[]> => {
    if (f.type && f.type !== "output") return [];
    const gens = saves.filter((s) => !s.item_id && !!s.generation_id);
    if (!gens.length) return [];
    if (!deep) return savedOutputOrder(gens, light ? new Set(gens.map((s) => s.generation_id!)) : await visibleOutputs(db, userId, gens));
    const [own, names] = await Promise.all([db.ownRows(userId, [...new Set(gens.map((s) => s.generation_id!))]), text ? db.characterNames(userId) : new Map<string, string>()]);
    return sortOutputs(filterOutputs(groupOutputs(gens, new Map(own.map((r) => [r.id, r])), rows), f, names), f.sort).map((x) => x.row.id);
  };
  const [{ entries, mult, partial }, outputs] = await Promise.all([reels(), outs()]);
  return { rows, scope, entries, outputs, mult, partial };
}

/** listSaved under one of the Hub's four sorts: rankSaved's order, then its page read whole */
async function listRanked(
  db: SavedDb,
  userId: string,
  folderId: string | null,
  o: { recursive?: boolean; filters: SavedFilters; offset?: number; limit?: number; order?: boolean; now?: number },
): Promise<ListAnswer> {
  const sort = o.filters.sort as SavedRankSort;
  const r = await rankSaved(db, userId, folderId, { recursive: !!o.recursive, filters: { ...o.filters, sort }, now: o.now });
  const offset = Number.isSafeInteger(o.offset) && o.offset! > 0 ? o.offset! : 0;
  const lim = o.limit && o.limit > 0 ? o.limit : Infinity;
  const ranked = sort === "trending" || sort === "trending_now";
  const ids = r.entries.slice(offset, offset + lim).map(entryIdOf);
  const outPage = r.outputs.slice(offset, offset + lim);
  const page = await readPage(db, userId, r.rows, r.scope, targetsOfEntries(ids), outPage, !ranked && !o.order);
  const entries = inOrder(entriesWithViral(page.entries, r.mult), entryIdOf, ids);
  const most = Math.max(r.entries.length, r.outputs.length);
  db.ask([...new Set(entries.map((e) => e.item.id))]);
  return {
    folder: folderId ? { id: folderId, path: pathOf(r.rows, folderId) } : null,
    recursive: !!o.recursive,
    entries: leanEntries(entries),
    outputs: inOrder(page.outputs, (x) => x.row.id, outPage),
    total: r.entries.length + r.outputs.length,
    offset,
    limit: Number.isFinite(lim) ? lim : Math.max(0, most - offset),
    has_more: offset + lim < most,
    entry_total: r.entries.length,
    output_total: r.outputs.length,
    ...(o.order ? { order: { entries: r.entries.map(entryIdOf), outputs: r.outputs, ...(ranked ? { viral: r.entries.map((e) => e.item.stats?.viral_multiplier ?? null) } : {}), ...(r.partial ? { partial: true as const } : {}) } } : {}),
  };
}

/** SV3: the next page of an order the reader holds: these entries (`<id>` / `<id>#<n>`) and outputs of a folder, whole,
 *  in the order asked. One no longer saved there is left out. No multiplier: the reader has them (SavedRank.viral), or asks
 *  for them apart (viralNumbers) */
export async function savedPage(
  db: SavedDb,
  userId: string,
  folderId: string | null,
  o: { recursive?: boolean; ids: readonly string[]; generationIds: readonly string[] },
): Promise<{ entries: SavedEntry[]; outputs: SavedOutput[] }> {
  const sub = !!folderId && !!o.recursive;
  const folders = db.folders(userId);
  const scope = folderId ? (sub ? subtreeIds(await folders, folderId) : [folderId]) : undefined;
  const page = await readPage(db, userId, folders, scope, targetsOfEntries(o.ids), o.generationIds, false);
  if (folderId) await folderOf(db, userId, folderId, await folders);
  const entries = inOrder(page.entries, entryIdOf, o.ids);
  db.ask([...new Set(entries.map((e) => e.item.id))]);
  return { entries: leanEntries(entries), outputs: inOrder(page.outputs, (x) => x.row.id, o.generationIds) };
}
/** SV3: the multipliers of reels already on screen (Most viewed / Most liked don't wait for them): id → the number, the
 *  ones without left out */
export async function viralNumbers(db: SavedDb, ids: readonly string[]): Promise<Record<string, number>> {
  return Object.fromEntries([...(await viralOf(db, [...new Set(ids)]))].filter((x): x is [string, number] => x[1] !== null));
}

/** SV4: an account's libraries are prepared at most once in this time, per server instance */
export const WARM_EVERY_MS = 10 * 60_000;
const warmedAt = new Map<string, number>();
/** SV4: Saved was opened: the libraries its Trending sorts need are read ahead, after the answer (`soon`), so the click on one
 *  finds them in the shared store. Never throws, nothing waits for it */
export function warmTrending(db: SavedDb, userId: string, o: { now?: number; later?: (work: () => Promise<unknown>) => void } = {}): void {
  const now = o.now ?? Date.now();
  if (!db.warmViral || now - (warmedAt.get(userId) ?? -Infinity) < WARM_EVERY_MS) return;
  warmedAt.set(userId, now);
  (o.later ?? soon)(async () => {
    const shown = (await db.shownTargets?.(userId)) ?? (await db.saves(userId));
    const ids = [...new Set(shown.map((s) => s.item_id).filter((x): x is string => !!x))];
    if (ids.length) await db.warmViral!(ids);
  });
}

/** OP7: listSaved's windowed page from the shown targets (`shown` — the scope's, kept to `rows`): the order and the totals
 *  from them, then ONLY the page's pointers (their notes, characters, files, savers) and the page's items / rows are read.
 *  The same answer as the pointer read (scripts/saved-golden.mts (OP7) and the production parity check). */
async function windowFromTargets(
  db: SavedDb,
  userId: string,
  folderId: string | null,
  rows: SavedFolderRow[],
  scope: string[] | undefined,
  shown: SaveRow[],
  o: { sort: SavedSort; offset?: number; limit?: number; recursive: boolean },
): Promise<ListAnswer> {
  const offset = Number.isSafeInteger(o.offset) && o.offset! > 0 ? o.offset! : 0;
  const lim = o.limit && o.limit > 0 ? o.limit : Infinity;
  const cut = <T,>(xs: readonly T[]): T[] => xs.slice(offset, offset + lim);
  const order = savedOrder(shown);
  const live = new Set(shown.map((s) => (s.item_id ? null : s.generation_id)).filter((x): x is string => !!x));
  const outOrder = savedOutputOrder(shown, live);
  const page = await readPage(db, userId, rows, scope, cut(order), cut(outOrder), true);
  const entries = sortEntries(page.entries, o.sort);
  const outputs = sortOutputs(page.outputs, o.sort);
  const most = Math.max(order.length, outOrder.length);
  db.ask([...new Set(entries.map((e) => e.item.id))]);
  return {
    folder: folderId ? { id: folderId, path: pathOf(rows, folderId) } : null,
    recursive: o.recursive,
    entries: leanEntries(entries),
    outputs,
    total: order.length + outOrder.length,
    offset,
    limit: Number.isFinite(lim) ? lim : Math.max(0, most - offset),
    has_more: offset + lim < most,
    entry_total: order.length,
    output_total: outOrder.length,
  };
}

// ── the folders ──
/** a rule's refusal → its status: not found 404, a name clash 409, else 400 */
const statusOf = (why: string): number => (why === SAVED_ERR.noFolder ? 404 : why.startsWith("There is already") ? 409 : 400);

export async function createFolder(db: SavedDb, userId: string, name: string, parentId: string | null): Promise<{ id: string; path: string }> {
  const rows = await db.folders(userId);
  const why = createRule(rows, parentId, name);
  if (why) throw new SavedRefusal(why, statusOf(why));
  const row = await db.insertFolder(userId, { parent_id: parentId, name });
  return { id: row.id, path: pathOf([...rows, row], row.id) };
}

export async function renameFolder(db: SavedDb, userId: string, id: string, name: string): Promise<{ id: string; path: string }> {
  const rows = await db.folders(userId);
  const why = renameRule(rows, id, name);
  if (why) throw new SavedRefusal(why, statusOf(why));
  await db.updateFolder(userId, id, { name });
  return { id, path: pathOf(rows.map((r) => (r.id === id ? { ...r, name } : r)), id) };
}

/** A4 (SV3a): two moves at the same time (A into B while B goes into A) each pass the "not into itself" rule on their own
 *  read; after the write the ancestry is read again and a move that closed a loop is undone (its old parent back) and
 *  refused — `SAVED_ERR.moveLoop`, 409. A8: a character's folder moves under another only once she is gone (its link
 *  goes with that move — only a top-level folder carries one). */
export async function moveFolder(db: SavedDb, userId: string, id: string, parentId: string | null): Promise<{ id: string; path: string }> {
  const rows = await db.folders(userId);
  const r = rows.find((x) => x.id === id);
  const herThere = r?.character_id ? (await db.characterNames(userId)).has(r.character_id) : true;
  const why = moveFolderRule(rows, id, parentId, herThere);
  if (why || !r) throw new SavedRefusal(why ?? SAVED_ERR.noFolder, statusOf(why ?? SAVED_ERR.noFolder));
  const unlink = !!parentId && !!r.character_id;
  await db.updateFolder(userId, id, { parent_id: parentId, ...(unlink ? { character_id: null } : {}) });
  if (parentId) {
    const after = await db.folders(userId);
    if (loopsAbove(after, id)) {
      // undo our own move (a failed undo leaves the loop to the tree, which still draws every folder of it)
      await db.updateFolder(userId, id, { parent_id: r.parent_id, ...(unlink && !r.parent_id ? { character_id: r.character_id } : {}) }).catch(() => undefined);
      throw new SavedRefusal(SAVED_ERR.moveLoop, 409);
    }
  }
  return { id, path: pathOf(rows.map((x) => (x.id === id ? { ...x, parent_id: parentId, ...(unlink ? { character_id: null } : {}) } : x)), id) };
}

/** the folder and its subfolders; holding saves → refused unless `force` (then only the pointers go) */
export async function deleteFolder(db: SavedDb, userId: string, id: string, force = false): Promise<{ folders: number; unsaved: number }> {
  const { row, rows } = await folderOf(db, userId, id);
  if (row.character_id && (await db.characterNames(userId)).has(row.character_id)) throw new SavedRefusal(SAVED_ERR.herFolderDelete(row.name), 409);
  const ids = subtreeIds(rows, id);
  const saves = await db.saves(userId, { folderIds: ids });
  if (saves.length && !force) {
    // both kinds count (an output in Trash too — its pointer is a save of this folder)
    const m = treeMeta(saves, rows);
    throw new SavedRefusal(SAVED_ERR.notEmpty(m.reels + m.outputs, m.outputs), 409);
  }
  await db.deleteFolders(userId, ids, { top: id, label: pathOf(rows, id) });
  return { folders: ids.length, unsaved: saves.length };
}

/** EF1 (2026-12-21): empty a folder — every save in it and in its subfolders leaves Saved, both kinds (the pointer of an
 *  output in Trash too: the folder starts fresh). The folders stay — her folder too (Delete is refused there). ONE Trash
 *  row named "<n> saves from <path>": Restore / Undo put them all back. Pointers only: no reel, output or file is touched.
 *  `outputs` = the generation rows that left (the browser's saved marks read them again) */
export async function emptyFolder(db: SavedDb, userId: string, id: string): Promise<{ unsaved: number; outputs: string[] }> {
  const { rows } = await folderOf(db, userId, id);
  const saves = await db.saves(userId, { folderIds: subtreeIds(rows, id) });
  if (!saves.length) return { unsaved: 0, outputs: [] };
  const label = `${saves.length === 1 ? "1 save" : `${saves.length} saves`} from ${pathOf(rows, id)}`;
  const unsaved = await db.deleteSaves(userId, saves.map((s) => s.id), { label });
  return { unsaved, outputs: [...new Set(saves.flatMap((s) => (s.generation_id ? [s.generation_id] : [])))] };
}

/** a folder by id, or by its path ("Anna/walking reels", case aside) — `create` makes the missing folders of a path */
export async function resolveFolderRef(db: SavedDb, userId: string, ref: string, create = false): Promise<{ id: string; path: string; created: number }> {
  const t = ref.trim();
  let rows = await db.folders(userId);
  if (isUuid(t)) {
    const r = rows.find((x) => x.id === t.toLowerCase());
    if (!r) throw new SavedRefusal(SAVED_ERR.noFolder, 404);
    return { id: r.id, path: pathOf(rows, r.id), created: 0 };
  }
  const p = splitPath(t);
  if ("error" in p) throw new SavedRefusal(p.error);
  const found = findByPath(rows, p.names);
  if (found.id) return { id: found.id, path: pathOf(rows, found.id), created: 0 };
  if (!create) throw new SavedRefusal(SAVED_ERR.noFolder, 404);
  let parent = found.parent;
  let made = 0;
  for (const name of found.rest) {
    const why = createRule(rows, parent, name);
    if (why) throw new SavedRefusal(why, statusOf(why));
    const row = await db.insertFolder(userId, { parent_id: parent, name });
    rows = [...rows, row];
    parent = row.id;
    made++;
  }
  if (!parent) throw new SavedRefusal(SAVED_ERR.noName);
  return { id: parent, path: pathOf(rows, parent), created: made };
}

// ── the pointers ──
export type SaveAnswer = { folder: { id: string; path: string }; saved: number; already: number; missing: string[] };

/** one pointer per (folder, item): new ones are written, the ones already there are left as they are (no duplicate).
*  An id may be `<id>#<n>` — one pointer per (folder, post, picture); the picture must be there (a stored POST — a
*  carousel — with that many files; else `missing`, as given); the whole post and its picture are two pointers. */
export async function saveItems(db: SavedDb, userId: string, folderId: string, ids: readonly string[], characterId: string | null = null, note: string | null = null): Promise<SaveAnswer> {
  const { rows } = await folderOf(db, userId, folderId);
  if (characterId && !(await db.ownsCharacter(userId, characterId))) throw new SavedRefusal(SAVED_ERR.badCharacter);
  const want = targetsOf(ids);
  await needPictures(db, want);
  const posts = [...new Set(want.map((t) => t.id))];
  const stored = posts.length ? await db.storedIds(posts) : new Set<string>();
  // a picture: its post's files, as the store answers them (only for the posts a picture is asked of)
  const asked = [...new Set(want.filter((t) => t.index >= 0 && stored.has(t.id)).map((t) => t.id))];
  const media = asked.length ? await db.items(userId, asked) : new Map<string, TrendingItem>();
  const ok = (t: Target) => {
    if (!stored.has(t.id)) return false;
    if (t.index < 0) return true;
    const it = media.get(t.id);
    return !!it && it.type === "carousel" && t.index < it.media.length;
  };
  const missing = want.filter((t) => !ok(t)).map((t) => t.ref);
  const held = posts.length ? await db.saves(userId, { folderIds: [folderId], itemIds: posts }) : [];
  const there = new Set(held.map(pointerOf));
  const fresh = want.filter((t) => ok(t) && !there.has(pointerKey(t.id, t.index)));
  const saved = fresh.length ? await db.insertSaves(userId, fresh.map((t) => ({ folder_id: folderId, item_id: t.id, media_index: t.index, character_id: characterId, note }))) : 0;
  // SN1: a note given to items already here: it is added to theirs (what they hold stays)
  if (note) {
    const asked = new Set(want.map((t) => pointerKey(t.id, t.index)));
    await addNotes(db, userId, held.filter((s) => asked.has(pointerOf(s) ?? "")), note);
  }
  // SV2a: each new picture pointer keeps its own copy of the picture — after the answer (a failed pin = file null)
  const pins = fresh.filter((t) => t.index >= 0 && media.has(t.id)).map((t) => ({ folder_id: folderId, item: media.get(t.id)!, index: t.index }));
  if (saved && pins.length) db.pin(userId, pins);
  // a saved reel lands on our storage on demand (a library reel is still lazy) — after the answer
  db.ask(posts.filter((id) => stored.has(id)));
  return { folder: { id: folderId, path: pathOf(rows, folderId) }, saved, already: want.length - missing.length - saved, missing };
}

/** one pointer per (folder, output row) to the user's OWN finished rows (an id that is not theirs — archived, or not
 *  completed — is `missing`); the pointer's character = the row's own (never a free choice; a character that is gone → none) */
export async function saveOutputs(db: SavedDb, userId: string, folderId: string, ids: readonly string[], note: string | null = null): Promise<SaveAnswer> {
  const { rows } = await folderOf(db, userId, folderId);
  const want = [...new Set(ids.map((x) => x.toLowerCase()))];
  // SV1 audit (2026-12-05): only a finished generation is saved — a running, failed or cancelled one is `missing` (the
  // answer's shape as for a row that is not the user's)
  const own = new Map((await db.ownRows(userId, want)).filter((r) => r.status === "completed").map((r) => [r.id, r]));
  const missing = want.filter((id) => !own.has(id));
  const there = new Set((await db.saves(userId, { folderIds: [folderId], generationIds: want })).map((s) => s.generation_id));
  const fresh = want.filter((id) => own.has(id) && !there.has(id));
  // the rows' characters, checked once each (the FK: a character that is gone is not written)
  const chars = [...new Set(fresh.map((id) => rowCharacterOf(own.get(id)!)).filter((c): c is string => !!c && isUuid(c)))];
  const ok = new Set<string>();
  for (const c of chars) if (await db.ownsCharacter(userId, c)) ok.add(c);
  const charOf = (id: string) => {
    const c = rowCharacterOf(own.get(id)!);
    return c && ok.has(c) ? c : null;
  };
  const saved = fresh.length ? await db.insertSaves(userId, fresh.map((generation_id) => ({ folder_id: folderId, generation_id, character_id: charOf(generation_id), note }))) : 0;
  return { folder: { id: folderId, path: pathOf(rows, folderId) }, saved, already: want.length - missing.length - saved, missing };
}

/** the route's / the tool's one answer for a body with both lists — one count over both kinds */
export function mergeSaves(a: SaveAnswer | null, b: SaveAnswer | null): SaveAnswer {
  if (!a) return b!;
  if (!b) return a;
  return { folder: a.folder, saved: a.saved + b.saved, already: a.already + b.already, missing: [...a.missing, ...b.missing] };
}

/** SS3 (2026-12-03): the Studio's Save — its outputs named by their files → the user's generation rows, in the files'
 *  order (what the Save picker saves), and the folder the picker starts on: her content folder when it can tell
 *  (`homeInside`), else her own folder, for the character most of them are of (a tie: the first file's) — CF1: her folder
 *  is the one linked to her (`characterFolder`, made and linked here when she has none). SL7 (2026-12-21): no Generations
 *  folder any more — an output that fits no content folder sits loose in her own folder; no character = no start ("").
 *  `missing` = the files that are no output of the user's (a browser-only frame or drawing, an archived row, another
 *  account's). */
export type OutputsFound = { rows: string[]; missing: number; home: string };
/** SL6: params.originals ("<item id>#<n>", OG1) → the item ids, once each, in order */
export function originalItemsOf(v: unknown): string[] {
  const out: string[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    if (typeof x !== "string") continue;
    const id = x.replace(/#\d+$/, "");
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}
/** SL6 (the owner 12-17: "when we save content, we want to save it to that exact folder" — Anna branding, Elena's Biker
 *  girl…): where in her folders (`scope` = her folder and every one under it) a Save of these rows starts —
 *    1. the folder that holds the reels they were made from (most of them; a tie: the newest save there)
 *    2. else the folder this person (`actor`; null = anyone) last saved an output into, inside her folders
 *  null = neither (the caller keeps her own folder). Reads only. */
export async function homeInside(db: SavedDb, userId: string, scope: readonly string[], rowIds: readonly string[], actor: string | null): Promise<string | null> {
  if (!scope.length) return null;
  const sources = rowIds.length && db.sourcesOfRows ? await db.sourcesOfRows(userId, rowIds) : new Map<string, string[]>();
  const items = [...new Set([...sources.values()].flat())];
  const best = (saves: readonly SaveRow[]): string | null => {
    const by = new Map<string, { n: number; at: string }>();
    for (const s of saves) {
      const b = by.get(s.folder_id) ?? { n: 0, at: "" };
      by.set(s.folder_id, { n: b.n + 1, at: s.created_at > b.at ? s.created_at : b.at });
    }
    return [...by].sort((a, b) => b[1].n - a[1].n || (a[1].at < b[1].at ? 1 : a[1].at > b[1].at ? -1 : 0))[0]?.[0] ?? null;
  };
  if (items.length) {
    const held = await db.saves(userId, { folderIds: scope, itemIds: items });
    const at = best(held.filter((s) => !!s.item_id && items.includes(s.item_id)));
    if (at) return at;
  }
  const mine = (await db.saves(userId, { folderIds: scope })).filter((s) => !s.item_id && !!s.generation_id && (!actor || s.saved_by === actor));
  let last: SaveRow | null = null;
  for (const s of mine) if (!last || s.created_at > last.created_at) last = s;
  return last?.folder_id ?? null;
}
export async function findOutputs(db: SavedDb, userId: string, urls: readonly string[], actor: string | null = null): Promise<OutputsFound> {
  const want = [...new Set(urls)];
  const byUrl = want.length ? await db.rowIdsOfUrls(userId, want) : new Map<string, string>();
  const ids = [...new Set(byUrl.values())];
  const [rows, names] = await Promise.all([ids.length ? db.ownRows(userId, ids) : Promise.resolve([] as OwnRow[]), db.characterNames(userId)]);
  const own = new Map(rows.map((r) => [r.id, r]));
  const order: string[] = [];
  let missing = 0;
  for (const u of want) {
    const id = byUrl.get(u);
    if (!id || !own.has(id)) missing++;
    else if (!order.includes(id)) order.push(id);
  }
  // her: the character most of them are of (one that is there); equal counts keep the first file's (the sort is stable)
  const counts = new Map<string, number>();
  for (const id of order) {
    const c = rowCharacterOf(own.get(id)!);
    if (c && names.has(c)) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const her = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const folder = her ? await characterFolder(db, userId, { id: her, name: names.get(her) ?? null }) : null;
  const home = folder?.name ?? "";
  if (!folder) return { rows: order, missing, home };
  // SL6: the content folder of hers it belongs in (its reels' folder, else the last one used) — a failed read keeps her own folder
  try {
    const rows = await db.folders(userId);
    const at = await homeInside(db, userId, subtreeIds(rows, folder.id), order, actor);
    return { rows: order, missing, home: at ? pathOf(rows, at) : home };
  } catch (e) {
    console.warn(`saved: the Save's start folder was not read: ${e instanceof Error ? e.message : String(e)}`);
    return { rows: order, missing, home };
  }
}

// ── CF1 · her folder (2026-12-03: every character owns one top-level folder, linked by her id; docs/SAVED.md) ──
/** the character's folder — the top-level one linked to her; when she has none: a free top-level folder named as she is
 *  is linked, else one is made (model.characterFolderPlan). Two callers racing: the loser reads the winner's. */
export async function characterFolder(db: SavedDb, userId: string, her: { id: string; name: string | null }): Promise<{ id: string; name: string }> {
  for (let attempt = 0; ; attempt++) {
    const rows = await db.folders(userId);
    const mine = rows.find((r) => r.character_id === her.id && !r.parent_id);
    if (mine) return { id: mine.id, name: mine.name };
    const plan = characterFolderPlan(rows, her.name);
    try {
      if ("link" in plan) {
        await db.updateFolder(userId, plan.link, { character_id: her.id });
        return { id: plan.link, name: rows.find((r) => r.id === plan.link)!.name };
      }
      const row = await db.insertFolder(userId, { parent_id: null, name: plan.make, character_id: her.id });
      return { id: row.id, name: row.name };
    } catch (e) {
      // a clash (her link or the name taken in between): read again, once
      if (attempt > 0 || !(e instanceof SavedRefusal)) throw e;
    }
  }
}
/** CF1: a character renamed → her folder takes her new name (kept as it is when another top-level folder holds that
 *  name); she has no folder yet → one is made */
export async function renameCharacterFolder(db: SavedDb, userId: string, her: { id: string; name: string | null }): Promise<void> {
  const rows = await db.folders(userId);
  const mine = rows.find((r) => r.character_id === her.id && !r.parent_id);
  if (!mine) {
    await characterFolder(db, userId, her);
    return;
  }
  const name = renamedFolderOf(rows, mine.id, her.name);
  if (name) await db.updateFolder(userId, mine.id, { name });
}

/** the pointers of these reels / outputs in one folder (null = in every one of the user's folders — never the Trash's) —
 *  never the reels or the rows themselves. `<id>#<n>` takes that picture's pointer only; a bare id the whole post's. */
export async function unsave(db: SavedDb, userId: string, folderId: string | null, ids: readonly string[], generationIds: readonly string[] = []): Promise<{ removed: number }> {
  const targets = targetsOf(ids);
  if (!targets.length && !generationIds.length) return { removed: 0 };
  await needPictures(db, targets);
  const rows = await db.folders(userId);
  if (folderId) await folderOf(db, userId, folderId, rows);
  const posts = [...new Set(targets.map((t) => t.id))];
  const want = new Set(targets.map((t) => pointerKey(t.id, t.index)));
  const saves = inOwn(
    await db.saves(userId, { ...(folderId ? { folderIds: [folderId] } : {}), ...(posts.length ? { itemIds: posts } : {}), ...(generationIds.length ? { generationIds: generationIds.map((x) => x.toLowerCase()) } : {}) }),
    rows,
  ).filter((s) => {
    const k = pointerOf(s);
    return !k || want.has(k);
  });
  const where = folderId ? rows.find((r) => r.id === folderId) : null;
  const label = `${saves.length === 1 ? "1 save" : `${saves.length} saves`}${where ? ` from ${pathOf(rows, where.id)}` : ""}`;
  const removed = saves.length ? await db.deleteSaves(userId, saves.map((s) => s.id), { label }) : 0;
  return { removed };
}

/** SN1: one save's note (the lightbox's Edit); a save that is gone → a 404 in words */
export async function setSaveNote(db: SavedDb, userId: string, id: string, note: string | null): Promise<{ id: string; note: string | null }> {
  if (!(await db.setNote(userId, [id], note))) throw new SavedRefusal(SAVED_ERR.noSave, 404);
  return { id, note };
}
/** SN1: a note added to these saves (note.ts addToNote), the ones that end up with the same text in one write → how many
 *  took it, and how many were already full */
async function addNotes(db: SavedDb, userId: string, saves: readonly { id: string; note: string | null }[], note: string): Promise<{ added: number; full: number }> {
  const by = new Map<string, string[]>();
  let full = 0;
  for (const s of saves) {
    const next = addToNote(s.note, note);
    if (next === null) full++;
    else by.set(next, [...(by.get(next) ?? []), s.id]);
  }
  let added = 0;
  for (const [text, ids] of by) added += await db.setNote(userId, ids, text);
  return { added, full };
}
/** SN1: Select mode's note, added to each picked save; none of them there any more → a 404 in words */
export async function addSaveNotes(db: SavedDb, userId: string, ids: readonly string[], note: string): Promise<{ added: number; full: number }> {
  const held = await db.notesOf(userId, ids);
  if (!held.length) throw new SavedRefusal(SAVED_ERR.noSave, 404);
  return addNotes(db, userId, held, note);
}

/** from one folder to another: a reel / an output already in `to` keeps that pointer and loses the one in `from`.
*  `<id>#<n>` moves that picture's pointer only (the whole post's stays), a bare id the whole post's. */
export async function moveItems(db: SavedDb, userId: string, from: string, to: string, ids: readonly string[], generationIds: readonly string[] = []): Promise<{ moved: number; already: number; folder: { id: string; path: string } }> {
  if (from === to) throw new SavedRefusal(SAVED_ERR.sameFolder);
  const targets = targetsOf(ids);
  await needPictures(db, targets);
  const rows = await db.folders(userId);
  await folderOf(db, userId, from, rows);
  await folderOf(db, userId, to, rows);
  const posts = [...new Set(targets.map((t) => t.id))];
  const want = new Set(targets.map((t) => pointerKey(t.id, t.index)));
  const q = { ...(posts.length ? { itemIds: posts } : {}), ...(generationIds.length ? { generationIds: [...new Set(generationIds.map((x) => x.toLowerCase()))] } : {}) };
  if (!q.itemIds && !q.generationIds) return { moved: 0, already: 0, folder: { id: to, path: pathOf(rows, to) } };
  const asked = (s: SaveRow) => {
    const k = pointerOf(s);
    return !k || want.has(k);
  };
  const [inFrom, inTo] = await Promise.all([db.saves(userId, { folderIds: [from], ...q }), db.saves(userId, { folderIds: [to], ...q })]);
  const there = new Set(inTo.filter(asked).map((s) => targetOf(s)));
  const leaving = inFrom.filter(asked);
  const drop = leaving.filter((s) => there.has(targetOf(s))).map((s) => s.id);
  const move = leaving.filter((s) => !there.has(targetOf(s))).map((s) => s.id);
  // SV2a: a pointer that goes because `to` holds the same target hands its file to the one kept (when that has none)
  for (const s of leaving) {
    if (!s.file || !there.has(targetOf(s))) continue;
    const kept = inTo.find((x) => targetOf(x) === targetOf(s));
    if (kept && !kept.file) await db.setFile(userId, { id: kept.id }, s.file);
  }
  // SN1: and its note joins the kept one's
  for (const s of leaving) {
    if (!s.note || !there.has(targetOf(s))) continue;
    const kept = inTo.find((x) => targetOf(x) === targetOf(s));
    const note = kept ? joinNotes(kept.note, s.note) : null;
    if (kept && note !== kept.note) await db.setNote(userId, [kept.id], note);
  }
  const moved = move.length ? await db.moveSaves(userId, move, to, from) : 0;
  if (drop.length) await db.deleteSaves(userId, drop);
  return { moved, already: drop.length, folder: { id: to, path: pathOf(rows, to) } };
}

// ── the database (the service role; every call scoped to the user) ──
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
type PgErr = { code?: string | null; message: string } | null;
/** SV1 audit (2026-12-05): a pointer write meeting the unique key (another save of the same item into that folder at
 *  the same time) — never worded as a folder-name clash */
export const POINTER_CLASH = "That item is already saved in that folder (another save landed at the same time). Reload and try again.";
/** the folder writes word their own clash (insertFolder / updateFolder); every other write here is a pointer's */
function check(e: PgErr, what: string): void {
  if (!e) return;
  if (MISSING.has(e.code ?? "")) throw new SavedMissingError();
  if (e.code === "23505") throw new SavedRefusal(what.startsWith("folder") ? SAVED_ERR.clash("that name") : POINTER_CLASH, 409);
  throw new Error(`saved ${what}: ${e.message || e.code || "no answer from the database"}`);
}
const SAVE_COLS = "id, folder_id, item_id, generation_id, character_id, note, sort, created_at";
/** the column the pictures need (read only once the probe saw it) */
const MEDIA_COL = "media_index";
const FOLDER_COLS = "id, parent_id, name, sort, created_at, updated_at, character_id";
/** the `system` column was missing at this time (ms) — the folder reads skip its filter for a minute (one refused
*  read a minute per instance until the migration is applied; server-side, never in a browser) */
let noSystemColumnAt = 0;
const SYSTEM_RECHECK_MS = 60_000;
const chunks = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
/** the reads in flight at once (the store's in(...) chunks) */
const PARALLEL = 10;
/** SV3: the rank's light rows: ids a read (its URL stays under 8 kB) and reads in flight (2,400 reels in one go) */
export const RANK_CHUNK = 150;
const RANK_PARALLEL = 16;
/** one read per chunk, ≤ `most` in flight — the answers in the chunks' order */
async function eachChunk<T, R>(parts: readonly T[], read: (part: T) => Promise<R>, most = PARALLEL): Promise<R[]> {
  const out: R[] = new Array(parts.length);
  let next = 0;
  const worker = async () => {
    while (next < parts.length) {
      const i = next++;
      out[i] = await read(parts[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(most, parts.length) }, worker));
  return out;
}

/** is saved_items.media_index there (one probe per instance, kept: true for good, false re-asked after a minute —
*  trash.ts trashReadyServer's shape). Server-side only: a browser never asks for the column. */
let picturesProbe: { ready: boolean; at: number } | null = null;
const PICTURES_RECHECK_MS = 60_000;
export async function savedPicturesReady(admin: SupabaseClient): Promise<boolean> {
  if (picturesProbe && (picturesProbe.ready || Date.now() - picturesProbe.at < PICTURES_RECHECK_MS)) return picturesProbe.ready;
  try {
    const { error } = await admin.from("saved_items").select(MEDIA_COL).limit(0);
    // the column missing → not applied; the table missing → the reads say so themselves; any other trouble → not known:
    // read as not applied, asked again soon
    picturesProbe = { ready: !error, at: Date.now() };
    if (error && !isMissingColumn(error) && !MISSING.has(error.code ?? "")) console.warn(`saved pictures probe: ${error.message}`);
  } catch (e) {
    picturesProbe = { ready: false, at: Date.now() };
    console.warn(`saved pictures probe: ${e instanceof Error ? e.message : String(e)}`);
  }
  return picturesProbe.ready;
}
/** SV2a: is saved_items.file there — the same probe's shape (true for good, false re-asked after a minute) */
let fileProbe: { ready: boolean; at: number } | null = null;
const FILE_COL = "file";
export async function savedFileReady(admin: SupabaseClient): Promise<boolean> {
  if (fileProbe && (fileProbe.ready || Date.now() - fileProbe.at < PICTURES_RECHECK_MS)) return fileProbe.ready;
  try {
    const { error } = await admin.from("saved_items").select(FILE_COL).limit(0);
    fileProbe = { ready: !error, at: Date.now() };
    if (error && !isMissingColumn(error) && !MISSING.has(error.code ?? "")) console.warn(`saved file probe: ${error.message}`);
  } catch (e) {
    fileProbe = { ready: false, at: Date.now() };
    console.warn(`saved file probe: ${e instanceof Error ? e.message : String(e)}`);
  }
  return fileProbe.ready;
}
/** the goldens: forget the probes (each recording client answers its own) — the pictures' and the file's */
export function resetSavedPicturesProbe(): void {
  picturesProbe = null;
  fileProbe = null;
  noShownFnAt = 0;
}

// ── SV2a: a picture's own file ──
/** a newly saved picture to pin: its pointer (folder, post, picture) and the post as the store answers it */
export type PicturePin = { folder_id: string; item: TrendingItem; index: number };
/** copies picture `index` of `item` to our storage → the file to keep (pinPictures checks it is ours) */
export type PictureCopier = (userId: string, item: TrendingItem, index: number) => Promise<SavedFile>;
/** an address without its query string / fragment (a signed link's token never lands in a row or a log) */
const bareUrl = (u: string): string => u.split(/[?#]/)[0];
/** a message without any URL's query string (the pin's one warn line) */
const bareText = (s: string): string => s.replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, "$1").slice(0, 300);

/** the pin's key: uploads/{user}/trending/{post}/{n}-{h}.{ext} (`seg` = copy.ts storageSegment — every segment
 *  sanitized). h = sha1 (10 hex) of the source's address without its query; SV2c: for a source on OUR storage, of that
 *  address + "#" + its `version` (storedVersionOf: the ETag, else size + last-modified) — so a reused key always means the
 *  SAME BYTES (an agency key re-written with another picture gets another key). No version = the remote key, unchanged.
 *  Pure. */
export const savedPictureKey = (seg: (s: string) => string, userId: string, itemId: string, n: number, src: string, ext: string, version?: string | null): string =>
  `uploads/${seg(userId)}/trending/${seg(itemId)}/${n}-${createHash("sha1").update(version ? `${bareUrl(src)}#${version}` : bareUrl(src)).digest("hex").slice(0, 10)}.${seg(ext)}`;

/** SV2c: a stored object's version for its pin key — its ETag, else "<size>-<last-modified ms>", else null. Pure. */
export const storedVersionOf = (h: Pick<R2Head, "etag" | "size" | "lastModified">): string | null =>
  h.etag ? h.etag : h.size != null && h.lastModified != null ? `${h.size}-${h.lastModified}` : null;
/** SV2c: the bucket key of a file on OUR storage (decoded; the address without its query), or null. Pure. */
export function ownStorageKeyOf(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const segs = storageKeySegments(bareUrl(url));
  return segs ? segs.join("/") : null;
}
/** SV2c: a key in a SHARED namespace — the agency's `trends/…` or the store's `trending/…` (storagePath.ts
 *  SHARED_STORAGE_ROOT / _2): never the save's own. Pure. */
export const isSharedStorageKey = (key: string): boolean => {
  const root = key.split("/")[0].toLowerCase();
  return root === SHARED_STORAGE_ROOT || root === SHARED_STORAGE_ROOT_2;
};
/** SV2c: a pinned file that is a SHARED object (pinned before SV2c, when such a source passed through): its key or its
 *  address under trends/ or trending/. Pure. */
export const isSharedSavedFile = (f: Pick<SavedFile, "url" | "key"> | null | undefined): boolean => {
  if (!f) return false;
  const k = ownStorageKeyOf(f.url);
  return (!!f.key && isSharedStorageKey(f.key)) || (!!k && isSharedStorageKey(k));
};
/** SV2c: THIS user's own pin key — uploads/{user}/trending/{post}/{n}-{10 hex}.{ext}, as savedPictureKey writes it. Pure. */
export const isOwnPinKey = (seg: (s: string) => string, userId: string, key: string): boolean =>
  new RegExp(`^uploads/${seg(userId)}/trending/[A-Za-z0-9_-]{1,80}/\\d+-[0-9a-f]{10}\\.[A-Za-z0-9_-]{1,80}$`).test(key);

/** SV2c: the bucket as the pin uses it (r2.ts headR2 / copyInR2; the goldens give a memory one) */
export type SavedBucket = {
  head(key: string): Promise<R2Head | null>;
  copy(srcKey: string, dstKey: string, opts: { contentType: string; ifMatch?: string | null }): Promise<{ url: string }>;
};
const r2Bucket = async (): Promise<SavedBucket> => {
  const { headR2, copyInR2 } = await import("@/lib/r2");
  return { head: headR2, copy: copyInR2 };
};
/** a stored source as the pin reads it (a post's media, or a pinned file) */
type StoredSource = { url: string; kind: "image" | "video"; content_type?: string | null; poster_url?: string | null };

/** SV2c: the file to pin when its source sits on OUR storage. THIS user's own pin passes through as it is. Anything
 *  else (the agency's `trends/…` — a key named by position, re-written on a re-import, deleted by a purge —, the store's
 *  `trending/…`, any other key) → the save's OWN copy: a HEAD of the source (gone → throws), the key named by its address
 *  + version, HEAD-and-reuse there, else a server-side copy (r2.ts copyInR2, pinned to the source's ETag). A video's poster:
 *  the source's poster object copied next to the copy (HEAD-and-reuse); none there → no poster_url (no ffmpeg here — the
 *  screens' own poster fallback applies). Nothing is ever written outside uploads/{user}/trending/. */
export async function copyStoredPicture(userId: string, itemId: string, n: number, m: StoredSource, bucket?: SavedBucket): Promise<SavedFile> {
  const { extOf, storageSegment: seg } = await import("@/lib/trending/copy");
  const src = bareUrl(m.url);
  const srcKey = ownStorageKeyOf(src);
  if (!srcKey) throw new Error(`picture ${n + 1}: not a file on our storage`);
  const fallback = m.kind === "video" ? "video/mp4" : "image/jpeg";
  if (isOwnPinKey(seg, userId, srcKey)) {
    const poster = m.kind === "video" ? (isOwnStorageUrl(m.poster_url) ? bareUrl(m.poster_url) : posterUrlOf(src)) : null;
    const type = mediaType(m.content_type ?? "", ["image", "video"]) ?? typeOfExt(srcKey.split(".").pop()) ?? fallback;
    return { url: src, ...(poster ? { poster_url: poster } : {}), key: srcKey, content_type: type };
  }
  const bk = bucket ?? (await r2Bucket());
  const head = await bk.head(srcKey);
  if (!head) throw new Error(`picture ${n + 1}: its file is no longer on our storage`);
  const version = storedVersionOf(head);
  if (!version) throw new Error(`picture ${n + 1}: its file has no version to name the copy by`);
  const type = mediaType(m.content_type ?? "", ["image", "video"]) ?? mediaType(head.contentType ?? "", ["image", "video"]) ?? typeOfExt(srcKey.split(".").pop()) ?? fallback;
  const ext = extOf({ content_type: type, url: src, kind: m.kind });
  const key = savedPictureKey(seg, userId, itemId, n, src, ext, version);
  if (isSharedStorageKey(key) || !key.startsWith("uploads/")) throw new Error(`picture ${n + 1}: refused to write outside the user's folder`);
  const url = (await bk.head(key)) ? `${storageBase()}/${key}` : (await bk.copy(srcKey, key, { contentType: type, ifMatch: head.etag })).url;
  let poster: string | null = null;
  if (m.kind === "video") {
    try {
      const to = posterKeyOf(key);
      if (await bk.head(to)) poster = `${storageBase()}/${to}`;
      else {
        const from = (isOwnStorageUrl(m.poster_url) && ownStorageKeyOf(m.poster_url)) || posterKeyOf(srcKey);
        const ph = await bk.head(from);
        if (ph) poster = (await bk.copy(from, to, { contentType: mediaType(ph.contentType ?? "", ["image"]) ?? "image/jpeg", ifMatch: ph.etag })).url;
      }
    } catch {
      poster = null; // a poster that could not be copied never fails the pin
    }
  }
  return { url, ...(poster ? { poster_url: poster } : {}), key, content_type: type, src };
}

/** The default copier. A picture on OUR storage → copyStoredPicture (SV2c: the save's own copy, unless it is already this
 *  user's pin). A remote one → copy.ts's copyMany (the one copier) to the per-user key
 *  uploads/{user}/trending/{post}/{n}-{hash of the source's address}.{ext}: HEAD-and-reuse there can only meet the SAME
 *  picture (a post re-read with its pictures reordered gets new keys — the plain {n} key could answer another picture). */
export async function copySavedPicture(userId: string, item: TrendingItem, index: number, bucket?: SavedBucket): Promise<SavedFile> {
  const m = item.media[index];
  if (!m?.url) throw new Error(`picture ${index + 1} has no link`);
  if (isOwnStorageUrl(m.url)) return copyStoredPicture(userId, item.id, index, m, bucket);
  const { copyMany, extOf, storageSegment: seg } = await import("@/lib/trending/copy");
  const src = bareUrl(m.url);
  const keyFor = (it: TrendingItem, n: number, ext: string) => savedPictureKey(seg, userId, it.id, n, src, ext);
  const [f] = await copyMany(userId, [{ item, which: [index] }], { keyFor });
  if (!f?.url) throw new Error(`picture ${index + 1} was not copied`);
  const type = mediaType(m.content_type, ["image", "video"]) ?? typeOfExt(bareUrl(f.url).split(".").pop()) ?? (m.kind === "video" ? "video/mp4" : "image/jpeg");
  const key = keyFor(item, index, extOf(m));
  const poster = f.kind === "video" ? posterUrlOf(f.url) : null;
  return { url: f.url, ...(poster ? { poster_url: poster } : {}), key, content_type: type, src };
}

/** SV2c (the backfill's --repin-shared): a pointer pinned BEFORE SV2c whose file is a shared object (isSharedSavedFile)
 *  → its own copy, made from the FILE's own address (not the post's place today), then `replaceSharedFile` (the one
 *  sanctioned replacement). → 1 when the row took it, 0 when it no longer held that file. Throws when the copy fails. */
export async function repinSharedFile(
  db: Pick<SavedDb, "replaceSharedFile">,
  userId: string,
  row: { id: string; item_id: string; media_index: number; file: SavedFile },
  bucket?: SavedBucket,
): Promise<number> {
  if (!isSharedSavedFile(row.file)) return 0;
  const m: StoredSource = { url: row.file.url, kind: savedFileKind(row.file), content_type: row.file.content_type ?? null, poster_url: row.file.poster_url ?? null };
  const to = savedFileOf(await copyStoredPicture(userId, row.item_id, row.media_index, m, bucket));
  if (!to || isSharedSavedFile(to)) throw new Error(`${pictureRef(row.item_id, row.media_index)}: the copy is not the save's own`);
  return db.replaceSharedFile(userId, row.id, row.file, to);
}

/** Pin newly saved pictures: without the file column nothing at all; else each picture copied (`copy`), checked to be on
*  our storage (savedFileOf), then written where the pointer has no file yet. A failure leaves `file` null (the pointer
*  reads by position, as before) and logs ONE warn line (no query string). Never throws. → how many rows took a file. */
export async function pinPictures(db: Pick<SavedDb, "fileReady" | "setFile">, userId: string, pins: readonly PicturePin[], copy: PictureCopier = copySavedPicture): Promise<number> {
  try {
    if (!pins.length || !(await db.fileReady())) return 0;
  } catch {
    return 0;
  }
  let n = 0;
  const { parallel } = await import("@/lib/parallel");
  await parallel([...pins], 4, async (p) => {
    const ref = pictureRef(p.item.id, p.index);
    try {
      const file = savedFileOf(await copy(userId, p.item, p.index));
      if (!file) {
        console.warn(`saved pin ${ref}: the copy is not on our storage — not pinned`);
        return;
      }
      n += await db.setFile(userId, { folder_id: p.folder_id, item_id: p.item.id, media_index: p.index }, file);
    } catch (e) {
      console.warn(`saved pin ${ref}: ${bareText(e instanceof Error ? e.message : String(e))}`);
    }
  });
  return n;
}

/** the file write (dbSaved.setFile): own storage only, only where the pointer has none */
async function writeFile(admin: SupabaseClient, userId: string, at: { id: string } | { folder_id: string; item_id: string; media_index: number }, file: SavedFile): Promise<number> {
  const f = savedFileOf(file);
  if (!f || !(await savedFileReady(admin))) return 0;
  const q = admin.from("saved_items").update({ file: f }).eq("user_id", userId);
  const where = "id" in at ? q.eq("id", at.id) : q.eq("folder_id", at.folder_id).eq("item_id", at.item_id).eq("media_index", at.media_index);
  const { data, error } = await where.is("file", null).select("id");
  if (error && (isMissingColumn(error) || MISSING.has(error.code ?? ""))) {
    fileProbe = { ready: false, at: Date.now() };
    return 0;
  }
  check(error, "file write");
  return (data ?? []).length;
}

/** SV2c: the one sanctioned replacement (dbSaved.replaceSharedFile) — only a row still holding exactly that shared file */
async function replaceShared(admin: SupabaseClient, userId: string, id: string, from: SavedFile, to: SavedFile): Promise<number> {
  const f = savedFileOf(to);
  if (!f || isSharedSavedFile(f) || !isSharedSavedFile(from) || !(await savedFileReady(admin))) return 0;
  const { data, error } = await admin.from("saved_items").update({ file: f }).eq("user_id", userId).eq("id", id).eq("file->>url", from.url).select("id");
  check(error, "file repin");
  return (data ?? []).length;
}

/** work after the answer (next/server after() in a request; else in the background) — never throws */
function soon(work: () => Promise<unknown>): void {
  const run = () => work().catch((e) => console.warn(`saved: ${e instanceof Error ? e.message : String(e)}`));
  try {
    after(run);
  } catch {
    void run();
  }
}

/** `team.by` = the person saving (saved_items.saved_by, saved_folders.created_by on every new row — team.ts actorOf;
*  null = nothing stamped); `team.columns` = the team columns are there (the pointers' reads carry saved_by, the outputs'
*  rows started_by — the Saved page's "Saved by X" and its Person filter in team mode). Absent = neither (the MCP, the goldens). See docs/TEAM.md. */
/** OP7: saved_shown_targets is not there (supabase/2026-12-07-op7-saved-shown-targets.sql not applied) or failed: asked again
 *  after a while, the old reads meanwhile */
let noShownFnAt = 0;
const SHOWN_RECHECK_MS = 5 * 60_000;
/** a function PostgREST does not know (its schema cache: PGRST202) or Postgres does not have (42883) */
const isMissingFunction = (e: PgErr): boolean => !!e && (e.code === "PGRST202" || e.code === "42883");
/** saved_shown_targets' answer ({ folder: [[item_id, generation_id, media_index, at], …] }) → the targets; an entry of
 *  another shape is dropped */
export function shownTargetsOf(data: unknown): ShownTarget[] {
  const out: ShownTarget[] = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) return out;
  for (const [folder_id, list] of Object.entries(data as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    for (const e of list) {
      if (!Array.isArray(e) || typeof e[3] !== "string") continue;
      const item_id = typeof e[0] === "string" && e[0] ? e[0] : null;
      const generation_id = !item_id && typeof e[1] === "string" && e[1] ? e[1] : null;
      if (!item_id && !generation_id) continue;
      out.push({ folder_id, item_id, generation_id, media_index: typeof e[2] === "number" ? e[2] : -1, created_at: e[3] });
    }
  }
  return out;
}

export function dbSaved(admin: SupabaseClient, team: { by?: string | null; columns?: boolean } = {}): SavedDb {
  const by = team.by ? { saved_by: team.by } : {};
  const madeBy = team.by ? { created_by: team.by } : {};
  const byCol = team.columns ? ", saved_by" : "";
  // FL1: who made an output no workflow run stands for (a Studio carousel's slides) — the page's "Made by" filter
  const starterCol = team.columns ? ", started_by" : "";
  return {
    async folders(userId) {
      const out: SavedFolderRow[] = [];
      // the owner's own folders only (the system Trash stays out — see the header); without the column, every folder
      let own = Date.now() - noSystemColumnAt > SYSTEM_RECHECK_MS;
      // PostgREST clamps a read at 1,000 rows: page through (a tree of > 20,000 folders is not a tree anyone keeps)
      for (let from = 0; from < 20_000; from += 1000) {
        const page = () => {
          const q = admin.from("saved_folders").select(FOLDER_COLS).eq("user_id", userId);
          return (own ? q.is("system", null) : q).order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + 999);
        };
        let { data, error } = await page();
        if (own && error && isMissingColumn(error)) {
          noSystemColumnAt = Date.now();
          own = false;
          ({ data, error } = await page());
        }
        check(error, "folders read");
        out.push(...((data ?? []) as SavedFolderRow[]));
        if ((data ?? []).length < 1000) break;
      }
      return out;
    },
    async insertFolder(userId, row) {
      const { data, error } = await admin.from("saved_folders").insert({ user_id: userId, parent_id: row.parent_id, name: row.name, ...(row.character_id ? { character_id: row.character_id } : {}), ...madeBy }).select(FOLDER_COLS).single();
      if (error?.code === "23505") throw new SavedRefusal(SAVED_ERR.clash(row.name), 409);
      check(error, "folder write");
      return data as SavedFolderRow;
    },
    async updateFolder(userId, id, patch) {
      const { error } = await admin.from("saved_folders").update({ ...patch, updated_at: new Date().toISOString() }).eq("user_id", userId).eq("id", id);
      if (error?.code === "23505") throw new SavedRefusal(SAVED_ERR.clash(patch.name ?? "that name"), 409);
      check(error, "folder write");
    },
    async deleteFolders(userId, ids, trash) {
      // the whole subtree goes with its top folder (the FK cascades): one Trash row; the Trash not set up yet → the plain delete
      if (trash && (await trashDelete(admin, userId, "saved_folder", [trash.top], { label: trash.label }))) return;
      for (const part of chunks(ids, 200)) {
        const { error } = await admin.from("saved_folders").delete().eq("user_id", userId).in("id", part);
        check(error, "folder delete");
      }
    },
    async saves(userId, q = {}) {
      // media_index when the column is there; else every pointer reads as a whole one (-1). SV2a: + file when that is
      // there too (asked only once the pictures are — a file is a picture's)
      const pics = await savedPicturesReady(admin);
      const withFile = pics && (await savedFileReady(admin));
      const cols = pics ? `${SAVE_COLS}, ${MEDIA_COL}${withFile ? `, ${FILE_COL}` : ""}` : SAVE_COLS;
      const run = async (folderIds?: readonly string[], col?: "item_id" | "generation_id", list?: readonly string[]): Promise<SaveRow[]> => {
        const out: SaveRow[] = [];
        for (let from = 0; from < 50_000; from += 1000) {
          let r = admin.from("saved_items").select(cols + byCol).eq("user_id", userId);
          if (folderIds) r = r.in("folder_id", folderIds as string[]);
          if (col && list) r = r.in(col, list as string[]);
          const { data, error } = await r.order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, from + 999);
          check(error, "read");
          // both kinds (a reel's pointer: item_id; an output's — the Trash's too: generation_id)
          out.push(...((data ?? []) as unknown as SaveRow[]).map((x) => ({ ...x, item_id: x.item_id ?? null, generation_id: x.generation_id ?? null, media_index: pics && typeof x.media_index === "number" ? x.media_index : -1, ...(withFile ? { file: savedFileOf(x.file) } : {}) })));
          if ((data ?? []).length < 1000) break;
        }
        return out;
      };
      if (q.folderIds && !q.folderIds.length) return [];
      const lists = [q.itemIds ? (["item_id", q.itemIds] as const) : null, q.generationIds ? (["generation_id", q.generationIds] as const) : null].filter((x) => !!x);
      if (lists.length && lists.every(([, l]) => !l.length)) return [];
      // an in(...) list is kept short (the URL): 100 ids at a time, a read per kind; folders whole (a subtree is small)
      // (SV3: the parts at once, ≤ PARALLEL in flight — a page of 1,000 was 20 reads one after the other)
      if (!lists.length) return run(q.folderIds);
      return (await eachChunk(lists.flatMap(([col, list]) => chunks(list, 100).map((part) => ({ col, part }))), ({ col, part }) => run(q.folderIds, col, part))).flat();
    },
    async insertSaves(userId, rows) {
      let n = 0;
      // the unique key is (user, folder, item, media_index) — every reel / post row carries its media_index (-1 = the whole
      // post); without the column the old (user, folder, item) and a picture can't be written
      let pics = await savedPicturesReady(admin);
      if (!pics && rows.some((r) => !!r.item_id && (r.media_index ?? -1) >= 0)) throw new SavedMissingError(SAVED_ERR.picturesMissing);
      const reelRows = () => rows.filter((r) => !!r.item_id).map((r) => ({ user_id: userId, folder_id: r.folder_id, item_id: r.item_id, ...(pics ? { media_index: r.media_index ?? -1 } : {}), character_id: r.character_id, note: r.note, ...by }));
      // one upsert per kind — each meets its own unique index (user, folder, item[, media_index]) / (user, folder, generation)
      const outs = rows.filter((r) => !r.item_id && !!r.generation_id).map((r) => ({ user_id: userId, folder_id: r.folder_id, item_id: null, generation_id: r.generation_id, character_id: r.character_id, note: r.note, ...by }));
      const write = async (part: readonly Record<string, unknown>[], onConflict: string, words: string) => {
        const { data, error } = await admin.from("saved_items").upsert(part, { onConflict, ignoreDuplicates: true }).select("id");
        if (error?.code === "23503") throw new SavedRefusal(words, 404);
        return { data, error };
      };
      for (const part of chunks(reelRows(), 200)) {
        const words = "One of those reels is not in the trending store (yet) — nothing was saved for it.";
        let { data, error } = await write(part, pics ? "user_id,folder_id,item_id,media_index" : "user_id,folder_id,item_id", words);
        // the column appeared since the probe (the old unique key is gone — 42P10): ask again, write with the new one
        if (error?.code === "42P10" && !pics) {
          picturesProbe = null;
          pics = await savedPicturesReady(admin);
          if (pics) ({ data, error } = await write(part.map((r) => ({ ...r, media_index: -1 })), "user_id,folder_id,item_id,media_index", words));
        }
        check(error, "write");
        n += (data ?? []).length;
      }
      for (const part of chunks(outs, 200)) {
        const { data, error } = await write(part, "user_id,folder_id,generation_id", "One of those outputs is not one of yours — nothing was saved for it.");
        check(error, "write");
        n += (data ?? []).length;
      }
      return n;
    },
    async deleteSaves(userId, ids, trash) {
      if (trash && ids.length) {
        const gone = await trashDelete(admin, userId, "saved_items", ids, { label: trash.label });
        if (gone) return gone.length;
      }
      let n = 0;
      for (const part of chunks(ids, 200)) {
        const { data, error } = await admin.from("saved_items").delete().eq("user_id", userId).in("id", part as string[]).select("id");
        check(error, "delete");
        n += (data ?? []).length;
      }
      return n;
    },
    async moveSaves(userId, ids, to, from) {
      let n = 0;
      for (const part of chunks(ids, 200)) {
        const { data, error } = await admin.from("saved_items").update({ folder_id: to }).eq("user_id", userId).eq("folder_id", from).in("id", part as string[]).select("id");
        check(error, "move");
        n += (data ?? []).length;
      }
      return n;
    },
    async setNote(userId, ids, note) {
      let n = 0;
      for (const part of chunks(ids, 100)) {
        const { data, error } = await admin.from("saved_items").update({ note }).eq("user_id", userId).in("id", part as string[]).select("id");
        check(error, "note write");
        n += (data ?? []).length;
      }
      return n;
    },
    async notesOf(userId, ids) {
      const out: { id: string; note: string | null }[] = [];
      for (const part of chunks(ids, 100)) {
        const { data, error } = await admin.from("saved_items").select("id, note").eq("user_id", userId).in("id", part as string[]);
        check(error, "note read");
        out.push(...((data ?? []) as { id: string; note: string | null }[]));
      }
      return out;
    },
    async storedIds(ids) {
      const out = new Set<string>();
      for (const part of chunks(ids, 100)) {
        const { data, error } = await admin.from("trending_items").select("id").in("id", part as string[]);
        if (error) throw new Error(`trending store read: ${error.message}`);
        for (const r of (data ?? []) as { id: string }[]) out.add(r.id);
      }
      return out;
    },
    async items(userId, ids) {
      const { ITEM_READ_COLS, itemOut } = await import("@/lib/trending/stored");
      const { withCopies } = await import("@/lib/trending/copies");
      const got: TrendingItem[] = [];
      // the chunks at once (≤ PARALLEL in flight)
      const pages = await eachChunk(chunks(ids, 100), async (part) => {
        // deleted ones too: the user saved it — the row and its files stay (originals are sacred)
        const { data, error } = await admin.from("trending_items").select(ITEM_READ_COLS).in("id", part as string[]).gt("media_count", 0);
        if (error) throw new Error(`trending store read: ${error.message}`);
        return (data ?? []) as Parameters<typeof itemOut>[0][];
      });
      for (const r of pages.flat()) {
        const it = itemOut(r);
        if (it) got.push(it);
      }
      const withC = await withCopies(userId, got, admin);
      return new Map(withC.map((i) => [i.id, i]));
    },
    async viral(ids, rows) {
      const { libraryViralOf, sharedLibraries } = await import("@/lib/trending/libraryHistory");
      return libraryViralOf(admin, ids, { rows, shared: sharedLibraries });
    },
    async warmViral(ids) {
      const { warmLibraries, sharedLibraries } = await import("@/lib/trending/libraryHistory");
      return warmLibraries(admin, ids, { shared: sharedLibraries });
    },
    async rankRows(ids, text) {
      const cols = `id, type, source, network, profile_handle, agency_created_at, media_count, stats:raw->stats${text ? ", author_handle, caption" : ""}`;
      const pages = await eachChunk(
        chunks(ids, RANK_CHUNK),
        async (part) => {
          const { data, error } = await admin.from("trending_items").select(cols).in("id", part).gt("media_count", 0);
          if (error) throw new Error(`trending store rank read: ${error.message}`);
          return (data ?? []) as unknown as RankRow[];
        },
        RANK_PARALLEL,
      );
      return pages.flat();
    },
    async ownsCharacter(userId, id) {
      const { data, error } = await admin.from("characters").select("id").eq("user_id", userId).eq("id", id).limit(1);
      if (error) throw new Error(`characters read: ${error.message}`);
      return (data ?? []).length > 0;
    },
    async shownTargets(userId, folderIds) {
      if (folderIds && !folderIds.length) return [];
      if (Date.now() - noShownFnAt < SHOWN_RECHECK_MS) return null;
      const { data, error } = await admin.rpc("saved_shown_targets", { p_user: userId, p_folders: folderIds ? [...folderIds] : null });
      // ANY failure of the function (missing, a grant lost, a column it reads renamed) → the old reads, asked again after a
      // while: the page never breaks on the shortcut while the plain reads still work (logged once per pause)
      if (error) {
        if (!isMissingFunction(error)) console.warn(`[saved] saved_shown_targets failed (${error.code ?? "?"}): ${error.message} — the plain reads for ${SHOWN_RECHECK_MS / 60_000} min`);
        noShownFnAt = Date.now();
        return null;
      }
      return shownTargetsOf(data);
    },
    async ownRows(userId, ids, lean = false) {
      // the chunks at once (≤ PARALLEL in flight)
      const pages = await eachChunk(chunks(ids, 100), async (part) => {
        const { data, error } = await admin
          .from("generations")
          .select(lean ? "id, trashed_at" : `${ROW_COLUMNS}, trashed_at${starterCol}`)
          .eq("user_id", userId)
          .is("archived_at", null)
          .in("id", part as string[]);
        check(error, "rows read");
        return (data ?? []) as unknown as OwnRow[];
      });
      return pages.flat();
    },
    async characterNames(userId) {
      const { data, error } = await admin.from("characters").select("id, name").eq("user_id", userId).limit(1000);
      if (error) throw new Error(`characters read: ${error.message}`);
      return new Map(((data ?? []) as { id: string; name: string | null }[]).map((c) => [c.id, c.name ?? ""]));
    },
    async rowIdsOfUrls(userId, urls) {
      // the array overlap (PostgREST `ov`), each URL quoted as an array literal's element
      const lit = (part: readonly string[]) => `{${part.map((u) => `"${u.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;
      const pages = await eachChunk(chunks(urls, 50), async (part) => {
        const { data, error } = await admin.from("generations").select("id, image_urls").eq("user_id", userId).is("archived_at", null).filter("image_urls", "ov", lit(part));
        check(error, "rows by file read");
        return (data ?? []) as { id: string; image_urls: string[] | null }[];
      });
      const want = new Set(urls);
      const out = new Map<string, string>();
      for (const r of pages.flat()) for (const u of r.image_urls ?? []) if (want.has(u) && !out.has(u)) out.set(u, r.id);
      return out;
    },
    async uploadSets(userId) {
      const { data, error } = await admin.from("generations").select("id, saved_as:params->>saved_as").eq("user_id", userId).eq("model", UPLOAD_MODEL).eq("mode", EDIT_MODE).is("archived_at", null).limit(10_000);
      check(error, "uploads read");
      const imported = new Set<string>(), original = new Set<string>();
      for (const r of (data ?? []) as { id: string; saved_as: unknown }[]) {
        const c = uploadClassOfAs(r.saved_as);
        if (c === "imported") imported.add(r.id);
        else if (c === "original") original.add(r.id);
      }
      return { imported, original };
    },
    async sourcesOfRows(userId, rowIds) {
      const out = new Map<string, string[]>();
      if (!rowIds.length) return out;
      const { data: gens, error } = await admin.from("generations").select("id, run_id").eq("user_id", userId).in("id", rowIds.slice(0, 200) as string[]);
      check(error, "rows' runs read");
      const runOf = new Map(((gens ?? []) as { id: string; run_id: string | null }[]).filter((g) => !!g.run_id).map((g) => [g.id, g.run_id!]));
      const runs = [...new Set(runOf.values())].filter((r) => /^[0-9a-f-]{36}$/i.test(r));
      if (!runs.length) return out;
      const { data, error: e2 } = await admin.from("workflow_runs").select("id, originals:params->originals").eq("user_id", userId).in("id", runs);
      check(e2, "runs' originals read");
      const items = new Map(((data ?? []) as { id: string; originals: unknown }[]).map((r) => [r.id, originalItemsOf(r.originals)]));
      for (const [row, run] of runOf) {
        const ids = items.get(run);
        if (ids?.length) out.set(row, ids);
      }
      return out;
    },
    picturesReady() {
      return savedPicturesReady(admin);
    },
    fileReady() {
      return savedFileReady(admin);
    },
    setFile(userId, at, file) {
      return writeFile(admin, userId, at, file);
    },
    replaceSharedFile(userId, id, from, to) {
      return replaceShared(admin, userId, id, from, to);
    },
    pin(userId, pins) {
      if (!pins.length) return;
      soon(() => pinPictures({ fileReady: () => savedFileReady(admin), setFile: (u, at, f) => writeFile(admin, u, at, f) }, userId, pins));
    },
    ask(ids) {
      if (!ids.length) return;
      soon(async () => {
        const { askCopies } = await import("@/lib/trending/store");
        await askCopies(admin, ids);
      });
    },
  };
}

/** the Trending answers' `saved` field (how many folders hold each item) — a failed read (no table yet) leaves it off */
export async function withSaved<T extends Pick<TrendingItem, "id">>(userId: string, items: T[], admin?: SupabaseClient): Promise<(T & { saved?: number })[]> {
  if (!items.length) return items;
  try {
    const db = dbSaved(admin ?? (await import("@/lib/supabase/server")).createAdminClient());
    const counts = await savedCounts(db, userId, [...new Set(items.map((i) => i.id))]);
    if (!counts.size) return items;
    return items.map((it) => (counts.has(it.id) ? { ...it, saved: counts.get(it.id) } : it));
  } catch (e) {
    if (!(e instanceof SavedMissingError)) console.warn(`saved marks not read: ${e instanceof Error ? e.message : String(e)}`);
    return items;
  }
}

/** the depth cap, re-exported for the tools' descriptions */
export { MAX_DEPTH };
