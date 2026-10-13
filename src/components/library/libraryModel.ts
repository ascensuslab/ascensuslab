// The Library's model (Hairline U5, 2026-10-12 — round 7 CHANGES §7 "Library"; the phone package CHANGES §4 "Library").
// Pure (no React, no fetch): the folder tree, a folder's pictures, the search, every string. Library.tsx draws it and
// scripts/library-ui-golden.mts pins it.
//   - The tree (CHANGES §7 "Decisions"): "Everything" first, then the folders — the character folders first (a
//     top-level folder named after one of the user's characters: "elena", in the characters' order), then the three
//     kinds' folders "outfits", "backgrounds", "props" (always there: supabase/phase-ap made them the kinds' homes),
//     then every other folder by name ("plan 3 picks"). Inside a top folder its subfolders follow in tree order,
//     18 px of indent a level, no collapse. A folder is the items' paths ∪ the wardrobe_folders rows; one the agent
//     made (made_by 'agent') carries the sparkle.
//   - A folder shows its pictures AND those of its subfolders ("outfits" = every outfit) — the phone's counts
//     ("outfits 15 · outfits/street 7 · …") add up that way; "Everything" is the whole Library.
//   - Search (CHANGES §7 "States"): the trimmed query, lower case, CONTAINED in the picture's name (its slug), across
//     the whole Library; no folder is selected and the None tile hides.
//   - "None" (brief U5): "None · keeps own clothes", inside "Keeps" / "own clothes" — the spec's "her" left out
//     (the open point "gendered copy").

import {
  LIBRARY_TOP,
  WARDROBE_KINDS,
  folderLeaf,
  folderTree,
  itemsIn,
  librarySlug,
  normalizeFolder,
  type WardrobeFolderRow,
  type WardrobeItem,
} from "@/lib/wardrobe";

/** Every string of the Library (CHANGES §7 "Copy"; phone §4 "Copy"; U5's own where the spec draws none — flagged in
 *  NOTES: the confirm, the move menu, the new-folder field, the upload count). */
export const LIB_COPY = {
  title: "Library",
  pickingFor: "Picking an outfit for ",
  search: "Search the library",
  upload: "Upload",
  manage: "Manage",
  done: "Done",
  close: "Close",
  closeTip: "Close (esc)",
  closeScrim: "Close the Library",
  folders: "Folders",
  everything: "Everything",
  agentFolder: "Made by the agent",
  newFolder: "New folder",
  newFolderField: "Folder name",
  results: (q: string) => `Results for “${q}”`,
  count: (n: number) => (n === 1 ? "1 picture" : `${n} pictures`),
  hint: "Click to pick",
  hintPhone: "Tap to pick",
  selectLabel: (n: number) => (n === 0 ? "Select pictures" : `${n} selected`),
  rename: "Rename",
  moveTo: "Move to",
  remove: "Remove",
  noneTitle: "None · keeps own clothes",
  noneLines: ["Keeps", "own clothes"] as const,
  noneCaption: "None",
  uploadTitle: "Upload to this folder",
  uploadTo: (heading: string) => `to ${heading}`,
  uploading: (done: number, total: number) => `${done} of ${total}`,
  emptySearch: "Nothing matches. Try another word.",
  emptyFolder: "Nothing in this folder yet.",
  removeTitle: (n: number, name: string) => (n === 1 ? `Remove ${name}?` : `Remove ${n} pictures?`),
  removeBody: (n: number) =>
    n === 1
      ? "It leaves the Library. The file stays in storage: videos and runs made with it keep it, and a character that wore it by default has none."
      : "They leave the Library. The files stay in storage: videos and runs made with them keep them, and a character that wore one by default has none.",
  removeOk: "Remove",
  removeKeep: "Keep",
} as const;

export type LibFolder = {
  path: string;
  /** the leaf ("street" for outfits/street) */
  name: string;
  depth: number;
  /** the agent made it (the sparkle) */
  agent: boolean;
  /** its pictures and its subfolders' */
  count: number;
};

/** A character's folder name: its name in lower case, and the part before a "/" ("Elena/Valentine" → "elena/valentine"
 *  and "elena"). */
function characterKeys(names: readonly string[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const low = n.trim().toLowerCase();
    if (!low) continue;
    out.push(low, low.split("/")[0].trim());
  }
  return out;
}

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** The folder tree in the Library's order (see the header). `characters` = the user's character names in their order. */
export function libraryTree(
  items: readonly Pick<WardrobeItem, "folder">[],
  rows: readonly Pick<WardrobeFolderRow, "path" | "made_by">[],
  characters: readonly string[] = [],
): LibFolder[] {
  const kinds = WARDROBE_KINDS.map((k) => LIBRARY_TOP[k]);
  const tree = folderTree(items, [...rows.map((r) => r.path), ...kinds]);
  const agent = new Set(rows.filter((r) => r.made_by === "agent").map((r) => normalizeFolder(r.path) ?? r.path));
  const keys = characterKeys(characters);
  const tops = [...new Set(tree.map((p) => p.split("/")[0]))];
  const rank = (top: string): [number, number] => {
    const c = keys.indexOf(top.toLowerCase());
    if (c >= 0) return [0, Math.floor(c / 2)];
    const k = kinds.indexOf(top);
    if (k >= 0) return [1, k];
    return [2, 0];
  };
  tops.sort((a, b) => {
    const [ga, ia] = rank(a);
    const [gb, ib] = rank(b);
    return ga - gb || ia - ib || collator.compare(a, b);
  });
  const deepCount = (path: string) => itemsIn(items as WardrobeItem[], path, true).length;
  const out: LibFolder[] = [];
  for (const top of tops) {
    for (const path of tree.filter((p) => p === top || p.startsWith(`${top}/`))) {
      out.push({ path, name: folderLeaf(path), depth: path.split("/").length - 1, agent: agent.has(path), count: deepCount(path) });
    }
  }
  return out;
}

/** A folder's pictures (its own, then its subfolders', in tree order); null = Everything (the whole Library). */
export function folderPictures<T extends WardrobeItem>(items: readonly T[], folder: string | null): T[] {
  return itemsIn(items, folder ?? "", true);
}

/** The search (see the header): the trimmed query, lower case, contained in the slug. "" → null (no search). */
export function searchPictures<T extends WardrobeItem>(items: readonly T[], q: string): T[] | null {
  const needle = q.trim().toLowerCase();
  if (!needle) return null;
  return itemsIn(items, "", true).filter((it) => librarySlug(it).toLowerCase().includes(needle));
}

/** The sub-header's heading: the folder's leaf, "Everything", or Results for “q”. */
export function headingOf(folder: string | null, q: string): string {
  const t = q.trim();
  if (t) return LIB_COPY.results(t);
  return folder ? folderLeaf(folder) : LIB_COPY.everything;
}

/** The folder an upload lands in: the open folder; Everything or a search → "outfits" (a pick is an outfit by
 *  default). */
export const uploadFolderOf = (folder: string | null): string => folder || LIBRARY_TOP.outfit;

/** The Upload tile's caption: "to elena" — while searching or on Everything, the folder it really goes to. */
export const uploadCaptionOf = (folder: string | null): string => LIB_COPY.uploadTo(folderLeaf(uploadFolderOf(folder)));

/** The phone's folder button label: a subfolder reads "outfits/street" with the parent part faint (phone §4). */
export function phoneFolderParts(path: string): { parent: string; leaf: string } {
  const i = path.lastIndexOf("/");
  return i < 0 ? { parent: "", leaf: path } : { parent: `${path.slice(0, i)}/`, leaf: path.slice(i + 1) };
}

/** The current pick: an item whose id or URL is `current`. */
export const isCurrent = (it: Pick<WardrobeItem, "id" | "url">, current: string | null | undefined): boolean =>
  !!current && (it.id === current || it.url === current);

/** Where the Library opens: the folder asked for (when it exists in the tree), else the current pick's folder, else
 *  "outfits" (else the first folder). */
export function openFolderOf(
  tree: readonly LibFolder[],
  items: readonly WardrobeItem[],
  want: string | undefined,
  current: string | null | undefined,
): string | null {
  const has = (p: string) => tree.some((f) => f.path === p);
  const w = want !== undefined ? normalizeFolder(want) : null;
  if (w && has(w)) return w;
  const cur = items.find((it) => isCurrent(it, current));
  const cf = cur ? normalizeFolder(cur.folder) : null;
  if (cf && has(cf)) return cf;
  return has(LIBRARY_TOP.outfit) ? LIBRARY_TOP.outfit : (tree[0]?.path ?? null);
}

/** Rename is live with exactly one selected; Move to and Remove with one or more (CHANGES §7 "Sub-header, managing"). */
export const manageLive = (n: number): { rename: boolean; move: boolean; remove: boolean } => ({ rename: n === 1, move: n >= 1, remove: n >= 1 });

/** The new folder's path: inside the open folder (Everything → the top). null = not a valid name. */
export function newFolderPath(open: string | null, name: string): string | null {
  const leaf = name.trim();
  if (!leaf) return null;
  return normalizeFolder(open ? `${open}/${leaf}` : leaf) || null;
}
