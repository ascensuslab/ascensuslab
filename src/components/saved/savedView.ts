// Saved — the views' pure parts (docs/SAVED.md). Client-safe; the goldens render from them.

import { MAX_DEPTH, PATH_SHOWN, findByPath, flatTree, searchTree, splitPath, subtreeIds, type SavedFolderNode, type SavedFolderRow } from "@/lib/saved/model";

/** `her` (CF1) = a character's folder (drawn with the person glyph, as the Library's) */
export type PickerRow = { id: string; name: string; path: string; level: number; count: number; kids: boolean; open: boolean; already: boolean; disabled: boolean; her?: boolean };

/** `open` = the disclosed folders (a search discloses every match's ancestors); `holding` = folder id → how many of the
 *  `n` reels it already holds; `exclude` = a folder being moved (it and its subtree can't take it) */
export function pickerRowsOf(tree: readonly SavedFolderNode[], opts: { q?: string; open: ReadonlySet<string>; holding?: Readonly<Record<string, number>>; n?: number; exclude?: string | null; maxLevel?: number }): PickerRow[] {
  const searching = !!opts.q?.trim();
  const nodes = searchTree(tree, opts.q ?? "");
  const rows = flatTree(nodes, searching ? undefined : opts.open);
  const flatAll = flatTree(tree);
  const banned = new Set(opts.exclude ? subtreeIds(flatAll.map(rowOf), opts.exclude) : []);
  const n = opts.n ?? 0;
  return rows.map((f) => ({
    id: f.id,
    name: f.name,
    path: f.path,
    level: f.level,
    count: f.total,
    kids: f.children.length > 0,
    open: searching || opts.open.has(f.id),
    already: n > 0 && (opts.holding?.[f.id] ?? 0) >= n,
    disabled: banned.has(f.id) || (opts.maxLevel !== undefined && f.level > opts.maxLevel),
    ...(f.character_id ? { her: true } : {}),
  }));
}

/** CF1 (2026-12-03): the top folder a path starts in ("Anna/Generations" → Anna, case aside) moved first; no such
 *  folder, or no path → the tree as it is */
export function leadFirst(tree: readonly SavedFolderNode[], path: string | null): SavedFolderNode[] {
  const top = (path ?? "").split("/")[0].trim().toLowerCase();
  const i = top ? tree.findIndex((n) => n.name.trim().toLowerCase() === top) : -1;
  return i <= 0 ? [...tree] : [tree[i], ...tree.slice(0, i), ...tree.slice(i + 1)];
}

/** a node back to a row (the model's rules take rows) */
export const rowOf = (n: SavedFolderNode): SavedFolderRow => ({ id: n.id, parent_id: n.parent_id, name: n.name, sort: n.sort, created_at: "", character_id: n.character_id });
/** every node of the tree as rows */
export const rowsOfTree = (tree: readonly SavedFolderNode[]): SavedFolderRow[] => flatTree(tree).map(rowOf);

/** a folder can take a new subfolder (the depth cap) */
export const canNest = (n: Pick<SavedFolderNode, "level"> | null): boolean => !n || n.level < MAX_DEPTH;

/** `count` = the folder's saves (both kinds, its subfolders' too); `outputs` = how many of them are outputs */
export type PaneRow = { id: string; name: string; level: number; count: number; outputs: number; kids: boolean; open: boolean; her?: boolean };
export function paneRowsOf(tree: readonly SavedFolderNode[], open: ReadonlySet<string>): PaneRow[] {
  return flatTree(tree, open).map((f) => ({ id: f.id, name: f.name, level: f.level, count: f.total, outputs: f.outputs ?? 0, kids: f.children.length > 0, open: open.has(f.id), ...(f.character_id ? { her: true } : {}) }));
}

/** the ancestors of a folder (to disclose the path to it — the URL's folder opens its branch) */
export function ancestorsOf(tree: readonly SavedFolderNode[], id: string | null): string[] {
  if (!id) return [];
  const rows = rowsOfTree(tree);
  const out: string[] = [];
  const seen = new Set<string>();
  for (let cur = rows.find((r) => r.id === id); cur?.parent_id && !seen.has(cur.parent_id); cur = rows.find((r) => r.id === cur!.parent_id)) {
    seen.add(cur.parent_id);
    out.unshift(cur.parent_id);
  }
  return out;
}

// ── SS3 (2026-12-03): the picker's start folder (`home`, a path — the Studio's "<her folder>/Generations") ──
/** the start folder against the tree: `id` when it is there, else the deepest folder that is (`parent`, null = none) and
 *  the names still to make below it; null = no start folder (or a path the rules refuse) */
export type HomeAt = { id: string | null; parent: string | null; rest: string[] };
export function homeAtOf(tree: readonly SavedFolderNode[], home: string | null): HomeAt | null {
  if (!home) return null;
  const p = splitPath(home);
  return "error" in p ? null : findByPath(rowsOfTree(tree), p.names);
}
/** the branch the picker opens on: the start folder's ancestors; not there yet → the deepest folder that is, and its */
export function homeOpenOf(tree: readonly SavedFolderNode[], at: HomeAt | null): string[] {
  if (!at) return [];
  if (at.id) return ancestorsOf(tree, at.id);
  return at.parent ? [...ancestorsOf(tree, at.parent), at.parent] : [];
}
/** the start folder's row while it is not there: its id, then the picker's rows with it where it would go — the deepest
 *  folder there's first child (none → the very top), its missing names as its name ("Isa / Generations"). Left out while
 *  searching, when that folder is not shown, or past the depth cap. */
export const HOME_ROW = "__home__";
export function withHomeRow(rows: readonly PickerRow[], at: HomeAt | null, path: string, searching: boolean): PickerRow[] {
  if (!at || at.id || !at.rest.length || searching) return [...rows];
  const under = at.parent ? rows.findIndex((r) => r.id === at.parent) : -1;
  if (at.parent && under < 0) return [...rows];
  const level = (under >= 0 ? rows[under].level : 0) + 1;
  if (level - 1 + at.rest.length > MAX_DEPTH) return [...rows];
  const row: PickerRow = { id: HOME_ROW, name: at.rest.join(PATH_SHOWN), path, level, count: 0, kids: false, open: false, already: false, disabled: false };
  return [...rows.slice(0, under + 1), row, ...rows.slice(under + 1)];
}

/** a set's For character: the one every reel shares, else the hint (the page's Character), else none */
export function saveCharacterOf(chars: readonly (string | null | undefined)[], hint: string | null): string | null {
  const f = chars[0] ?? null;
  if (f && chars.every((c) => c === f)) return f;
  return hint;
}

/** the folders a reel sits in, with their ancestors (a clip picker's folder filter: a parent folder shows its
 *  subfolders' reels too) */
export function folderSetOf(tree: readonly SavedFolderNode[], folderIds: readonly string[]): string[] {
  const out = new Set<string>();
  for (const id of folderIds) {
    out.add(id);
    for (const a of ancestorsOf(tree, id)) out.add(a);
  }
  return [...out];
}

/** the clip pickers' folder menu: All saved, then every folder by its path (indented by level) */
export function folderChoicesOf(tree: readonly SavedFolderNode[]): { id: string; label: string; level: number }[] {
  return flatTree(tree).map((f) => ({ id: f.id, label: f.name, level: f.level }));
}
