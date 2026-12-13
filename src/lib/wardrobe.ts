// The wardrobe library (the Library) — CLIENT-SAFE: the types, the folder helpers and the /api/wardrobe fetchers. The
// service-role reads live in src/lib/wardrobeServer.ts; see docs/LIBRARY.md.
//
// One library per account, three kinds: outfits, backgrounds and misc, each a TOP-LEVEL folder (LIBRARY_TOP). A folder
// exists as the path of the pictures in it (a column of the row; the R2 file never moves) or as a `wardrobe_folders` row
// when it is empty. Moving a picture is a row update; renaming a folder rewrites every path in and under it. The app
// draws one flat tree and ignores a path's depth; the paths stay data (folder, kind, R2 prefixes, MCP arguments).
//
// A character points at one outfit as its default (characters.default_outfit_id). A picture can be LINKED to any of the
// account's characters (wardrobe_character_items, server side in wardrobeLinks.ts); each link carries a path in her
// folders ("raw", "clean", "clean/<name>"). Raw is what is added; Clean is what her character page shows.
//
// Pictures uploaded as an input without a scope are filed here as misc under LIBRARY_REFERENCES (the row keeps the
// uploads/ URL). fetchWardrobe reads through the client cache (clientCache.ts); every writer drops every kind's list
// before it resolves — and the characters' list too when the write can change an embedded default outfit.
//
// The import from uploadClient.ts is a TYPE only (uploadClient imports addWardrobeItem from here at run time).

import { LIBRARY_READ_URL, earlyOr, takeLibraryEarly } from "@/lib/early/libraryEarly";
import { apiCall, type ApiMethod } from "@/lib/apiCall";
import { cachedFetch, invalidate } from "@/lib/clientCache";
import type { PresignScope } from "@/lib/uploadClient";
import { offerUndo } from "@/lib/trash/undo";
import { dropCharacterEarly } from "@/lib/early/characterEarly";

export type WardrobeKind = "outfit" | "background" | "misc";
/** Every kind, in the finder's tab order. */
export const WARDROBE_KINDS: readonly WardrobeKind[] = ["outfit", "background", "misc"];
export const isWardrobeKind = (v: unknown): v is WardrobeKind => WARDROBE_KINDS.includes(v as WardrobeKind);

export type WardrobeItem = {
  id: string;
  user_id: string;
  kind: WardrobeKind;
  /** "" = the top of the library, else a path such as "anna/dresses" */
  folder: string;
  /** our R2 URL: wardrobe/{user}/{outfit|background|misc}/… (pictures moved in from a character keep their
   *  characters/{user}/{character}/… URL) */
  url: string;
  name: string | null;
  width: number | null;
  height: number | null;
  /** the order inside its folder (a new picture goes last: max + 1) */
  sort: number;
  created_at: string;
  /** The agent's structured description of the picture (docs/MCP.md "Wardrobe labels"); {} = unlabelled. Written only
   *  through the MCP; the UI shows none of it. Optional in the type so hand-built items stay valid — read it as
   *  `labels ?? {}`. */
  labels?: Record<string, unknown>;
  /** flat lowercase tags; the finder's search box matches them. Read it as `tags ?? []`. */
  tags?: string[];
  /** who put the picture in the Library (absent = 'user') */
  made_by?: WardrobeMadeBy;
  /** one line, garment-first, ≤ 120 characters — derived from `labels` (wardrobeDescribe.ts); null / absent = none. Shown
   *  as the outfit's name (displayNameOf). */
  description?: string | null;
  /** "labels" (derived, no model call) or the model id that wrote it */
  description_model?: string | null;
  /** the ids of the account's characters this picture is LINKED to — [] = none; absent = not read (another reader). A
   *  character's ★ default outfit is in her folder without a link (not listed here). */
  characters?: string[];
  /** the folder of hers each link sits in — character id → its path ("raw", "clean", "clean/gym girl"); absent = not
   *  read. The keys are `characters`. */
  paths?: Record<string, string>;
  /** who put the picture in the Library (wardrobe_items.uploaded_by: the PERSON's id); null / absent = not known. */
  uploaded_by?: string | null;
};

/** who made a folder / put a picture in */
export type WardrobeMadeBy = "user" | "agent";
/** a folder that exists without pictures (wardrobe_folders) */
export type WardrobeFolderRow = { path: string; made_by: WardrobeMadeBy; created_at: string };

/** each kind's top-level folder */
export const LIBRARY_TOP: Readonly<Record<WardrobeKind, string>> = { outfit: "outfits", background: "backgrounds", misc: "props" };
/** The kind a picture filed under `path` has: the top folder's kind ("props/cars" → misc); a path under none of the
 *  three words (a character's folder, an agent's) → outfit (what a Library pick is, by default). */
export function kindOfFolder(path: string): WardrobeKind {
  const top = (normalizeFolder(path) ?? "").split("/")[0];
  for (const k of WARDROBE_KINDS) if (LIBRARY_TOP[k] === top) return k;
  return "outfit";
}
/** The top folder's kind when the path sits under one of the three words, else null (the kind is left as it is). */
export function topKindOf(path: string): WardrobeKind | null {
  const top = (normalizeFolder(path) ?? "").split("/")[0];
  for (const k of WARDROBE_KINDS) if (LIBRARY_TOP[k] === top) return k;
  return null;
}
/** where a picture added as an input lands (uploadFile without a scope) — Misc / references. */
export const LIBRARY_REFERENCES = `${LIBRARY_TOP.misc}/references`;
/** An agent's (kind, folder) → the Library path. A folder under none of the top words goes under the kind's ("gym" +
 *  outfit → "outfits/gym", "" + misc → "props"); a path that already starts with one of them stays as given. The path is
 *  in its stored form (normalizeFolder's). */
export function libraryPath(kind: WardrobeKind, folder: string): string {
  if (topKindOf(folder) !== null) return folder;
  return folder ? `${LIBRARY_TOP[kind]}/${folder}` : LIBRARY_TOP[kind];
}
/** The Library's name for a picture: its name without the extension ("grey-cropped-hoodie-set.jpg" →
 *  "grey-cropped-hoodie-set"); no name → "picture". */
export const librarySlug = (it: Pick<WardrobeItem, "name">): string =>
  (it.name?.trim() || "picture").replace(/\.(jpe?g|png|webp|avif|heic|gif)$/i, "");

// ── folders ──

/** A folder path is at most this many characters. */
export const WARDROBE_FOLDER_MAX = 200;
/** Why normalizeFolder said null, in the app's words (/api/wardrobe answers it as a 400). */
export const WARDROBE_FOLDER_ERROR = `A folder is one or more names separated by "/", without "..", control characters or empty names, at most ${WARDROBE_FOLDER_MAX} characters.`;

const CONTROL = /\p{Cc}/u;

/** A folder path as typed → the stored form, or null when it can't be one. Trimmed, "//"
 *  collapsed, the outer slashes stripped, every name trimmed; null when it holds "..", a control
 *  character or an empty name, or is over 200 characters. "" (or only spaces / slashes) = the
 *  top of the library. Not a string → null. */
export function normalizeFolder(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().replace(/\/{2,}/g, "/").replace(/^\/+|\/+$/g, "");
  if (!s) return "";
  const parts = s.split("/").map((p) => p.trim());
  if (parts.some((p) => !p)) return null;
  const path = parts.join("/");
  if (path.includes("..") || CONTROL.test(path) || path.length > WARDROBE_FOLDER_MAX) return null;
  return path;
}

/** "anna/dresses" → "anna" · "anna" → "" · "" → "" (the top has no parent). */
export const parentFolder = (path: string): string => {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
};
/** "anna/dresses" → "dresses" · "anna" → "anna" · "" → "". */
export const folderLeaf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const byName = (a: string, b: string): number => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
/** Tree order: name by name (case aside, numbers in order), a folder right before its subfolders. */
function compareFolders(a: string, b: string): number {
  const pa = a.split("/");
  const pb = b.split("/");
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const c = byName(pa[i], pb[i]);
    if (c) return c;
  }
  return pa.length - pb.length;
}

/** Every folder the items sit in plus all their ancestors — and the `extra` folders (one made in
 *  the finder that holds nothing yet) — each once, in tree order ("anna", "anna/dresses",
 *  "beach"). The top of the library ("") is not in the list; invalid paths are skipped. */
export function folderTree(items: readonly Pick<WardrobeItem, "folder">[], extra: readonly string[] = []): string[] {
  const out = new Set<string>();
  for (const raw of [...items.map((i) => i.folder), ...extra]) {
    const f = normalizeFolder(raw);
    if (!f) continue;
    const parts = f.split("/");
    for (let k = 1; k <= parts.length; k++) out.add(parts.slice(0, k).join("/"));
  }
  return [...out].sort(compareFolders);
}

type Ordered = Pick<WardrobeItem, "folder" | "sort" | "created_at">;
/** The library's order: by folder (tree order), then sort, then the older first. */
const byWardrobeOrder = (a: Ordered, b: Ordered): number =>
  compareFolders(a.folder, b.folder) || a.sort - b.sort || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0);

/** The items directly in `folder` ("" = the top), in order (sort, then the older first).
 *  `deep`: every item under it as well, grouped by folder in tree order — so ("", true) is the
 *  whole library. An invalid folder holds nothing. (An item's folder is compared in its
 *  normalized form, the one folderTree lists.) */
export function itemsIn<T extends Ordered>(items: readonly T[], folder: string, deep = false): T[] {
  const f = normalizeFolder(folder);
  if (f === null) return [];
  const inside = (raw: string) => {
    const x = normalizeFolder(raw) ?? raw;
    return x === f || (deep && (f === "" || x.startsWith(`${f}/`)));
  };
  return items.filter((i) => inside(i.folder)).sort(byWardrobeOrder);
}

/** The folders directly inside `folder` ("" = the top) among a tree (folderTree's list). */
export function childFolders(tree: readonly string[], folder: string): string[] {
  const depth = folder === "" ? 1 : folder.split("/").length + 1;
  return tree.filter((f) => f.split("/").length === depth && (folder === "" || f.startsWith(`${folder}/`)));
}

/** Where a folder lands when it is dropped INTO another ("" = the top): `into/leaf`. null when
 *  that is no move at all — onto itself, into its own subtree, or into the folder it is already
 *  in — or when the new path would be invalid (too long). */
export function nestedPath(from: string, into: string): string | null {
  if (!from || into === from || into.startsWith(`${from}/`) || parentFolder(from) === into) return null;
  return normalizeFolder(into ? `${into}/${folderLeaf(from)}` : folderLeaf(from)) || null;
}

/** A folder path after `from` was renamed / moved to `to` (its subfolders follow); other paths
 *  are returned as they are. */
export const followFolder = (path: string, from: string, to: string): string =>
  path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path;

// ── deleting a folder (only an EMPTY one) ──

/** A character's folders in the Library's tree and URL start with this word: "character:<id>" (her row — a view of her
 *  Clean), "character:<id>/raw" · "…/raw/<name>" · "character:<id>/clean" · "…/clean/<name>". */
export const CHARACTER_FOLDER = "character:";
const CHARACTER_FOLDER_WORD = CHARACTER_FOLDER;

/** the two roots of a character's folders — Raw (what is added; never on her character page) and Clean (what her page shows). */
export type CharacterLinkRoot = "raw" | "clean";
export const LINK_ROOTS: readonly CharacterLinkRoot[] = ["raw", "clean"];
/** where a link sits when no path is given. */
export const LINK_DEFAULT_PATH: CharacterLinkRoot = "raw";
/** a link's path in its stored form — "raw" | "clean" | "raw/<name>[/…]" | "clean/<name>[/…]" (normalizeFolder's names),
 *  else null. Matches the DB check `^(raw|clean)(/[^/]+)*$`. */
export function normalizeLinkPath(raw: unknown): string | null {
  const p = normalizeFolder(raw);
  if (!p) return null;
  const root = p.split("/")[0];
  return root === "raw" || root === "clean" ? p : null;
}
/** "clean/gym girl" → "clean" · "raw" → "raw". */
export const linkRootOf = (path: string): CharacterLinkRoot => (path.split("/")[0] === "clean" ? "clean" : "raw");
/** `path` is `at` or a folder under it ("clean/gym" is in "clean"; "cleaner" is not). */
export const isLinkPathIn = (path: string, at: string): boolean => path === at || path.startsWith(`${at}/`);
/** RD1 (2026-12-06, Adam): her Raw's Done folder — a raw outfit already extracted into her Clean. Her Raw shows only what
 *  is left to do: Done (and anything under it) is never part of the Raw view, only of its own folder. */
export const RAW_DONE_PATH = "raw/done";
/** the link path is her Raw's Done folder or under it. */
export const isRawDonePath = (path: string): boolean => isLinkPathIn(path, RAW_DONE_PATH);
/** the link path is still to do: her Raw or a folder under it, not Done. */
export const isRawTodoPath = (path: string): boolean => normalizeLinkPath(path) === path && linkRootOf(path) === "raw" && !isRawDonePath(path);
/** A view of her folder `at` (deep) holds a link at `path`: `path` is `at` or under it — except that Done stays out of
 *  every view above it (her Raw shows what is left to do); Done itself (or a folder under it) shows its own. */
export const isInLinkView = (path: string, at: string): boolean => isLinkPathIn(path, at) && (!isRawDonePath(path) || isRawDonePath(at));

/** a character's folder path → her id, the link path it shows (her row "character:<id>" → "clean") and whether it is her
 *  row; null for anything else. */
export function readCharacterFolder(folder: string | null | undefined): { id: string; path: string; root: boolean } | null {
  const f = normalizeFolder(folder);
  if (!f || !f.startsWith(CHARACTER_FOLDER)) return null;
  const rest = f.slice(CHARACTER_FOLDER.length);
  const i = rest.indexOf("/");
  const id = i < 0 ? rest : rest.slice(0, i);
  if (!id) return null;
  if (i < 0) return { id, path: "clean", root: true };
  const path = normalizeLinkPath(rest.slice(i + 1));
  return path ? { id, path, root: false } : null;
}
/** her folder's path in the tree and the URL — no link path = her row ("character:<id>", her Clean); "raw" →
 *  "character:<id>/raw"; "clean/gym" → "character:<id>/clean/gym". */
export const characterFolderPath = (id: string, path?: string): string => (path ? `${CHARACTER_FOLDER}${id}/${path}` : `${CHARACTER_FOLDER}${id}`);
/** the folder path is one of a character's ("character:…", valid or not) — never a picture's folder. */
export const isCharacterPath = (path: string | null | undefined): boolean => typeof path === "string" && path.trim().replace(/^\/+/, "").startsWith(CHARACTER_FOLDER);
/** the link path a picture has in one character's folders: its link's (`paths`; no path read → "raw"), else "clean" when
 *  it is her ★ default outfit without a link (the default shows in her Clean, never in Raw), else null. */
export function linkPathOf(it: Pick<WardrobeItem, "id" | "characters" | "paths">, c: { id: string; default_outfit_id?: string | null }): string | null {
  if (!c.id) return null;
  const p = it.paths?.[c.id];
  if (p) return p;
  if ((it.characters ?? []).includes(c.id)) return LINK_DEFAULT_PATH;
  return c.default_outfit_id && it.id === c.default_outfit_id ? "clean" : null;
}
/** DELETE /api/wardrobe { folder } refuses these words (400) for a folder that is never deleted. */
export const FOLDER_FIXED = "That folder cannot be deleted.";
/** DELETE /api/wardrobe { folder } refuses these words (409) while a picture sits in the folder or under it. */
export const FOLDER_NOT_EMPTY = "The folder is not empty — move or remove its pictures first.";

/** a folder that is never deleted — the top of the Library ("" / null), a kind's top word (LIBRARY_TOP), a character's
 *  own row and her Raw / Clean — and anything that is not a folder path at all. A folder UNDER her Raw / Clean is not fixed. */
export function isFixedFolder(path: string | null | undefined): boolean {
  const p = normalizeFolder(path);
  if (!p) return true;
  if (p.startsWith(CHARACTER_FOLDER_WORD)) {
    const c = readCharacterFolder(p);
    return !c || c.root || !c.path.includes("/");
  }
  return (Object.values(LIBRARY_TOP) as string[]).includes(p);
}

/** the folder may be deleted — it is not fixed and no picture among `items` sits in it or under it. Without `items` the
 *  path alone is judged (the route counts the pictures itself). A character's folder holds the pictures whose LINK to her
 *  sits at that path or under it (never a ★ default without a link: that one is in her Clean root). */
export function canDeleteFolder(path: string | null | undefined, items: readonly Pick<WardrobeItem, "folder" | "paths">[] = []): boolean {
  if (isFixedFolder(path)) return false;
  const p = normalizeFolder(path) ?? "";
  const c = readCharacterFolder(p);
  if (c) return !items.some((it) => !!it.paths?.[c.id] && isLinkPathIn(it.paths[c.id], c.path));
  return !items.some((it) => {
    const f = normalizeFolder(it.folder) ?? it.folder;
    return f === p || f.startsWith(`${p}/`);
  });
}

/** A folder's pictures after dragging `id` onto `targetId` (before it, or after it): the ids in
 *  their new order, or null when nothing moves (unknown ids, or dropped onto itself). */
export function reorderedIds(ids: readonly string[], id: string, targetId: string, after: boolean): string[] | null {
  if (id === targetId || !ids.includes(id) || !ids.includes(targetId)) return null;
  const out = ids.filter((x) => x !== id);
  out.splice(out.indexOf(targetId) + (after ? 1 : 0), 0, id);
  return out.every((x, i) => x === ids[i]) ? null : out;
}

// ── search (the finder's box) ──

/** What the finder's search looks through for one item, lowercased: its name, its folder, its tags and its label's
 *  name / category / colors / vibe. Read defensively — an item from an older answer may have no labels / tags. */
export function wardrobeSearchText(item: Pick<WardrobeItem, "name" | "folder" | "labels" | "tags">): string {
  const parts: string[] = [item.name ?? "", item.folder ?? ""];
  const strs = (v: unknown): string[] =>
    typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  if (Array.isArray(item.tags)) parts.push(...strs(item.tags));
  const l = item.labels;
  if (l && typeof l === "object" && !Array.isArray(l)) for (const k of ["name", "category", "colors", "vibe"]) parts.push(...strs(l[k]));
  return parts.join("\n").toLowerCase();
}

/** The finder's search: every typed word (split on spaces, case aside) is a substring of the item's search text
 *  somewhere — "ribbed sandals" finds an item tagged "ribbed" and "sandals". An empty query matches all. */
export function matchesWardrobeSearch(
  item: Pick<WardrobeItem, "name" | "folder" | "labels" | "tags">,
  query: string,
): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = wardrobeSearchText(item);
  return words.every((w) => text.includes(w));
}

// ── pictures ──

/** An item as a job's picture slot: {url, name} (no name key when it has none). */
export const wardrobePic = (item: Pick<WardrobeItem, "url" | "name">): { url: string; name?: string } =>
  item.name ? { url: item.url, name: item.name } : { url: item.url };

const SCOPE: Record<WardrobeKind, PresignScope> = {
  outfit: { kind: "wardrobe" },
  background: { kind: "backgrounds" },
  misc: { kind: "misc" },
};
/** The upload scope for a kind: uploadFile(file, { scope: wardrobeScope(kind) }) files the picture
 *  under wardrobe/{user}/outfit/, …/background/ or …/misc/. */
export const wardrobeScope = (kind: WardrobeKind): PresignScope => SCOPE[kind];

// ── fetchers (client) ──

const call = <T>(method: ApiMethod, url: string, body?: unknown) => apiCall<T>(method, url, body, "wardrobe");

/** A kind's list in the client cache: "wardrobe:outfit" / "wardrobe:background" / "wardrobe:misc", "wardrobe:all"
 *  for every kind; "wardrobe:" is the prefix of them all. */
export const wardrobeCacheKey = (kind?: WardrobeKind): string => `wardrobe:${kind ?? "all"}`;
export const WARDROBE_PREFIX = "wardrobe:";
/** = CHARACTERS_KEY in src/lib/characters.ts (not imported: that file imports this one) */
const CHARACTERS_KEY = "characters";

/** A write: whatever its answer (it may have landed although the answer was lost), every cached wardrobe list
 *  is dropped before the caller hears back — and with `characters`, the characters' list too: it embeds each
 *  character's default outfit, which a move / rename / removal changes (a removal clears it). */
const write = <T>(method: ApiMethod, url: string, body: unknown, characters = true) => {
  if (characters) dropCharacterEarly(); // C1 / C2: nor the early character list (it embeds the outfit), at its start…
  return call<T>(method, url, body).finally(() => {
    invalidate(WARDROBE_PREFIX);
    takeLibraryEarly(); // OP10: a write drops the document's early read too — the next read is a new one
    if (characters) {
      dropCharacterEarly(); // …and when it answers
      invalidate(CHARACTERS_KEY);
    }
  });
};

export type NewWardrobeItem = {
  kind: WardrobeKind;
  /** absent / "" = the top of the library */
  folder?: string;
  /** the R2 URL uploadFile(file, { scope: wardrobeScope(kind) }) returned */
  url: string;
  name?: string | null;
  width?: number | null;
  height?: number | null;
};
/** Only the fields given change. A new folder without a sort puts the picture last in that
 *  folder; name null clears it. */
export type WardrobeItemPatch = { folder?: string; sort?: number; name?: string | null };

/** The user's library — one kind, or all of them — as stored (order it with itemsIn / folderTree). Through the client
 *  cache: one GET per kind for every caller at once, the last list answered at once (and read again behind once older
 *  than 15 s), a fresh read after the window lost focus. A copy. */
export async function fetchWardrobe(kind?: WardrobeKind): Promise<WardrobeItem[]> {
  const items = await cachedFetch(
    wardrobeCacheKey(kind),
    async () =>
      (await call<{ items?: WardrobeItem[] }>("GET", kind ? `/api/wardrobe?kind=${kind}` : "/api/wardrobe")).items ?? [],
    { focusFresh: true },
  );
  return items.slice();
}

/** Record a picture that is already on R2 (last in its folder). */
export async function addWardrobeItem(input: NewWardrobeItem): Promise<WardrobeItem> {
  // a new picture is nobody's default outfit yet: the characters' list stays
  return (await write<{ item: WardrobeItem }>("POST", "/api/wardrobe", input, false)).item;
}

/** Move a picture to another folder, reorder it or rename it. */
export async function moveWardrobeItem(id: string, patch: WardrobeItemPatch): Promise<WardrobeItem> {
  return (await write<{ item: WardrobeItem }>("PATCH", "/api/wardrobe", { ...patch, id })).item;
}

/** Rename (or move) a folder of one kind: its pictures and its subfolders follow. `to` may not
 *  be inside `from`. → how many pictures moved. */
export async function renameWardrobeFolder(kind: WardrobeKind, from: string, to: string): Promise<number> {
  return (await write<{ moved: number }>("PATCH", "/api/wardrobe", { renameFolder: { kind, from, to } })).moved;
}

/** The Library's key in the client cache (the "wardrobe:" prefix: every writer drops it). */
export const LIBRARY_KEY = `${WARDROBE_PREFIX}library`;
export type LibraryData = { items: WardrobeItem[]; folders: WardrobeFolderRow[] };
/** The whole Library: every picture (all kinds) and the folders that exist without pictures. Through the client
 *  cache like fetchWardrobe. A copy. */
export async function fetchLibrary(): Promise<LibraryData> {
  const d = await cachedFetch(
    LIBRARY_KEY,
    async () => {
      // OP10: the document's early read (libraryEarly.ts) once, when it answered a clean list; else the normal read
      const r = await earlyOr(takeLibraryEarly(), () => call<{ items?: WardrobeItem[]; folders?: WardrobeFolderRow[] }>("GET", LIBRARY_READ_URL));
      return { items: r.items ?? [], folders: r.folders ?? [] };
    },
    { focusFresh: true },
  );
  return { items: d.items.slice(), folders: d.folders.slice() };
}

/** Make a folder that holds nothing yet (a wardrobe_folders row; an existing one is kept as it is). */
export async function createLibraryFolder(path: string): Promise<WardrobeFolderRow> {
  return (await write<{ folder: WardrobeFolderRow }>("POST", "/api/wardrobe", { createFolder: { path } }, false)).folder;
}

/** Delete an EMPTY folder: its wardrobe_folders row and those of the folders under it go (the route refuses a fixed
 *  folder — 400 FOLDER_FIXED — and a non-empty one — 409 FOLDER_NOT_EMPTY). → how many rows went (0: a folder that only
 *  existed as its pictures' paths). No picture changes: the characters' list stays. */
export async function deleteLibraryFolder(path: string): Promise<number> {
  return (await write<{ ok: true; removed: number }>("DELETE", "/api/wardrobe", { folder: path }, false)).removed;
}

/** Remove a picture from the library (the row only — the R2 file stays: old batches and videos
 *  point at it). A character whose default outfit it was has none afterwards. */
export async function removeWardrobeItem(id: string): Promise<void> {
  offerUndo(await write<{ ok: true; trash?: string[] }>("DELETE", "/api/wardrobe", { id }));
}

/** RD5a: the right-click menu's Delete — the same DELETE as removeWardrobeItem, without the shell's Undo toast (the caller
 *  shows its own, with Undo and Open Trash) → the Trash rows it wrote */
export async function trashWardrobeItem(id: string): Promise<string[]> {
  const out = await write<{ ok: true; trash?: string[] }>("DELETE", "/api/wardrobe", { id });
  return (out.trash ?? []).filter((x): x is string => typeof x === "string" && !!x);
}

// ── the character links ──

/** the migration the character folders need (the route's 503 names it). */
export const CHARACTER_LINKS_MIGRATION = "supabase/phase-ca-library-character-links.sql";
/** the words of POST /api/wardrobe/links while the table is missing (503). */
export const LINKS_NOT_SET_UP = `Character folders are not set up yet — run ${CHARACTER_LINKS_MIGRATION} first.`;
/** at most this many pictures in one link write. */
export const LINK_IDS_MAX = 500;
/** the migration the links' paths need — a write to any path but "raw" answers 503 with PATHS_NOT_SET_UP until it runs. */
export const CHARACTER_PATHS_MIGRATION = "supabase/phase-cc-character-link-paths.sql";
/** the words of POST /api/wardrobe/links with a path other than "raw" while the column is missing (503). */
export const PATHS_NOT_SET_UP = `Character folders are not set up yet — run ${CHARACTER_PATHS_MIGRATION} first.`;
/** one picture's links after a write (one per picture asked), with each link's path. */
export type WardrobeItemLinks = { id: string; characters: string[]; paths?: Record<string, string> };

/** Link (`on` true) or unlink (false) pictures and one of the account's characters → every asked picture's links as they
 *  stand after the write. The pictures themselves never change (no path, no kind). `path` = the folder of hers ("raw"
 *  when absent) — a link already there MOVES to it. Drops the cached wardrobe lists; the characters' list stays. */
export async function linkWardrobeItems(itemIds: readonly string[], characterId: string, on: boolean, path?: string, opts: { quiet?: boolean; noClean?: boolean } = {}): Promise<WardrobeItemLinks[]> {
  return (await linkWardrobeItemsFull(itemIds, characterId, on, path, opts)).items;
}

/** AS2: a link write's whole answer — the pictures' links (their clean outfits' among them), and when the write put them
 *  in her Done: the clean outfits that came along (`cleanAdded`: their links, for an Undo through undoAssignedOutfits;
 *  `cleanN`: how many) or `cleanFailed` (the follow failed; the link stands). */
export type LinkedFull = { items: WardrobeItemLinks[]; cleanAdded: AssignedChange[]; cleanN: number; cleanFailed: boolean };
/** linkWardrobeItems with its whole answer. AS2 (2026-12-13, Adam): a link written in her Done (raw/done or a folder
 *  under it) asks the server to bring the pictures' clean outfit(s) to her Clean (`with_clean` — the Assign's rule);
 *  `noClean` = an Undo's restore (restoreLinkPaths), which never adds anything. */
export async function linkWardrobeItemsFull(itemIds: readonly string[], characterId: string, on: boolean, path?: string, opts: { quiet?: boolean; noClean?: boolean } = {}): Promise<LinkedFull> {
  const withClean = on && !!path && isRawDonePath(path) && !opts.noClean;
  const body = { item_ids: [...itemIds], character_id: characterId, on, ...(on && path ? { path } : {}), ...(withClean ? { with_clean: true } : {}) };
  const out = await write<{ items?: WardrobeItemLinks[]; trash?: string[]; clean_added?: number; clean_changes?: AssignedChange[]; clean_failed?: boolean }>("POST", "/api/wardrobe/links", body, false);
  // an unlink went to the Trash: offer its Undo (RD1k: not when the unlink IS an Undo — `quiet`)
  if (!on && !opts.quiet) offerUndo(out);
  return { items: out.items ?? [], cleanAdded: Array.isArray(out.clean_changes) ? out.clean_changes : [], cleanN: out.clean_added ?? 0, cleanFailed: out.clean_failed === true };
}

/** RD5a: the right-click menu's Remove from — the same unlink as linkWardrobeItems(…, false), without the shell's Undo toast
 *  (the caller shows its own) → the pictures' links after the write and the Trash rows it wrote */
export async function unlinkWardrobeItems(itemIds: readonly string[], characterId: string): Promise<{ items: WardrobeItemLinks[]; trash: string[] }> {
  const out = await write<{ items?: WardrobeItemLinks[]; trash?: string[] }>("POST", "/api/wardrobe/links", { item_ids: [...itemIds], character_id: characterId, on: false }, false);
  return { items: out.items ?? [], trash: (out.trash ?? []).filter((x): x is string => typeof x === "string" && !!x) };
}

/** RD1: Undo of a move to (or out of) her Raw's Done folder — each picture's link to her goes back to the path it had
 *  (one link write per path, in the order first met) → every picture's links after the writes. */
export async function restoreLinkPaths(characterId: string, moves: readonly { id: string; from: string; character?: string }[]): Promise<WardrobeItemLinks[]> {
  // RD1k: a move carries its model when the global rule moved it for another model than `characterId`
  const byPath = new Map<string, { character: string; path: string; ids: string[] }>();
  for (const m of moves) {
    const character = m.character ?? characterId;
    const k = `${character}\n${m.from}`;
    const g = byPath.get(k) ?? { character, path: m.from, ids: [] };
    g.ids.push(m.id);
    byPath.set(k, g);
  }
  const out: WardrobeItemLinks[] = [];
  // AS2: an Undo's restore never brings a clean outfit along (noClean)
  for (const g of byPath.values()) out.push(...(await linkWardrobeItems(g.ids, g.character, true, g.path, { noClean: true })));
  return out;
}

/** RD1p: one (picture, model) link an assign changed — the path it had (`from`, null = none) and the one written (`to`). */
export type AssignedChange = { id: string; character: string; from: string | null; to: string };
export type AssignedOutfits = {
  n: { clean: number; raw: number; done: number; toDone: number; toClean: number; assigned: number; already: number };
  changes: AssignedChange[];
  items: WardrobeItemLinks[];
};
/** RD1p: Library › All outfits' Assign, PLANNED ON THE SERVER (POST /api/wardrobe/assign — the links and pairs as they
 *  stand, never this page's cached copy): the picks to every model (each with her Clean folder, "clean" when absent) →
 *  the toast's numbers, the touched pictures' links, and the exact `changes` for Undo. A failure part-way throws with the
 *  `changes` written so far on the error (Undo can still revert them). Drops the cached wardrobe lists. */
export async function assignOutfits(itemIds: readonly string[], models: readonly { characterId: string; cleanPath?: string }[]): Promise<AssignedOutfits> {
  try {
    const res = await fetch("/api/wardrobe/assign", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_ids: [...itemIds], models: models.map((m) => ({ character_id: m.characterId, ...(m.cleanPath ? { clean_path: m.cleanPath } : {}) })) }),
    });
    const data = (await res.json().catch(() => null)) as (Partial<AssignedOutfits> & { error?: unknown }) | null;
    if (!res.ok || !data || !data.n) {
      const e = new Error(typeof data?.error === "string" ? data.error : `the wardrobe request failed (HTTP ${res.status})`);
      throw Object.assign(e, { changes: Array.isArray(data?.changes) ? data.changes : [] });
    }
    return { n: data.n, changes: data.changes ?? [], items: data.items ?? [] };
  } finally {
    invalidate(WARDROBE_PREFIX);
    takeLibraryEarly(); // OP10: a write drops the document's early read too — the next read is a new one
  }
}
/** RD1p: the Undo of an assign — COMPARE-AND-SET on the server (POST /api/wardrobe/assign/undo): each link goes back only
 *  where it still is what the assign wrote; `skipped` = the links changed since (left as they are). No Trash row. */
export async function undoAssignedOutfits(changes: readonly AssignedChange[]): Promise<{ reverted: number; skipped: number; items: WardrobeItemLinks[] }> {
  const out = await write<{ reverted?: number; skipped?: number; items?: WardrobeItemLinks[] }>("POST", "/api/wardrobe/assign/undo", { changes: [...changes] }, false);
  return { reverted: out.reverted ?? 0, skipped: out.skipped ?? 0, items: out.items ?? [] };
}

/** RD1k: the client cache key of the account's outfit ↔ raw pairs. RD1l: UNDER "wardrobe:" — the answer now also names the
 *  unlinked pictures, so every wardrobe write (a link, an unlink, Save to Library, the Trash page's restores) drops it;
 *  else read again after OUTFIT_PAIRS_TTL_MS. RD1p: the server keeps only the pairs (Save to Library adds to them, a
 *  picture deleted or put back drops them) and reads the unlinked pictures fresh, so the read again is the fresh one. */
export const OUTFIT_PAIRS_KEY = "wardrobe:outfit-pairs";
export const OUTFIT_PAIRS_TTL_MS = 5 * 60_000;
/** RD1k: every outfit ↔ raw pair of the account (GET /api/wardrobe/extracted-from?pairs=1 — one batch read), cached.
 *  RD1l: no bound (the server's index), and `unlinked` — the pictures an unlink took a link from (the Trash's link rows). */
export type OutfitPairsRead = { pairs: { clean: string; raw: string }[]; unlinked: string[] };
export async function fetchOutfitPairs(): Promise<OutfitPairsRead> {
  const d = await cachedFetch(
    OUTFIT_PAIRS_KEY,
    async (): Promise<OutfitPairsRead> => {
      const r = await call<Partial<OutfitPairsRead>>("GET", "/api/wardrobe/extracted-from?pairs=1");
      return { pairs: r.pairs ?? [], unlinked: r.unlinked ?? [] };
    },
    { ttlMs: OUTFIT_PAIRS_TTL_MS },
  );
  return { pairs: d.pairs.slice(), unlinked: d.unlinked.slice() };
}

/** SV5: the Studio's Save to Library — the account's own outputs COPIED into the Library (kind outfit, "outfits"; the
 *  originals never move; the same output again → its row) and linked to her at `path` ("clean", "clean/<folder>…").
 *  POST /api/wardrobe/from-outputs (≤ 50 urls). Drops the cached wardrobe lists. */
export type OutputsFiled = {
  items: WardrobeItem[];
  copied: number;
  already: number;
  character: { id: string; name: string };
  path: string;
  /** RD1: the extraction's raw photos of hers moved to her Raw's Done folder — each with the path it had (Undo) */
  rawDone?: { moved: { id: string; from: string }[] };
};
export async function saveOutputsToLibrary(urls: readonly string[], characterId: string, path: string): Promise<OutputsFiled> {
  const all = [...new Set(urls)];
  let out: OutputsFiled | null = null;
  // the route takes ≤ 50 a call: one call per 50, one after the other, the answers added up
  for (let i = 0; i < all.length; i += 50) {
    const got = await write<OutputsFiled>("POST", "/api/wardrobe/from-outputs", { urls: all.slice(i, i + 50), character_id: characterId, path }, false);
    const moved: { id: string; from: string }[] = [...(out?.rawDone?.moved ?? []), ...(got.rawDone?.moved ?? [])];
    out = out ? { ...got, items: [...out.items, ...got.items], copied: out.copied + got.copied, already: out.already + got.already, rawDone: { moved } } : got;
  }
  if (!out) throw new Error("Nothing to save.");
  return out;
}

/** one run a picture was used in (GET /api/wardrobe/uses): its id, when it was made, its name as History shows it and
 *  its status. */
export type WardrobeUse = { runId: string; at: string; name: string; status: string };
/** the runs a picture was used in, newest first (≤ 50). Not cached here (LIB-10: the Library detail keeps each picture's answer for the page's life). */
export async function fetchWardrobeUses(id: string): Promise<WardrobeUse[]> {
  return (await call<{ uses?: WardrobeUse[] }>("GET", `/api/wardrobe/uses?id=${encodeURIComponent(id)}`)).uses ?? [];
}

/** RD1d: an outfit extracted from a raw photo and saved to her Clean (GET /api/wardrobe/extracted-from) — the Library picture
 *  (the copy of the Studio output), the character and the Clean path it is linked at. */
export type ExtractedOutfit = { id: string; url: string; character: string; path: string };
/** RD1d: the outfits extracted from this raw photo, newest first. Not cached here (RD1g: the Library page keeps each picture's
 *  read for its life, asked again when the picture's links change — LibraryPage.tsx askExtracted). */
export async function fetchExtractedOutfits(id: string): Promise<ExtractedOutfit[]> {
  return (await call<{ outfits?: ExtractedOutfit[] }>("GET", `/api/wardrobe/extracted-from?id=${encodeURIComponent(id)}`)).outfits ?? [];
}
/** RD1j: the raw photo(s) this Clean outfit was extracted from (GET /api/wardrobe/extracted-from?clean=), each in her Raw
 *  (Done included). Not cached here (the Library page keeps each picture's read, as askExtracted). */
export async function fetchRawOfOutfit(id: string): Promise<ExtractedOutfit[]> {
  return (await call<{ raws?: ExtractedOutfit[] }>("GET", `/api/wardrobe/extracted-from?clean=${encodeURIComponent(id)}`)).raws ?? [];
}
