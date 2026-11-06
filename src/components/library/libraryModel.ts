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

// LB5 (2026-11-06 — opus5-changes/2026-11-06-library-flat-lb5/BRIEF.md; docs/LIBRARY.md "Flat (LB5)"; Daniel: "remove all the folders.
// So everything folder that should be removed completely … it should just be one folder … everything that we already have is under
// that folder. And it's just added under tags … the characters. They should have folder for raw and clean … raw is completely raw and
// never displayed in characters … under clean we have then these personalities … different styles"): ONE tree, the page's AND the
// window's (libraryTree; pageTree and the window's own tree are gone): "Characters" over each character — her row (a view of her
// Clean), Raw (+ her raw folders), Clean (+ her style folders) —, then Pictures: the whole Library FLAT, the KIND as a tag (the chips
// All · Clothing · Backgrounds · Misc — topFolderWord's words; the URL's &kind=). No Everything, no path folders, no New folder at
// the foot: a path is data (the Studio's pickers, the agent's tools, the R2 prefixes read it), the app ignores its depth. A picture's
// place in her folders is its link's path (WardrobeItem.paths — wardrobe.ts linkPathOf: her ★ default without a link is in her
// Clean); Add to… lists every folder of every character ("Anna Lush · Clean · gym girl") — a tick on the one it is in (choosing
// another MOVES it, the ticked one unlinks); Tag as (Manage) / the detail's kind chip set the kind (PATCH folder = LIBRARY_TOP[kind]).

// LB6 (2026-11-06 — opus5-changes/2026-11-06-library-cuts-lb6/BRIEF.md; docs/LIBRARY.md "Cuts and Select (LB6)"; Daniel: "remove Add
// to, and remove the Default for — we don't really use that right now" · "I should also be able to select multiple clothes just like on
// Trending"): the default outfit is gone from the Library — no ★ chip, no Default for…, no "who wears it" line, and her folders are her
// LINKS only (LibCharacter carries no default_outfit_id: linkPathOf never sees one — her ★ default no longer counts in her Clean; the
// column and its readers outside the Library stay, dormant). addToRow has no `locked` row any more (every row is a toggle). Add to… is
// the phone's only (the desktop drags onto her rows). The page's Select mode (Trending's, VT2): selectSetOf / selectAllOf — the set
// bar's counts; the hover box's and the verbs' words (tooltips: the full words with the count).
// LB6b (2026-11-06 — opus5-changes/2026-11-06-library-drag-ghost-lb6b/BRIEF.md; Daniel: "when the select is open and multiple items are
// selected it should indicate that you're holding multiple items with the drag and drop"): dragStackOf — the drag image's thumbnails
// and count.

import {
  LIBRARY_TOP,
  WARDROBE_KINDS,
  characterFolderPath,
  folderLeaf,
  isLinkPathIn,
  isWardrobeKind,
  itemsIn,
  librarySlug,
  linkPathOf,
  linkRootOf,
  normalizeFolder,
  readCharacterFolder,
  type WardrobeFolderRow,
  type WardrobeItem,
  type WardrobeKind,
} from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { thumbUrl } from "@/lib/thumb";
import { savedOnDate } from "@/lib/team";
import { FOLDER_FIXED, LINKS_NOT_SET_UP, PATHS_NOT_SET_UP, type WardrobeUse } from "@/lib/wardrobe";

export { CHARACTER_FOLDER } from "@/lib/wardrobe";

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
  agentFolder: "Made by the agent",
  newFolder: "New folder",
  newFolderField: "Folder name",
  results: (q: string) => `Results for “${q}”`,
  count: (n: number) => (n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`),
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
      ? "It leaves the Library. The file stays in storage: videos and runs made with it keep it."
      : "They leave the Library. The files stay in storage: videos and runs made with them keep them.",
  removeOk: "Remove",
  removeKeep: "Keep",
  // ── LB1: the page and a picture's detail ──
  /** the page's header meta — LB5: the Library's pictures, no folder count ("545 pictures") */
  meta: (n: number) => (n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`),
  where: "Where",
  picture: "Picture",
  name: "Name",
  folder: "Folder",
  description: "Description",
  tags: "Tags",
  openOriginal: "Open original",
  labelsNote: "Labels and tags are the agent’s: it writes them.",
  noLabels: "No labels yet. The agent writes them.",
  // ── LB2: a picture's "Used in" ──
  usedIn: "Used in",
  notUsed: "Not used in a run yet",
  // ── LB3: the characters' folders, the links, the drop ──
  /** the small group label over the character rows of the tree */
  characters: "Characters",
  addTo: "Add to…",
  removeFrom: (name: string) => `Remove from ${name}`,
  /** a character's empty folder (LB5: "Nothing here yet." — the page and her character page alike) */
  nothingLinked: "Nothing here yet.",
  dropTo: (folder: string) => `Drop to upload to ${folder}`,
  picturesOnly: "Pictures only.",
  linksNotSetUp: LINKS_NOT_SET_UP,
  linkedTo: (n: number, name: string) => (n === 1 ? `Added to ${name}` : `${n} pictures added to ${name}`),
  unlinkedFrom: (n: number, name: string) => (n === 1 ? `Removed from ${name}` : `${n} pictures removed from ${name}`),
  linkFailed: "The character folder could not be changed",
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
  // ── LB5: the flat Library — Pictures + the kinds as tags; her Raw / Clean / style folders; who added a picture ──
  pictures: "Pictures",
  raw: "Raw",
  clean: "Clean",
  /** the kind chips' first one (every kind) */
  all: "All",
  /** Manage's kind menu (Pictures) and the detail's kind chip's name */
  tagAs: "Tag as",
  /** the detail's line (team mode): "Added by | Daniel · 5 Nov" */
  addedBy: "Added by",
  /** a folder made: the toast */
  folderMade: (name: string) => `${name} made`,
  folderMakeFailed: "The folder could not be made",
  tagFailed: "The tag could not be changed",
  pathsNotSetUp: PATHS_NOT_SET_UP,
  /** the kind chips' row (aria-label) */
  kinds: "Kinds",
  // ── LB6: Select like Trending (the page and her character page's section) — the hover box, the set bar's verbs ──
  /** the hover box's title (= Trending's TR_COPY.select) */
  select: "Select",
  /** the verbs' tooltips and aria-labels: the full words with the count */
  tagAsN: (n: number) => `Tag ${n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`} as`,
  moveToN: (n: number) => `Move ${n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`} to`,
  removeN: (n: number) => `Remove ${n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`}`,
  removeFromN: (n: number, name: string) => `Remove ${n === 1 ? "1 picture" : `${n.toLocaleString("en-US")} pictures`} from ${name}`,
} as const;

/** LB1 (Daniel, 2026-11-04): the three kinds' top folders, in his words. Display only. LB5: the kinds' tags' words (the chips, the
 *  detail's kind chip, Tag as). */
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

/** One row of the tree (LB5): Pictures, or one of a character's folders. */
export type LibFolder = {
  /** "" = Pictures; "character:<id>" her row; "character:<id>/raw", "…/clean", "…/clean/gym girl" */
  path: string;
  /** the leaf ("gym girl"; her name on her row; "Raw" / "Clean") */
  name: string;
  /** the name as shown */
  label: string;
  depth: number;
  /** the agent made it (the sparkle) */
  agent: boolean;
  /** the pictures it shows (deep: her row and Clean = Clean and every folder under it) */
  count: number;
  /** a character's folder: her id */
  character?: string;
  /** LB5: what the row is — Pictures · her row (a view of her Clean) · Raw · Clean · a folder under Raw / Clean */
  role: "pictures" | "her" | "raw" | "clean" | "sub";
  /** LB5, a character's folder: the link path it shows ("clean" on her row) */
  link?: string;
};

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const byName = (a: string, b: string): number => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
/** tree order for link paths: Raw (and its folders) before Clean, then name by name, a folder right before its subfolders */
function compareLinkPaths(a: string, b: string): number {
  const pa = a.split("/");
  const pb = b.split("/");
  const ra = pa[0] === "raw" ? 0 : 1;
  const rb = pb[0] === "raw" ? 0 : 1;
  if (ra !== rb) return ra - rb;
  for (let i = 1; i < Math.min(pa.length, pb.length); i++) {
    const c = byName(pa[i], pb[i]);
    if (c) return c;
  }
  return pa.length - pb.length;
}

/** The characters as the page reads them (/api/characters): her id and name. LB6: no default outfit — her folders are her links only
 *  (linkPathOf's default branch never runs for the Library). */
export type LibCharacter = { id: string; name: string };

/** "character:<id>" (her row) or "character:<id>/<path>" (LB5: one of her folders). */
export const characterFolderOf = (id: string, path?: string): string => characterFolderPath(id, path);
/** Any character folder path ("character:<id>", "character:<id>/clean/gym") → her id; anything else → null. */
export function characterIdOf(folder: string | null | undefined): string | null {
  return readCharacterFolder(folder)?.id ?? null;
}

/** LB6: where the picture sits in her folders — its LINK's path only (wardrobe.ts linkPathOf, handed her id alone: a character
 *  object that still carries a default_outfit_id — the API's — never puts her ★ default in her Clean). */
const herLinkPath = (it: Pick<WardrobeItem, "id" | "characters" | "paths">, c: Pick<LibCharacter, "id">): string | null => linkPathOf(it, { id: c.id });

/** The picture is LINKED to her (a wardrobe_character_items row — WardrobeItem.characters). */
export const isLinked = (it: Pick<WardrobeItem, "characters">, c: Pick<LibCharacter, "id">): boolean => !!c.id && (it.characters ?? []).includes(c.id);
/** The picture is in her folder `at` (LB5: deep — "clean" = Clean and every folder under it; absent = any folder of hers): its
 *  link's path (LB6: links only — her ★ default without a link is no longer in her Clean). */
export const inCharacterFolder = (it: Pick<WardrobeItem, "id" | "characters" | "paths">, c: Pick<LibCharacter, "id">, at?: string): boolean => {
  const p = herLinkPath(it, c);
  return p !== null && (at === undefined || isLinkPathIn(p, at));
};

/** A character's folder `at` (default her Clean — her row's view): the pictures there (deep), in the Library's order. */
export function characterPictures<T extends WardrobeItem>(items: readonly T[], c: Pick<LibCharacter, "id">, at = "clean"): T[] {
  return itemsIn(items, "", true).filter((it) => inCharacterFolder(it, c, at));
}

/** Her folders' link paths in tree order — Raw, her raw folders, Clean, her style folders: her links' paths ∪ her
 *  wardrobe_folders rows ("character:<id>/…"), each with its ancestors; Raw and Clean always. */
export function herFolders(items: readonly Pick<WardrobeItem, "id" | "characters" | "paths">[], rows: readonly Pick<WardrobeFolderRow, "path">[], c: Pick<LibCharacter, "id">): string[] {
  const out = new Set<string>(["raw", "clean"]);
  const add = (p: string) => {
    const parts = p.split("/");
    for (let k = 1; k <= parts.length; k++) out.add(parts.slice(0, k).join("/"));
  };
  for (const it of items) {
    const p = herLinkPath(it, c);
    if (p) add(p);
  }
  for (const r of rows) {
    const f = readCharacterFolder(r.path);
    if (f && !f.root && f.id === c.id) add(f.path);
  }
  return [...out].sort(compareLinkPaths);
}

/** The tree (LB5 — the page's and the window's): the characters in their order (a character without an id is left out) —
 *  her row (depth 0, her Clean's count), Raw (1), her raw folders (2…), Clean (1), her style folders (2…) —, then Pictures (the
 *  whole Library). 18 px a level, no collapse. */
export type LibTree = { characters: LibFolder[]; pictures: LibFolder };
export function libraryTree(items: readonly WardrobeItem[], rows: readonly Pick<WardrobeFolderRow, "path" | "made_by">[], roster: readonly LibCharacter[]): LibTree {
  const characters: LibFolder[] = [];
  const agent = new Set(rows.filter((r) => r.made_by === "agent").map((r) => normalizeFolder(r.path) ?? r.path));
  for (const c of roster) {
    if (!c.id) continue;
    const count = (at: string) => characterPictures(items, c, at).length;
    characters.push({ path: characterFolderOf(c.id), name: c.name, label: c.name, depth: 0, agent: false, count: count("clean"), character: c.id, role: "her", link: "clean" });
    for (const p of herFolders(items, rows, c)) {
      const sub = p.includes("/");
      const role: LibFolder["role"] = sub ? "sub" : p === "raw" ? "raw" : "clean";
      const label = sub ? folderLeaf(p) : p === "raw" ? LIB_COPY.raw : LIB_COPY.clean;
      const path = characterFolderOf(c.id, p);
      characters.push({ path, name: label, label, depth: p.split("/").length, agent: agent.has(path), count: count(p), character: c.id, role, link: p });
    }
  }
  return { characters, pictures: { path: "", name: LIB_COPY.pictures, label: LIB_COPY.pictures, depth: 0, agent: false, count: items.length, role: "pictures" } };
}

/** What is open: a folder of a character's ("character:…") or Pictures (null) with its kind chip (null = All). */
export type LibView = { folder: string | null; kind: WardrobeKind | null };

/** The kind chips over Pictures, in order: All (null) · Clothing · Backgrounds · Misc. */
export const KIND_CHIPS: readonly (WardrobeKind | null)[] = [null, ...WARDROBE_KINDS];
/** A chip's word: All, or the kind's (topFolderWord's). */
export const kindWord = (k: WardrobeKind | null): string => (k ? TOP_FOLDER_WORDS[k] : LIB_COPY.all);

/** Pictures with a chip: every picture of that kind (null = every picture), in the Library's order. */
export function kindPictures<T extends WardrobeItem>(items: readonly T[], kind: WardrobeKind | null): T[] {
  const all = itemsIn(items, "", true);
  return kind ? all.filter((it) => it.kind === kind) : all;
}

/** What the search looks through for one picture, lower case, one field a line (a word never spans two): its slug, its
 *  display name (displayNameOf), its tags, its derived line. */
export function searchTextOf(it: Pick<WardrobeItem, "name" | "tags" | "description" | "labels">): string {
  return [librarySlug(it), displayNameOf(it), ...(it.tags ?? []), it.description ?? ""].join("\n").toLowerCase();
}

/** The search (see the header): every word of the query, case aside, somewhere in searchTextOf, among `items` (LB5: the open
 *  view's — a chip, her folder; the order kept). "" (or only spaces) → null (no search). */
export function searchPictures<T extends WardrobeItem>(items: readonly T[], q: string): T[] | null {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return items.filter((it) => {
    const text = searchTextOf(it);
    return words.every((w) => text.includes(w));
  });
}

/** The current pick: an item whose id or URL is `current`. */
export const isCurrent = (it: Pick<WardrobeItem, "id" | "url">, current: string | null | undefined): boolean =>
  !!current && (it.id === current || it.url === current);

/** Rename is live with exactly one selected; Move to / Tag as and Remove with one or more (CHANGES §7 "Sub-header, managing"). */
export const manageLive = (n: number): { rename: boolean; move: boolean; remove: boolean } => ({ rename: n === 1, move: n >= 1, remove: n >= 1 });

/** The window's opening view (F5): `openLibrary({ folder })` — "outfits" → Pictures · Clothing, "backgrounds" → Backgrounds,
 *  "props" → Misc; a character's folder → that folder; any other path (or none) → Pictures · All. */
export function openViewOf(want: string | null | undefined): LibView {
  const w = normalizeFolder(want ?? "") ?? "";
  if (readCharacterFolder(w)) return { folder: w, kind: null };
  for (const k of WARDROBE_KINDS) if (LIBRARY_TOP[k] === w) return { folder: null, kind: k };
  return { folder: null, kind: null };
}

// ── LB1: the page ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The page's URL: /library?folder=<a character's folder>&kind=<outfit|background|misc>&q= (Saved's way — a folder pushes, the chip
 *  and the search rewrite in place). */
export type LibraryUrl = { folder: string | null; kind: WardrobeKind | null; q: string };
/** The URL → the page's state: a character's folder in its stored form (anything else → Pictures — LB5: a kind's top word, an old
 *  link's "?folder=outfits", opens Pictures with that chip), the kind (not one → All), the query (≤ 120). */
export function readLibraryUrl(sp: URLSearchParams | null | undefined): LibraryUrl {
  const raw = sp?.get("folder");
  const k = sp?.get("kind");
  const kind = isWardrobeKind(k) ? k : null;
  const q = (sp?.get("q") ?? "").slice(0, 120);
  const v = openViewOf(raw ?? "");
  return { folder: v.folder, kind: v.folder ? null : (kind ?? v.kind), q };
}
/** The page's query string (Pictures, All and no search left out). */
export function librarySearch(u: LibraryUrl): string {
  const sp = new URLSearchParams();
  if (u.folder) sp.set("folder", u.folder);
  if (!u.folder && u.kind) sp.set("kind", u.kind);
  if (u.q.trim()) sp.set("q", u.q.trim());
  return sp.toString();
}

/** A picture's labels as rows, in this order, only the ones present (the wardrobe_label tool's shape —
 *  wardrobeDescribe.ts LABEL_SHAPE_WORDS; `name` and `folder` are left out: the title and the Where row say those).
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

// ── LB5: the open view's words, its pictures, where an upload lands ────────────────────────────────────────────────────

/** A character's folder path → [her name, Raw | Clean, the names under it] ("character:<id>" alone → [her name]); Pictures
 *  ("" / null) → ["Pictures"]; an unknown character → ["Pictures"]. The crumb and the drop's words. */
export function pagePathLabels(path: string | null | undefined, roster: readonly LibCharacter[] = []): string[] {
  const f = readCharacterFolder(path);
  if (!f) return [LIB_COPY.pictures];
  const c = roster.find((x) => x.id === f.id);
  if (!c) return [LIB_COPY.pictures];
  if (f.root) return [c.name];
  return [c.name, ...linkPathWords(f.path)];
}
/** "clean/gym girl" → ["Clean", "gym girl"] · "raw" → ["Raw"]. */
export const linkPathWords = (path: string): string[] => {
  const [root, ...rest] = path.split("/");
  return [root === "clean" ? LIB_COPY.clean : LIB_COPY.raw, ...rest];
};

/** The open view's words in full (the drop overlay, the Upload caption): "Anna Lush / Clean / gym girl", her name on her row,
 *  "Pictures", the chip's word ("Backgrounds") with one. */
export function viewWords(v: LibView, roster: readonly LibCharacter[] = []): string {
  if (!v.folder) return v.kind ? TOP_FOLDER_WORDS[v.kind] : LIB_COPY.pictures;
  return pagePathLabels(v.folder, roster).join(" / ");
}

/** The sub-header's heading: Results for “q”, else the open row's own words — her name (her row), Raw / Clean / the folder's
 *  name, Pictures. */
export function headingOf(v: LibView, q: string, roster: readonly LibCharacter[] = []): string {
  const t = q.trim();
  if (t) return LIB_COPY.results(t);
  const labels = pagePathLabels(v.folder, roster);
  return labels[labels.length - 1];
}

/** The open character's folder: her (from the roster) and the link path the view shows — null for Pictures (or a character not
 *  in the roster). */
export function openCharacterOf(folder: string | null | undefined, roster: readonly LibCharacter[]): { c: LibCharacter; at: string; root: boolean } | null {
  const f = readCharacterFolder(folder);
  const c = f ? roster.find((x) => !!x.id && x.id === f.id) : undefined;
  return f && c ? { c, at: f.path, root: f.root } : null;
}

/** The open view's pictures (before a search): her folder at its path (deep), else Pictures with its chip. */
export function viewPictures<T extends WardrobeItem>(items: readonly T[], v: LibView, roster: readonly LibCharacter[]): T[] {
  const open = openCharacterOf(v.folder, roster);
  return open ? characterPictures(items, open.c, open.at) : kindPictures(items, v.kind);
}

/** Where an upload (the tile's, a drop's) lands: Pictures → the chip's kind's top ("outfits" for All); her folder → "outfits" + ONE
 *  link at the folder's path (her row → "clean"). */
export function uploadTargetOf(v: LibView): { folder: string; characterId: string | null; path: string | null } {
  const f = readCharacterFolder(v.folder);
  if (f) return { folder: LIBRARY_TOP.outfit, characterId: f.id, path: f.path };
  return { folder: LIBRARY_TOP[v.kind ?? "outfit"], characterId: null, path: null };
}
/** The Upload tile's caption: "to Pictures", "to Backgrounds", "to Anna Lush / Clean / gym girl". */
export const uploadCaptionOf = (v: LibView, roster: readonly LibCharacter[] = []): string => LIB_COPY.uploadTo(viewWords(v, roster));

/** A new folder of hers under `parent` (her Raw / Clean, or a folder of hers): "character:<id>/clean/<name>". null = not a name
 *  (empty, "..", too long) or not under one of her folders. */
export function newCharacterFolderPath(parent: string, name: string): string | null {
  const f = readCharacterFolder(parent);
  const leaf = name.trim();
  if (!f || !leaf) return null;
  const at = f.root ? "clean" : f.path;
  const p = normalizeFolder(`${at}/${leaf}`);
  if (!p || p === at) return null;
  const full = characterFolderOf(f.id, p);
  return readCharacterFolder(full) ? full : null;
}

/** The phone's second row of buttons for an open character: her folders (Raw · her raw folders · Clean · her style folders),
 *  the open one lit (her row → Clean). A folder under Raw / Clean reads with its parent faint ("Clean/" · "gym girl"). */
export function phoneSubParts(f: Pick<LibFolder, "link">): { parent: string; leaf: string } {
  const words = linkPathWords(f.link ?? "clean");
  return words.length === 1 ? { parent: "", leaf: words[0] } : { parent: `${words.slice(0, -1).join("/")}/`, leaf: words[words.length - 1] };
}

/** The detail's Where row: in her folder → where the picture sits in hers ("Anna Lush / Clean / gym girl"); in Pictures →
 *  "Pictures". */
export function whereOf(it: Pick<WardrobeItem, "id" | "characters" | "paths">, folder: string | null, roster: readonly LibCharacter[]): string {
  const open = openCharacterOf(folder, roster);
  const p = open ? herLinkPath(it, open.c) : null;
  return open && p ? [open.c.name, ...linkPathWords(p)].join(" / ") : LIB_COPY.pictures;
}

/** "Add to…" / Move to: one row per folder of a character's — the label ("Anna Lush · Clean · gym girl"), her id, the path. */
export type FolderChoice = { character: string; name: string; path: string; label: string; depth: number };
/** Every folder of every character, for Add to…: each character's Clean (+ her style folders) first, then Raw (+ hers) — the
 *  brief's order; `only` = one character's Clean folders (her character page: Raw is never reachable there). */
export function folderChoices(
  items: readonly WardrobeItem[],
  rows: readonly Pick<WardrobeFolderRow, "path">[],
  roster: readonly LibCharacter[],
  only?: { character: string; root: "clean" },
): FolderChoice[] {
  const out: FolderChoice[] = [];
  for (const c of roster) {
    if (!c.id || (only && only.character !== c.id)) continue;
    const all = herFolders(items, rows, c);
    const clean = all.filter((p) => linkRootOf(p) === "clean");
    const raw = only ? [] : all.filter((p) => linkRootOf(p) === "raw");
    for (const p of [...clean, ...raw]) out.push({ character: c.id, name: c.name, path: p, label: [c.name, ...linkPathWords(p)].join(" · "), depth: p.split("/").length - 1 });
  }
  return out;
}

/** "Add to…" / Move to — a folder's row for the pictures asked (one in the detail, the selection): `on` = every one sits in that
 *  folder of hers (exactly — not deeper); a choice writes `link` — true = link them all THERE (a link elsewhere of hers moves),
 *  false = unlink them. LB6: no `locked` row (her ★ default no longer sits in her folders — every row is a toggle). */
export function addToRow(its: readonly Pick<WardrobeItem, "id" | "characters" | "paths">[], c: Pick<LibCharacter, "id">, path = "clean"): { on: boolean; link: boolean } {
  const on = its.length > 0 && its.every((it) => herLinkPath(it, c) === path);
  return { on, link: !on };
}

/** The set bar's live rule (LB3's Manage → LB6's Select mode): Add to… (the phone) with one or more; in a character's folder
 *  "Remove from <name>" (unlink) with at least one LINKED picture selected — Remove (the row) is not offered there. */
export const pageManageLive = (selected: readonly Pick<WardrobeItem, "characters">[], c: Pick<LibCharacter, "id"> | null): { addTo: boolean; unlink: boolean } => ({
  addTo: selected.length >= 1,
  unlink: !!c && selected.some((it) => isLinked(it, c)),
});

/** Tag as (LB5): the pictures whose kind is not `kind` — the ones a choice PATCHes (folder = LIBRARY_TOP[kind]: the kind follows). */
export const toRetag = <T extends Pick<WardrobeItem, "id" | "kind">>(its: readonly T[], kind: WardrobeKind): string[] => its.filter((it) => it.kind !== kind).map((it) => it.id);

// ── LB6: Select like Trending — the set bar's counts (the page, her character page's section) ──────────────────────────────

/** The set bar's numbers: `n` selected, `hidden` of them not in the open view (a chip, a search, her folder — "3 selected · 1
 *  hidden", Trending's words), `allN` = the view's pictures (Select all {n}). */
export function selectSetOf(selected: ReadonlySet<string>, shown: readonly Pick<WardrobeItem, "id">[]): { n: number; hidden: number; allN: number } {
  const here = new Set(shown.map((it) => it.id));
  let hidden = 0;
  for (const id of selected) if (!here.has(id)) hidden++;
  return { n: selected.size, hidden, allN: shown.length };
}
/** Select all: the view's pictures join the set (the hidden ones stay picked — Trending's selectAllOf). */
export const selectAllOf = (selected: ReadonlySet<string>, shown: readonly Pick<WardrobeItem, "id">[]): Set<string> => new Set([...selected, ...shown.map((it) => it.id)]);

// ── LB6b: the drag image of a drag that carries more than one picture (LibraryBody dragGhostOf draws it) ────────────────────

/** What the stack under the cursor shows: `thumbs` — up to three of the dragged pictures' thumbnails (the tiles' own
 *  thumbUrl(url, 200): the grid has them loaded), the dragged tile's (`frontId`) first, then the selection's in its order (the
 *  order picked) — ids the Library does not hold are skipped; `count` — the whole selection the drag carries (7 even though
 *  three thumbnails show). One picture → the browser's own ghost (the caller asks only when it carries more). */
export type DragStack = { thumbs: string[]; count: number };
export function dragStackOf(ids: readonly string[], items: readonly Pick<WardrobeItem, "id" | "url">[], frontId: string): DragStack {
  const carried = [...new Set(ids)];
  const order = carried.includes(frontId) ? [frontId, ...carried.filter((x) => x !== frontId)] : carried;
  const thumbs: string[] = [];
  for (const id of order) {
    const it = items.find((x) => x.id === id);
    if (it) thumbs.push(thumbUrl(it.url, 200));
    if (thumbs.length === 3) break;
  }
  return { thumbs, count: carried.length };
}

// ── LB2: "Used in" ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A run's History page (= studioView.runHref — the Studio is not imported here). */
export const usedInHref = (runId: string): string => `/history/${encodeURIComponent(runId)}`;
/** One "Used in" row: "Video · 4 Nov" (the date left out when the time is not one). */
export function usedInLine(u: Pick<WardrobeUse, "name" | "at">): string {
  const d = savedOnDate(u.at);
  return d ? `${u.name} · ${d}` : u.name;
}
