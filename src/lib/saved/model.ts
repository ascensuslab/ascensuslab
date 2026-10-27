// Saved — the user's own folders of agency reels (slice SV1, 2026-10-19; opus5-changes/2026-10-19-saved/BRIEF.md;
// docs/SAVED.md). PURE and CLIENT-SAFE: the page, the routes, the store, the MCP tools and scripts/saved-golden.mts all
// read it. Daniel: "put them in specific folders … like a cloud storage on Realstagram … no duplicates or extra storage".
// A save is a POINTER (saved_items) to a trending_items row — never a copy of a file; removing one deletes the pointer.
//   the tree      buildTree(rows, counts) → nested nodes with `own` (the folder's pointers) and `total` (its subtree's
//                 distinct reels); depth ≤ MAX_DEPTH (4 levels) — enforced here, in code (the migration leaves it free)
//   names         checkFolderName: trimmed, 1–80, never "/" (the path separator); unique among siblings, case aside
//   paths         splitPath("Anna/walking reels") → the names; findByPath → the folder, or how far it got (the MCP
//                 creates the rest)
//   the list      groupSaves → one entry per reel (its saves in scope, newest first); filterEntries / sortEntries
//   the URL       /saved?folder=<id>&type=&character=&sort=&q= (readSavedUrl / savedSearch)
//   the bodies    the routes' validation (read*Body) — the words a refusal says

import { ITEM_ID_RE } from "@/lib/trending/shape";
import type { TrendingItem } from "@/lib/trending/types";

// ── the words ────────────────────────────────────────────────────────────────────────────────────────────────────────
export const SAVED_COPY = {
  title: "Saved",
  meta: (reels: number, folders: number) =>
    `${reels.toLocaleString("en-US")} ${reels === 1 ? "reel" : "reels"} in ${folders.toLocaleString("en-US")} ${folders === 1 ? "folder" : "folders"}`,
  allSaved: "All saved",
  newFolder: "+ New folder",
  newFolderPlain: "New folder",
  newFolderField: "Folder name",
  newFolderPicker: "New folder…",
  newSubfolder: "New subfolder",
  rename: "Rename",
  moveTo: "Move to…",
  delete: "Delete",
  folderMenu: (name: string) => `${name} · folder actions`,
  topLevel: "Top level",
  includeSub: "Include subfolders",
  includeSubTip: "Show the reels of the subfolders too",
  sort: "Sort",
  sortSaved: "Saved newest",
  sortPosted: "Posted newest",
  sortLength: "Length",
  searchPlaceholder: "Handle, caption or note",
  search: "Search",
  emptyAll: "Save reels from Trending into folders of your own. Nothing is copied twice.",
  emptyFolder: "Nothing in this folder yet.",
  emptyFilter: "Nothing matches",
  setup: "Saved is being set up",
  setupDetail: "The Saved tables are not on this server yet — try again in a little while.",
  // Save to… (Trending + Saved)
  saveTo: "Save to…",
  saveToTip: "Save this reel into one of your folders — a pointer, nothing is copied",
  save: "Save",
  moveHere: "Move here",
  pickerTitle: "Save to",
  pickerMoveTitle: "Move to",
  pickerSearch: "Find a folder",
  already: "Already here",
  savedTo: (path: string) => `Saved to ${path}`,
  movedTo: (path: string) => `Moved to ${path}`,
  open: "Open",
  // the Saved context
  inFolder: "In",
  removeFromFolder: "Remove from folder",
  removeFromSaved: "Remove from Saved",
  remove: "Remove",
  /** DL1: the set bar's Download (the count is in `{n} selected`; Zipping… and the tip: TRASH_COPY's) */
  download: "Download",
  removed: (n: number) => `${n.toLocaleString("en-US")} removed`,
  savedMark: (n: number) => (n > 1 ? `Saved in ${n} folders` : "Saved"),
  deleteConfirm: (name: string, n: number) =>
    n > 0
      ? `Delete “${name}”? Its ${n.toLocaleString("en-US")} saved ${n === 1 ? "reel leaves" : "reels leave"} Saved — ${n === 1 ? "the reel stays" : "the reels stay"} on Trending.`
      : `Delete “${name}”?`,
  dragHint: "Drag a reel onto a folder to move it",
} as const;

/** the route / tool refusals (the agent reads them too — each says what to give instead) */
export const SAVED_ERR = {
  noName: "A folder needs a name.",
  slash: 'A folder name can\'t hold "/" (it separates the folders of a path).',
  long: (max: number) => `A folder name is at most ${max} characters.`,
  clash: (name: string) => `There is already a folder “${name}” there.`,
  depth: (max: number) => `Folders go ${max} levels deep at most.`,
  intoItself: "A folder can't move into itself or one of its subfolders.",
  noFolder: "No such folder in your Saved (list_saved_folders has yours).",
  notEmpty: (n: number) => `That folder holds ${n} saved ${n === 1 ? "reel" : "reels"} — remove them first, or delete with force (the reels stay on Trending).`,
  badIds: (max: number) => `ids: 1–${max} trending item ids (as list_trending / get_trending_item give them).`,
  badCharacter: "character_id is one of your characters' ids.",
  noteLong: (max: number) => `A note is at most ${max} characters.`,
  badBody: (shape: string) => `Send ${shape}.`,
  sameFolder: "From and to are the same folder.",
  missing: "Saved is being set up on this server (the saved_folders / saved_items tables are not there yet).",
} as const;

// ── shapes ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export const MAX_DEPTH = 4;
export const NAME_MAX = 80;
export const NOTE_MAX = 2000;
export const MAX_IDS = 200;
/** a path as the page shows it: "Anna / walking reels"; as the MCP takes it: "Anna/walking reels" */
export const PATH_SHOWN = " / ";

export type SavedFolderRow = { id: string; parent_id: string | null; name: string; sort: number; created_at: string; updated_at?: string };
export type SavedFolderNode = {
  id: string;
  parent_id: string | null;
  name: string;
  sort: number;
  /** 1 = a top-level folder … MAX_DEPTH */
  level: number;
  path: string;
  /** the folder's own pointers */
  own: number;
  /** the distinct reels in the folder and its subfolders */
  total: number;
  children: SavedFolderNode[];
};
export type SaveRow = { id: string; folder_id: string; item_id: string; character_id: string | null; note: string | null; sort: number; created_at: string };
export type SavedSort = "saved" | "posted" | "length";
export const SORTS: readonly SavedSort[] = ["saved", "posted", "length"];
export type SavedType = "reel" | "carousel";
export type SavedFilters = { type: SavedType | null; character: string | null; sort: SavedSort; q: string };
export const SAVED_DEFAULTS: SavedFilters = { type: null, character: null, sort: "saved", q: "" };

/** one save of an entry, as the page and the tools read it */
export type SaveRef = { id: string; folder_id: string; folder: string; character_id: string | null; note: string | null; saved_at: string };
/** one reel of a Saved list: the trending item (Done per character, our copies, the chips — as on Trending) + its saves
 *  in scope, newest first */
export type SavedEntry = { item: TrendingItem; saves: SaveRef[]; saved_at: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);
const lower = (s: string) => s.trim().toLowerCase();

// ── names ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** a folder's name as typed → the name kept (trimmed, inner spaces folded) or the refusal */
export function checkFolderName(raw: unknown): { name: string } | { error: string } {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!name) return { error: SAVED_ERR.noName };
  if (name.includes("/")) return { error: SAVED_ERR.slash };
  if (name.length > NAME_MAX) return { error: SAVED_ERR.long(NAME_MAX) };
  return { name };
}

/** a sibling of `parentId` already named `name` (case aside), other than `exceptId` */
export function siblingClash(rows: readonly SavedFolderRow[], parentId: string | null, name: string, exceptId?: string): SavedFolderRow | null {
  return rows.find((r) => (r.parent_id ?? null) === (parentId ?? null) && r.id !== exceptId && lower(r.name) === lower(name)) ?? null;
}

// ── the tree ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const byId = (rows: readonly SavedFolderRow[]) => new Map(rows.map((r) => [r.id, r]));

/** the folder's level (1 = top); a parent that is gone (or a loop) ends the chain there */
export function levelOf(rows: readonly SavedFolderRow[], id: string | null): number {
  if (!id) return 0;
  const m = byId(rows);
  let n = 0;
  const seen = new Set<string>();
  for (let cur = m.get(id); cur && !seen.has(cur.id); cur = cur.parent_id ? m.get(cur.parent_id) : undefined) {
    seen.add(cur.id);
    n++;
  }
  return n;
}

/** the folder and every folder under it */
export function subtreeIds(rows: readonly SavedFolderRow[], id: string): string[] {
  const kids = new Map<string, string[]>();
  for (const r of rows) if (r.parent_id) kids.set(r.parent_id, [...(kids.get(r.parent_id) ?? []), r.id]);
  const out: string[] = [];
  const walk = (x: string) => {
    if (out.includes(x)) return;
    out.push(x);
    for (const k of kids.get(x) ?? []) walk(k);
  };
  if (rows.some((r) => r.id === id)) walk(id);
  return out;
}

/** how many levels the folder's subtree spans (1 = no subfolders) */
export function heightOf(rows: readonly SavedFolderRow[], id: string): number {
  const base = levelOf(rows, id);
  return Math.max(1, ...subtreeIds(rows, id).map((x) => levelOf(rows, x) - base + 1));
}

/** "Anna / walking reels" (or with "/" for the MCP) */
export function pathOf(rows: readonly SavedFolderRow[], id: string, sep: string = PATH_SHOWN): string {
  const m = byId(rows);
  const names: string[] = [];
  const seen = new Set<string>();
  for (let cur = m.get(id); cur && !seen.has(cur.id); cur = cur.parent_id ? m.get(cur.parent_id) : undefined) {
    seen.add(cur.id);
    names.unshift(cur.name);
  }
  return names.join(sep);
}

const order = (a: SavedFolderRow, b: SavedFolderRow) => a.sort - b.sort || a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id);

/** The nested tree. `saves` = the user's pointers (folder_id + item_id): `own` counts a folder's, `total` its subtree's
 *  distinct reels. A folder whose parent is gone sits at the top. Siblings by `sort`, then name. */
export function buildTree(rows: readonly SavedFolderRow[], saves: readonly Pick<SaveRow, "folder_id" | "item_id">[]): SavedFolderNode[] {
  const ids = new Set(rows.map((r) => r.id));
  const items = new Map<string, Set<string>>();
  for (const s of saves) {
    if (!ids.has(s.folder_id)) continue;
    const set = items.get(s.folder_id) ?? new Set<string>();
    set.add(s.item_id);
    items.set(s.folder_id, set);
  }
  const node = (r: SavedFolderRow, level: number, parentPath: string, seen: Set<string>): { n: SavedFolderNode; all: Set<string> } => {
    seen.add(r.id);
    const path = parentPath ? `${parentPath}${PATH_SHOWN}${r.name}` : r.name;
    const all = new Set(items.get(r.id) ?? []);
    const children = rows
      .filter((c) => c.parent_id === r.id && !seen.has(c.id))
      .sort(order)
      .map((c) => {
        const k = node(c, level + 1, path, seen);
        for (const x of k.all) all.add(x);
        return k.n;
      });
    return { n: { id: r.id, parent_id: r.parent_id, name: r.name, sort: r.sort, level, path, own: items.get(r.id)?.size ?? 0, total: all.size, children }, all };
  };
  const seen = new Set<string>();
  return rows
    .filter((r) => !r.parent_id || !ids.has(r.parent_id))
    .sort(order)
    .map((r) => node(r, 1, "", seen).n);
}

/** the tree depth-first, as the pane draws it (`open` = the folders whose children show; absent = all) */
export function flatTree(nodes: readonly SavedFolderNode[], open?: ReadonlySet<string>): SavedFolderNode[] {
  const out: SavedFolderNode[] = [];
  const walk = (ns: readonly SavedFolderNode[]) => {
    for (const n of ns) {
      out.push(n);
      if (!open || open.has(n.id)) walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

/** a folder node by id */
export function findNode(nodes: readonly SavedFolderNode[], id: string | null): SavedFolderNode | null {
  if (!id) return null;
  return flatTree(nodes).find((n) => n.id === id) ?? null;
}

/** the distinct reels across the whole tree, and the folder count (the header's meta) */
export function treeMeta(saves: readonly Pick<SaveRow, "item_id">[], rows: readonly SavedFolderRow[]): { reels: number; folders: number } {
  return { reels: new Set(saves.map((s) => s.item_id)).size, folders: rows.length };
}

/** the tree filtered by a search (the picker's search line): the folders whose path matches, with their ancestors */
export function searchTree(nodes: readonly SavedFolderNode[], q: string): SavedFolderNode[] {
  const t = lower(q);
  if (!t) return [...nodes];
  const keep = (n: SavedFolderNode): SavedFolderNode | null => {
    const kids = n.children.map(keep).filter((x): x is SavedFolderNode => !!x);
    return n.name.toLowerCase().includes(t) || kids.length ? { ...n, children: kids } : null;
  };
  return nodes.map(keep).filter((x): x is SavedFolderNode => !!x);
}

// ── the rules of a change ────────────────────────────────────────────────────────────────────────────────────────────
/** a new folder under `parentId` (null = top): the refusal, or null */
export function createRule(rows: readonly SavedFolderRow[], parentId: string | null, name: string): string | null {
  if (parentId && !rows.some((r) => r.id === parentId)) return SAVED_ERR.noFolder;
  if (levelOf(rows, parentId) + 1 > MAX_DEPTH) return SAVED_ERR.depth(MAX_DEPTH);
  if (siblingClash(rows, parentId, name)) return SAVED_ERR.clash(name);
  return null;
}
/** a rename: the refusal, or null */
export function renameRule(rows: readonly SavedFolderRow[], id: string, name: string): string | null {
  const r = rows.find((x) => x.id === id);
  if (!r) return SAVED_ERR.noFolder;
  if (siblingClash(rows, r.parent_id, name, id)) return SAVED_ERR.clash(name);
  return null;
}
/** a folder moved under `parentId` (null = top): the refusal, or null */
export function moveFolderRule(rows: readonly SavedFolderRow[], id: string, parentId: string | null): string | null {
  const r = rows.find((x) => x.id === id);
  if (!r) return SAVED_ERR.noFolder;
  if (parentId && !rows.some((x) => x.id === parentId)) return SAVED_ERR.noFolder;
  if (parentId && subtreeIds(rows, id).includes(parentId)) return SAVED_ERR.intoItself;
  if (levelOf(rows, parentId) + heightOf(rows, id) > MAX_DEPTH) return SAVED_ERR.depth(MAX_DEPTH);
  if (siblingClash(rows, parentId, r.name, id)) return SAVED_ERR.clash(r.name);
  return null;
}

// ── paths (the MCP: "Anna/walking reels") ────────────────────────────────────────────────────────────────────────────
/** a path as given → its names (each checked); "/" and " / " both separate; empty segments are dropped */
export function splitPath(raw: unknown): { names: string[] } | { error: string } {
  const parts = (typeof raw === "string" ? raw : "").split("/").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (!parts.length) return { error: SAVED_ERR.noName };
  if (parts.length > MAX_DEPTH) return { error: SAVED_ERR.depth(MAX_DEPTH) };
  for (const p of parts) {
    const c = checkFolderName(p);
    if ("error" in c) return c;
  }
  return { names: parts };
}

/** walks the names from the top (case aside): `id` = the folder the whole path names (null = not all there); `parent` =
 *  the deepest folder found; `rest` = the names still to create under it */
export function findByPath(rows: readonly SavedFolderRow[], names: readonly string[]): { id: string | null; parent: string | null; rest: string[] } {
  let parent: string | null = null;
  for (let i = 0; i < names.length; i++) {
    const hit = siblingClash(rows, parent, names[i]);
    if (!hit) return { id: null, parent, rest: names.slice(i) };
    parent = hit.id;
  }
  return { id: parent, parent, rest: [] };
}

// ── the list ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** the saves in scope → one entry per reel still in the store (its saves newest first); `folders` names each save's
 *  folder. An item the store no longer answers is left out (the pointer stays — Daniel: originals are sacred). */
export function groupSaves(saves: readonly SaveRow[], items: ReadonlyMap<string, TrendingItem>, folders: readonly SavedFolderRow[]): SavedEntry[] {
  const by = new Map<string, SaveRef[]>();
  const sorted = [...saves].sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  for (const s of sorted) {
    if (!items.has(s.item_id)) continue;
    const ref: SaveRef = { id: s.id, folder_id: s.folder_id, folder: pathOf(folders, s.folder_id), character_id: s.character_id, note: s.note, saved_at: s.created_at };
    by.set(s.item_id, [...(by.get(s.item_id) ?? []), ref]);
  }
  return [...by.entries()].map(([id, refs]) => ({ item: items.get(id)!, saves: refs, saved_at: refs[0].saved_at }));
}

const secondsOf = (it: TrendingItem) => it.media[0]?.duration_seconds ?? 0;
/** Type ∣ Character (the save's For character) ∣ search (the handle, the caption, a note) */
export function filterEntries(entries: readonly SavedEntry[], f: Pick<SavedFilters, "type" | "character" | "q">): SavedEntry[] {
  const q = lower(f.q ?? "");
  return entries.filter((e) => {
    if (f.type && e.item.type !== f.type) return false;
    if (f.character && !e.saves.some((s) => s.character_id === f.character)) return false;
    if (q) {
      const hay = [e.item.author_handle, e.item.caption ?? "", ...e.saves.map((s) => s.note ?? "")].join("\n").toLowerCase();
      if (!hay.includes(q.replace(/^@/, "")) && !hay.includes(q)) return false;
    }
    return true;
  });
}
/** saved newest (default) · posted newest · length (longest first); ties by the item's id */
export function sortEntries(entries: readonly SavedEntry[], sort: SavedSort): SavedEntry[] {
  const key = (e: SavedEntry): [number, string] =>
    sort === "posted" ? [-Date.parse(e.item.created_at) || 0, e.item.id] : sort === "length" ? [-secondsOf(e.item), e.item.id] : [-Date.parse(e.saved_at) || 0, e.item.id];
  return [...entries].sort((a, b) => {
    const [x, i] = key(a);
    const [y, j] = key(b);
    return x - y || i.localeCompare(j);
  });
}

// ── the URL ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** AR5: `?folder=trash` = Saved › Trash (the system folder — its id is not in the URL; it may not exist yet) */
export type SavedUrl = SavedFilters & { folder: string | null; trash?: boolean };
export function readSavedUrl(sp: URLSearchParams): SavedUrl {
  const folder = sp.get("folder");
  const type = sp.get("type");
  const character = sp.get("character");
  const sort = sp.get("sort") as SavedSort | null;
  return {
    ...(folder === "trash" ? { trash: true } : {}),
    folder: isUuid(folder) ? folder.toLowerCase() : null,
    type: type === "reel" || type === "carousel" ? type : null,
    character: isUuid(character) ? character.toLowerCase() : null,
    sort: sort && SORTS.includes(sort) ? sort : "saved",
    q: (sp.get("q") ?? "").slice(0, 120),
  };
}
/** the query string (defaults left out) */
export function savedSearch(u: SavedUrl): string {
  const sp = new URLSearchParams();
  if (u.trash) sp.set("folder", "trash");
  else if (u.folder) sp.set("folder", u.folder);
  if (u.type) sp.set("type", u.type);
  if (u.character) sp.set("character", u.character);
  if (u.sort !== "saved") sp.set("sort", u.sort);
  if (u.q.trim()) sp.set("q", u.q.trim());
  return sp.toString();
}

// ── the routes' bodies ───────────────────────────────────────────────────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
type Read<T> = { ok: T } | { error: string };

/** trending ids: 1–MAX_IDS, each an agency id (shape.ITEM_ID_RE), deduped in order */
export function readIds(v: unknown, max = MAX_IDS): string[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > max) return null;
  const out: string[] = [];
  for (const x of v) {
    const s = typeof x === "string" ? x.trim() : "";
    if (!ITEM_ID_RE.test(s)) return null;
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

/** POST /api/saved/folders { name, parent_id? } */
export function readFolderCreate(b: unknown): Read<{ name: string; parent_id: string | null }> {
  if (!isObj(b)) return { error: SAVED_ERR.badBody("{ name, parent_id? }") };
  const n = checkFolderName(b.name);
  if ("error" in n) return n;
  if (b.parent_id != null && !isUuid(b.parent_id)) return { error: SAVED_ERR.noFolder };
  return { ok: { name: n.name, parent_id: b.parent_id ? String(b.parent_id).toLowerCase() : null } };
}
/** PATCH /api/saved/folders { id, name } (rename) | { id, parent_id } (move; null = the top level) */
export function readFolderPatch(b: unknown): Read<{ id: string; name: string } | { id: string; parent_id: string | null }> {
  const shape = "{ id, name } to rename, or { id, parent_id } to move (parent_id null = the top level)";
  if (!isObj(b) || !isUuid(b.id)) return { error: SAVED_ERR.badBody(shape) };
  const id = b.id.toLowerCase();
  const hasName = "name" in b;
  const hasParent = "parent_id" in b;
  if (hasName === hasParent) return { error: SAVED_ERR.badBody(shape) };
  if (hasName) {
    const n = checkFolderName(b.name);
    return "error" in n ? n : { ok: { id, name: n.name } };
  }
  if (b.parent_id !== null && !isUuid(b.parent_id)) return { error: SAVED_ERR.noFolder };
  return { ok: { id, parent_id: b.parent_id ? String(b.parent_id).toLowerCase() : null } };
}
/** DELETE /api/saved/folders?id=&force=1 */
export function readFolderDelete(sp: URLSearchParams): Read<{ id: string; force: boolean }> {
  const id = sp.get("id");
  if (!isUuid(id)) return { error: SAVED_ERR.badBody("?id=<folder id>[&force=1]") };
  const f = sp.get("force");
  return { ok: { id: id.toLowerCase(), force: f === "1" || f === "true" } };
}
/** POST /api/saved/items { folder_id, ids[], character_id?, note? } */
export function readSaveBody(b: unknown): Read<{ folder_id: string; ids: string[]; character_id: string | null; note: string | null }> {
  if (!isObj(b) || !isUuid(b.folder_id)) return { error: SAVED_ERR.badBody("{ folder_id, ids[], character_id?, note? }") };
  const ids = readIds(b.ids);
  if (!ids) return { error: SAVED_ERR.badIds(MAX_IDS) };
  if (b.character_id != null && !isUuid(b.character_id)) return { error: SAVED_ERR.badCharacter };
  if (b.note != null && typeof b.note !== "string") return { error: SAVED_ERR.badBody("note as words") };
  const note = typeof b.note === "string" ? b.note.trim() : "";
  if (note.length > NOTE_MAX) return { error: SAVED_ERR.noteLong(NOTE_MAX) };
  return { ok: { folder_id: b.folder_id.toLowerCase(), ids, character_id: b.character_id ? String(b.character_id).toLowerCase() : null, note: note || null } };
}
/** PATCH /api/saved/items { from, to, ids[] } — a move between folders */
export function readMoveBody(b: unknown): Read<{ from: string; to: string; ids: string[] }> {
  if (!isObj(b) || !isUuid(b.from) || !isUuid(b.to)) return { error: SAVED_ERR.badBody("{ from, to, ids[] } (folder ids)") };
  const ids = readIds(b.ids);
  if (!ids) return { error: SAVED_ERR.badIds(MAX_IDS) };
  if (b.from.toLowerCase() === b.to.toLowerCase()) return { error: SAVED_ERR.sameFolder };
  return { ok: { from: b.from.toLowerCase(), to: b.to.toLowerCase(), ids } };
}
/** DELETE /api/saved/items { folder_id | null (every folder), ids[] } — the pointers only */
export function readUnsaveBody(b: unknown): Read<{ folder_id: string | null; ids: string[] }> {
  if (!isObj(b) || (b.folder_id != null && !isUuid(b.folder_id))) return { error: SAVED_ERR.badBody("{ folder_id (null = every folder), ids[] }") };
  const ids = readIds(b.ids);
  if (!ids) return { error: SAVED_ERR.badIds(MAX_IDS) };
  return { ok: { folder_id: b.folder_id ? String(b.folder_id).toLowerCase() : null, ids } };
}
/** GET /api/saved/items?folder=&recursive=1&type=&character=&sort=&q=&limit= */
export const LIST_MAX = 1000;
export function readListQuery(sp: URLSearchParams): { folder: string | null; recursive: boolean; filters: SavedFilters; limit: number } {
  const u = readSavedUrl(sp);
  const r = sp.get("recursive");
  const limit = Number(sp.get("limit"));
  return {
    folder: u.folder,
    recursive: r === "1" || r === "true",
    filters: { type: u.type, character: u.character, sort: u.sort, q: u.q },
    limit: Number.isInteger(limit) && limit >= 1 ? Math.min(limit, LIST_MAX) : LIST_MAX,
  };
}
