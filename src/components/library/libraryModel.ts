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
//   - Search (CHANGES §7 "States"): across the whole Library; no folder is selected and the None tile hides. LB1 (Fable,
//     2026-11-04 — Daniel's rule, docs/MCP.md "Wardrobe labels": "tags live in ONE place in the app — the finder's search
//     box matches them"): every word of the query (split on spaces, case aside) appears somewhere in the picture's name (its
//     slug and its display name — displayNameOf), its tags or its derived line (`description`). One function, the page's
//     and the window's. The folder's name alone still does not match.
//   - "None" (brief U5): "None · keeps own clothes", inside "Keeps" / "own clothes" — the spec's "her" left out
//     (the open point "gendered copy").
// LB1 (2026-11-04 — opus5-changes/2026-11-04-library-tab/BRIEF.md; docs/LIBRARY.md; Daniel: "we need library for clothing /
// background / misc items … Library should be a shared thing where we store whatever references we need"): the Library is
// also a PAGE (/library, LibraryPage.tsx), built from the window's parts (LibraryBody.tsx). Here:
//   - topFolderWord: the three kinds' top folders in Daniel's words — outfits → Clothing, backgrounds → Backgrounds,
//     props → Misc. Display only (paths, `kind`, LIBRARY_TOP, the R2 prefixes unchanged); every other folder keeps its own
//     name. The one map: the tree, the headings, the Upload caption, the phone's folder buttons and the page's crumb all
//     read it (folderLabel / folderPathLabels), so the page and the window never differ.
//   - the page's URL (?folder=<path>&q=), a picture's label rows (the wardrobe_label shape's fields, read-only — the agent
//     writes them), the characters' ★ defaults and "Default for…" (a toggle on characters.default_outfit_id).
// LB2 (2026-11-04 — opus5-changes/2026-11-04-library-references/BRIEF.md; Daniel: "when you click on it … you can go to the
// video that this thing was used in"): a picture's "Used in" — one row per run it was used in, "<name> · 4 Nov" (Saved's short
// date words — team.ts savedOnDate) linking to the run's History page (/history/<runId>); none → "Not used in a run yet".
// LB3 (2026-11-05 — opus5-changes/2026-11-05-library-characters-lb3/BRIEF.md; docs/LIBRARY.md "The tree, the characters'
// folders and the links (LB3)"; Daniel: "we have to put everything in one folder … and then under everything, there's like
// specific like loaned, random, lingerie … and then most importantly, we have character linked clothing … the model
// directories come first, and under them it's everything"): the PAGE's tree (pageTree — the window keeps libraryTree as it
// is): first the characters, one folder each in the characters' order ("character:<id>" — virtual: her LINKED pictures +
// her ★ default outfit, always counted as linked; WardrobeItem.characters), then Everything (the whole Library) whose
// children are Clothing's folders hoisted ("outfits/gym" shows as "gym"; "outfits" itself IS Everything — no row), then
// Backgrounds and Misc as two ordinary folders under it, then any other top folder by name. Display only: every path and
// kind stays. On the page, Everything and a character folder upload into "outfits" (Everything is the clothing library; a
// character's folder then links the new pictures to her) — the words read "to Everything" / "to Anna Lush" (pageFolderWords).
// "Add to…" (a picture's detail, Manage) toggles the links (addToRow); "Remove from <name>" unlinks in her folder.
// LB4 (2026-11-05 — opus5-changes/2026-11-05-delete-folder-lb4/BRIEF.md; docs/LIBRARY.md "Deleting a folder"; Daniel: "make sure
// i can delete a folder in the library, only if its empty tho"): the words of the page's folder menu ("…" on a folder row) and
// of the confirm; which folders may go is wardrobe.ts' canDeleteFolder (never Everything, a kind's top, a character's folder;
// never one holding a picture).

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
  type WardrobeKind,
} from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { savedOnDate } from "@/lib/team";
import { FOLDER_FIXED, LINKS_NOT_SET_UP, type WardrobeUse } from "@/lib/wardrobe";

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
  // ── LB1: the page and a picture's detail ──
  /** the page's header meta (Saved's "{n} reels in {m} folders") */
  meta: (n: number, folders: number) => `${n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`} in ${folders.toLocaleString("en-US")} ${folders === 1 ? "folder" : "folders"}`,
  where: "Where",
  picture: "Picture",
  name: "Name",
  folder: "Folder",
  description: "Description",
  tags: "Tags",
  openOriginal: "Open original",
  defaultFor: "Default for…",
  defaultOf: "Default for",
  /** = the character page's SET_COPY.outfitClear (CharacterSettings.tsx; the golden pins the two equal) */
  defaultClear: "No default outfit",
  defaultSet: (name: string) => `Default outfit for ${name}`,
  defaultCleared: (name: string) => `${name} · No default outfit`,
  defaultFailed: "The default outfit could not be saved",
  noCharacters: "No characters yet",
  labelsNote: "Labels and tags are the agent’s: it writes them.",
  noLabels: "No labels yet. The agent writes them.",
  // ── LB2: a picture's "Used in" ──
  usedIn: "Used in",
  notUsed: "Not used in a run yet",
  // ── LB3: the characters' folders, the links, the drop ──
  /** the small group label over the character rows of the page's tree */
  characters: "Characters",
  addTo: "Add to…",
  removeFrom: (name: string) => `Remove from ${name}`,
  nothingLinked: "Nothing linked yet — add from Everything.",
  dropTo: (folder: string) => `Drop to upload to ${folder}`,
  picturesOnly: "Pictures only.",
  linksNotSetUp: LINKS_NOT_SET_UP,
  linkedTo: (n: number, name: string) => (n === 1 ? `Added to ${name}` : `${n} pictures added to ${name}`),
  unlinkedFrom: (n: number, name: string) => (n === 1 ? `Removed from ${name}` : `${n} pictures removed from ${name}`),
  linkFailed: "The character folder could not be changed",
  /** "Add to…": the row of a character whose default outfit this is (in her folder without a link — not a toggle) */
  defaultHere: "Default outfit",
  defaultStays: (name: string) => `The default outfit of ${name} stays in the folder — Default for… changes it`,
  // ── LB4: deleting an EMPTY folder (the page's "…" on a folder row; the phone's sub-header) ──
  /** the "…" control's title and its menu's name */
  folderMenu: "Folder",
  deleteFolder: "Delete folder",
  deleteFolderTitle: (name: string) => `Delete ${name}?`,
  deleteFolderBody: "The folder goes; it holds no pictures.",
  /** the confirm's button and its cancel (the Remove confirm's "Keep") */
  deleteFolderOk: "Delete",
  /** the menu item's title while the folder (or one under it) holds a picture */
  folderNotEmpty: "Move or remove its pictures first.",
  folderDeleted1: (name: string) => `${name} deleted`,
  folderDeleteFailed: "The folder could not be deleted",
  /** = wardrobe.ts FOLDER_FIXED (the route's 400) */
  folderFixed: FOLDER_FIXED,
} as const;

/** LB1 (Daniel, 2026-11-04): the three kinds' top folders, in his words. Display only. */
export const TOP_FOLDER_WORDS: Readonly<Record<WardrobeKind, string>> = { outfit: "Clothing", background: "Backgrounds", misc: "Misc" };

/** A top folder's name as shown: "outfits" → "Clothing", "backgrounds" → "Backgrounds", "props" → "Misc"; any other folder
 *  keeps its own name ("elena", "plan 3 picks"). THE one map — the page and the window both read it. */
export function topFolderWord(top: string): string {
  for (const k of WARDROBE_KINDS) if (LIBRARY_TOP[k] === top) return TOP_FOLDER_WORDS[k];
  return top;
}

/** A folder's name as shown: a top folder through topFolderWord, a subfolder its leaf ("outfits/street" → "street"). */
export const folderLabel = (path: string): string => (path.includes("/") ? folderLeaf(path) : topFolderWord(path));

/** A folder's whole path as shown, top word first: "outfits/street" → ["Clothing", "street"]; "" → []. */
export function folderPathLabels(path: string): string[] {
  if (!path) return [];
  const [top, ...rest] = path.split("/");
  return [topFolderWord(top), ...rest];
}

export type LibFolder = {
  path: string;
  /** the leaf ("street" for outfits/street) */
  name: string;
  /** LB1: the name as shown (folderLabel: "outfits" → "Clothing"; a subfolder its leaf) */
  label: string;
  depth: number;
  /** the agent made it (the sparkle) */
  agent: boolean;
  /** its pictures and its subfolders' */
  count: number;
  /** LB3 — the page's tree: a character's folder ("character:<id>"): her id */
  character?: string;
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
      out.push({ path, name: folderLeaf(path), label: folderLabel(path), depth: path.split("/").length - 1, agent: agent.has(path), count: deepCount(path) });
    }
  }
  return out;
}

/** A folder's pictures (its own, then its subfolders', in tree order); null = Everything (the whole Library). */
export function folderPictures<T extends WardrobeItem>(items: readonly T[], folder: string | null): T[] {
  return itemsIn(items, folder ?? "", true);
}

/** What the search looks through for one picture, lower case, one field a line (a word never spans two): its slug, its
 *  display name (displayNameOf), its tags, its derived line. */
export function searchTextOf(it: Pick<WardrobeItem, "name" | "tags" | "description" | "labels">): string {
  return [librarySlug(it), displayNameOf(it), ...(it.tags ?? []), it.description ?? ""].join("\n").toLowerCase();
}

/** The search (see the header): every word of the query, case aside, somewhere in searchTextOf, across the whole Library.
 *  "" (or only spaces) → null (no search). */
export function searchPictures<T extends WardrobeItem>(items: readonly T[], q: string): T[] | null {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return itemsIn(items, "", true).filter((it) => {
    const text = searchTextOf(it);
    return words.every((w) => text.includes(w));
  });
}

/** The sub-header's heading: the folder's name as shown (folderLabel — LB1), "Everything", or Results for “q”. */
export function headingOf(folder: string | null, q: string): string {
  const t = q.trim();
  if (t) return LIB_COPY.results(t);
  return folder ? folderLabel(folder) : LIB_COPY.everything;
}

/** The folder an upload lands in: the open folder; Everything or a search → "outfits" (a pick is an outfit by
 *  default). */
export const uploadFolderOf = (folder: string | null): string => folder || LIBRARY_TOP.outfit;

/** The Upload tile's caption: "to elena" — while searching or on Everything, the folder it really goes to ("to Clothing":
 *  the name as shown — LB1). */
export const uploadCaptionOf = (folder: string | null): string => LIB_COPY.uploadTo(folderLabel(uploadFolderOf(folder)));

/** The phone's folder button label: a subfolder reads "Clothing/street" with the parent part faint (phone §4; the top
 *  word through topFolderWord — LB1). */
export function phoneFolderParts(path: string): { parent: string; leaf: string } {
  const i = path.lastIndexOf("/");
  return i < 0 ? { parent: "", leaf: topFolderWord(path) } : { parent: `${folderPathLabels(path.slice(0, i)).join("/")}/`, leaf: path.slice(i + 1) };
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

// ── LB1: the page ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The page's URL: /library?folder=<path>&q= (Saved's way — a folder pushes, the search rewrites in place). */
export type LibraryUrl = { folder: string | null; q: string };
/** The URL → the page's state: the folder in its stored form (normalizeFolder; an invalid one → Everything), the query
 *  (≤ 120). No params (or none at all) → Everything, no search. */
export function readLibraryUrl(sp: URLSearchParams | null | undefined): LibraryUrl {
  const raw = sp?.get("folder");
  return { folder: raw ? normalizeFolder(raw) || null : null, q: (sp?.get("q") ?? "").slice(0, 120) };
}
/** The page's query string (Everything and no search left out). */
export function librarySearch(u: LibraryUrl): string {
  const sp = new URLSearchParams();
  if (u.folder) sp.set("folder", u.folder);
  if (u.q.trim()) sp.set("q", u.q.trim());
  return sp.toString();
}

/** A picture's labels as rows, in this order, only the ones present (the wardrobe_label tool's shape —
 *  wardrobeDescribe.ts LABEL_SHAPE_WORDS; `name` and `folder` are left out: the title and the Folder row say those).
 *  Read-only: the agent writes them (docs/MCP.md "Wardrobe labels"). */
export const LABEL_ROWS: readonly (readonly [key: string, label: string])[] = [
  ["category", "Category"],
  ["garments", "Garments"],
  ["footwear", "Footwear"],
  ["accessories", "Accessories"],
  ["colors", "Colors"],
  ["vibe", "Vibe"],
  ["settings", "Settings"],
  ["season", "Season"],
  ["coverage", "Coverage"],
  ["set", "Set"],
  ["quality", "Quality"],
  ["notes", "Notes"],
];

const oneLine = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
/** A label's value as text: a string as it is (spaces collapsed), a list joined with ", "; anything else → "". */
function labelText(v: unknown): string {
  if (Array.isArray(v)) return v.map(oneLine).filter(Boolean).join(", ");
  return oneLine(v);
}

export type LabelRow = { key: string; label: string; value: string };
/** The rows of a picture's labels (LABEL_ROWS' order; an empty or missing field has no row). Not an object → none. */
export function labelRowsOf(labels: unknown): LabelRow[] {
  if (!labels || typeof labels !== "object" || Array.isArray(labels)) return [];
  const l = labels as Record<string, unknown>;
  const out: LabelRow[] = [];
  for (const [key, label] of LABEL_ROWS) {
    const value = labelText(l[key]);
    if (value) out.push({ key, label, value });
  }
  return out;
}

/** A picture's tags as one line ("red, hoodie, street") — words, not chips (Daniel's rule: no chips, no tag editor). */
export const tagsLine = (tags: readonly string[] | undefined): string => (tags ?? []).map(oneLine).filter(Boolean).join(", ");

/** The characters as the page reads them (/api/characters): the name and the default outfit (wardrobe_items.id). */
export type LibCharacter = { id: string; name: string; default_outfit_id: string | null };

// ── LB3: the page's tree — the characters' folders first, then Everything ────────────────────────────────────────────

/** A character's folder in the page's tree and URL: "character:<id>" — virtual (no path, no wardrobe_folders row). */
export const CHARACTER_FOLDER = "character:";
export const characterFolderOf = (id: string): string => `${CHARACTER_FOLDER}${id}`;
/** "character:<id>" → the id; anything else → null. */
export function characterIdOf(folder: string | null | undefined): string | null {
  return folder && folder.startsWith(CHARACTER_FOLDER) && folder.length > CHARACTER_FOLDER.length ? folder.slice(CHARACTER_FOLDER.length) : null;
}

/** The picture is LINKED to her (a wardrobe_character_items row — WardrobeItem.characters). */
export const isLinked = (it: Pick<WardrobeItem, "characters">, c: Pick<LibCharacter, "id">): boolean => !!c.id && (it.characters ?? []).includes(c.id);
/** The picture is in her folder: linked to her, or her ★ default outfit (always counted as linked). */
export const inCharacterFolder = (it: Pick<WardrobeItem, "id" | "characters">, c: Pick<LibCharacter, "id" | "default_outfit_id">): boolean =>
  isLinked(it, c) || (!!c.default_outfit_id && it.id === c.default_outfit_id);

/** A character's folder: her pictures (linked + her default outfit) in the Library's order. */
export function characterPictures<T extends WardrobeItem>(items: readonly T[], c: Pick<LibCharacter, "id" | "default_outfit_id">): T[] {
  return itemsIn(items, "", true).filter((it) => inCharacterFolder(it, c));
}

/** The page's tree: the characters' folders, then Everything's children (Everything itself is the row between them). */
export type PageTree = { characters: LibFolder[]; folders: LibFolder[] };

/** The page's tree (see the header): the characters in their order (one row each — her name, her pictures' count; a
 *  character without an id is left out), then Everything's children: Clothing's subfolders one level under Everything
 *  ("outfits/gym" → "gym", depth 1; "outfits" itself has no row — it is Everything), then Backgrounds and Misc (always
 *  there) and any other top folder by name, each one level down with its subfolders under it. Every row keeps its path. */
export function pageTree(
  items: readonly WardrobeItem[],
  rows: readonly Pick<WardrobeFolderRow, "path" | "made_by">[],
  roster: readonly LibCharacter[],
): PageTree {
  const clothing = LIBRARY_TOP.outfit;
  // libraryTree without characters: the kinds' folders first (outfits, backgrounds, props), then the rest by name
  const folders = libraryTree(items, rows, [])
    .filter((f) => f.path !== clothing)
    .map((f) => (f.path.startsWith(`${clothing}/`) ? f : { ...f, depth: f.depth + 1 }));
  const characters = roster
    .filter((c) => c.id)
    .map((c) => ({ path: characterFolderOf(c.id), name: c.name, label: c.name, depth: 0, agent: false, count: characterPictures(items, c).length, character: c.id }));
  return { characters, folders };
}

/** The page's Move to menu: Everything (= "outfits", the clothing library's top) and then Everything's children. */
export function pageMoveTree(t: PageTree, items: readonly WardrobeItem[]): LibFolder[] {
  const top = LIBRARY_TOP.outfit;
  return [{ path: top, name: top, label: LIB_COPY.everything, depth: 0, agent: false, count: itemsIn(items, top, true).length }, ...t.folders];
}

const isClothingPath = (path: string): boolean => path === LIBRARY_TOP.outfit || path.startsWith(`${LIBRARY_TOP.outfit}/`);

/** The page's words for a folder's whole path (the crumb, the detail's Folder row): Clothing's folders without the top
 *  word ("outfits/street" → ["street"], "outfits" → [] — Everything), Backgrounds / Misc through topFolderWord
 *  (["Backgrounds", "rooms"]), a character's folder → [her name] (unknown → []). */
export function pagePathLabels(path: string, roster: readonly LibCharacter[] = []): string[] {
  const cid = characterIdOf(path);
  if (cid) {
    const c = roster.find((x) => x.id === cid);
    return c ? [c.name] : [];
  }
  const labels = folderPathLabels(path);
  return isClothingPath(path) ? labels.slice(1) : labels;
}

/** The page's words for the open folder (the heading, the Upload caption, the drop overlay): Everything (null, "outfits"),
 *  her name (a character's folder; unknown → Everything), else the folder's name as shown (folderLabel). */
export function pageFolderWords(folder: string | null, roster: readonly LibCharacter[] = []): string {
  if (!folder || folder === LIBRARY_TOP.outfit) return LIB_COPY.everything;
  const cid = characterIdOf(folder);
  if (cid) return roster.find((c) => c.id === cid)?.name ?? LIB_COPY.everything;
  return folderLabel(folder);
}

/** The page's sub-header heading: Results for “q”, else pageFolderWords. */
export function pageHeadingOf(folder: string | null, q: string, roster: readonly LibCharacter[] = []): string {
  const t = q.trim();
  return t ? LIB_COPY.results(t) : pageFolderWords(folder, roster);
}

/** Where a page upload lands: Everything and a character's folder → "outfits" (Everything is the clothing library; in her
 *  folder the new pictures are then linked to her), any other folder → itself. */
export const pageUploadFolderOf = (folder: string | null): string => (!folder || characterIdOf(folder) ? LIBRARY_TOP.outfit : folder);

/** The page's Upload tile caption: "to Everything", "to Anna Lush", "to gym", "to Backgrounds". */
export const pageUploadCaptionOf = (folder: string | null, roster: readonly LibCharacter[] = []): string => LIB_COPY.uploadTo(pageFolderWords(folder, roster));

/** The page's New folder: inside the folder an upload would land in (Everything / a character's folder → "outfits/<name>",
 *  so it shows under Everything). null = not a valid name. */
export const pageNewFolderPath = (open: string | null, name: string): string | null => newFolderPath(pageUploadFolderOf(open), name);

/** The page's phone folder button: the parent part faint in the page's words ("outfits/agent/upscaled" → "agent/" ·
 *  "upscaled", "outfits/street" → "" · "street", "backgrounds/rooms" → "Backgrounds/" · "rooms", "props" → "" · "Misc"). */
export function pagePhoneParts(path: string): { parent: string; leaf: string } {
  const i = path.lastIndexOf("/");
  const parent = i < 0 ? [] : pagePathLabels(path.slice(0, i));
  return { parent: parent.length ? `${parent.join("/")}/` : "", leaf: folderLabel(path) };
}

/** "Add to…" — a character's row for the pictures asked (one in the detail, the selection in Manage): `on` = every one is
 *  in her folder (the tick); `locked` = on, and none is LINKED (each is there as her default outfit only — nothing to
 *  remove: the row is shown, not a toggle); a choice writes `link` (true = link them all, false = unlink the linked ones). */
export function addToRow(its: readonly Pick<WardrobeItem, "id" | "characters">[], c: Pick<LibCharacter, "id" | "default_outfit_id">): { on: boolean; locked: boolean; link: boolean } {
  const on = its.length > 0 && its.every((it) => inCharacterFolder(it, c));
  return { on, locked: on && its.every((it) => !isLinked(it, c)), link: !on };
}

/** Manage on the page (LB3): Add to… with one or more; in a character's folder "Remove from <name>" (unlink) with at least
 *  one LINKED picture selected (a default outfit alone has no link) — Remove (the row) is not offered there. */
export const pageManageLive = (selected: readonly Pick<WardrobeItem, "characters">[], c: Pick<LibCharacter, "id"> | null): { addTo: boolean; unlink: boolean } => ({
  addTo: selected.length >= 1,
  unlink: !!c && selected.some((it) => isLinked(it, c)),
});

/** Every picture that is some character's default → those characters' names, in the characters' order. */
export function defaultsByItem(roster: readonly LibCharacter[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const c of roster) {
    if (!c.default_outfit_id) continue;
    out.set(c.default_outfit_id, [...(out.get(c.default_outfit_id) ?? []), c.name]);
  }
  return out;
}

/** A tile's chip: "★ Elena" (several: "★ Elena, Aria"); none = null. */
export const starChip = (names: readonly string[] | undefined): string | null => (names?.length ? `★ ${names.join(", ")}` : null);

/** Only an outfit can be a character's default (PATCH /api/characters refuses anything else). */
export const canBeDefault = (it: Pick<WardrobeItem, "kind">): boolean => it.kind === "outfit";

/** "Default for…" → the PATCH body: the character's default becomes this picture; the one already set clears it (a toggle
 *  — the character page's "No default outfit"). */
export function defaultPatchOf(c: Pick<LibCharacter, "id" | "default_outfit_id">, itemId: string): { id: string; default_outfit_id: string | null } {
  return { id: c.id, default_outfit_id: c.default_outfit_id === itemId ? null : itemId };
}

// ── LB2: "Used in" ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A run's History page (= studioView.runHref — the Studio is not imported here). */
export const usedInHref = (runId: string): string => `/history/${encodeURIComponent(runId)}`;
/** One "Used in" row: "Video · 4 Nov" (the date left out when the time is not one). */
export function usedInLine(u: Pick<WardrobeUse, "name" | "at">): string {
  const d = savedOnDate(u.at);
  return d ? `${u.name} · ${d}` : u.name;
}
